"""
K-Nearest Neighbors (KNN) facial embedding search using scikit-learn.
"""
from __future__ import annotations
import time
import tracemalloc
from dataclasses import dataclass
from typing import List
import numpy as np
from sklearn.neighbors import NearestNeighbors

from app.dmml.cosine_similarity import l2_normalize, batch_cosine_similarity


@dataclass
class CandidateFace:
    detected_face_id: str
    photograph_id: str
    embedding: list[float]


@dataclass
class KNNMatch:
    detected_face_id: str
    photograph_id: str
    cosine_similarity: float
    cosine_distance: float
    rank: int


def knn_search_embeddings(
    query_embedding: list[float] | np.ndarray,
    candidates: List[CandidateFace],
    k: int = 20,
    threshold: float = 0.38,
    deduplicate_by_photo: bool = True,
) -> tuple[List[KNNMatch], float]:
    """
    Perform KNN search using cosine metric on L2-normalized embeddings.

    Returns:
        (matches, latency_ms)
    """
    t0 = time.perf_counter()
    if not candidates:
        return [], round((time.perf_counter() - t0) * 1000.0, 3)

    query_vec = l2_normalize(np.asarray(query_embedding, dtype=np.float32)).reshape(1, -1)
    dim = query_vec.shape[1]

    # Filter compatible dimensionality only (never mix embeddings from different models)
    valid_candidates = [c for c in candidates if len(c.embedding) == dim]
    if not valid_candidates:
        return [], round((time.perf_counter() - t0) * 1000.0, 3)

    matrix = np.vstack([
        l2_normalize(np.asarray(c.embedding, dtype=np.float32))
        for c in valid_candidates
    ])

    effective_k = max(1, min(k, len(valid_candidates)))
    nn = NearestNeighbors(n_neighbors=effective_k, metric="cosine", algorithm="brute")
    nn.fit(matrix)

    distances, indices = nn.kneighbors(query_vec, n_neighbors=effective_k)

    raw_matches: List[tuple[float, float, CandidateFace]] = []
    for dist, idx in zip(distances[0], indices[0]):
        cos_dist = float(np.clip(dist, 0.0, 2.0))
        cos_sim = float(np.clip(1.0 - cos_dist, -1.0, 1.0))
        if cos_sim >= threshold:
            raw_matches.append((cos_sim, cos_dist, valid_candidates[int(idx)]))

    raw_matches.sort(key=lambda item: item[0], reverse=True)

    results: List[KNNMatch] = []
    seen_photos: set[str] = set()
    rank = 1
    for sim, dist, cand in raw_matches:
        if deduplicate_by_photo and cand.photograph_id in seen_photos:
            continue
        seen_photos.add(cand.photograph_id)
        results.append(
            KNNMatch(
                detected_face_id=cand.detected_face_id,
                photograph_id=cand.photograph_id,
                cosine_similarity=round(sim, 6),
                cosine_distance=round(dist, 6),
                rank=rank,
            )
        )
        rank += 1

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return results, latency_ms


def brute_force_search_embeddings(
    query_embedding: list[float] | np.ndarray,
    candidates: List[CandidateFace],
    k: int = 20,
    threshold: float = 0.38,
    deduplicate_by_photo: bool = True,
) -> tuple[List[KNNMatch], float]:
    """
    Baseline brute-force cosine similarity search using vectorized NumPy dot product.
    Used for fair benchmarking against scikit-learn KNN.
    """
    t0 = time.perf_counter()
    if not candidates:
        return [], round((time.perf_counter() - t0) * 1000.0, 3)

    query_vec = np.asarray(query_embedding, dtype=np.float32).reshape(-1)
    dim = query_vec.shape[0]
    valid = [c for c in candidates if len(c.embedding) == dim]
    if not valid:
        return [], round((time.perf_counter() - t0) * 1000.0, 3)

    matrix = np.vstack([np.asarray(c.embedding, dtype=np.float32) for c in valid])
    sims = batch_cosine_similarity(query_vec, matrix)

    order = np.argsort(sims)[::-1][: max(1, min(k, len(valid)))]
    results: List[KNNMatch] = []
    seen_photos: set[str] = set()
    rank = 1
    for idx in order:
        sim = float(sims[int(idx)])
        if sim < threshold:
            break
        cand = valid[int(idx)]
        if deduplicate_by_photo and cand.photograph_id in seen_photos:
            continue
        seen_photos.add(cand.photograph_id)
        results.append(
            KNNMatch(
                detected_face_id=cand.detected_face_id,
                photograph_id=cand.photograph_id,
                cosine_similarity=round(sim, 6),
                cosine_distance=round(float(1.0 - sim), 6),
                rank=rank,
            )
        )
        rank += 1

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return results, latency_ms


def benchmark_search_methods(
    query_embedding: list[float] | np.ndarray,
    candidates: List[CandidateFace],
    k: int = 20,
    threshold: float = 0.0,
) -> dict:
    """Measure real latency, top-K agreement, and peak memory of Brute-force vs KNN."""
    tracemalloc.start()
    bf_matches, bf_ms = brute_force_search_embeddings(query_embedding, candidates, k=k, threshold=threshold, deduplicate_by_photo=False)
    _, bf_peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    tracemalloc.start()
    knn_matches, knn_ms = knn_search_embeddings(query_embedding, candidates, k=k, threshold=threshold, deduplicate_by_photo=False)
    _, knn_peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    bf_ids = [m.detected_face_id for m in bf_matches]
    knn_ids = [m.detected_face_id for m in knn_matches]
    overlap = len(set(bf_ids) & set(knn_ids))
    agreement = round((overlap / max(1, len(set(bf_ids) | set(knn_ids)))) * 100.0, 2) if (bf_ids or knn_ids) else 100.0

    return {
        "candidate_count": len(candidates),
        "k": k,
        "brute_force": {
            "latency_ms": bf_ms,
            "returned_count": len(bf_matches),
            "peak_memory_kb": round(bf_peak / 1024.0, 2),
        },
        "knn": {
            "latency_ms": knn_ms,
            "returned_count": len(knn_matches),
            "peak_memory_kb": round(knn_peak / 1024.0, 2),
        },
        "top_k_agreement_pct": agreement,
    }
