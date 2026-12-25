import asyncio
import time
import logging
from sqlalchemy.orm import Session

from app.database.session import SessionLocal
from app.models.entities import Photograph, DetectedFace, FacialEmbedding, ProcessingJob, Notification, utcnow
from app.dmml.face_detection import load_image_bgr
from app.dmml.feature_extraction import get_face_pipeline
from app.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)


def process_single_photograph(db: Session, photo: Photograph) -> dict:
    """
    Run real face detection & feature extraction on one photograph.
    Replaces any prior detections for that photo cleanly.
    """
    t0 = time.perf_counter()
    photo.processing_status = "processing"
    photo.processing_error = None
    db.commit()

    try:
        img_bgr = load_image_bgr(photo.storage_path)
        if img_bgr is None:
            photo.processing_status = "failed"
            photo.processing_error = "Could not decode image file."
            photo.processing_time_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            db.commit()
            return {"status": "failed", "face_count": 0, "error": photo.processing_error}

        pipeline = get_face_pipeline()
        regions, blur_global = pipeline.detect_and_extract(img_bgr)
        photo.blur_score = blur_global

        # Clear old detections if re-processing
        db.query(DetectedFace).filter(DetectedFace.photograph_id == photo.id).delete()
        db.flush()

        for region in regions:
            if not region.embedding:
                continue
            face = DetectedFace(
                photograph_id=photo.id,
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

        photo.face_count = len(regions)
        photo.processing_status = "completed" if len(regions) > 0 else "no_faces"
        photo.processing_time_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        photo.updated_at = utcnow()
        db.commit()

        return {
            "status": photo.processing_status,
            "face_count": photo.face_count,
            "processing_time_ms": photo.processing_time_ms,
            "model_name": pipeline.model_name,
        }
    except Exception as exc:
        logger.exception("Face processing failed for photo %s", photo.id)
        db.rollback()
        photo.processing_status = "failed"
        photo.processing_error = str(exc)
        photo.processing_time_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        db.commit()
        return {"status": "failed", "face_count": 0, "error": str(exc)}


async def process_event_photos_job(job_id: str, event_id: str, photo_ids: list[str] | None = None, user_id: str | None = None):
    """Background async task processing a batch of photographs with live WebSocket updates."""
    db = SessionLocal()
    try:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if not job:
            return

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
        })

        total_faces = 0
        for idx, photo in enumerate(photos, start=1):
            result = await asyncio.to_thread(process_single_photograph, db, photo)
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
            })

        job.status = "completed"
        job.message = f"Processed {job.processed_items} photos. Detected {total_faces} faces ({job.failed_items} failed)."
        job.updated_at = utcnow()

        notif = Notification(
            profile_id=user_id,
            event_id=event_id,
            title="Face Processing Complete",
            message=job.message,
            level="success" if job.failed_items == 0 else "warning",
        )
        db.add(notif)
        db.commit()

        await ws_manager.broadcast_event(event_id, {
            "type": "processing_complete",
            "job_id": job.id,
            "event_id": event_id,
            "status": "completed",
            "total": job.total_items,
            "processed": job.processed_items,
            "failed": job.failed_items,
            "faces_found": total_faces,
            "message": job.message,
        })
    except Exception as exc:
        logger.exception("Processing job %s crashed", job_id)
        db.rollback()
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.message = str(exc)
            db.commit()
    finally:
        db.close()
