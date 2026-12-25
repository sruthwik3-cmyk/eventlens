import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Images,
  ScanFace,
  Users,
  Search,
  CheckCircle2,
  PlusCircle,
  QrCode,
  Activity,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { api, assetUrl, getWsUrl } from '../../services/api';
import { EventItem } from '../../types';
import { NotificationsBell } from '../../components/NotificationsBell';

interface StatsData {
  totals: {
    events: number;
    active_events: number;
    photographs: number;
    processed_photographs: number;
    pending_photographs: number;
    failed_photographs: number;
    detected_faces: number;
    customers: number;
    face_searches: number;
    success_rate: number;
  };
  recent_events: EventItem[];
  recent_uploads: Array<{
    id: string;
    event_id: string;
    filename: string;
    status: string;
    face_count: number;
    source: string;
    thumbnail_url: string;
    created_at: string;
  }>;
  recent_searches: Array<{
    id: string;
    event_id: string;
    status: string;
    matched_count: number;
    total_candidates: number;
    latency_ms: number | null;
    created_at: string;
  }>;
}

export function AdminDashboardPage() {
  const [data, setData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveMsg, setLiveMsg] = useState<string | null>(null);

  const load = () => {
    api
      .get<StatsData>('/events/stats/dashboard')
      .then((res) => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(getWsUrl('admin'));
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.message) setLiveMsg(msg.message);
          if (msg.type === 'processing_complete' || msg.type === 'search_complete') {
            load();
          }
        } catch {}
      };
    } catch {}
    return () => ws?.close();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-zinc-900 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="card-surface h-28 animate-pulse bg-slate-200 dark:bg-zinc-900" />
          ))}
        </div>
      </div>
    );
  }

  const t = data?.totals;
  const cards = [
    { label: 'Total Events', value: t?.events ?? 0, sub: `${t?.active_events ?? 0} active`, icon: CalendarDays, color: 'text-brand-500 bg-brand-500/10' },
    { label: 'Total Photographs', value: t?.photographs ?? 0, sub: `${t?.pending_photographs ?? 0} pending`, icon: Images, color: 'text-sky-500 bg-sky-500/10' },
    { label: 'Detected Faces', value: t?.detected_faces ?? 0, sub: 'Embeddings indexed', icon: ScanFace, color: 'text-violet-500 bg-violet-500/10' },
    { label: 'Registered Customers', value: t?.customers ?? 0, sub: 'Attendee accounts', icon: Users, color: 'text-amber-500 bg-amber-500/10' },
    { label: 'Total Face Searches', value: t?.face_searches ?? 0, sub: 'KNN + Cosine queries', icon: Search, color: 'text-rose-500 bg-rose-500/10' },
    { label: 'Processed Successfully', value: t?.processed_photographs ?? 0, sub: `${t?.success_rate ?? 0}% success rate`, icon: CheckCircle2, color: 'text-emerald-500 bg-emerald-500/10' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white">
            Organizer Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Real-time metrics straight from your EventLens database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/admin/events/create" className="btn-primary text-sm">
            <PlusCircle className="w-4 h-4" />
            Create Event
          </Link>
          <Link to="/admin/qr" className="btn-secondary text-sm">
            <QrCode className="w-4 h-4" />
            QR Codes
          </Link>
          <NotificationsBell />
        </div>
      </div>

      {liveMsg && (
        <div className="rounded-xl px-4 py-3 bg-brand-500/10 border border-brand-500/20 text-sm text-brand-700 dark:text-brand-300 flex items-center gap-2">
          <Activity className="w-4 h-4 shrink-0 animate-pulse" />
          <span>{liveMsg}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="card-surface p-5 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">{c.label}</p>
              <p className="text-3xl font-display font-bold text-slate-900 dark:text-white">{c.value}</p>
              <p className="text-xs text-slate-500 dark:text-zinc-500">{c.sub}</p>
            </div>
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${c.color}`}>
              <c.icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      {/* Event Activity Analytics Chart */}
      {data?.recent_events && data.recent_events.length > 0 && (
        <div className="card-surface p-6 space-y-4">
          <h2 className="font-semibold text-base">Event Activity Overview (Photos vs. Detected Faces)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.recent_events.map((e) => ({ name: e.name.slice(0, 18), photos: e.photo_count, faces: e.face_count, searches: e.search_count }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="photos" name="Photographs" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="faces" name="Detected Faces" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="searches" name="Face Searches" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Recent tables */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base">Recent Events</h2>
            <Link to="/admin/events" className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
              View all →
            </Link>
          </div>
          {!data?.recent_events?.length ? (
            <p className="text-sm text-slate-500 py-6 text-center">No events created yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.recent_events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200/70 dark:border-zinc-800"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{ev.name}</p>
                    <p className="text-xs text-slate-500 font-mono">{ev.event_code} · {ev.photo_count} photos · {ev.face_count} faces</p>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    ev.is_active ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 dark:bg-zinc-800 text-slate-500'
                  }`}>
                    {ev.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base">Recent Uploads</h2>
            <Link to="/admin/photos" className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline">
              Open gallery →
            </Link>
          </div>
          {!data?.recent_uploads?.length ? (
            <p className="text-sm text-slate-500 py-6 text-center">No photographs uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {data.recent_uploads.map((u) => (
                <div key={u.id} className="rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-950">
                  <img src={assetUrl(u.thumbnail_url)} alt={u.filename} className="w-full h-24 object-cover" />
                  <div className="p-2 flex items-center justify-between text-[11px]">
                    <span className="truncate max-w-[70%] text-slate-600 dark:text-zinc-300">{u.face_count} face(s)</span>
                    <span className={`w-2 h-2 rounded-full ${
                      u.status === 'completed' ? 'bg-emerald-500' : u.status === 'failed' ? 'bg-rose-500' : 'bg-amber-500'
                    }`} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Searches */}
      <div className="card-surface p-6 space-y-4">
        <h2 className="font-semibold text-base">Recent Face Searches</h2>
        {!data?.recent_searches?.length ? (
          <p className="text-sm text-slate-500 py-4 text-center">No attendee searches recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-xs text-slate-500 uppercase">
                  <th className="py-2 pr-4">Search ID</th>
                  <th className="py-2 pr-4">Candidates</th>
                  <th className="py-2 pr-4">Matched</th>
                  <th className="py-2 pr-4">Latency</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                {data.recent_searches.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs">{s.id.slice(0, 8)}...</td>
                    <td className="py-2.5 pr-4">{s.total_candidates}</td>
                    <td className="py-2.5 pr-4 font-semibold">{s.matched_count}</td>
                    <td className="py-2.5 pr-4">{s.latency_ms ? `${s.latency_ms.toFixed(1)} ms` : '—'}</td>
                    <td className="py-2.5">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        {s.status}
                      </span>
                    </td>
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
