import React, { useEffect, useState } from 'react';
import { Cpu, Play, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { EventItem, ModelInfo } from '../../types';
import { useToast } from '../../context/ToastContext';

interface JobItem {
  id: string;
  job_type: string;
  status: string;
  total_items: number;
  processed_items: number;
  failed_items: number;
  message: string;
  created_at: string;
}

export function FaceProcessingPage() {
  const [model, setModel] = useState<ModelInfo | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const { showToast } = useToast();

  useEffect(() => {
    api.get<ModelInfo>('/dmml/model-info').then((r) => setModel(r.data)).catch(() => {});
    api.get<EventItem[]>('/events').then((r) => {
      setEvents(r.data);
      if (r.data.length > 0) setSelectedEvent(r.data[0].id);
    });
  }, []);

  const loadJobs = (evId: string) => {
    if (!evId) return;
    api.get<JobItem[]>(`/events/${evId}/jobs`).then((r) => setJobs(r.data)).catch(() => {});
  };

  useEffect(() => {
    loadJobs(selectedEvent);
  }, [selectedEvent]);

  const runBatch = async (reprocessAll: boolean) => {
    if (!selectedEvent) return;
    try {
      const { data } = await api.post(`/events/${selectedEvent}/process?reprocess_all=${reprocessAll}`);
      showToast(data.job_id ? `Started job for ${data.total} photo(s).` : data.message, 'success');
      setTimeout(() => loadJobs(selectedEvent), 500);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">Face Processing Pipeline</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Inspect the active vision model, run batch face extraction, and monitor background jobs.
        </p>
      </div>

      {/* Model Card */}
      <div className="card-surface p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <p className="text-xs text-slate-500">Active Backend</p>
          <p className="font-mono text-sm font-semibold mt-1 text-brand-600 dark:text-brand-400">{model?.backend || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Model Name</p>
          <p className="font-mono text-sm font-semibold mt-1">{model?.model_name || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Version</p>
          <p className="font-mono text-sm font-semibold mt-1">{model?.model_version || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Embedding Dimension</p>
          <p className="font-mono text-sm font-semibold mt-1">{model?.embedding_dim ?? '—'}-D (L2-normalized)</p>
        </div>
        <p className="sm:col-span-2 lg:col-span-4 text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-zinc-800">
          {model?.note}
        </p>
      </div>

      {/* Controls */}
      <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <select value={selectedEvent} onChange={(e) => setSelectedEvent(e.target.value)} className="input-field sm:w-80">
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.name} ({ev.photo_count} photos)</option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2.5">
          <button onClick={() => runBatch(false)} disabled={!selectedEvent} className="btn-primary text-sm">
            <Play className="w-4 h-4" /> Process Pending
          </button>
          <button onClick={() => runBatch(true)} disabled={!selectedEvent} className="btn-secondary text-sm">
            <Cpu className="w-4 h-4" /> Reprocess All
          </button>
          <button onClick={() => loadJobs(selectedEvent)} className="btn-secondary p-2.5">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Jobs table */}
      <div className="card-surface p-6 space-y-4">
        <h3 className="font-semibold">Recent Processing Jobs</h3>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No processing jobs recorded for this event yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-xs text-slate-500 uppercase">
                  <th className="py-2 pr-4">Job ID</th>
                  <th className="py-2 pr-4">Progress</th>
                  <th className="py-2 pr-4">Failed</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs">{j.id.slice(0, 8)}...</td>
                    <td className="py-2.5 pr-4">{j.processed_items} / {j.total_items}</td>
                    <td className="py-2.5 pr-4">{j.failed_items}</td>
                    <td className="py-2.5 pr-4">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        j.status === 'completed' ? 'bg-emerald-500/10 text-emerald-500' : j.status === 'failed' ? 'bg-rose-500/10 text-rose-500' : 'bg-amber-500/10 text-amber-500'
                      }`}>
                        {j.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-xs text-slate-500">{j.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
