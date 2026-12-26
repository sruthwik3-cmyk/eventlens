import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays, Images, ScanFace, Users, Search, CheckCircle2,
  PlusCircle, QrCode, Activity, TrendingUp, Zap, ArrowUpRight,
  BarChart3, Eye, Clock, AlertCircle,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, Cell, AreaChart, Area, RadialBarChart, RadialBar,
} from 'recharts';
import { api, assetUrl, getWsUrl } from '../../services/api';
import { EventItem } from '../../types';
import { NotificationsBell } from '../../components/NotificationsBell';

interface StatsData {
  totals: {
    events: number; active_events: number; photographs: number;
    processed_photographs: number; pending_photographs: number;
    failed_photographs: number; detected_faces: number;
    customers: number; face_searches: number; success_rate: number;
  };
  recent_events: EventItem[];
  recent_uploads: Array<{
    id: string; event_id: string; filename: string; status: string;
    face_count: number; source: string; thumbnail_url: string; created_at: string;
  }>;
  recent_searches: Array<{
    id: string; event_id: string; status: string; matched_count: number;
    total_candidates: number; latency_ms: number | null; created_at: string;
  }>;
}

/* ── Animated counter ── */
function AnimCounter({ to, suffix = '' }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || done.current) return;
    done.current = true;
    const dur = 1400;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(e * to).toLocaleString() + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [to]);
  return <span ref={ref}>0{suffix}</span>;
}

/* ── Custom tooltip ── */
const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl px-4 py-3 text-xs space-y-1.5"
      style={{ background: 'rgba(15,15,25,0.95)', border: '1px solid rgba(99,102,241,0.3)', backdropFilter: 'blur(12px)' }}>
      <p className="font-bold text-white mb-2">{label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.fill }} />
          <span className="text-zinc-400">{p.name}:</span>
          <span className="font-bold text-white">{p.value?.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
};

/* ── Status dot ── */
const statusDot = (status: string) => {
  const map: Record<string, string> = {
    completed: '#10b981', failed: '#ef4444', pending: '#6366f1', processing: '#f59e0b', no_faces: '#64748b',
  };
  return map[status] || '#64748b';
};

