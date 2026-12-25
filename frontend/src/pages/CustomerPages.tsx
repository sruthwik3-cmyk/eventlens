import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, History, ShieldCheck, Trash2, Calendar, QrCode } from 'lucide-react';
import { api } from '../services/api';
import { EventItem, FaceSearchResponse } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QRScannerModal } from '../components/QRScannerModal';

export function CustomerDashboardPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [history, setHistory] = useState<FaceSearchResponse[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    api.get<EventItem[]>('/events').then((r) => setEvents(r.data)).catch(() => {});
    api.get<FaceSearchResponse[]>('/face-search/history/me').then((r) => setHistory(r.data)).catch(() => {});
  }, []);

  return (
    <div className="space-y-8">
      <div className="card-surface p-6 sm:p-8 bg-gradient-to-br from-brand-600 to-indigo-800 text-white border-none flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-indigo-200">Welcome back</p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">{user?.full_name}</h1>
          <p className="text-sm text-indigo-100">Find your event memories in seconds with a single selfie.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button onClick={() => setScannerOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white font-semibold px-4 py-3 text-sm transition-colors">
            <QrCode className="w-4 h-4" /> Scan Event QR
          </button>
          <Link to="/events" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white text-brand-700 font-semibold px-5 py-3 text-sm hover:bg-indigo-50 transition-colors">
            <Camera className="w-4 h-4" /> Find My Photos
          </Link>
        </div>
      </div>
      {scannerOpen && <QRScannerModal onClose={() => setScannerOpen(false)} />}

      <div className="grid md:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><Calendar className="w-4 h-4 text-brand-500" /> Available Events</h2>
            <Link to="/events" className="text-xs text-brand-500 hover:underline">Explore all →</Link>
          </div>
          {events.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No published events yet.</p>
          ) : (
            <div className="space-y-2.5">
              {events.slice(0, 4).map((ev) => (
                <Link
                  key={ev.id}
                  to={ev.qr_token ? `/e/${ev.qr_token}` : '#'}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 hover:border-brand-500 transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold">{ev.name}</p>
                    <p className="text-xs text-slate-500">{ev.photo_count} photos</p>
                  </div>
                  <span className="text-xs font-semibold text-brand-500">Open →</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><History className="w-4 h-4 text-emerald-500" /> Recent Searches</h2>
            <Link to="/customer/history" className="text-xs text-brand-500 hover:underline">View all →</Link>
          </div>
          {history.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">You haven't performed any face searches yet.</p>
          ) : (
            <div className="space-y-2.5">
              {history.slice(0, 4).map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">{s.event_name || 'Event'}</p>
                    <p className="text-xs text-slate-500">{s.matched_count} matches · {s.latency_ms?.toFixed(1)} ms</p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">≥ {s.similarity_threshold}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CustomerHistoryPage() {
  const [history, setHistory] = useState<FaceSearchResponse[]>([]);
  const { showToast } = useToast();

  const load = () => {
    api.get<FaceSearchResponse[]>('/face-search/history/me').then((r) => setHistory(r.data)).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const clearHistory = async () => {
    if (!window.confirm('Delete all your face search history records?')) return;
    try {
      const { data } = await api.delete('/auth/my-search-history');
      showToast(data.message, 'success');
      load();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold">My Search History</h1>
          <p className="text-sm text-slate-500">All selfies are automatically deleted after processing.</p>
        </div>
        {history.length > 0 && (
          <button onClick={clearHistory} className="btn-secondary text-sm text-rose-500">
            <Trash2 className="w-4 h-4" /> Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">No search history recorded.</div>
      ) : (
        <div className="space-y-3">
          {history.map((s) => (
            <div key={s.id} className="card-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{s.event_name || 'Event'}</p>
                <p className="text-xs text-slate-500">
                  {new Date(s.created_at).toLocaleString()} · Model: {s.model_name} · Threshold: {s.similarity_threshold}
                </p>
              </div>
              <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                {s.matched_count} matched photo(s)
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerProfilePage() {
  const { user, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [consent, setConsent] = useState(user?.biometric_consent || false);
  const { showToast } = useToast();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/auth/profile', { full_name: fullName, biometric_consent: consent });
      await refreshProfile();
      showToast('Profile & privacy preferences updated.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-display font-bold">Profile & Privacy Settings</h1>
          <p className="text-sm text-slate-500">Control your account and biometric consent preferences.</p>
        </div>
      </div>

      <form onSubmit={save} className="card-surface p-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Full Name</label>
          <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
          <input type="email" value={user?.email || ''} disabled className="input-field opacity-60" />
        </div>
        <label className="flex items-start gap-2.5 text-sm text-slate-600 dark:text-zinc-300 cursor-pointer pt-2">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 rounded" />
          <span>I consent to temporary biometric feature extraction whenever I upload a selfie for event photo search.</span>
        </label>
        <button type="submit" className="btn-primary text-sm">Save Preferences</button>
      </form>
    </div>
  );
}
