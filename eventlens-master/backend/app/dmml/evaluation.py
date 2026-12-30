"""
Model evaluation module for EventLens DMML pipeline.

Computes genuine classification & biometric verification metrics on labeled pairs:
- Precision, Recall, F1-score
- Confusion Matrix (TP, FP, TN, FN)
- False Match Rate (FMR) = FP / (FP + TN)
- False Non-Match Rate (FNMR) = FN / (FN + TP)
- Threshold sweep curve
- Average comparison latency

Never fabricates or hardcodes accuracy values.
"""
from __future__ import annotations
import time
from typing import Any
import numpy as np
from sklearn.metrics import precision_score, recall_score, f1_score, confusion_matrix

from app.dmml.cosine_similarity import cosine_similarity


def evaluate_labeled_embeddings(
    embeddings: list[list[float]],
    labels: list[str],
    threshold: float = 0.55,
) -> dict[str, Any]:
    """
    Evaluate pairwise facial verification using real labeled embeddings.

    Requires at least 2 distinct identity labels and at least 1 positive pair.
    """
    # Filter only labeled samples with matching dimensionality
    if len(embeddings) < 2 or len(embeddings) != len(labels):
        return {
            "status": "insufficient_data",
            "message": "At least 2 labeled face embeddings are required for evaluation.",
            "sample_count": len(embeddings),
        }

    dims = [len(e) for e in embeddings]
    target_dim = max(set(dims), key=dims.count)
    pairs_vec = []
    pairs_lbl = []
    for emb, lbl in zip(embeddings, labels):
        if len(emb) == target_dim and lbl:
            pairs_vec.append(np.asarray(emb, dtype=np.float32))
            pairs_lbl.append(str(lbl).strip().lower())

    n = len(pairs_vec)
    unique_labels = set(pairs_lbl)
    if n < 3 or len(unique_labels) < 2:
        return {
            "status": "insufficient_data",
            "message": "Evaluation requires at least 3 labeled faces across 2 or more distinct identities.",
            "sample_count": n,
            "unique_identities": len(unique_labels),
        }

    y_true = []
    y_scores = []
    t0 = time.perf_counter()
    for i in range(n):
        for j in range(i + 1, n):
            y_true.append(1 if pairs_lbl[i] == pairs_lbl[j] else 0)
            y_scores.append(cosine_similarity(pairs_vec[i], pairs_vec[j]))
    total_ms = (time.perf_counter() - t0) * 1000.0
    avg_latency_ms = round(total_ms / max(1, len(y_scores)), 5)

    y_true_arr = np.asarray(y_true, dtype=np.int32)
    y_score_arr = np.asarray(y_scores, dtype=np.float32)
    y_pred_arr = (y_score_arr >= threshold).astype(np.int32)

    tn, fp, fn, tp = confusion_matrix(y_true_arr, y_pred_arr, labels=[0, 1]).ravel()
    precision = float(precision_score(y_true_arr, y_pred_arr, zero_division=0))
    recall = float(recall_score(y_true_arr, y_pred_arr, zero_division=0))
    f1 = float(f1_score(y_true_arr, y_pred_arr, zero_division=0))

    fmr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
    fnmr = float(fn / (fn + tp)) if (fn + tp) > 0 else 0.0

    # Threshold sweep from 0.20 to 0.90
    curve = []
    for th in np.linspace(0.20, 0.90, 15):
        pred = (y_score_arr >= th).astype(np.int32)
        ctn, cfp, cfn, ctp = confusion_matrix(y_true_arr, pred, labels=[0, 1]).ravel()
        curve.append({
            "threshold": round(float(th), 2),
            "precision": round(float(precision_score(y_true_arr, pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_true_arr, pred, zero_division=0)), 4),
            "f1": round(float(f1_score(y_true_arr, pred, zero_division=0)), 4),
            "fmr": round(float(cfp / (cfp + ctn)) if (cfp + ctn) > 0 else 0.0, 4),
            "fnmr": round(float(cfn / (cfn + ctp)) if (cfn + ctp) > 0 else 0.0, 4),
        })

    return {
        "status": "completed",
        "sample_count": n,
        "pair_count": int(len(y_true)),
        "unique_identities": len(unique_labels),
        "threshold": round(float(threshold), 3),
        "precision_score": round(precision, 4),
        "recall_score": round(recall, 4),
        "f1_score": round(f1, 4),
        "fmr": round(fmr, 4),
        "fnmr": round(fnmr, 4),
        "avg_latency_ms": avg_latency_ms,
        "confusion_matrix": {
            "tp": int(tp),
            "fp": int(fp),
            "tn": int(tn),
            "fn": int(fn),
        },
        "threshold_curve": curve,
    }
