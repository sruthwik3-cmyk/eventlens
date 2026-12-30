import asyncio
import io
import zipfile
from pathlib import Path
from typing import List
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    require_admin,
    get_optional_user,
    verify_photo_token,
    build_signed_photo_url,
    log_audit_event,
)
from app.database.session import get_db
from app.models.entities import Event, Photograph, DetectedFace, ProcessingJob, Profile
from app.schemas.schemas import PhotographResponse, FaceResponse, GenericMessage
from app.services.storage_service import (
    save_event_photo,
    validate_image_bytes,
    compute_sha256,
    hamming_distance,
    ALLOWED_EXTENSIONS,
)
from app.services.supabase_service import (
    upload_photo_to_supabase,
    download_photo_bytes_from_supabase,
    get_signed_photo_url,
    delete_photo_from_supabase,
)
from app.services.processing_service import process_event_photos_job, process_single_photograph

router = APIRouter(tags=["Photographs & Face Processing"])
settings = get_settings()


def _serialize_photo(p: Photograph) -> PhotographResponse:
    return PhotographResponse(
        id=p.id,
        event_id=p.event_id,
        original_filename=p.original_filename,
        image_url=build_signed_photo_url(p.id, thumb=False),
        thumbnail_url=build_signed_photo_url(p.id, thumb=True),
        mime_type=p.mime_type,
        file_size_bytes=p.file_size_bytes,
        width=p.width,
        height=p.height,
        source=p.source,
        processing_status=p.processing_status,
        processing_error=p.processing_error,
        face_count=p.face_count,
        processing_time_ms=p.processing_time_ms,
        blur_score=p.blur_score,
        is_near_duplicate=bool(p.is_near_duplicate),
        duplicate_of_photo_id=p.duplicate_of_photo_id,
        quality_warnings=p.quality_warnings or [],
        created_at=p.created_at,
    )


