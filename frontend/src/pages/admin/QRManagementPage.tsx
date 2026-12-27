import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Download, Copy, RefreshCw, Power, ExternalLink, FileText, QrCode } from 'lucide-react';
import { api, assetUrl } from '../../services/api';
import { EventItem, QRInfo } from '../../types';
import { useToast } from '../../context/ToastContext';

export function QRManagementPage() {
  const [params, setParams] = useSearchParams();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<string>(params.get('event') || '');
  const [qr, setQr] = useState<QRInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    api.get<EventItem[]>('/events').then((res) => {
      setEvents(res.data);
      if (!selectedEvent && res.data.length > 0) {
        setSelectedEvent(res.data[0].id);
      }
    });
  }, []);

  const fetchQR = (evId: string) => {
    if (!evId) return;
    setLoading(true);
    api
      .get<QRInfo>(`/events/${evId}/qr`)
      .then((res) => setQr(res.data))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!selectedEvent) return;
    setParams({ event: selectedEvent }, { replace: true });
    fetchQR(selectedEvent);
  }, [selectedEvent]);

  const copyUrl = () => {
    if (!qr) return;
    navigator.clipboard.writeText(qr.event_url);
    showToast('Event QR URL copied to clipboard!', 'success');
  };

  const regenerate = async () => {
    if (!selectedEvent) return;
    if (!window.confirm('Regenerate QR code? The previous QR URL will stop working immediately.')) return;
    try {
      const { data } = await api.post<QRInfo>(`/events/${selectedEvent}/qr?regenerate=true`);
      setQr(data);
      showToast('New unique QR code generated!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleStatus = async () => {
    if (!qr || !selectedEvent) return;
    try {
      const { data } = await api.patch<QRInfo>(`/events/${selectedEvent}/qr/status`, {
        is_active: !qr.is_active,
      });
      setQr(data);
      showToast(`QR code ${data.is_active ? 'activated' : 'deactivated'}.`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">QR Code Management</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Generate, print, copy, activate, or regenerate unique event QR codes.
          </p>
        </div>
        <select
          value={selectedEvent}
          onChange={(e) => setSelectedEvent(e.target.value)}
          className="input-field w-full sm:w-auto sm:min-w-[240px]"
        >
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_code})</option>
          ))}
        </select>
      </div>

      {!selectedEvent ? (
        <div className="card-surface p-12 text-center space-y-3">
          <QrCode className="w-10 h-10 mx-auto text-slate-400" />
          <p className="text-sm text-slate-500">Create an event first to generate its unique QR code.</p>
          <Link to="/admin/events/create" className="btn-primary text-sm inline-flex">Create Event</Link>
        </div>
      ) : loading || !qr ? (
        <div className="card-surface h-80 animate-pulse bg-slate-200 dark:bg-zinc-900" />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 card-surface p-8 flex flex-col items-center gap-4 text-center">
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
              <img
                src={`${assetUrl(qr.qr_image_url)}&t=${encodeURIComponent(qr.token)}`}
                alt="Event QR Code"
                className="w-60 h-60 object-contain"
              />
            </div>
            <div>
              <h3 className="font-semibold text-lg">{qr.event_name}</h3>
              <p className="text-xs font-mono text-brand-600 dark:text-brand-400">{qr.event_code}</p>
            </div>
            <span className={`text-xs font-semibold px-3 py-1 rounded-full ${
              qr.is_active ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-500'
            }`}>
              {qr.is_active ? 'Active & Scannable' : 'Deactivated'}
            </span>
          </div>

          <div className="lg:col-span-7 card-surface p-6 sm:p-8 space-y-6">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1.5">Permanent Event URL</label>
              <div className="flex gap-2">
                <input type="text" readOnly value={qr.event_url} className="input-field font-mono text-xs" />
                <button onClick={copyUrl} className="btn-secondary text-sm shrink-0">
                  <Copy className="w-4 h-4" /> Copy
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Contains only the event access token — zero photographs, embeddings, or private data are stored inside the QR code.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                <p className="text-xs text-slate-500">Total QR Scans</p>
                <p className="text-2xl font-display font-bold mt-1">{qr.scan_count}</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                <p className="text-xs text-slate-500">Token Preview</p>
                <p className="text-sm font-mono mt-2 truncate">{qr.token}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={assetUrl(`/api/events/${qr.event_id}/qr/download?format=png`)}
                download={`${qr.event_code}-qr.png`}
                className="btn-primary text-sm"
              >
                <Download className="w-4 h-4" /> Download PNG
              </a>
              <a
                href={assetUrl(`/api/events/${qr.event_id}/qr/download?format=pdf`)}
                download={`${qr.event_code}-qr.pdf`}
                className="btn-secondary text-sm"
              >
                <FileText className="w-4 h-4" /> Download Printable PDF
              </a>
              <Link to={`/e/${qr.token}`} target="_blank" className="btn-secondary text-sm">
                <ExternalLink className="w-4 h-4" /> Preview Event Page
              </Link>
              <button onClick={toggleStatus} className="btn-secondary text-sm">
                <Power className="w-4 h-4" /> {qr.is_active ? 'Deactivate' : 'Activate'}
              </button>
              <button onClick={regenerate} className="btn-secondary text-sm text-rose-600 dark:text-rose-400">
                <RefreshCw className="w-4 h-4" /> Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