export function AdminDashboardPage() {
  const [data, setData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveMsg, setLiveMsg] = useState<string | null>(null);
  const [activeBar, setActiveBar] = useState<number | null>(null);

  const load = () => {
    api.get<StatsData>('/events/stats/dashboard')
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
          if (msg.message) { setLiveMsg(msg.message); setTimeout(() => setLiveMsg(null), 5000); }
          if (msg.type === 'processing_complete' || msg.type === 'search_complete') load();
        } catch {}
      };
    } catch {}
    return () => ws?.close();
  }, []);

  /* ── Loading skeleton ── */
  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 rounded-xl" style={{ background: 'rgba(255,255,255,0.05)' }} />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3,4,5,6].map((i) => (
            <div key={i} className="h-32 rounded-2xl" style={{ background: 'rgba(255,255,255,0.04)' }} />
          ))}
        </div>
      </div>
    );
  }

  const t = data?.totals;

  /* ── KPI cards ── */
  const kpis = [
    {
      label: 'Total Events',       value: t?.events ?? 0,
      sub: `${t?.active_events ?? 0} active`,
      icon: CalendarDays, color: '#6366f1', bg: 'rgba(99,102,241,0.12)',
      trend: '+12%',
    },
    {
      label: 'Total Photographs',  value: t?.photographs ?? 0,
      sub: `${t?.pending_photographs ?? 0} pending`,
      icon: Images, color: '#06b6d4', bg: 'rgba(6,182,212,0.12)',
      trend: '+8%',
    },
    {
      label: 'Detected Faces',     value: t?.detected_faces ?? 0,
      sub: 'Embeddings indexed',
      icon: ScanFace, color: '#8b5cf6', bg: 'rgba(139,92,246,0.12)',
      trend: '+24%',
    },
    {
      label: 'Face Searches',      value: t?.face_searches ?? 0,
      sub: 'KNN + Cosine queries',
      icon: Search, color: '#f59e0b', bg: 'rgba(245,158,11,0.12)',
      trend: '+5%',
    },
    {
      label: 'Processed Photos',   value: t?.processed_photographs ?? 0,
      sub: `${t?.success_rate ?? 0}% success`,
      icon: CheckCircle2, color: '#10b981', bg: 'rgba(16,185,129,0.12)',
      trend: '+3%',
    },
    {
      label: 'Registered Users',   value: t?.customers ?? 0,
      sub: 'Attendee accounts',
      icon: Users, color: '#ec4899', bg: 'rgba(236,72,153,0.12)',
      trend: '+18%',
    },
  ];

  /* ── Chart data ── */
  const chartData = (data?.recent_events ?? []).map((e) => ({
    name: e.name.length > 14 ? e.name.slice(0, 14) + '…' : e.name,
    photos: e.photo_count,
    faces: e.face_count,
    searches: e.search_count,
  }));

  /* ── Success rate radial ── */
  const radialData = [
    { name: 'Success', value: t?.success_rate ?? 0, fill: '#10b981' },
    { name: 'Remaining', value: 100 - (t?.success_rate ?? 0), fill: 'rgba(255,255,255,0.05)' },
  ];

  /* ── Processing breakdown ── */
  const procData = [
    { name: 'Processed', value: t?.processed_photographs ?? 0, color: '#10b981' },
    { name: 'Pending',   value: t?.pending_photographs ?? 0,   color: '#6366f1' },
    { name: 'Failed',    value: t?.failed_photographs ?? 0,    color: '#ef4444' },
  ];

  return (
    <div className="space-y-6">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            Organizer Dashboard
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Live metrics from your EventLens database
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/admin/events/create" className="btn-primary text-sm py-2 px-4">
            <PlusCircle className="w-4 h-4" /> Create Event
          </Link>
          <Link to="/admin/qr" className="btn-secondary text-sm py-2 px-4">
            <QrCode className="w-4 h-4" /> QR Codes
          </Link>
          <NotificationsBell />
        </div>
      </div>

      {/* ── Live activity banner ── */}
      {liveMsg && (
        <div className="rounded-xl px-4 py-3 flex items-center gap-2.5 text-sm"
          style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)', color: '#a5b4fc' }}>
          <Activity className="w-4 h-4 shrink-0 animate-pulse" />
          <span>{liveMsg}</span>
        </div>
      )}

      {/* ── KPI Grid ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((k, i) => (
          <div key={k.label}
            className="rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 group"
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.07)',
              animationDelay: `${i * 60}ms`,
            }}>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-zinc-500">{k.label}</p>
                <p className="text-3xl font-display font-extrabold text-white">
                  <AnimCounter to={k.value} />
                </p>
                <p className="text-xs text-zinc-600">{k.sub}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="w-11 h-11 rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110"
                  style={{ background: k.bg }}>
                  <k.icon className="w-5 h-5" style={{ color: k.color }} />
                </div>
                <span className="text-[11px] font-semibold flex items-center gap-0.5"
                  style={{ color: '#10b981' }}>
                  <TrendingUp className="w-3 h-3" /> {k.trend}
                </span>
              </div>
            </div>
            {/* Bottom accent bar */}
            <div className="mt-4 h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
              <div className="h-full rounded-full transition-all duration-1000"
                style={{ width: `${Math.min(100, (k.value / (Math.max(...kpis.map(x => x.value)) || 1)) * 100)}%`, background: k.color }} />
            </div>
          </div>
        ))}
      </div>

      {/* ── Charts Row ── */}
      <div className="grid lg:grid-cols-3 gap-5">

        {/* Main bar chart — 2/3 width */}
        <div className="lg:col-span-2 rounded-2xl p-6 space-y-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-brand-400" />
                Event Activity Overview
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">Photos · Detected Faces · Searches per event</p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full font-semibold"
              style={{ background: 'rgba(16,185,129,0.12)', color: '#6ee7b7' }}>
              Live
            </span>
          </div>

          {chartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-3 text-zinc-600">
              <BarChart3 className="w-10 h-10 opacity-30" />
              <p className="text-sm">Create events and upload photos to see activity here</p>
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={4} barCategoryGap="28%"
                  onMouseLeave={() => setActiveBar(null)}>
                  <defs>
                    <linearGradient id="gPhotos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={1} />
                      <stop offset="100%" stopColor="#4f46e5" stopOpacity={0.7} />
                    </linearGradient>
                    <linearGradient id="gFaces" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={1} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0.7} />
                    </linearGradient>
                    <linearGradient id="gSearches" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity={1} />
                      <stop offset="100%" stopColor="#d97706" stopOpacity={0.7} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#52525b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#52525b', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)', radius: 8 }} />
                  <Bar dataKey="photos" name="Photographs" fill="url(#gPhotos)" radius={[6,6,0,0]}
                    animationDuration={1200} animationEasing="ease-out" />
                  <Bar dataKey="faces" name="Detected Faces" fill="url(#gFaces)" radius={[6,6,0,0]}
                    animationDuration={1400} animationEasing="ease-out" />
                  <Bar dataKey="searches" name="Face Searches" fill="url(#gSearches)" radius={[6,6,0,0]}
                    animationDuration={1600} animationEasing="ease-out" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-5 pt-1">
            {[
              { label: 'Photographs',    color: '#6366f1' },
              { label: 'Detected Faces', color: '#10b981' },
              { label: 'Face Searches',  color: '#f59e0b' },
            ].map((l) => (
              <span key={l.label} className="flex items-center gap-1.5 text-xs text-zinc-500">
                <span className="w-3 h-3 rounded-sm" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        </div>

        {/* Success rate + processing breakdown — 1/3 width */}
        <div className="space-y-4">

          {/* Radial success rate */}
          <div className="rounded-2xl p-5 text-center"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3">Processing Success Rate</p>
            <div className="relative h-32">
              <ResponsiveContainer width="100%" height="100%">
                <RadialBarChart innerRadius="65%" outerRadius="90%"
                  data={radialData} startAngle={90} endAngle={-270}>
                  <RadialBar dataKey="value" cornerRadius={8} animationDuration={1500} />
                </RadialBarChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-display font-extrabold text-white">
                  {t?.success_rate ?? 0}<span className="text-lg">%</span>
                </span>
                <span className="text-[11px] text-zinc-500">success</span>
              </div>
            </div>
          </div>

          {/* Processing breakdown bars */}
          <div className="rounded-2xl p-5 space-y-4"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Photo Status</p>
            {procData.map((item) => {
              const total = (t?.photographs ?? 0) || 1;
              const pct   = Math.round((item.value / total) * 100);
              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">{item.name}</span>
                    <span className="font-bold text-white">{item.value.toLocaleString()}</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                    <div className="h-full rounded-full transition-all duration-1000"
                      style={{ width: `${pct}%`, background: item.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Recent Events + Uploads ── */}
      <div className="grid lg:grid-cols-2 gap-5">

        {/* Recent Events */}
        <div className="rounded-2xl p-6 space-y-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-brand-400" /> Recent Events
            </p>
            <Link to="/admin/events"
              className="text-xs font-semibold flex items-center gap-0.5 hover:text-brand-400 transition-colors"
              style={{ color: '#6366f1' }}>
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!data?.recent_events?.length ? (
            <div className="py-8 text-center text-sm text-zinc-600">
              <CalendarDays className="w-8 h-8 mx-auto mb-2 opacity-30" />
              No events yet. Create your first event.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.recent_events.map((ev) => (
                <div key={ev.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl transition-all duration-200 hover:translate-x-1"
                  style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">{ev.name}</p>
                    <p className="text-xs text-zinc-500 mt-0.5 font-mono">
                      {ev.event_code} · {ev.photo_count} photos · {ev.face_count} faces
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full"
                      style={ev.is_active
                        ? { background: 'rgba(16,185,129,0.12)', color: '#6ee7b7' }
                        : { background: 'rgba(255,255,255,0.05)', color: '#52525b' }}>
                      {ev.is_active ? 'Active' : 'Inactive'}
                    </span>
                    <Link to={`/admin/photos?event=${ev.id}`}
                      className="p-1.5 rounded-lg transition-colors text-zinc-600 hover:text-white"
                      style={{ border: '1px solid rgba(255,255,255,0.07)' }}>
                      <Eye className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Uploads */}
        <div className="rounded-2xl p-6 space-y-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-white flex items-center gap-2">
              <Images className="w-4 h-4 text-cyan-400" /> Recent Uploads
            </p>
            <Link to="/admin/photos"
              className="text-xs font-semibold flex items-center gap-0.5 hover:text-cyan-400 transition-colors"
              style={{ color: '#06b6d4' }}>
              Gallery <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!data?.recent_uploads?.length ? (
            <div className="py-8 text-center text-sm text-zinc-600">
              <Images className="w-8 h-8 mx-auto mb-2 opacity-30" />
              No photos uploaded yet.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {data.recent_uploads.map((u) => (
                <div key={u.id}
                  className="relative rounded-xl overflow-hidden group cursor-pointer"
                  style={{ aspectRatio: '1' }}>
                  <img src={assetUrl(u.thumbnail_url)} alt={u.filename}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                  {/* Overlay on hover */}
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-2"
                    style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.85), transparent)' }}>
                    <p className="text-[10px] text-white font-semibold truncate">{u.face_count} face(s)</p>
                  </div>
                  {/* Status dot */}
                  <div className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full border-2 border-black"
                    style={{ background: statusDot(u.status) }} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Recent Searches table ── */}
      <div className="rounded-2xl p-6 space-y-4"
        style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-white flex items-center gap-2">
            <Search className="w-4 h-4 text-amber-400" /> Recent Face Searches
          </p>
          <span className="text-xs text-zinc-600">{data?.recent_searches?.length ?? 0} recent</span>
        </div>

        {!data?.recent_searches?.length ? (
          <div className="py-8 text-center text-sm text-zinc-600">
            <ScanFace className="w-8 h-8 mx-auto mb-2 opacity-30" />
            No attendee searches yet. Share a QR code to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  {['Search ID', 'Candidates', 'Matched', 'Latency', 'Status'].map((h) => (
                    <th key={h} className="pb-3 pr-5 text-left text-xs font-semibold uppercase tracking-widest text-zinc-600">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.recent_searches.map((s, i) => (
                  <tr key={s.id}
                    className="transition-colors hover:bg-white/[0.02]"
                    style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', animationDelay: `${i * 50}ms` }}>
                    <td className="py-3 pr-5 font-mono text-xs text-zinc-500">{s.id.slice(0, 8)}…</td>
                    <td className="py-3 pr-5 text-zinc-300">{s.total_candidates}</td>
                    <td className="py-3 pr-5">
                      <span className="font-bold text-white">{s.matched_count}</span>
                    </td>
                    <td className="py-3 pr-5">
                      <span className="flex items-center gap-1 text-xs"
                        style={{ color: s.latency_ms && s.latency_ms < 100 ? '#6ee7b7' : '#fcd34d' }}>
                        <Zap className="w-3 h-3" />
                        {s.latency_ms ? `${s.latency_ms.toFixed(1)} ms` : '—'}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full"
                        style={{ background: 'rgba(16,185,129,0.12)', color: '#6ee7b7' }}>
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
