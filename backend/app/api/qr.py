import io
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.security import (
    require_admin,
    get_optional_user,
    generate_event_token,
    log_audit_event,
    verify_password,
    verify_resource_token,
    build_signed_qr_download_url,
    create_event_access_jwt,
    check_rate_limit,
)
from pydantic import BaseModel
from app.database.session import get_db
from app.models.entities import Event, EventAccessToken, Photograph, DetectedFace, Profile
from app.schemas.schemas import QRResponse, QRStatusUpdateRequest
from app.services.qr_service import (
    build_event_url,
    generate_qr_png_bytes,
    generate_qr_pdf_bytes,
    save_qr_png,
)

router = APIRouter(tags=["QR Code Management"])


def _get_or_create_token(event: Event, db: Session, user_id: str | None = None) -> EventAccessToken:
    tok = (
        db.query(EventAccessToken)
        .filter(EventAccessToken.event_id == event.id)
        .order_by(EventAccessToken.created_at.desc())
        .first()
    )
    if not tok:
        tok = EventAccessToken(
            event_id=event.id,
            token=generate_event_token(),
            is_active=True,
            created_by=user_id,
        )
        db.add(tok)
        db.commit()
        db.refresh(tok)
    return tok


def _serialize_qr(event: Event, tok: EventAccessToken) -> QRResponse:
    url = build_event_url(tok.token)
    return QRResponse(
        event_id=event.id,
        event_name=event.name,
        event_code=event.event_code,
        token=tok.token,
        event_url=url,
        is_active=tok.is_active,
        scan_count=tok.scan_count,
        qr_image_url=build_signed_qr_download_url(event.id, fmt="png"),
        created_at=tok.created_at,
    )


