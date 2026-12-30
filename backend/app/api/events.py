from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Request, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    require_admin,
    generate_event_code,
    generate_event_token,
    hash_password,
    build_signed_photo_url,
    log_audit_event,
)
from app.database.session import get_db
from app.models.entities import (
    Event,
    EventAccessToken,
    Photograph,
    DetectedFace,
    FaceSearch,
    ProcessingJob,
    AuditLog,
    Profile,
    Notification,
    utcnow,
)
from app.schemas.schemas import EventCreateRequest, EventUpdateRequest, EventResponse, GenericMessage
from app.services.qr_service import build_event_url, save_qr_png
from app.services.storage_service import save_cover_image
from app.services.supabase_service import (
    delete_photo_from_supabase,
    upload_cover_to_supabase,
    get_signed_photo_url,
)

router = APIRouter(prefix="/events", tags=["Events"])
settings = get_settings()


def serialize_event(event: Event, db: Session) -> EventResponse:
    photo_count = db.query(Photograph).filter(Photograph.event_id == event.id).count()
    processed_count = (
        db.query(Photograph)
        .filter(Photograph.event_id == event.id, Photograph.processing_status.in_(["completed", "no_faces"]))
        .count()
    )
    face_count = db.query(DetectedFace).filter(DetectedFace.event_id == event.id).count()
    search_count = db.query(FaceSearch).filter(FaceSearch.event_id == event.id).count()
    token_rec = (
        db.query(EventAccessToken)
        .filter(EventAccessToken.event_id == event.id)
        .order_by(EventAccessToken.created_at.desc())
        .first()
    )
    cover_url = f"/api/events/{event.id}/cover" if event.cover_image_path else None
    return EventResponse(
        id=event.id,
        event_code=event.event_code,
        name=event.name,
        description=event.description,
        location=event.location,
        category=event.category,
        cover_image_url=cover_url,
        event_date=event.event_date,
        start_date=event.start_date,
        end_date=event.end_date,
        access_type=event.access_type,
        visibility=event.visibility,
        is_active=event.is_active,
        has_passcode=bool(event.access_passcode_hash),
        expires_at=event.expires_at,
        allow_downloads=event.allow_downloads if event.allow_downloads is not None else True,
        allowed_email_domain=event.allowed_email_domain,
        max_searches_per_ip=event.max_searches_per_ip or 40,
        retention_days=event.retention_days or 30,
        biometric_retention_days=getattr(event, "biometric_retention_days", None) or 30,
        photo_count=photo_count,
        processed_count=processed_count,
        face_count=face_count,
        search_count=search_count,
        qr_token=token_rec.token if token_rec else None,
        qr_active=token_rec.is_active if token_rec else False,
        qr_url=build_event_url(token_rec.token) if token_rec else None,
        created_at=event.created_at,
        updated_at=event.updated_at,
    )


