import asyncio
import gc
import time
import logging
from sqlalchemy.orm import Session

from app.database.session import SessionLocal
from app.models.entities import Event, Photograph, DetectedFace, FacialEmbedding, ProcessingJob, Notification, utcnow
from app.dmml.face_detection import load_image_bgr, decode_image_bytes
from app.dmml.feature_extraction import get_face_pipeline
from app.services.storage_service import assess_image_quality
from app.services.supabase_service import download_photo_bytes_from_supabase
from app.services.ws_manager import ws_manager
import cv2

logger = logging.getLogger(__name__)
_processing_semaphore = asyncio.Semaphore(1)


def _mark_photo_failed(db: Session, photo_id: str, error_msg: str, t0: float):
    """Safely mark a photograph failed after a rollback without stale ORM state."""
    try:
        db.rollback()
        p = db.query(Photograph).filter(Photograph.id == photo_id).first()
        if p:
            p.processing_status = "failed"
            p.processing_error = error_msg[:1000]
            p.processing_time_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            p.updated_at = utcnow()
            db.commit()
    except Exception:
        db.rollback()


def process_single_photograph(db: Session, photo: Photograph) -> dict:
    """
    Run real face detection & feature extraction on one photograph.
    Replaces any prior detections for that photo cleanly.
    """
    photo_id = photo.id
    t0 = time.perf_counter()
    photo.processing_status = "processing"
    photo.processing_error = None
    db.commit()

    try:
        if photo.storage_path and (photo.storage_path.startswith("events/") or photo.storage_path.startswith("thumbnails/")):
            raw_bytes = download_photo_bytes_from_supabase(photo.storage_path)
            img_bgr = decode_image_bytes(raw_bytes) if raw_bytes else None
            del raw_bytes
        else:
            img_bgr = load_image_bgr(photo.storage_path)
        if img_bgr is None:
            error_msg = "Could not load or decode image file from storage."
            _mark_photo_failed(db, photo_id, error_msg, t0)
            return {"status": "failed", "face_count": 0, "error": error_msg}

        pipeline = get_face_pipeline()
        if pipeline.backend == "unavailable":
            error_msg = "Face detection model weights (YuNet/SFace) are not loaded on this server."
            _mark_photo_failed(db, photo_id, error_msg, t0)
            return {"status": "failed", "face_count": 0, "error": error_msg}

        regions, blur_global = pipeline.detect_and_extract(img_bgr)
        photo.blur_score = blur_global
        h_img, w_img = img_bgr.shape[:2]
        gray_mean = float(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY).mean())
        del img_bgr
        warnings = assess_image_quality(w_img, h_img, blur_global, gray_mean)
        if len(regions) == 0:
            warnings.append("no_faces")
        photo.quality_warnings = warnings

        # Clear old detections if re-processing
        db.query(DetectedFace).filter(DetectedFace.photograph_id == photo_id).delete()
        db.flush()

        saved_faces = 0
        for region in regions:
            if not region.embedding or len(region.embedding) == 0:
                continue
            face = DetectedFace(
                photograph_id=photo_id,
                event_id=photo.event_id,
                bbox_x=region.x,
                bbox_y=region.y,
                bbox_w=region.w,
                bbox_h=region.h,
                confidence=region.confidence,
                blur_score=region.blur_score,
                quality_score=region.quality_score,
            )
            db.add(face)
            db.flush()

            emb = FacialEmbedding(
                detected_face_id=face.id,
                event_id=photo.event_id,
                model_name=pipeline.model_name,
                model_version=pipeline.model_version,
                embedding_dim=len(region.embedding),
                embedding_json=region.embedding,
                is_l2_normalized=True,
            )
            db.add(emb)
            saved_faces += 1

        photo.face_count = saved_faces
        photo.processing_status = "completed" if saved_faces > 0 else "no_faces"
        photo.processing_time_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        photo.updated_at = utcnow()
        db.commit()

        return {
            "status": photo.processing_status,
            "face_count": photo.face_count,
            "processing_time_ms": photo.processing_time_ms,
            "model_name": pipeline.model_name,
        }
    except MemoryError:
        logger.error("Out of memory while processing photo %s", photo_id)
        gc.collect()
        error_msg = "Image too large for container memory limit (512 MB). Upload a smaller resolution photo."
        _mark_photo_failed(db, photo_id, error_msg, t0)
        return {"status": "failed", "face_count": 0, "error": error_msg}
    except Exception as exc:
        logger.exception("Face processing failed for photo %s", photo_id)
        _mark_photo_failed(db, photo_id, str(exc), t0)
        return {"status": "failed", "face_count": 0, "error": str(exc)}


