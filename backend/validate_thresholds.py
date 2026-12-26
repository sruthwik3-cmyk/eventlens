"""
EventLens Threshold Validation & Comparison Tool.

Evaluates OpenCV YuNet + SFace (or active pipeline) on a REAL, consent-based
labeled dataset and generates a threshold comparison table + PNG chart.

Usage (Mode A - folder dataset):
    python validate_thresholds.py --dataset ./validation_dataset
    # Folder structure:
    #   validation_dataset/
    #     person_a/ img1.jpg, img2.jpg, ...
    #     person_b/ img1.jpg, img2.jpg, ...

Usage (Mode B - labeled faces already stored in PostgreSQL):
    python validate_thresholds.py --from-db

Thresholds tested by default: 0.363, 0.38, 0.40, 0.42, 0.45
"""
from __future__ import annotations
import argparse
import sys
from pathlib import Path
import numpy as np
from sklearn.metrics import precision_score, recall_score, f1_score, confusion_matrix

from app.dmml.cosine_similarity import cosine_similarity
from app.dmml.face_detection import load_image_bgr
from app.dmml.feature_extraction import get_face_pipeline

THRESHOLDS = [0.363, 0.38, 0.40, 0.42, 0.45]
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def load_from_folder(dataset_dir: Path) -> tuple[list[list[float]], list[str], dict]:
    pipeline = get_face_pipeline()
    embeddings: list[list[float]] = []
    labels: list[str] = []
    stats = {"scanned": 0, "accepted": 0, "skipped_no_face": 0, "skipped_multi_face": 0}

    for person_dir in sorted(p for p in dataset_dir.iterdir() if p.is_dir()):
        for img_path in sorted(person_dir.iterdir()):
            if img_path.suffix.lower() not in IMAGE_EXTS:
                continue
            stats["scanned"] += 1
            img = load_image_bgr(str(img_path))
            if img is None:
                continue
            faces, _ = pipeline.detect_and_extract(img)
            if len(faces) == 0:
                stats["skipped_no_face"] += 1
                continue
            if len(faces) > 1:
                stats["skipped_multi_face"] += 1
                continue
            if faces[0].embedding:
                embeddings.append(faces[0].embedding)
                labels.append(person_dir.name)
                stats["accepted"] += 1
    return embeddings, labels, stats


def load_from_db() -> tuple[list[list[float]], list[str], dict]:
    from app.database.session import SessionLocal
    from app.models.entities import DetectedFace, FacialEmbedding

    db = SessionLocal()
    try:
        rows = (
            db.query(FacialEmbedding, DetectedFace)
            .join(DetectedFace, FacialEmbedding.detected_face_id == DetectedFace.id)
            .filter(DetectedFace.label.is_not(None), DetectedFace.label != "")
            .all()
        )
        embeddings = [e.embedding_json for e, _ in rows]
        labels = [f.label.strip().lower() for _, f in rows if f.label]
        return embeddings, labels, {"loaded_from_db": len(rows)}
    finally:
        db.close()


def evaluate_thresholds(embeddings: list[list[float]], labels: list[str], thresholds: list[float]) -> list[dict]:
    n = len(embeddings)
    y_true, y_scores = [], []
    for i in range(n):
        for j in range(i + 1, n):
            y_true.append(1 if labels[i] == labels[j] else 0)
            y_scores.append(cosine_similarity(np.asarray(embeddings[i]), np.asarray(embeddings[j])))

    yt = np.asarray(y_true, dtype=np.int32)
    ys = np.asarray(y_scores, dtype=np.float32)

    results = []
    for th in thresholds:
        yp = (ys >= th).astype(np.int32)
        tn, fp, fn, tp = confusion_matrix(yt, yp, labels=[0, 1]).ravel()
        prec = float(precision_score(yt, yp, zero_division=0))
        rec = float(recall_score(yt, yp, zero_division=0))
        f1 = float(f1_score(yt, yp, zero_division=0))
        fmr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
        fnmr = float(fn / (fn + tp)) if (fn + tp) > 0 else 0.0
        results.append({
            "threshold": th,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "fmr": round(fmr, 4),
            "fnmr": round(fnmr, 4),
            "tp": int(tp),
            "fp": int(fp),
            "tn": int(tn),
            "fn": int(fn),
        })
    return results


def save_chart(results: list[dict], out_path: Path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    xs = [str(r["threshold"]) for r in results]
    fig, ax = plt.subplots(figsize=(9, 5))
    ax.plot(xs, [r["precision"] for r in results], marker="o", label="Precision", linewidth=2)
    ax.plot(xs, [r["recall"] for r in results], marker="s", label="Recall", linewidth=2)
    ax.plot(xs, [r["f1"] for r in results], marker="^", label="F1-Score", linewidth=2)
    ax.plot(xs, [r["fmr"] for r in results], marker="x", linestyle="--", label="FMR (False Match Rate)")
    ax.plot(xs, [r["fnmr"] for r in results], marker="d", linestyle="--", label="FNMR (False Non-Match Rate)")
    ax.set_xlabel("Cosine Similarity Threshold")
    ax.set_ylabel("Score / Rate")
    ax.set_title("EventLens SFace Threshold Comparison (Real Labeled Dataset)")
    ax.set_ylim(-0.02, 1.05)
    ax.grid(True, alpha=0.3)
    ax.legend()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=str, default=None, help="Path to labeled folder dataset")
    parser.add_argument("--from-db", action="store_true", help="Use labeled faces stored in PostgreSQL")
    parser.add_argument("--chart", type=str, default="../docs/threshold_comparison.png", help="Chart output path")
    args = parser.parse_args()

    if args.from_db:
        embeddings, labels, stats = load_from_db()
    elif args.dataset:
        embeddings, labels, stats = load_from_folder(Path(args.dataset))
    else:
        print("Provide either --dataset <dir> or --from-db.")
        sys.exit(2)

    print("Dataset stats:", stats)
    if len(embeddings) < 3 or len(set(labels)) < 2:
        print(f"INSUFFICIENT_LABELED_DATA: need >=3 faces across >=2 identities (got {len(embeddings)} faces, {len(set(labels))} identities).")
        sys.exit(1)

    results = evaluate_thresholds(embeddings, labels, THRESHOLDS)
    print("\nThreshold | Precision | Recall | F1     | FMR    | FNMR   | TP/FP/TN/FN")
    print("-" * 78)
    for r in results:
        print(
            f"{r['threshold']:<9.3f} | {r['precision']:<9.4f} | {r['recall']:<6.4f} | "
            f"{r['f1']:<6.4f} | {r['fmr']:<6.4f} | {r['fnmr']:<6.4f} | "
            f"{r['tp']}/{r['fp']}/{r['tn']}/{r['fn']}"
        )

    out_chart = Path(args.chart)
    save_chart(results, out_chart)
    print(f"\nSaved threshold comparison chart to: {out_chart.resolve()}")


if __name__ == "__main__":
    main()
