import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  HardDriveDownload,
  Link2,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  ArrowRight,
  Unlink,
  Clock,
} from 'lucide-react';
import { api } from '../../services/api';
import { EventItem } from '../../types';
import { useToast } from '../../context/ToastContext';

interface DriveStatus {
  oauth_configured: boolean;
  connected: boolean;
  token_expired?: boolean;
  has_refresh_token?: boolean;
  google_email?: string | null;
  redirect_uri: string;
  required_env_vars: string[];
}

interface ImportReport {
  import_id?: string | null;
  folder_name?: string;
  status?: string;
  total_files: number;
  imported_files: number;
  skipped_duplicates: number;
  failed_files: number;
  errors: string[];
  message?: string;
  job_id?: string | null;
}

interface ImportHistoryItem {
  id: string;
  event_id: string;
  folder_id: string;
  folder_name?: string | null;
  status: string;
  total_files: number;
  imported_files: number;
  skipped_duplicates: number;
  failed_files: number;
  error_log: string[];
  created_at: string;
}

export function GoogleDriveImportPage() {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [folderInput, setFolderInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [lastReport, setLastReport] = useState<ImportReport | null>(null);
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const loadStatusAndHistory = () => {
    api
      .get<DriveStatus>('/google-drive/status')
      .then((res) => {
        setStatus(res.data);
        if (res.data.connected) {
          api
            .get('/google-drive/folders')
            .then((fr) => setFolders(fr.data.folders || []))
            .catch(() => setFolders([]));
        } else {
          setFolders([]);
        }
      })
      .catch(() => {});

    api
      .get<ImportHistoryItem[]>('/google-drive/imports')
      .then((r) => setHistory(r.data))
      .catch(() => {});
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const connected = params.get('connected');
    const driveError = params.get('drive_error');
    if (connected === 'true') {
      showToast('Google Drive connected successfully!', 'success');
      navigate(location.pathname, { replace: true });
    } else if (driveError) {
      showToast(driveError, 'error');
      navigate(location.pathname, { replace: true });
    }
  }, [location.search]);

  useEffect(() => {
    loadStatusAndHistory();
    api.get<EventItem[]>('/events').then((res) => {
      setEvents(res.data);
      if (res.data.length > 0) setSelectedEvent(res.data[0].id);
    });
  }, []);

  const connectDrive = async () => {
    try {
      const { data } = await api.get('/google-drive/connect');
      window.location.href = data.auth_url;
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const disconnectDrive = async () => {
    if (!window.confirm('Disconnect your Google Drive account from EventLens?')) return;
    try {
      await api.post('/google-drive/disconnect');
      showToast('Google Drive disconnected.', 'info');
      loadStatusAndHistory();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const startImport = async () => {
    if (!selectedEvent || !folderInput.trim()) {
      showToast('Select an event and enter or pick a Drive folder or image file URL.', 'error');
      return;
    }
    setImporting(true);
    setLastReport(null);
    try {
      const { data } = await api.post<ImportReport>(
        `/google-drive/import?event_id=${encodeURIComponent(selectedEvent)}&folder_url_or_id=${encodeURIComponent(folderInput.trim())}`
      );
      setLastReport(data);
      if (data.total_files === 0) {
        showToast(data.message || 'No supported image files found at that Google Drive link.', 'info');
      } else if (data.imported_files === 0 && data.failed_files > 0) {
        showToast(`Import failed: 0 imported, ${data.failed_files} failed.`, 'error');
      } else if (data.failed_files > 0) {
        showToast(
          `Partially imported ${data.imported_files} photo(s); ${data.failed_files} failed, ${data.skipped_duplicates} duplicate(s) skipped.`,
          'info'
        );
      } else {
        showToast(
          `Imported ${data.imported_files} photo(s)${data.skipped_duplicates ? ` (${data.skipped_duplicates} duplicate(s) skipped)` : ''}.`,
          'success'
        );
      }
      loadStatusAndHistory();
    } catch (err: any) {
      showToast(err.message || 'Google Drive import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">Google Drive Import</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Connect your Google account via OAuth 2.0 to securely import authorized event folders or individual image files.
        </p>
      </div>

      {/* Status Card */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                status?.connected ? 'bg-emerald-500/10 text-emerald-500' : 'bg-brand-500/10 text-brand-500'
              }`}
            >
              <HardDriveDownload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold">Google OAuth 2.0 Connection</h3>
              <p className="text-xs text-slate-500">
                {status?.connected
                  ? `Connected as ${status.google_email || 'Google Account'}${status.has_refresh_token ? ' (auto-refresh enabled)' : ''}`
                  : status?.oauth_configured
                  ? 'Ready to authorize your Google Drive (read-only scope).'
                  : 'OAuth credentials not yet configured in backend environment variables.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status?.connected && (
              <button onClick={disconnectDrive} className="btn-secondary text-sm text-rose-500">
                <Unlink className="w-4 h-4" /> Disconnect
              </button>
            )}
            <button onClick={connectDrive} disabled={!status?.oauth_configured} className="btn-primary text-sm">
              {status?.connected ? <CheckCircle2 className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              {status?.connected ? 'Reconnect Drive' : 'Connect Google Drive'}
            </button>
          </div>
        </div>

        {!status?.oauth_configured && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-4 text-xs text-amber-800 dark:text-amber-300 space-y-2">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Google Drive OAuth Setup Required
            </p>
            <p>
              Create OAuth 2.0 credentials in Google Cloud Console with authorized redirect URI{' '}
              <code className="font-mono px-1 rounded bg-black/10">
                {status?.redirect_uri || 'http://localhost:8000/api/google-drive/callback'}
              </code>{' '}
              and set:
            </p>
            <pre className="font-mono bg-black/10 dark:bg-black/40 p-2.5 rounded-lg overflow-x-auto">
{`GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:8000/api/google-drive/callback`}
            </pre>
            <div className="pt-1">
              <Link to="/admin/photos" className="inline-flex items-center gap-1 font-semibold underline">
                Use Direct Upload or ZIP Upload right now <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Import Form */}
      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-semibold">Import Folder or Image File</h3>
          <Link to="/admin/photos" className="text-xs text-brand-500 hover:underline">
            Prefer Direct / ZIP upload? →
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Target Event</label>
            <select value={selectedEvent} onChange={(e) => setSelectedEvent(e.target.value)} className="input-field">
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({ev.event_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Drive Folder URL, File URL, or ID
            </label>
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/... or /file/d/..."
              className="input-field"
            />
          </div>
        </div>

        {folders.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">Your Authorized Drive Folders:</p>
            <div className="flex flex-wrap gap-2">
              {folders.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFolderInput(f.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    folderInput === f.id
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'border-slate-200 dark:border-zinc-800 hover:border-brand-500'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" /> {f.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={startImport}
          disabled={!status?.connected || importing || !selectedEvent}
          className="btn-primary text-sm"
        >
          <HardDriveDownload className="w-4 h-4" />
          {importing ? 'Importing & Validating Photos...' : 'Start Authorized Import'}
        </button>

        {lastReport && (
          <div className="rounded-xl p-4 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-2 text-xs">
            <p className="font-semibold">
              Import Summary {lastReport.folder_name ? `— ${lastReport.folder_name}` : ''}
            </p>
            <div className="flex flex-wrap gap-4">
              <span>Found: <strong>{lastReport.total_files}</strong></span>
              <span className="text-emerald-500">Imported: <strong>{lastReport.imported_files}</strong></span>
              <span className="text-amber-500">Duplicates skipped: <strong>{lastReport.skipped_duplicates}</strong></span>
              <span className="text-rose-500">Failed: <strong>{lastReport.failed_files}</strong></span>
            </div>
            {lastReport.errors && lastReport.errors.length > 0 && (
              <ul className="list-disc list-inside text-rose-400 space-y-0.5 pt-1 max-h-40 overflow-y-auto">
                {lastReport.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Import History */}
      {history.length > 0 && (
        <div className="card-surface p-6 space-y-4">
          <h3 className="font-semibold flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-500" /> Recent Imports
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 uppercase text-slate-500">
                  <th className="py-2 pr-4">Folder / File</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Imported / Total</th>
                  <th className="py-2 pr-4">Skipped / Failed</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-4 font-medium">{h.folder_name || h.folder_id}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          h.status === 'completed'
                            ? 'bg-emerald-500/10 text-emerald-500'
                            : h.status === 'failed'
                            ? 'bg-rose-500/10 text-rose-500'
                            : 'bg-amber-500/10 text-amber-500'
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      {h.imported_files} / {h.total_files}
                    </td>
                    <td className="py-2.5 pr-4">
                      {h.skipped_duplicates} dup · {h.failed_files} fail
                    </td>
                    <td className="py-2.5 text-slate-500 whitespace-nowrap">
                      {new Date(h.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
