"""Quick DMML smoke test - run with: python test_dmml.py"""
import os
os.environ["OPENCV_LOG_LEVEL"] = "ERROR"

from app.dmml.knn_search import knn_search_embeddings, brute_force_search_embeddings, CandidateFace, benchmark_search_methods
from app.dmml.cosine_similarity import cosine_similarity, l2_normalize
from app.dmml.kmeans_clustering import run_kmeans_analysis
from app.dmml.evaluation import evaluate_labeled_embeddings
import numpy as np

rng = np.random.default_rng(42)

# Build test embeddings (128-D L2-normalized)
query = rng.standard_normal(128).astype(np.float32)
query = l2_normalize(query)

candidates = []
for i in range(30):
    emb = rng.standard_normal(128).astype(np.float32)
    emb = l2_normalize(emb)
    candidates.append(CandidateFace(
        detected_face_id="face-" + str(i),
        photograph_id="photo-" + str(i // 3),
        embedding=emb.tolist()
    ))

# KNN test (with deduplication by photo: 30 faces / 3 per photo = 10 unique photos)
knn_matches, knn_ms = knn_search_embeddings(query.tolist(), candidates, k=5, threshold=0.0)
print("KNN: {} matches in {:.3f}ms (dedup by photo active)".format(len(knn_matches), knn_ms))
assert len(knn_matches) >= 1, "KNN should return at least 1 match"

# Brute-force test
bf_matches, bf_ms = brute_force_search_embeddings(query.tolist(), candidates, k=5, threshold=0.0)
print("BF:  {} matches in {:.3f}ms".format(len(bf_matches), bf_ms))
assert len(bf_matches) >= 1, "BF should return at least 1 match"

# Benchmark
bench = benchmark_search_methods(query.tolist(), candidates, k=5)
print("Benchmark agreement: {}%".format(bench["top_k_agreement_pct"]))
assert bench["top_k_agreement_pct"] > 50, "BF and KNN should largely agree"

# K-Means clustering
face_ids = ["face-" + str(i) for i in range(30)]
photo_ids = ["photo-" + str(i // 3) for i in range(30)]
embeddings = [rng.standard_normal(128).tolist() for _ in range(30)]
result = run_kmeans_analysis(face_ids, photo_ids, embeddings, n_clusters=3)
print("K-Means: status={} clusters={} silhouette={}".format(
    result["status"], result["n_clusters"], result.get("silhouette_score")))
assert result["status"] == "completed"

# Evaluation with labeled embeddings
embs = []
labels = []
for person_id in range(5):  # 5 people
    for sample_id in range(4):  # 4 samples each
        base = rng.standard_normal(128).astype(np.float32)
        noise = rng.standard_normal(128).astype(np.float32) * 0.3
        emb = l2_normalize(base + noise)
        embs.append(emb.tolist())
        labels.append("person_" + str(person_id))

eval_result = evaluate_labeled_embeddings(embs, labels, threshold=0.5)
print("Evaluation: status={} F1={} Precision={} Recall={}".format(
    eval_result["status"],
    eval_result.get("f1_score"),
    eval_result.get("precision_score"),
    eval_result.get("recall_score"),
))
assert eval_result["status"] == "completed"
assert eval_result["confusion_matrix"] is not None

print("\nAll DMML tests PASSED")
