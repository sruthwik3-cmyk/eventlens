from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
import numpy as np

from app.core.security import require_admin
from app.database.session import get_db
from app.models.entities import (
    Event,
    DetectedFace,
    FacialEmbedding,
    Photograph,
    FaceSearch,
    FaceSearchResult,
    MatchFeedback,
    ModelEvaluation,
    Profile,
)
from app.schemas.schemas import EvaluationRunRequest
from app.dmml.feature_extraction import get_face_pipeline
from app.dmml.cosine_similarity import compute_similarity_histogram
from app.dmml.kmeans_clustering import run_kmeans_analysis
from app.dmml.knn_search import CandidateFace, benchmark_search_methods
from app.dmml.evaluation import evaluate_labeled_embeddings

router = APIRouter(prefix="/dmml", tags=["DMML Analytics & Evaluation"])


@router.get("/model-info")
def get_model_info():
    return get_face_pipeline().get_model_info()


@router.get("/analytics")
def get_dmml_analytics(
    event_id: str | None = Query(default=None),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    if event_id:
        if event_id not in my_event_ids:
            raise HTTPException(status_code=404, detail="Event not found.")
        target_ids = [event_id]
    else:
        target_ids = my_event_ids

    if not target_ids:
        return {
            "model_info": get_face_pipeline().get_model_info(),
            "total_embeddings": 0,
            "total_detected_faces": 0,
            "total_photographs": 0,
            "processed_photographs": 0,
            "failed_photographs": 0,
            "no_face_photographs": 0,
            "near_duplicate_count": 0,
            "mismatch_reports_count": 0,
            "processing_success_rate": 0.0,
            "avg_processing_time_ms": 0.0,
            "total_searches": 0,
            "avg_knn_latency_ms": 0.0,
            "avg_similarity_score": None,
            "num_clusters": 0,
            "labeled_faces_count": 0,
            "similarity_distribution": [],
            "cluster_distribution": [],
        }

    emb_q = db.query(FacialEmbedding).filter(FacialEmbedding.event_id.in_(target_ids))
    face_q = db.query(DetectedFace).filter(DetectedFace.event_id.in_(target_ids))
    photo_q = db.query(Photograph).filter(Photograph.event_id.in_(target_ids))
    search_q = db.query(FaceSearch).filter(FaceSearch.event_id.in_(target_ids))
    res_q = db.query(FaceSearchResult).join(FaceSearch, FaceSearchResult.search_id == FaceSearch.id).filter(
        FaceSearch.event_id.in_(target_ids)
    )

    total_embeddings = emb_q.count()
    total_faces = face_q.count()
    total_photos = photo_q.count()
    processed_photos = photo_q.filter(Photograph.processing_status.in_(["completed", "no_faces"])).count()
    failed_photos = photo_q.filter(Photograph.processing_status == "failed").count()
    no_face_photos = photo_q.filter(Photograph.processing_status == "no_faces").count()

    proc_times = [
        p.processing_time_ms for p in photo_q.filter(Photograph.processing_time_ms.is_not(None)).all()
    ]
    avg_proc_ms = round(float(np.mean(proc_times)), 2) if proc_times else 0.0

    searches = search_q.all()
    latencies = [s.latency_ms for s in searches if s.latency_ms is not None]
    avg_knn_ms = round(float(np.mean(latencies)), 3) if latencies else 0.0

    sims = [r.cosine_similarity for r in res_q.all()]
    sim_histogram = compute_similarity_histogram(sims, bins=10)

    # Cluster distribution from stored cluster_ids
    clustered_faces = face_q.filter(DetectedFace.cluster_id.is_not(None)).all()
    cluster_counts: dict[int, int] = {}
    for f in clustered_faces:
        cluster_counts[f.cluster_id] = cluster_counts.get(f.cluster_id, 0) + 1
    cluster_dist = [
        {"cluster_id": cid, "label": f"Cluster {cid + 1}", "count": cnt}
        for cid, cnt in sorted(cluster_counts.items())
    ]

    labeled_count = face_q.filter(DetectedFace.label.is_not(None), DetectedFace.label != "").count()
    mismatch_reports = db.query(MatchFeedback).filter(MatchFeedback.event_id.in_(target_ids)).count()
    near_dup_count = photo_q.filter(Photograph.is_near_duplicate.is_(True)).count()

    return {
        "model_info": get_face_pipeline().get_model_info(),
        "total_embeddings": total_embeddings,
        "total_detected_faces": total_faces,
        "total_photographs": total_photos,
        "processed_photographs": processed_photos,
        "failed_photographs": failed_photos,
        "no_face_photographs": no_face_photos,
        "near_duplicate_count": near_dup_count,
        "mismatch_reports_count": mismatch_reports,
        "processing_success_rate": round((processed_photos / total_photos) * 100.0, 1) if total_photos > 0 else 0.0,
        "avg_processing_time_ms": avg_proc_ms,
        "total_searches": len(searches),
        "avg_knn_latency_ms": avg_knn_ms,
        "avg_similarity_score": round(float(np.mean(sims)), 4) if sims else None,
        "num_clusters": len(cluster_counts),
        "labeled_faces_count": labeled_count,
        "similarity_distribution": sim_histogram,
        "cluster_distribution": cluster_dist,
    }


def _resolve_owned_event_ids(user: Profile, event_id: str | None, db: Session) -> list[str]:
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    if event_id:
        if event_id not in my_event_ids:
            raise HTTPException(status_code=404, detail="Event not found.")
        return [event_id]
    return my_event_ids


@router.get("/clusters")
def get_kmeans_clusters(
    event_id: str | None = Query(default=None),
    n_clusters: int | None = Query(default=None, ge=2, le=20),
    persist: bool = Query(default=True),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target_ids = _resolve_owned_event_ids(user, event_id, db)
    if not target_ids:
        return {
            "status": "empty",
            "message": "No events or facial embeddings available for clustering.",
            "n_samples": 0,
            "n_clusters": 0,
            "silhouette_score": None,
            "inertia": None,
            "cluster_distribution": [],
            "points": [],
            "elbow": [],
        }

    rows = (
        db.query(FacialEmbedding, DetectedFace)
        .join(DetectedFace, FacialEmbedding.detected_face_id == DetectedFace.id)
        .filter(FacialEmbedding.event_id.in_(target_ids))
        .all()
    )

    face_ids = [f.id for _, f in rows]
    photo_ids = [f.photograph_id for _, f in rows]
    embeddings = [e.embedding_json for e, _ in rows]

    result = run_kmeans_analysis(
        face_ids=face_ids,
        photograph_ids=photo_ids,
        embeddings=embeddings,
        n_clusters=n_clusters,
    )

    if persist and result.get("assignments"):
        for fid, cid in result["assignments"].items():
            db.query(DetectedFace).filter(
                DetectedFace.id == fid,
                DetectedFace.event_id.in_(target_ids),
            ).update({"cluster_id": cid}, synchronize_session=False)
        db.commit()

    # Don't bloat response with raw assignment map
    result.pop("assignments", None)
    return result


@router.patch("/faces/{face_id}/label")
def label_face(
    face_id: str,
    label: str = Query(..., min_length=1, max_length=100),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    face = db.query(DetectedFace).filter(DetectedFace.id == face_id).first()
    if not face:
        raise HTTPException(status_code=404, detail="Detected face not found.")
    owner_ev = db.query(Event).filter(Event.id == face.event_id, Event.created_by == user.id).first()
    if not owner_ev:
        raise HTTPException(status_code=403, detail="You do not have permission to label this face.")
    face.label = label.strip()
    db.commit()
    return {"face_id": face.id, "label": face.label}


@router.post("/benchmark")
def benchmark_brute_force_vs_knn(
    event_id: str | None = Query(default=None),
    k: int = Query(default=20, ge=1, le=100),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Compare real Brute-force cosine dot-product vs. scikit-learn KNN on stored embeddings."""
    target_ids = _resolve_owned_event_ids(user, event_id, db)
    if not target_ids:
        return {
            "status": "insufficient_data",
            "message": "At least 2 stored facial embeddings are required to run the Brute-force vs. KNN benchmark.",
            "candidate_count": 0,
        }

    rows = (
        db.query(FacialEmbedding, DetectedFace)
        .join(DetectedFace, FacialEmbedding.detected_face_id == DetectedFace.id)
        .filter(FacialEmbedding.event_id.in_(target_ids))
        .all()
    )

    if len(rows) < 2:
        return {
            "status": "insufficient_data",
            "message": "At least 2 stored facial embeddings are required to run the Brute-force vs. KNN benchmark.",
            "candidate_count": len(rows),
        }

    candidates = [
        CandidateFace(detected_face_id=f.id, photograph_id=f.photograph_id, embedding=e.embedding_json)
        for e, f in rows
    ]
    query_emb = candidates[0].embedding
    result = benchmark_search_methods(query_emb, candidates, k=min(k, len(candidates)), threshold=0.0)
    return {"status": "completed", **result}


@router.get("/evaluation")
def list_evaluations(
    event_id: str | None = Query(default=None),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    q = db.query(ModelEvaluation).filter(
        (ModelEvaluation.created_by == user.id)
        | (ModelEvaluation.event_id.in_(my_event_ids) if my_event_ids else False)
    )
    if event_id:
        if event_id not in my_event_ids:
            raise HTTPException(status_code=404, detail="Event not found.")
        q = q.filter(ModelEvaluation.event_id == event_id)
    evals = q.order_by(ModelEvaluation.created_at.desc()).limit(20).all()
    return [
        {
            "id": e.id,
            "event_id": e.event_id,
            "model_name": e.model_name,
            "model_version": e.model_version,
            "dataset_name": e.dataset_name,
            "sample_count": e.sample_count,
            "threshold": e.threshold,
            "precision_score": e.precision_score,
            "recall_score": e.recall_score,
            "f1_score": e.f1_score,
            "fmr": e.fmr,
            "fnmr": e.fnmr,
            "avg_latency_ms": e.avg_latency_ms,
            "confusion_matrix": e.confusion_matrix_json,
            "threshold_curve": e.threshold_curve_json,
            "notes": e.notes,
            "created_at": e.created_at,
        }
        for e in evals
    ]


@router.post("/evaluation/run")
def run_evaluation(
    payload: EvaluationRunRequest,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target_ids = _resolve_owned_event_ids(user, payload.event_id, db)
    if not target_ids:
        return {
            "status": "insufficient_data",
            "message": "At least 3 labeled faces across 2 or more distinct identities are required for evaluation.",
            "sample_count": 0,
        }
    rows = (
        db.query(FacialEmbedding, DetectedFace)
        .join(DetectedFace, FacialEmbedding.detected_face_id == DetectedFace.id)
        .filter(
            FacialEmbedding.event_id.in_(target_ids),
            DetectedFace.label.is_not(None),
            DetectedFace.label != "",
        )
        .all()
    )

    embeddings = [e.embedding_json for e, _ in rows]
    labels = [f.label or "" for _, f in rows]

    metrics = evaluate_labeled_embeddings(embeddings, labels, threshold=payload.threshold)
    if metrics.get("status") != "completed":
        return metrics

    pipeline = get_face_pipeline()
    rec = ModelEvaluation(
        event_id=payload.event_id,
        model_name=pipeline.model_name,
        model_version=pipeline.model_version,
        dataset_name=payload.dataset_name,
        sample_count=metrics["sample_count"],
        threshold=metrics["threshold"],
        precision_score=metrics["precision_score"],
        recall_score=metrics["recall_score"],
        f1_score=metrics["f1_score"],
        fmr=metrics["fmr"],
        fnmr=metrics["fnmr"],
        avg_latency_ms=metrics["avg_latency_ms"],
        confusion_matrix_json=metrics["confusion_matrix"],
        threshold_curve_json=metrics["threshold_curve"],
        notes=payload.notes,
        created_by=user.id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)

    return {
        "id": rec.id,
        "model_name": rec.model_name,
        "model_version": rec.model_version,
        "dataset_name": rec.dataset_name,
        **metrics,
        "created_at": rec.created_at,
    }
