import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ScatterChart,
  Scatter,
  LineChart,
  Line,
  Cell,
} from 'recharts';
import { Play, Layers, Activity, FlaskConical, Gauge } from 'lucide-react';
import { api } from '../../services/api';
import { EventItem } from '../../types';
import { useToast } from '../../context/ToastContext';

const CLUSTER_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#8b5cf6', '#84cc16'];

export function DMMLAnalyticsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [eventId, setEventId] = useState('');
  const [analytics, setAnalytics] = useState<any>(null);
  const [clusters, setClusters] = useState<any>(null);
  const [evaluations, setEvaluations] = useState<any[]>([]);
  const [benchmark, setBenchmark] = useState<any>(null);
  const [kValue, setKValue] = useState<number>(3);
  const [evalThreshold, setEvalThreshold] = useState<number>(0.55);
  const [runningCluster, setRunningCluster] = useState(false);
  const [runningEval, setRunningEval] = useState(false);
  const [runningBench, setRunningBench] = useState(false);
  const { showToast } = useToast();

  const runBenchmark = async () => {
    setRunningBench(true);
    try {
      const q = eventId ? `?event_id=${eventId}&k=20` : '?k=20';
      const { data } = await api.post(`/dmml/benchmark${q}`);
      setBenchmark(data);
      if (data.status === 'completed') {
        showToast(`Benchmark complete — ${data.top_k_agreement_pct}% top-K agreement`, 'success');
      } else {
        showToast(data.message || 'Need at least 2 embeddings to benchmark.', 'info');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setRunningBench(false);
    }
  };

  useEffect(() => {
    api.get<EventItem[]>('/events').then((r) => setEvents(r.data)).catch(() => {});
  }, []);

  const loadAnalytics = (evId: string) => {
    const q = evId ? `?event_id=${evId}` : '';
    api.get(`/dmml/analytics${q}`).then((r) => setAnalytics(r.data)).catch(() => {});
    api.get('/dmml/evaluation').then((r) => setEvaluations(r.data)).catch(() => {});
  };

  useEffect(() => {
    loadAnalytics(eventId);
  }, [eventId]);

  const runKMeans = async () => {
    setRunningCluster(true);
    try {
      const q = eventId ? `?event_id=${eventId}&n_clusters=${kValue}&persist=true` : `?n_clusters=${kValue}&persist=true`;
      const { data } = await api.get(`/dmml/clusters${q}`);
      setClusters(data);
      showToast(data.message || 'K-Means clustering completed.', 'success');
      loadAnalytics(eventId);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setRunningCluster(false);
    }
  };

  const runEval = async () => {
    setRunningEval(true);
    try {
      const { data } = await api.post('/dmml/evaluation/run', {
        event_id: eventId || undefined,
        dataset_name: eventId ? 'Event Labeled Faces' : 'All Labeled Faces',
        threshold: evalThreshold,
      });
      if (data.status !== 'completed') {
        showToast(data.message || 'Not enough labeled faces yet.', 'info');
      } else {
        showToast(`Evaluation complete — F1: ${data.f1_score}`, 'success');
        loadAnalytics(eventId);
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setRunningEval(false);
    }
  };

  const latestEval = evaluations[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">DMML Analytics & Evaluation</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Live metrics computed from stored embeddings using KNN, Cosine Similarity, and K-Means.
          </p>
        </div>
        <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="input-field sm:w-64">
          <option value="">All Events</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.name}</option>
          ))}
        </select>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Facial Embeddings', value: analytics?.total_embeddings ?? 0, sub: analytics?.model_info?.model_name || '—' },
          { label: 'Avg Processing Time', value: `${analytics?.avg_processing_time_ms ?? 0} ms`, sub: `${analytics?.processing_success_rate ?? 0}% success` },
          { label: 'Avg KNN Latency', value: `${analytics?.avg_knn_latency_ms ?? 0} ms`, sub: `${analytics?.total_searches ?? 0} searches` },
          { label: 'Labeled Faces', value: analytics?.labeled_faces_count ?? 0, sub: `${analytics?.num_clusters ?? 0} stored clusters` },
        ].map((k) => (
          <div key={k.label} className="card-surface p-5 space-y-1">
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className="text-2xl font-display font-bold">{k.value}</p>
            <p className="text-[11px] text-slate-500 font-mono truncate">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* Similarity Distribution */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-brand-500" />
          <h2 className="font-semibold">Cosine Similarity Score Distribution</h2>
        </div>
        {!analytics?.similarity_distribution?.length ? (
          <p className="text-sm text-slate-500 py-10 text-center">
            Run one or more customer face searches to populate the real similarity distribution histogram.
          </p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.similarity_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="range" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="count" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* K-Means Clustering */}
      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 className="font-semibold">K-Means Exploratory Clustering (PCA 2D Projection)</h2>
              <p className="text-xs text-slate-500">Clusters group visually similar embeddings — not guaranteed to represent unique individuals.</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="text-xs text-slate-500">K:</label>
            <input
              type="number"
              min={2}
              max={15}
              value={kValue}
              onChange={(e) => setKValue(Number(e.target.value))}
              className="input-field w-20 py-1.5"
            />
            <button onClick={runKMeans} disabled={runningCluster} className="btn-primary text-sm py-2">
              <Play className="w-4 h-4" /> {runningCluster ? 'Clustering...' : 'Run K-Means'}
            </button>
          </div>
        </div>

        {clusters?.status === 'completed' ? (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                PCA Scatter · Silhouette Score: <strong className="text-emerald-500">{clusters.silhouette_score ?? 'N/A'}</strong> · Inertia: <strong>{clusters.inertia}</strong>
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis type="number" dataKey="x" name="PC1" fontSize={11} />
                    <YAxis type="number" dataKey="y" name="PC2" fontSize={11} />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                    <Scatter data={clusters.points} name="Faces">
                      {clusters.points.map((pt: any, idx: number) => (
                        <Cell key={idx} fill={CLUSTER_COLORS[pt.cluster_id % CLUSTER_COLORS.length]} />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-500">Elbow Method (Inertia vs. K)</p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={clusters.elbow}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="k" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Line type="monotone" dataKey="inertia" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-8 text-center">
            {clusters?.message || 'Click "Run K-Means" to cluster stored facial embeddings and render the PCA scatter & elbow plots.'}
          </p>
        )}
      </div>

      {/* Model Evaluation */}
      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-violet-500" />
            <div>
              <h2 className="font-semibold">Model Evaluation (Consent-Based Labeled Faces)</h2>
              <p className="text-xs text-slate-500">Label faces inside Photo Gallery → Inspect Faces, then evaluate real metrics below.</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="text-xs text-slate-500">Threshold:</label>
            <input
              type="number"
              step={0.05}
              min={0.1}
              max={0.95}
              value={evalThreshold}
              onChange={(e) => setEvalThreshold(Number(e.target.value))}
              className="input-field w-20 py-1.5"
            />
            <button onClick={runEval} disabled={runningEval} className="btn-primary text-sm py-2">
              {runningEval ? 'Evaluating...' : 'Run Evaluation'}
            </button>
          </div>
        </div>

        {!latestEval ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No evaluation runs yet. Label at least 3 faces across 2+ distinct identities inside the Photo Gallery to compute genuine Precision, Recall, F1, Confusion Matrix, FMR, and FNMR.
          </p>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Precision', val: latestEval.precision_score },
                { label: 'Recall', val: latestEval.recall_score },
                { label: 'F1-Score', val: latestEval.f1_score },
                { label: 'FMR', val: latestEval.fmr },
                { label: 'FNMR', val: latestEval.fnmr },
                { label: 'Latency (ms)', val: latestEval.avg_latency_ms },
              ].map((m) => (
                <div key={m.label} className="rounded-xl p-3 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-center">
                  <p className="text-[11px] text-slate-500">{m.label}</p>
                  <p className="text-lg font-display font-bold mt-0.5">{m.val ?? '—'}</p>
                </div>
              ))}
            </div>

            {latestEval.confusion_matrix && (
              <div className="max-w-sm">
                <p className="text-xs font-medium text-slate-500 mb-2">Confusion Matrix (Threshold {latestEval.threshold})</p>
                <div className="grid grid-cols-2 gap-2 text-center text-sm">
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">True Positive (TP)</p>
                    <p className="font-bold text-lg">{latestEval.confusion_matrix.tp}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">False Positive (FP)</p>
                    <p className="font-bold text-lg">{latestEval.confusion_matrix.fp}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">False Negative (FN)</p>
                    <p className="font-bold text-lg">{latestEval.confusion_matrix.fn}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20">
                    <p className="text-[11px] text-sky-600 dark:text-sky-400">True Negative (TN)</p>
                    <p className="font-bold text-lg">{latestEval.confusion_matrix.tn}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Brute-force vs KNN Benchmark */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-sky-500" />
            <div>
              <h2 className="font-semibold">Brute-force vs. KNN Search Benchmark</h2>
              <p className="text-xs text-slate-500">Live latency, peak memory, and top-K agreement on stored embeddings.</p>
            </div>
          </div>
          <button onClick={runBenchmark} disabled={runningBench} className="btn-primary text-sm py-2">
            <Play className="w-4 h-4" /> {runningBench ? 'Benchmarking...' : 'Run Benchmark'}
          </button>
        </div>

        {benchmark?.status === 'completed' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-1">
                <p className="text-xs text-slate-500">Brute-force Cosine</p>
                <p className="text-xl font-display font-bold">{benchmark.brute_force.latency_ms} ms</p>
                <p className="text-xs text-slate-500">Peak memory: {benchmark.brute_force.peak_memory_kb} KB</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-1">
                <p className="text-xs text-slate-500">Scikit-learn KNN</p>
                <p className="text-xl font-display font-bold">{benchmark.knn.latency_ms} ms</p>
                <p className="text-xs text-slate-500">Peak memory: {benchmark.knn.peak_memory_kb} KB</p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-1">
                <p className="text-xs text-emerald-600 dark:text-emerald-400">Search-Performance Agreement</p>
                <p className="text-xl font-display font-bold">{benchmark.top_k_agreement_pct}%</p>
                <p className="text-xs text-slate-500">
                  Top-K neighbor overlap ({benchmark.candidate_count} candidates, K={benchmark.k}) — not identity accuracy
                </p>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Query Latency Comparison (ms — lower is faster)</p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { method: 'Brute Force', latency_ms: benchmark.brute_force.latency_ms },
                        { method: 'Scikit-learn KNN', latency_ms: benchmark.knn.latency_ms },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis dataKey="method" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="latency_ms" name="Latency (ms)" radius={[6, 6, 0, 0]}>
                        <Cell fill="#6366f1" />
                        <Cell fill="#06b6d4" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Peak Memory Comparison (KB — lower is lighter)</p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { method: 'Brute Force', memory_kb: benchmark.brute_force.peak_memory_kb },
                        { method: 'Scikit-learn KNN', memory_kb: benchmark.knn.peak_memory_kb },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis dataKey="method" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="memory_kb" name="Peak Memory (KB)" radius={[6, 6, 0, 0]}>
                        <Cell fill="#f59e0b" />
                        <Cell fill="#10b981" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 border-t border-slate-200 dark:border-zinc-800 pt-3">
              <strong>Note:</strong> This benchmark measures computational <em>search-performance agreement</em> between
              exact NumPy brute-force dot-product and scikit-learn KNN. For actual <em>face-recognition accuracy</em>
              (Precision, Recall, F1, FMR, FNMR), run Model Evaluation above on labeled ground-truth faces.
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-4 text-center">
            {benchmark?.message || 'Click "Run Benchmark" to compare NumPy brute-force dot-product against scikit-learn KNN.'}
          </p>
        )}
      </div>
    </div>
  );
}
