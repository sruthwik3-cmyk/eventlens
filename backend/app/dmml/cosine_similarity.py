"""
Cosine Similarity module for EventLens DMML pipeline.

Formula:
    Cosine Similarity(A, B) = (A · B) / (||A|| * ||B||)
    Cosine Distance(A, B)   = 1 - Cosine Similarity(A, B)

Note: Cosine similarity measures angular closeness between facial embeddings.
It should NOT be interpreted as a guaranteed recognition probability without
calibration on a labeled, consent-based validation dataset.
"""
from __future__ import annotations
import numpy as np


def l2_normalize(vector: np.ndarray) -> np.ndarray:
    """Return L2-normalized float32 vector."""
    vec = np.asarray(vector, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return np.zeros_like(vec, dtype=np.float32)
    return vec / norm


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """Compute exact cosine similarity between two 1D embedding vectors."""
    va = np.asarray(a, dtype=np.float32).reshape(-1)
    vb = np.asarray(b, dtype=np.float32).reshape(-1)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom <= 1e-12:
        return 0.0
    score = float(np.dot(va, vb) / denom)
    return float(np.clip(score, -1.0, 1.0))


def cosine_distance(a: np.ndarray, b: np.ndarray) -> float:
    """Compute cosine distance = 1 - cosine_similarity."""
    return float(1.0 - cosine_similarity(a, b))


def batch_cosine_similarity(query: np.ndarray, matrix: np.ndarray) -> np.ndarray:
    """Compute cosine similarities between query vector (D,) and candidate matrix (N, D)."""
    if matrix.size == 0:
        return np.array([], dtype=np.float32)
    q = l2_normalize(query)
    mat = np.asarray(matrix, dtype=np.float32)
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms = np.where(norms <= 1e-12, 1.0, norms)
    mat_norm = mat / norms
    sims = mat_norm @ q
    return np.clip(sims, -1.0, 1.0)


def compute_similarity_histogram(similarities: list[float], bins: int = 10) -> list[dict]:
    """Build histogram bins in [0, 1] for analytics dashboards."""
    if not similarities:
        return []
    arr = np.clip(np.asarray(similarities, dtype=np.float32), 0.0, 1.0)
    counts, edges = np.histogram(arr, bins=bins, range=(0.0, 1.0))
    return [
        {
            "range": f"{edges[i]:.1f}-{edges[i + 1]:.1f}",
            "min": round(float(edges[i]), 2),
            "max": round(float(edges[i + 1]), 2),
            "count": int(counts[i]),
        }
        for i in range(len(counts))
    ]