async def process_event_photos_job(job_id: str, event_id: str, photo_ids: list[str] | None = None, user_id: str | None = None):
    """Background async task processing a batch of photographs with owner-isolated WebSocket updates."""
    db = SessionLocal()
    try:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if not job:
            return

        event = db.query(Event).filter(Event.id == event_id).first()
        owner_id = event.created_by if event else user_id

        query = db.query(Photograph).filter(Photograph.event_id == event_id)
        if photo_ids:
            query = query.filter(Photograph.id.in_(photo_ids))
        else:
            query = query.filter(Photograph.processing_status.in_(["pending", "failed"]))

        photos = query.all()
        job.total_items = len(photos)
        job.status = "running"
        job.message = f"Processing {len(photos)} photographs..."
        db.commit()

        await ws_manager.broadcast_event(event_id, {
            "type": "processing_progress",
            "job_id": job.id,
            "event_id": event_id,
            "status": "running",
            "total": job.total_items,
            "processed": 0,
            "failed": 0,
            "message": job.message,
        }, owner_id=owner_id)

        total_faces = 0
        batch_size = 5
        async with _processing_semaphore:
            for start in range(0, len(photos), batch_size):
                batch = photos[start:start + batch_size]
                for offset, photo in enumerate(batch):
                    idx = start + offset + 1
                    result = await asyncio.to_thread(process_single_photograph, db, photo)
                    job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
                    if not job:
                        return
                    job.processed_items = idx
                    if result["status"] == "failed":
                        job.failed_items += 1
                    total_faces += result.get("face_count", 0)
                    job.updated_at = utcnow()
                    db.commit()

                    await ws_manager.broadcast_event(event_id, {
                        "type": "processing_progress",
                        "job_id": job.id,
                        "event_id": event_id,
                        "photo_id": photo.id,
                        "status": "running",
                        "total": job.total_items,
                        "processed": job.processed_items,
                        "failed": job.failed_items,
                        "faces_found": total_faces,
                        "last_photo_status": result["status"],
                    }, owner_id=owner_id)
                gc.collect()

        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "failed" if (job.total_items > 0 and job.failed_items == job.total_items) else "completed"
            job.message = f"Processed {job.processed_items} photos. Detected {total_faces} faces ({job.failed_items} failed)."
            job.updated_at = utcnow()

            if owner_id:
                db.add(Notification(
                    profile_id=owner_id,
                    event_id=event_id,
                    title="Face Processing Complete" if job.status == "completed" else "Face Processing Failed",
                    message=job.message,
                    level="success" if job.failed_items == 0 else "warning",
                ))
            db.commit()

            await ws_manager.broadcast_event(event_id, {
                "type": "processing_complete",
                "job_id": job.id,
                "event_id": event_id,
                "status": job.status,
                "total": job.total_items,
                "processed": job.processed_items,
                "failed": job.failed_items,
                "faces_found": total_faces,
                "message": job.message,
            }, owner_id=owner_id)
    except MemoryError:
        logger.error("Out of memory during processing job %s", job_id)
        gc.collect()
        db.rollback()
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.message = "Processing stopped due to container memory limit (512 MB). Retry with smaller image resolutions."
            job.updated_at = utcnow()
            db.commit()
    except Exception as exc:
        logger.exception("Processing job %s crashed", job_id)
        db.rollback()
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.message = str(exc)[:1000]
            job.updated_at = utcnow()
            db.commit()
    finally:
        db.close()
