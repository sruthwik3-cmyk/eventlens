import io
import zipfile
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_optional_user, get_current_user, verify_password
from app.database.session import get_db
from app.models.entities import (
    Event,
    Photograph,
    DetectedFace,
    FacialEmbedding,
    FaceSearch,
    FaceSearchResult,
    Profile,
    Notification,
)
from app.schemas.schemas import FaceSearchResponse, SearchResultItem
from app.dmml.face_detection import decode_image_bytes
from app.dmml.feature_extraction import get_face_pipeline
from app.dmml.knn_search import CandidateFace, knn_search_embeddings
from app.services.storage_service import validate_image_bytes
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Face Search"])
settings = get_settings()


def _serialize_search(search: FaceSearch, db: Session) -> FaceSearchResponse:
    event = db.query(Event).filter(Event.id == search.event_id).first()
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
            image_url=f"/api/photos/{p.id}/file",
            thumbnail_url=f"/api/photos/{p.id}/file?thumb=true",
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
        created_at=search.created_at,
        results=items,
    )


@router.post("/face-search", response_model=FaceSearchResponse)
async def perform_face_search(
    event_id: str = Form(...),
    selfie: UploadFile = File(...),
    consent_given: bool = Form(default=False),
    knn_k: int = Form(default=20),
    threshold: float = Form(default=0.55),
    passcode: str | None = Form(default=None),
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

    if event.access_type == "private" and event.access_passcode_hash:
        if (not user or user.role != "admin") and (
            not passcode or not verify_password(passcode, event.access_passcode_hash)
        ):
            raise HTTPException(status_code=403, detail="Valid event passcode is required to search this private event.")

    knn_k = max(1, min(100, int(knn_k)))
    threshold = max(0.1, min(0.99, float(threshold)))

    # Read selfie strictly in memory — never persisted to disk!
    raw_bytes = await selfie.read()
    validate_image_bytes(raw_bytes, selfie.filename or "selfie.jpg")

    img_bgr = decode_image_bytes(raw_bytes)
    if img_bgr is None:
        raise HTTPException(status_code=400, detail="Could not decode selfie image.")

    pipeline = get_face_pipeline()
    faces, _ = pipeline.detect_and_extract(img_bgr)

    # Immediately release raw bytes reference
    del raw_bytes
    del img_bgr

    if len(faces) == 0:
        raise HTTPException(
            status_code=422,
            detail="No face detected in your selfie. Please upload a clear, well-lit front-facing photo.",
        )
    if len(faces) > 1:
        raise HTTPException(
            status_code=422,
            detail=f"Detected {len(faces)} faces in your selfie. Please upload an individual selfie showing only your face.",
        )

    query_embedding = faces[0].embedding
    if not query_embedding:
        raise HTTPException(status_code=422, detail="Could not extract facial features from the uploaded selfie.")

    # Retrieve only embeddings belonging to the selected event & matching model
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
        res = FaceSearchResult(
            search_id=search.id,
            photograph_id=m.photograph_id,
            detected_face_id=m.detected_face_id,
            cosine_similarity=m.cosine_similarity,
            cosine_distance=m.cosine_distance,
            rank=m.rank,
        )
        db.add(res)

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
    })

    return _serialize_search(search, db)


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

    rows = (
        db.query(FaceSearchResult, Photograph)
        .join(Photograph, FaceSearchResult.photograph_id == Photograph.id)
        .filter(FaceSearchResult.search_id == search.id)
        .order_by(FaceSearchResult.rank.asc())
        .all()
    )
    if not rows:
        raise HTTPException(status_code=404, detail="No matching photographs available to download.")

    event = db.query(Event).filter(Event.id == search.event_id).first()
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        used_names: set[str] = set()
        for r, p in rows:
            fpath = Path(p.storage_path)
            if not fpath.exists():
                continue
            name = f"{r.rank:02d}_{p.original_filename}"
            if name in used_names:
                name = f"{r.rank:02d}_{p.id[:6]}_{p.original_filename}"
            used_names.add(name)
            zf.write(fpath, arcname=name)

    zip_buf.seek(0)
    filename = f"EventLens_{event.event_code if event else 'photos'}_matches.zip"
    return StreamingResponse(
        zip_buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
