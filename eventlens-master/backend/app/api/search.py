import io
import zipfile
from datetime import datetime, timezone
from pathlib import Path
import cv2
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    get_optional_user,
    get_current_user,
    is_platform_admin_user,
    verify_password,
    verify_event_access_jwt,
    build_signed_photo_url,
    check_rate_limit,
)
from app.database.session import get_db
from app.models.entities import (
    Event,
    Photograph,
    DetectedFace,
    FacialEmbedding,
    FaceSearch,
    FaceSearchResult,
    MatchFeedback,
    Profile,
    Notification,
)
from app.schemas.schemas import FaceSearchResponse, SearchResultItem
from app.dmml.face_detection import decode_image_bytes, compute_blur_score
from app.dmml.feature_extraction import get_face_pipeline
from app.dmml.knn_search import CandidateFace, knn_search_embeddings
from app.services.storage_service import validate_image_bytes, assess_image_quality
from app.services.supabase_service import download_photo_bytes_from_supabase
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Face Search"])
settings = get_settings()


class ReportMismatchRequest(BaseModel):
    photograph_id: str
    reason: str = Field(default="Not me in this photo", max_length=255)


def _serialize_search(search: FaceSearch, db: Session, selfie_warnings: list[str] | None = None) -> FaceSearchResponse:
    event = db.query(Event).filter(Event.id == search.event_id).first()
    allow_dl = event.allow_downloads if (event and event.allow_downloads is not None) else True
    rows = (
        db.query(FaceSearchResult, Photograph)
        .join(Photograph, FaceSearchResult.photograph_id == Photograph.id)
        .filter(FaceSearchResult.search_id == search.id)
        .order_by(FaceSearchResult.rank.asc())
        .all()
    )
    items = [
        SearchResultItem(
            rank=r.rank,
            photograph_id=p.id,
            original_filename=p.original_filename,
            image_url=build_signed_photo_url(p.id, thumb=False),
            thumbnail_url=build_signed_photo_url(p.id, thumb=True),
            download_url=build_signed_photo_url(p.id, download=True) if allow_dl else None,
            cosine_similarity=round(r.cosine_similarity, 4),
            cosine_distance=round(r.cosine_distance, 4),
            width=p.width,
            height=p.height,
            face_count=p.face_count,
            detected_face_id=r.detected_face_id,
        )
        for r, p in rows
    ]
    return FaceSearchResponse(
        id=search.id,
        event_id=search.event_id,
        event_name=event.name if event else None,
        status=search.status,
        model_name=search.model_name,
        model_version=search.model_version,
        knn_k=search.knn_k,
        similarity_threshold=search.similarity_threshold,
        total_candidates=search.total_candidates,
        matched_count=search.matched_count,
        latency_ms=search.latency_ms,
        error_message=search.error_message,
        selfie_deleted=search.selfie_deleted,
        selfie_warnings=selfie_warnings or [],
        allow_downloads=allow_dl,
        created_at=search.created_at,
        results=items,
    )


