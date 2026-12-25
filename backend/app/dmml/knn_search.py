"""
K-Nearest Neighbors (KNN) facial embedding search using scikit-learn.
"""
from __future__ import annotations
import time
from dataclasses import dataclass
from typing import List
import numpy as np
from sklearn.neighbors import NearestNeighbors

from app.dmml.cosine_similarity import l2_normalize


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
    threshold: float = 0.55,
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
