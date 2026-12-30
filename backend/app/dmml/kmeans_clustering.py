"""
K-Means Clustering for exploratory DMML analysis of facial embeddings.

Note: K-Means is used strictly for exploratory analysis and clustering visualization.
Faces placed in the same cluster are NOT automatically assumed to be the same person.
"""
from __future__ import annotations
from typing import Any
import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score

from app.dmml.cosine_similarity import l2_normalize


def run_kmeans_analysis(
    face_ids: list[str],
    photograph_ids: list[str],
    embeddings: list[list[float]],
    n_clusters: int | None = None,
    random_state: int = 42,
) -> dict[str, Any]:
    """
    Cluster L2-normalized facial embeddings with K-Means and project to 2D via PCA.
    """
    n_samples = len(embeddings)
    if n_samples == 0:
        return {
            "status": "empty",
            "message": "No facial embeddings available for clustering.",
            "n_samples": 0,
            "n_clusters": 0,
            "silhouette_score": None,
            "inertia": None,
            "cluster_distribution": [],
            "points": [],
            "elbow": [],
            "assignments": {},
        }

    # Group by most common embedding dimension
    dims = [len(e) for e in embeddings]
    target_dim = max(set(dims), key=dims.count)
    valid_idx = [i for i, d in enumerate(dims) if d == target_dim]
    mat = np.vstack([l2_normalize(np.asarray(embeddings[i], dtype=np.float32)) for i in valid_idx])
    v_face_ids = [face_ids[i] for i in valid_idx]
    v_photo_ids = [photograph_ids[i] for i in valid_idx]
    n_valid = len(mat)

    if n_valid < 2:
        return {
            "status": "insufficient_data",
            "message": "At least 2 facial embeddings are required for K-Means clustering.",
            "n_samples": n_valid,
            "n_clusters": 1,
            "silhouette_score": None,
            "inertia": 0.0,
            "cluster_distribution": [{"cluster_id": 0, "count": n_valid, "percentage": 100.0}],
            "points": [
                {
                    "face_id": v_face_ids[0],
                    "photograph_id": v_photo_ids[0],
                    "cluster_id": 0,
                    "x": 0.0,
                    "y": 0.0,
                }
            ],
            "elbow": [],
            "assignments": {v_face_ids[0]: 0},
        }

    # Choose K heuristically if not provided
    if n_clusters is None:
        k = max(2, min(8, int(round(np.sqrt(n_valid)))))
    else:
        k = max(2, min(int(n_clusters), n_valid))

    km = KMeans(n_clusters=k, random_state=random_state, n_init=10)
    labels = km.fit_predict(mat)
    inertia = float(km.inertia_)

    sil_score = None
    unique_labels = len(set(labels.tolist()))
    if 2 <= unique_labels < n_valid:
        try:
            sil_score = round(float(silhouette_score(mat, labels, metric="cosine")), 4)
        except Exception:
            sil_score = None

    # 2D PCA projection for visualization
    if mat.shape[1] >= 2:
        pca = PCA(n_components=2, random_state=random_state)
        coords = pca.fit_transform(mat)
        explained_var = [round(float(v), 4) for v in pca.explained_variance_ratio_]
    else:
        coords = np.column_stack([mat[:, 0], np.zeros(n_valid)])
        explained_var = [1.0, 0.0]

    # Elbow curve (up to K=min(8, n_valid-1))
    elbow = []
    max_elbow_k = min(8, n_valid)
    for ek in range(1, max_elbow_k + 1):
        ekm = KMeans(n_clusters=ek, random_state=random_state, n_init=5)
        ekm.fit(mat)
        elbow.append({"k": ek, "inertia": round(float(ekm.inertia_), 4)})

    # Cluster distribution
    dist = []
    for cid in range(k):
        cnt = int(np.sum(labels == cid))
        dist.append({
            "cluster_id": cid,
            "label": f"Cluster {cid + 1}",
            "count": cnt,
            "percentage": round((cnt / n_valid) * 100.0, 2),
        })

    points = []
    assignments = {}
    for i in range(n_valid):
        cid = int(labels[i])
        assignments[v_face_ids[i]] = cid
        points.append({
            "face_id": v_face_ids[i],
            "photograph_id": v_photo_ids[i],
            "cluster_id": cid,
            "x": round(float(coords[i, 0]), 4),
            "y": round(float(coords[i, 1]), 4),
        })

    return {
        "status": "completed",
        "message": f"Clustered {n_valid} facial embeddings into {k} clusters.",
        "n_samples": n_valid,
        "n_clusters": k,
        "silhouette_score": sil_score,
        "inertia": round(inertia, 4),
        "pca_explained_variance": explained_var,
        "cluster_distribution": dist,
        "points": points,
        "elbow": elbow,
        "assignments": assignments,
    }