@router.post("/face-search", response_model=FaceSearchResponse)
async def perform_face_search(
    request: Request,
    event_id: str = Form(...),
    selfie: UploadFile = File(...),
    consent_given: bool = Form(default=False),
    knn_k: int = Form(default=20),
    threshold: float = Form(default=0.38),
    passcode: str | None = Form(default=None),
    event_access_token: str | None = Form(default=None),
    attendee_email: str | None = Form(default=None),
    user: Profile | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if not consent_given:
        raise HTTPException(
            status_code=400,
            detail="Explicit biometric consent is required before processing your selfie.",
        )

    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    if not event.is_active:
        raise HTTPException(status_code=410, detail="This event is currently inactive.")
    if event.expires_at:
        exp = event.expires_at if event.expires_at.tzinfo else event.expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > exp:
            raise HTTPException(status_code=410, detail="This event has expired and is no longer accepting searches.")

    # Per-IP per-event rate limiting
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(
        key=f"search:{event_id}:{client_ip}",
        max_requests=event.max_searches_per_ip or 40,
        window_seconds=3600,
    )

    # Only the owning organizer (or authorized platform admin) may bypass attendee access restrictions
    is_owner = bool(user and (event.created_by == user.id or is_platform_admin_user(user)))
    if event.access_type == "private" and event.access_passcode_hash and not is_owner:
        token_ok = verify_event_access_jwt(event_access_token, event.id)
        pass_ok = bool(passcode and verify_password(passcode, event.access_passcode_hash))
        if not token_ok and not pass_ok:
            raise HTTPException(status_code=403, detail="Valid event passcode is required to search this private event.")

    if event.allowed_email_domain and not is_owner:
        req_domain = event.allowed_email_domain.strip().lower().lstrip("@")
        email_val = (attendee_email or (user.email if user else "")).strip().lower()
        parts = email_val.split("@")
        if len(parts) != 2 or not parts[0] or parts[1] != req_domain:
            raise HTTPException(
                status_code=403,
                detail=f"This event is restricted to @{req_domain} email addresses.",
            )

    knn_k = max(1, min(100, int(knn_k)))
    threshold = max(0.1, min(0.99, float(threshold)))

    # Read selfie strictly in memory — never persisted to disk!
    raw_bytes = await selfie.read()
    _, s_width, s_height, _ = validate_image_bytes(raw_bytes, selfie.filename or "selfie.jpg")

    img_bgr = decode_image_bytes(raw_bytes)
    if img_bgr is None:
        raise HTTPException(status_code=400, detail="Could not decode selfie image. Please try another JPG or PNG.")

    # Assess selfie quality before matching
    selfie_blur = compute_blur_score(img_bgr)
    selfie_brightness = float(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).mean())
    selfie_warnings = assess_image_quality(s_width, s_height, selfie_blur, selfie_brightness)

    pipeline = get_face_pipeline()
    faces, _ = pipeline.detect_and_extract(img_bgr)

    # Immediately release raw bytes reference
    del raw_bytes
    del img_bgr

    if len(faces) == 0:
        raise HTTPException(
            status_code=422,
            detail="No usable face detected in your selfie. Please upload a clear, well-lit front-facing photo.",
        )
    if len(faces) > 1:
        raise HTTPException(
            status_code=422,
            detail=f"Detected {len(faces)} faces in your selfie. Please upload an individual selfie showing only your face.",
        )

    query_embedding = faces[0].embedding
    if not query_embedding:
        raise HTTPException(status_code=422, detail="Could not extract facial features from the uploaded selfie.")

    # Strictly event-isolated & model-matched candidate retrieval
    emb_rows = (
        db.query(FacialEmbedding, DetectedFace)
        .join(DetectedFace, FacialEmbedding.detected_face_id == DetectedFace.id)
        .filter(
            FacialEmbedding.event_id == event_id,
            FacialEmbedding.model_name == pipeline.model_name,
        )
        .all()
    )

    candidates = [
        CandidateFace(
            detected_face_id=face.id,
            photograph_id=face.photograph_id,
            embedding=emb.embedding_json,
        )
        for emb, face in emb_rows
    ]

    matches, latency_ms = knn_search_embeddings(
        query_embedding=query_embedding,
        candidates=candidates,
        k=knn_k,
        threshold=threshold,
        deduplicate_by_photo=True,
    )

    search = FaceSearch(
        event_id=event_id,
        customer_id=user.id if user else None,
        status="completed",
        model_name=pipeline.model_name,
        model_version=pipeline.model_version,
        knn_k=knn_k,
        similarity_threshold=threshold,
        total_candidates=len(candidates),
        matched_count=len(matches),
        latency_ms=latency_ms,
        consent_given=True,
        selfie_deleted=True,
    )
    db.add(search)
    db.flush()

    for m in matches:
        db.add(FaceSearchResult(
            search_id=search.id,
            photograph_id=m.photograph_id,
            detected_face_id=m.detected_face_id,
            cosine_similarity=m.cosine_similarity,
            cosine_distance=m.cosine_distance,
            rank=m.rank,
        ))

    if user:
        db.add(Notification(
            profile_id=user.id,
            event_id=event_id,
            title="Face Search Complete",
            message=f"Found {len(matches)} matching photo(s) in {event.name} ({latency_ms:.1f} ms).",
            level="success" if matches else "info",
        ))

    db.commit()
    db.refresh(search)

    await ws_manager.broadcast_event(event_id, {
        "type": "search_complete",
        "event_id": event_id,
        "search_id": search.id,
        "matched_count": len(matches),
        "latency_ms": latency_ms,
    }, owner_id=event.created_by)

    return _serialize_search(search, db, selfie_warnings=selfie_warnings)