@router.post("/events/{event_id}/photos/upload")
async def upload_photos(
    event_id: str,
    files: List[UploadFile] = File(...),
    auto_process: bool = Query(default=True),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    uploaded: list[PhotographResponse] = []
    skipped_duplicates: list[str] = []
    errors: list[dict] = []

    def _ingest_one(raw_bytes: bytes, fname: str, source: str):
        sha = compute_sha256(raw_bytes)
        dup = (
            db.query(Photograph)
            .filter(Photograph.event_id == event_id, Photograph.sha256_hash == sha)
            .first()
        )
        if dup:
            skipped_duplicates.append(fname)
            return None

        # Strictly validate format, magic content, size, and dimensions before storing anywhere
        _, _, _, mime = validate_image_bytes(raw_bytes, fname)

        # Use Supabase Storage when configured, else local filesystem
        if settings.supabase_configured:
            meta = upload_photo_to_supabase(event_id, raw_bytes, fname, mime)
        else:
            meta = save_event_photo(event_id, raw_bytes, fname)

        # Perceptual hash duplicate check
        is_near_dup = False
        dup_of_id = None
        new_dhash = meta.get("perceptual_hash") or ""
        if new_dhash:
            existing_hashes = (
                db.query(Photograph.id, Photograph.perceptual_hash)
                .filter(Photograph.event_id == event_id, Photograph.perceptual_hash.is_not(None))
                .all()
            )
            for ex_id, ex_hash in existing_hashes:
                if hamming_distance(new_dhash, ex_hash) <= 6:
                    is_near_dup = True
                    dup_of_id = ex_id
                    break

        photo = Photograph(
            event_id=event_id,
            uploaded_by=user.id,
            original_filename=fname,
            storage_path=meta["storage_path"],
            thumbnail_path=meta.get("thumbnail_path"),
            mime_type=meta["mime_type"],
            file_size_bytes=meta["file_size_bytes"],
            width=meta.get("width"),
            height=meta.get("height"),
            sha256_hash=meta["sha256_hash"],
            perceptual_hash=new_dhash or None,
            is_near_duplicate=is_near_dup,
            duplicate_of_photo_id=dup_of_id,
            source=source,
            processing_status="pending",
        )
        db.add(photo)
        db.commit()
        db.refresh(photo)
        uploaded.append(_serialize_photo(photo))
        return photo.id

    new_ids: list[str] = []
    for f in files:
        fname = f.filename or "photo.jpg"
        ext = Path(fname).suffix.lower()
        data = await f.read()

        if ext == ".zip":
            try:
                with zipfile.ZipFile(io.BytesIO(data)) as zf:
                    for member in zf.namelist():
                        if member.endswith("/") or "__MACOSX" in member:
                            continue
                        m_ext = Path(member).suffix.lower()
                        if m_ext not in ALLOWED_EXTENSIONS:
                            continue
                        try:
                            m_bytes = zf.read(member)
                            pid = _ingest_one(m_bytes, Path(member).name, "zip")
                            if pid:
                                new_ids.append(pid)
                        except Exception as exc:
                            errors.append({"filename": member, "error": str(exc)})
            except Exception as exc:
                errors.append({"filename": fname, "error": f"Invalid ZIP archive: {exc}"})
            continue

        try:
            pid = _ingest_one(data, fname, "upload")
            if pid:
                new_ids.append(pid)
        except HTTPException as exc:
            errors.append({"filename": fname, "error": exc.detail})
        except Exception as exc:
            errors.append({"filename": fname, "error": str(exc)})

    job_id = None
    if auto_process and new_ids:
        job = ProcessingJob(
            event_id=event_id,
            job_type="face_processing",
            status="queued",
            total_items=len(new_ids),
            message=f"Queued {len(new_ids)} photos for face detection.",
            created_by=user.id,
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = job.id
        asyncio.create_task(process_event_photos_job(job.id, event_id, new_ids, user.id))

    return {
        "uploaded_count": len(uploaded),
        "skipped_duplicates": skipped_duplicates,
        "errors": errors,
        "job_id": job_id,
        "photos": uploaded,
    }


@router.get("/events/{event_id}/photos", response_model=list[PhotographResponse])
def list_event_photos(
    event_id: str,
    status_filter: str | None = Query(default=None, alias="status"),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    q = db.query(Photograph).filter(Photograph.event_id == event_id)
    if status_filter:
        q = q.filter(Photograph.processing_status == status_filter)
    photos = q.order_by(Photograph.created_at.desc()).all()
    return [_serialize_photo(p) for p in photos]


@router.get("/photos/{photo_id}/file")
def serve_photo_file(
    photo_id: str,
    thumb: bool = Query(default=False),
    sig: str | None = Query(default=None),
    exp: int | None = Query(default=None),
    user: Profile | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    photo = db.query(Photograph).filter(Photograph.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photograph not found.")

    event = db.query(Event).filter(Event.id == photo.event_id).first()
    is_owner = bool(user and event and event.created_by == user.id)
    if not is_owner and not verify_photo_token(photo_id, sig, exp):
        raise HTTPException(status_code=403, detail="Signed link invalid or expired. Please re-run your photo search.")

    path_str = photo.thumbnail_path if (thumb and photo.thumbnail_path) else photo.storage_path

    # If path is a Supabase storage key (starts with "events/" or "thumbnails/")
    if path_str and (path_str.startswith("events/") or path_str.startswith("thumbnails/")):
        signed_url = get_signed_photo_url(path_str, expires_in=1800)
        if signed_url:
            return RedirectResponse(url=signed_url, status_code=302)
        raise HTTPException(status_code=503, detail="Could not generate signed URL for this photo.")

    # Local filesystem
    p = Path(path_str)
    if not p.exists():
        raise HTTPException(status_code=404, detail="Photograph file missing from storage.")
    return FileResponse(p)


@router.get("/photos/{photo_id}/download")
def download_photo(
    photo_id: str,
    sig: str | None = Query(default=None),
    exp: int | None = Query(default=None),
    user: Profile | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    photo = db.query(Photograph).filter(Photograph.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photograph not found.")

    event = db.query(Event).filter(Event.id == photo.event_id).first()
    is_owner = bool(user and event and event.created_by == user.id)
    if not is_owner and not verify_photo_token(photo_id, sig, exp):
        raise HTTPException(status_code=403, detail="Download link invalid or expired.")

    if not is_owner and event and event.allow_downloads is False:
        raise HTTPException(status_code=403, detail="Downloads are disabled by the organizer for this event.")

    # Support private Supabase Storage downloads with original filename
    if photo.storage_path and (photo.storage_path.startswith("events/") or photo.storage_path.startswith("thumbnails/")):
        raw = download_photo_bytes_from_supabase(photo.storage_path)
        if not raw:
            raise HTTPException(status_code=404, detail="Photograph file missing from storage.")
        safe_name = photo.original_filename.replace('"', "").replace("\r", "").replace("\n", "")
        return StreamingResponse(
            io.BytesIO(raw),
            media_type=photo.mime_type or "application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
        )

    p = Path(photo.storage_path)
    if not p.exists():
        raise HTTPException(status_code=404, detail="File not found.")
    return FileResponse(p, filename=photo.original_filename, media_type=photo.mime_type)


@router.delete("/photos/{photo_id}", response_model=GenericMessage)
def delete_photo(photo_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    photo = db.query(Photograph).filter(Photograph.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photograph not found.")
    owner_ev = db.query(Event).filter(Event.id == photo.event_id, Event.created_by == user.id).first()
    if not owner_ev:
        raise HTTPException(status_code=403, detail="You do not have permission to delete this photograph.")
    # Delete from Supabase Storage or local filesystem
    fname = photo.original_filename
    ev_id = photo.event_id
    delete_photo_from_supabase(photo.storage_path, photo.thumbnail_path)
    db.delete(photo)
    db.commit()
    log_audit_event(
        db,
        action="PHOTO_DELETED",
        summary=f"Deleted photograph '{fname}' and associated facial embeddings.",
        actor_id=user.id,
        event_id=ev_id,
    )
    return GenericMessage(message="Photograph and associated embeddings deleted.")


@router.get("/photos/{photo_id}/faces", response_model=list[FaceResponse])
def list_photo_faces(photo_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    photo = db.query(Photograph).filter(Photograph.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photograph not found.")
    if not db.query(Event).filter(Event.id == photo.event_id, Event.created_by == user.id).first():
        raise HTTPException(status_code=403, detail="Access denied to another organizer's event.")
    faces = db.query(DetectedFace).filter(DetectedFace.photograph_id == photo_id).all()
    return [
        FaceResponse(
            id=f.id,
            photograph_id=f.photograph_id,
            bbox_x=f.bbox_x,
            bbox_y=f.bbox_y,
            bbox_w=f.bbox_w,
            bbox_h=f.bbox_h,
            confidence=f.confidence,
            blur_score=f.blur_score,
            quality_score=f.quality_score,
            cluster_id=f.cluster_id,
            label=f.label,
        )
        for f in faces
    ]


@router.post("/photos/{photo_id}/process")
def process_single_photo_endpoint(
    photo_id: str,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    photo = db.query(Photograph).filter(Photograph.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photograph not found.")
    owner_ev = db.query(Event).filter(Event.id == photo.event_id, Event.created_by == user.id).first()
    if not owner_ev:
        raise HTTPException(status_code=403, detail="You do not have permission to process this photograph.")
    result = process_single_photograph(db, photo)
    return {"photo_id": photo_id, **result}


@router.post("/events/{event_id}/process")
async def process_event_batch(
    event_id: str,
    reprocess_all: bool = Query(default=False),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    q = db.query(Photograph).filter(Photograph.event_id == event_id)
    if not reprocess_all:
        q = q.filter(Photograph.processing_status.in_(["pending", "failed"]))
    photos = q.all()
    if not photos:
        return {"message": "No photographs pending processing.", "job_id": None, "total": 0}

    photo_ids = [p.id for p in photos]
    job = ProcessingJob(
        event_id=event_id,
        job_type="face_processing",
        status="queued",
        total_items=len(photo_ids),
        message=f"Queued {len(photo_ids)} photographs.",
        created_by=user.id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    asyncio.create_task(process_event_photos_job(job.id, event_id, photo_ids, user.id))
    return {"job_id": job.id, "total": len(photo_ids), "status": "queued"}


@router.get("/processing/{job_id}")
def get_processing_job(job_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Processing job not found.")
    if job.event_id:
        owner_ev = db.query(Event).filter(Event.id == job.event_id, Event.created_by == user.id).first()
        if not owner_ev:
            raise HTTPException(status_code=404, detail="Processing job not found.")
    elif job.created_by != user.id:
        raise HTTPException(status_code=404, detail="Processing job not found.")
    return {
        "id": job.id,
        "event_id": job.event_id,
        "job_type": job.job_type,
        "status": job.status,
        "total_items": job.total_items,
        "processed_items": job.processed_items,
        "failed_items": job.failed_items,
        "message": job.message,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
    }


@router.get("/events/{event_id}/jobs")
def list_event_jobs(event_id: str, user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    jobs = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.event_id == event_id)
        .order_by(ProcessingJob.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": j.id,
            "job_type": j.job_type,
            "status": j.status,
            "total_items": j.total_items,
            "processed_items": j.processed_items,
            "failed_items": j.failed_items,
            "message": j.message,
            "created_at": j.created_at,
        }
        for j in jobs
    ]