@router.get("/stats/dashboard")
def admin_dashboard_stats(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    total_events = len(my_event_ids)
    active_events = (
        db.query(Event).filter(Event.created_by == user.id, Event.is_active.is_(True)).count()
        if my_event_ids else 0
    )
    if my_event_ids:
        total_photos = db.query(Photograph).filter(Photograph.event_id.in_(my_event_ids)).count()
        processed_photos = (
            db.query(Photograph)
            .filter(Photograph.event_id.in_(my_event_ids), Photograph.processing_status.in_(["completed", "no_faces"]))
            .count()
        )
        failed_photos = db.query(Photograph).filter(Photograph.event_id.in_(my_event_ids), Photograph.processing_status == "failed").count()
        pending_photos = db.query(Photograph).filter(Photograph.event_id.in_(my_event_ids), Photograph.processing_status == "pending").count()
        total_faces = db.query(DetectedFace).filter(DetectedFace.event_id.in_(my_event_ids)).count()
        total_searches = db.query(FaceSearch).filter(FaceSearch.event_id.in_(my_event_ids)).count()
        recent_events = db.query(Event).filter(Event.created_by == user.id).order_by(Event.created_at.desc()).limit(5).all()
        recent_photos = db.query(Photograph).filter(Photograph.event_id.in_(my_event_ids)).order_by(Photograph.created_at.desc()).limit(6).all()
        recent_searches = db.query(FaceSearch).filter(FaceSearch.event_id.in_(my_event_ids)).order_by(FaceSearch.created_at.desc()).limit(6).all()
    else:
        total_photos = processed_photos = failed_photos = pending_photos = total_faces = total_searches = 0
        recent_events = recent_photos = recent_searches = []
    # Scoped strictly to this organizer's events (no cross-tenant customer count leak)
    total_customers = (
        db.query(FaceSearch.customer_id)
        .filter(FaceSearch.event_id.in_(my_event_ids), FaceSearch.customer_id.is_not(None))
        .distinct()
        .count()
        if my_event_ids else 0
    )

    return {
        "totals": {
            "events": total_events,
            "active_events": active_events,
            "photographs": total_photos,
            "processed_photographs": processed_photos,
            "pending_photographs": pending_photos,
            "failed_photographs": failed_photos,
            "detected_faces": total_faces,
            "customers": total_customers,
            "face_searches": total_searches,
            "success_rate": round((processed_photos / total_photos) * 100, 1) if total_photos > 0 else 0.0,
        },
        "recent_events": [serialize_event(e, db) for e in recent_events],
        "recent_uploads": [
            {
                "id": p.id,
                "event_id": p.event_id,
                "filename": p.original_filename,
                "status": p.processing_status,
                "face_count": p.face_count,
                "source": p.source,
                "thumbnail_url": build_signed_photo_url(p.id, thumb=True),
                "created_at": p.created_at,
            }
            for p in recent_photos
        ],
        "recent_searches": [
            {
                "id": s.id,
                "event_id": s.event_id,
                "status": s.status,
                "matched_count": s.matched_count,
                "total_candidates": s.total_candidates,
                "latency_ms": s.latency_ms,
                "created_at": s.created_at,
            }
            for s in recent_searches
        ],
    }


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreateRequest,
    request: Request,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    code = generate_event_code()
    while db.query(Event).filter(Event.event_code == code).first():
        code = generate_event_code()

    domain = payload.allowed_email_domain.strip().lower().lstrip("@") if payload.allowed_email_domain else None

    if payload.access_type == "private" and (not payload.passcode or len(payload.passcode.strip()) < 4):
        raise HTTPException(
            status_code=400,
            detail="A private event requires a passcode of at least 4 characters.",
        )

    event = Event(
        event_code=code,
        organization_id=user.organization_id,
        created_by=user.id,
        name=payload.name.strip(),
        description=payload.description,
        location=payload.location,
        category=payload.category or "College Fest",
        event_date=payload.event_date,
        start_date=payload.start_date,
        end_date=payload.end_date,
        access_type=payload.access_type,
        visibility=payload.visibility,
        access_passcode_hash=hash_password(payload.passcode) if payload.passcode else None,
        expires_at=payload.expires_at,
        allow_downloads=payload.allow_downloads,
        allowed_email_domain=domain or None,
        max_searches_per_ip=payload.max_searches_per_ip,
        retention_days=payload.retention_days,
        biometric_retention_days=payload.biometric_retention_days,
        is_active=True,
    )
    db.add(event)
    db.flush()

    # Automatically generate unique QR access token & QR PNG
    token = generate_event_token()
    token_rec = EventAccessToken(
        event_id=event.id,
        token=token,
        is_active=True,
        created_by=user.id,
    )
    db.add(token_rec)

    notif = Notification(
        profile_id=user.id,
        event_id=event.id,
        title="Event Created",
        message=f"'{event.name}' ({event.event_code}) created with an active QR code.",
        level="success",
    )
    db.add(notif)
    db.commit()
    db.refresh(event)

    log_audit_event(
        db,
        action="EVENT_CREATED",
        summary=f"Created event '{event.name}' ({event.event_code})",
        actor_id=user.id,
        event_id=event.id,
        ip_address=request.client.host if request.client else None,
    )

    try:
        save_qr_png(event.id, build_event_url(token))
    except Exception:
        pass

    return serialize_event(event, db)


@router.get("", response_model=list[EventResponse])
def list_events(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    """Strict organizer privacy: return ONLY events owned by the signed-in account."""
    events = db.query(Event).filter(Event.created_by == user.id).order_by(Event.created_at.desc()).all()
    return [serialize_event(e, db) for e in events]


@router.get("/audit-logs/all")
def list_audit_logs(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    q = db.query(AuditLog).filter(
        (AuditLog.actor_id == user.id) | (AuditLog.event_id.in_(my_event_ids) if my_event_ids else False)
    )
    logs = q.order_by(AuditLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "action": l.action,
            "summary": l.summary,
            "event_id": l.event_id,
            "ip_address": l.ip_address,
            "created_at": l.created_at,
        }
        for l in logs
    ]


@router.post("/maintenance/cleanup-stale-jobs")
def cleanup_stale_jobs(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    if not my_event_ids:
        return {"cleaned_jobs": 0}
    stale = (
        db.query(ProcessingJob)
        .filter(
            ProcessingJob.event_id.in_(my_event_ids),
            ProcessingJob.status.in_(["queued", "running"]),
        )
        .all()
    )
    count = len(stale)
    for j in stale:
        j.status = "failed"
        j.message = "Marked failed during stale job cleanup."
        j.updated_at = utcnow()
    db.commit()
    log_audit_event(db, action="CLEANUP_STALE_JOBS", summary=f"Cleaned {count} stale processing job(s).", actor_id=user.id)
    return {"cleaned_jobs": count}


@router.get("/{event_id}", response_model=EventResponse)
def get_event(event_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    return serialize_event(event, db)


@router.put("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: str,
    payload: EventUpdateRequest,
    request: Request,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "passcode" in update_data:
        raw_pass = update_data.pop("passcode")
        if raw_pass and len(raw_pass.strip()) >= 4:
            event.access_passcode_hash = hash_password(raw_pass.strip())
        elif raw_pass is not None and raw_pass.strip() != "":
            raise HTTPException(status_code=400, detail="Event passcode must be at least 4 characters.")
    if update_data.get("access_type") == "public":
        event.access_passcode_hash = None
    elif update_data.get("access_type") == "private" and not event.access_passcode_hash:
        raise HTTPException(status_code=400, detail="Provide a passcode (min 4 chars) when switching an event to Private.")
    if "allowed_email_domain" in update_data and update_data["allowed_email_domain"] is not None:
        update_data["allowed_email_domain"] = update_data["allowed_email_domain"].strip().lower().lstrip("@") or None

    for key, val in update_data.items():
        setattr(event, key, val)
    event.updated_at = utcnow()
    db.commit()
    db.refresh(event)

    log_audit_event(
        db,
        action="EVENT_UPDATED",
        summary=f"Updated event '{event.name}' ({', '.join(update_data.keys())})",
        actor_id=user.id,
        event_id=event.id,
        ip_address=request.client.host if request.client else None,
    )
    return serialize_event(event, db)


@router.delete("/{event_id}", response_model=GenericMessage)
def delete_event(
    event_id: str,
    request: Request,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    name = event.name
    code = event.event_code

    # Delete physical files from Supabase Storage or local filesystem
    photos = db.query(Photograph).filter(Photograph.event_id == event_id).all()
    for p in photos:
        delete_photo_from_supabase(p.storage_path, p.thumbnail_path)
    if event.cover_image_path:
        delete_photo_from_supabase(event.cover_image_path, None)

    db.delete(event)
    db.commit()

    log_audit_event(
        db,
        action="EVENT_DELETED",
        summary=f"Deleted event '{name}' ({code}) along with {len(photos)} photo(s) and all associated embeddings.",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    return GenericMessage(message=f"Event '{name}' and all associated biometric data deleted successfully.")


@router.post("/{event_id}/cover", response_model=EventResponse)
async def upload_event_cover(
    event_id: str,
    file: UploadFile = File(...),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    data = await file.read()
    from app.services.storage_service import validate_image_bytes
    ext, _, _, mime = validate_image_bytes(data, file.filename or "cover.jpg")
    if settings.supabase_configured:
        path = upload_cover_to_supabase(event.id, data, ext, mime)
    else:
        path = save_cover_image(event.id, data, file.filename or "cover.jpg")
    event.cover_image_path = path
    event.updated_at = utcnow()
    db.commit()
    db.refresh(event)
    return serialize_event(event, db)


@router.get("/{event_id}/cover")
def get_event_cover(event_id: str, db: Session = Depends(get_db)):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event or not event.cover_image_path:
        raise HTTPException(status_code=404, detail="Cover image not found.")
    if event.cover_image_path.startswith(("events/", "covers/")):
        signed_url = get_signed_photo_url(event.cover_image_path, expires_in=1800)
        if signed_url:
            return RedirectResponse(url=signed_url, status_code=302)
        raise HTTPException(status_code=503, detail="Could not generate cover image link.")
    p = Path(event.cover_image_path)
    if not p.exists():
        raise HTTPException(status_code=404, detail="Cover image file missing.")
    return FileResponse(p)
