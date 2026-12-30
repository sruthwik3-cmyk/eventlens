# EventLens DMML Implementation Guide

This document describes how **Deep Learning feature extraction** and **Data Mining & Machine Learning (DMML)** work together inside EventLens.

## 1. Architecture Separation

| Stage | Responsibility | Implementation |
| --- | --- | --- |
| Face Detection & Alignment | Locate faces & 5 landmarks | OpenCV `FaceDetectorYN` (YuNet) |
| Feature Extraction | Compute L2-normalized embedding vector | OpenCV `FaceRecognizerSF` (SFace 128-D) or optional InsightFace ArcFace (512-D) |
| Similarity Metric | Measure angular closeness | `cosine_similarity.py`: `(A · B) / (||A|| × ||B||)` |
| Nearest-Neighbor Retrieval | Find top-K closest faces in event | `knn_search.py`: `sklearn.neighbors.NearestNeighbors(metric="cosine")` |
| Exploratory Clustering | Group similar embeddings & visualize | `kmeans_clustering.py`: `sklearn.cluster.KMeans`, Elbow Inertia, Cosine Silhouette, 2D PCA |
| Verification Evaluation | Measure real validation performance | `evaluation.py`: Precision, Recall, F1, Confusion Matrix, FMR, FNMR, latency |

## 2. Privacy & Biometric Safeguards

- Customer selfies are read strictly in memory (`await selfie.read()`), processed, and discarded immediately (`del raw_bytes`).
- Explicit consent (`consent_given=true`) is enforced server-side before every face search.
- Raw facial embeddings are never exposed by public endpoints.
- Event QR codes contain only an unguessable access token (`/e/{token}`), never images or biometric data.