@router.post("/face-search/{search_id}/report-mismatch")
def report_incorrect_match(
    search_id: str,
    payload: ReportMismatchRequest,
    db: Session = Depends(get_db),
):
    """Allow attendees to flag incorrect matches without storing biometric data."""
    search = db.query(FaceSearch).filter(FaceSearch.id == search_id).first()
    if not search:
        raise HTTPException(status_code=404, detail="Search not found.")
    result = (
        db.query(FaceSearchResult)
        .filter(
            FaceSearchResult.search_id == search_id,
            FaceSearchResult.photograph_id == payload.photograph_id,
        )
        .first()
    )
    if not result:
        raise HTTPException(status_code=404, detail="Photograph is not part of this search result.")

    fb = MatchFeedback(
        search_id=search_id,
        event_id=search.event_id,
        photograph_id=payload.photograph_id,
        reason=payload.reason.strip() or "Not me in this photo",
    )
    db.add(fb)
    db.commit()
    return {"message": "Thank you for reporting. This feedback helps organizers calibrate the matching threshold."}


@router.get("/face-search/history/me", response_model=list[FaceSearchResponse])
def get_my_search_history(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    searches = (
        db.query(FaceSearch)
        .filter(FaceSearch.customer_id == user.id)
        .order_by(FaceSearch.created_at.desc())
        .limit(30)
        .all()
    )
    return [_serialize_search(s, db) for s in searches]


@router.get("/face-search/{search_id}", response_model=FaceSearchResponse)
def get_search(search_id: str, db: Session = Depends(get_db)):
    search = db.query(FaceSearch).filter(FaceSearch.id == search_id).first()
    if not search:
        raise HTTPException(status_code=404, detail="Search not found.")
    return _serialize_search(search, db)


@router.get("/face-search/{search_id}/results")
def get_search_results(search_id: str, db: Session = Depends(get_db)):
    return get_search(search_id, db).results


@router.post("/face-search/{search_id}/download-zip")
def download_search_zip(search_id: str, db: Session = Depends(get_db)):
    search = db.query(FaceSearch).filter(FaceSearch.id == search_id).first()
    if not search:
        raise HTTPException(status_code=404, detail="Search not found.")

    event = db.query(Event).filter(Event.id == search.event_id).first()
    if event and not event.is_active:
        raise HTTPException(status_code=410, detail="This event is currently inactive.")
    if event and event.expires_at:
        exp = event.expires_at if event.expires_at.tzinfo else event.expires_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > exp:
            raise HTTPException(status_code=410, detail="This event link has expired.")
    if event and event.allow_downloads is False:
        raise HTTPException(status_code=403, detail="Downloads are disabled by the organizer for this event.")

    rows = (
        db.query(FaceSearchResult, Photograph)
        .join(Photograph, FaceSearchResult.photograph_id == Photograph.id)
        .filter(FaceSearchResult.search_id == search.id)
        .order_by(FaceSearchResult.rank.asc())
        .all()
    )
    if not rows:
        raise HTTPException(status_code=404, detail="No matching photographs available to download.")

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        used_names: set[str] = set()
        for r, p in rows:
            name = f"{r.rank:02d}_{p.original_filename}"
            if name in used_names:
                name = f"{r.rank:02d}_{p.id[:6]}_{p.original_filename}"
            used_names.add(name)

            if p.storage_path and (p.storage_path.startswith("events/") or p.storage_path.startswith("thumbnails/")):
                data = download_photo_bytes_from_supabase(p.storage_path)
                if data:
                    zf.writestr(name, data)
            else:
                fpath = Path(p.storage_path)
                if fpath.exists():
                    zf.write(fpath, arcname=name)

    zip_buf.seek(0)
    filename = f"EventLens_{event.event_code if event else 'photos'}_matches.zip"
    return StreamingResponse(
        zip_buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
