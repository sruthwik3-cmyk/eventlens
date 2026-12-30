import React from 'react';
import { BookOpen } from 'lucide-react';

const sections = [
  {
    title: '1. What is a Facial Embedding?',
    body: 'A facial embedding is a compact fixed-length numerical vector (128-D with OpenCV SFace, or 512-D with InsightFace ArcFace) extracted from an aligned face image. Two photographs of the same person map close together in vector space, while different people map further apart. Every embedding in EventLens is L2-normalized before storage and comparison.',
  },
  {
    title: '2. Deep Learning vs. DMML in EventLens',
    body: 'EventLens transparently separates feature extraction from data mining: pretrained neural networks (YuNet + SFace, or optional InsightFace ArcFace) perform face detection, landmark alignment, and deep feature extraction. The Data Mining & Machine Learning (DMML) core then executes K-Nearest Neighbors (KNN), Cosine Similarity, K-Means Clustering, PCA projection, and statistical Model Evaluation using Scikit-learn, NumPy, and Pandas.',
  },
  {
    title: '3. K-Nearest Neighbors (KNN)',
    body: 'When a student uploads a selfie, EventLens generates its normalized embedding and invokes sklearn.neighbors.NearestNeighbors with metric="cosine" and a configurable K. Only embeddings belonging to the scanned event and matching model name are queried. Matches are mapped back to their source photographs and deduplicated by keeping the highest-scoring face per photo.',
  },
  {
    title: '4. Cosine Similarity',
    body: 'Cosine Similarity measures the cosine of the angle between two embedding vectors A and B:  Cosine Similarity(A, B) = (A · B) / (||A|| × ||B||).  Cosine Distance is 1 − Cosine Similarity. EventLens applies a configurable similarity threshold and explicitly warns that raw similarity scores are angular distances—not guaranteed identity probabilities.',
  },
  {
    title: '5. K-Means Clustering',
    body: 'K-Means partitions unlabeled facial embeddings into K exploratory clusters by minimizing within-cluster variance (inertia). EventLens also calculates the cosine Silhouette Score, generates an Elbow curve (K = 1..8), and projects embeddings to 2D with PCA for interactive scatter plots. Clusters are strictly exploratory and never assumed to equal a single individual.',
  },
  {
    title: '6. Model Evaluation & Metrics',
    body: 'Using consent-based labeled validation faces, EventLens evaluates pairwise verification across thresholds and computes Precision, Recall, F1-score, Confusion Matrix (TP, FP, TN, FN), False Match Rate (FMR = FP / (FP + TN)), False Non-Match Rate (FNMR = FN / (FN + TP)), and average comparison latency.',
  },
  {
    title: '7. Known Limitations',
    body: 'Accuracy depends on lighting, occlusion, camera angle, motion blur, and face resolution. Extreme side profiles or very small crowd faces may not be detected. Always calibrate the cosine threshold using labeled validation data from your specific event camera conditions.',
  },
];

export function DMMLDocsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-brand-500/10 text-brand-500 flex items-center justify-center">
          <BookOpen className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">DMML Academic Documentation</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Reference guide for faculty demonstrations, reviews, and viva examinations.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {sections.map((s) => (
          <div key={s.title} className="card-surface p-6 space-y-2">
            <h2 className="font-semibold text-base text-slate-900 dark:text-white">{s.title}</h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