@router.post("/events/{event_id}/qr", response_model=QRResponse)
def generate_or_regenerate_qr(
    event_id: str,
    regenerate: bool = Query(default=False),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    if regenerate:
        db.query(EventAccessToken).filter(EventAccessToken.event_id == event.id).update({"is_active": False})
        tok = EventAccessToken(
            event_id=event.id,
            token=generate_event_token(),
            is_active=True,
            created_by=user.id,
        )
        db.add(tok)
        db.commit()
        db.refresh(tok)
        log_audit_event(db, action="QR_REGENERATED", summary=f"Regenerated QR code for '{event.name}'", actor_id=user.id, event_id=event.id)
    else:
        tok = _get_or_create_token(event, db, user.id)

    save_qr_png(event.id, build_event_url(tok.token))
    return _serialize_qr(event, tok)


@router.get("/events/{event_id}/qr", response_model=QRResponse)
def get_event_qr(event_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    tok = _get_or_create_token(event, db, user.id)
    return _serialize_qr(event, tok)


@router.get("/events/{event_id}/qr/download")
def download_event_qr(
    event_id: str,
    format: str = Query(default="png", pattern="^(png|pdf)$"),
    sig: str | None = Query(default=None),
    exp: int | None = Query(default=None),
    user: Profile | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    is_owner = bool(user and event.created_by == user.id)
    if not is_owner and not verify_resource_token("qr", event_id, sig, exp):
        raise HTTPException(status_code=403, detail="Authorized organizer access or valid signed QR link required.")
    tok = _get_or_create_token(event, db)
    url = build_event_url(tok.token)

    if format == "pdf":
        pdf_bytes = generate_qr_pdf_bytes(event.name, event.event_code, event.location, url)
        return StreamingResponse(
            io.BytesIO(pdf_bytes),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{event.event_code}-qr.pdf"'},
        )

    png_bytes = generate_qr_png_bytes(url)
    return StreamingResponse(
        io.BytesIO(png_bytes),
        media_type="image/png",
        headers={"Content-Disposition": f'inline; filename="{event.event_code}-qr.png"'},
    )


@router.patch("/events/{event_id}/qr/status", response_model=QRResponse)
def update_qr_status(
    event_id: str,
    payload: QRStatusUpdateRequest,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    tok = _get_or_create_token(event, db, user.id)
    tok.is_active = payload.is_active
    db.commit()
    db.refresh(tok)
    log_audit_event(
        db,
        action="QR_STATUS_CHANGED",
        summary=f"QR code {'activated' if tok.is_active else 'deactivated'} for '{event.name}'",
        actor_id=user.id,
        event_id=event.id,
    )
    return _serialize_qr(event, tok)


@router.get("/e/{event_token}")
def resolve_event_by_token(event_token: str, response: Response, db: Session = Depends(get_db)):
    """Public endpoint hit when a customer scans an event QR code."""
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    tok = db.query(EventAccessToken).filter(EventAccessToken.token == event_token).first()
    if not tok:
        raise HTTPException(status_code=404, detail="Invalid or unrecognized QR code. Please ask the event organizer for the latest QR link.")
    if not tok.is_active:
        raise HTTPException(status_code=410, detail="This QR code has been deactivated by the event organizer.")
    if tok.expires_at:
        tok_exp = tok.expires_at if tok.expires_at.tzinfo else tok.expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > tok_exp:
            raise HTTPException(status_code=410, detail="This QR code has expired.")

    event = db.query(Event).filter(Event.id == tok.event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Associated event not found.")
    if not event.is_active:
        raise HTTPException(status_code=410, detail="This event is currently inactive or closed.")
    if event.expires_at:
        exp = event.expires_at if event.expires_at.tzinfo else event.expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > exp:
            raise HTTPException(status_code=410, detail="This event link has expired and is no longer accepting photo searches.")

    tok.scan_count += 1
    db.commit()

    photo_count = db.query(Photograph).filter(Photograph.event_id == event.id).count()
    face_count = db.query(DetectedFace).filter(DetectedFace.event_id == event.id).count()

    return {
        "event_id": event.id,
        "event_code": event.event_code,
        "name": event.name,
        "description": event.description,
        "location": event.location,
        "category": event.category,
        "event_date": event.event_date,
        "expires_at": event.expires_at,
        "access_type": event.access_type,
        "requires_passcode": bool(event.access_type == "private" and event.access_passcode_hash),
        "requires_email_domain": event.allowed_email_domain,
        "allow_downloads": event.allow_downloads if event.allow_downloads is not None else True,
        "retention_days": event.retention_days or 30,
        "biometric_retention_days": getattr(event, "biometric_retention_days", None) or 30,
        "cover_image_url": f"/api/events/{event.id}/cover" if event.cover_image_path else None,
        "photo_count": photo_count,
        "face_count": face_count,
        "is_active": event.is_active,
        "qr_token": tok.token,
        "scan_count": tok.scan_count,
    }


class PasscodeVerifyRequest(BaseModel):
    passcode: str


@router.post("/e/{event_token}/verify-passcode")
def verify_private_event_passcode(
    event_token: str,
    payload: PasscodeVerifyRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Server-side passcode verification for private events with rate limiting."""
    tok = db.query(EventAccessToken).filter(EventAccessToken.token == event_token).first()
    if not tok or not tok.is_active:
        raise HTTPException(status_code=404, detail="Invalid or deactivated QR code.")

    event = db.query(Event).filter(Event.id == tok.event_id).first()
    if not event or not event.is_active:
        raise HTTPException(status_code=410, detail="This event is currently inactive.")
    if event.expires_at:
        exp = event.expires_at if event.expires_at.tzinfo else event.expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > exp:
            raise HTTPException(status_code=410, detail="This event link has expired.")

    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(key=f"passcode:{event.id}:{client_ip}", max_requests=10, window_seconds=900)

    if event.access_type != "private" or not event.access_passcode_hash:
        return {
            "verified": True,
            "event_access_token": create_event_access_jwt(event.id),
        }

    if not payload.passcode or not verify_password(payload.passcode, event.access_passcode_hash):
        log_audit_event(
            db,
            action="PRIVATE_PASSCODE_FAILED",
            summary=f"Failed passcode attempt for private event '{event.name}'",
            event_id=event.id,
            ip_address=client_ip,
        )
        raise HTTPException(status_code=403, detail="Incorrect event passcode. Please try again.")

    access_jwt = create_event_access_jwt(event.id)
    log_audit_event(
        db,
        action="PRIVATE_PASSCODE_VERIFIED",
        summary=f"Authorized private event access for '{event.name}'",
        event_id=event.id,
        ip_address=client_ip,
    )
    return {
        "verified": True,
        "event_access_token": access_jwt,
    }
