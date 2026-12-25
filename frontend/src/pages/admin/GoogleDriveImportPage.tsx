import React, { useEffect, useState } from 'react';
import { HardDriveDownload, Link2, CheckCircle2, AlertTriangle, FolderOpen, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { EventItem } from '../../types';
import { useToast } from '../../context/ToastContext';

interface DriveStatus {
  oauth_configured: boolean;
  connected: boolean;
  google_email?: string | null;
  redirect_uri: string;
  required_env_vars: string[];
}

export function GoogleDriveImportPage() {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [folderInput, setFolderInput] = useState('');
  const [importing, setImporting] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    api.get<DriveStatus>('/google-drive/status').then((res) => {
      setStatus(res.data);
      if (res.data.connected) {
        api.get('/google-drive/folders').then((fr) => setFolders(fr.data.folders || [])).catch(() => {});
      }
    }).catch(() => {});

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

  const startImport = async () => {
    if (!selectedEvent || !folderInput.trim()) {
      showToast('Select an event and enter or pick a Drive folder.', 'error');
      return;
    }
    setImporting(true);
    try {
      const { data } = await api.post(
        `/google-drive/import?event_id=${encodeURIComponent(selectedEvent)}&folder_url_or_id=${encodeURIComponent(folderInput.trim())}`
      );
      showToast(`Imported ${data.imported_files} photos (${data.skipped_duplicates} duplicates skipped).`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">Google Drive Import</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Connect your Google account via OAuth 2.0 to securely import authorized event folders.
        </p>
      </div>

      {/* Status Card */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${
              status?.connected ? 'bg-emerald-500/10 text-emerald-500' : 'bg-brand-500/10 text-brand-500'
            }`}>
              <HardDriveDownload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold">Google OAuth 2.0 Connection</h3>
              <p className="text-xs text-slate-500">
                {status?.connected
                  ? `Connected as ${status.google_email || 'Google Account'}`
                  : status?.oauth_configured
                  ? 'Ready to authorize your Google Drive (read-only scope).'
                  : 'OAuth credentials not yet configured in backend .env'}
              </p>
            </div>
          </div>

          <button onClick={connectDrive} disabled={!status?.oauth_configured} className="btn-primary text-sm">
            {status?.connected ? <CheckCircle2 className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            {status?.connected ? 'Reconnect Drive' : 'Connect Google Drive'}
          </button>
        </div>

        {!status?.oauth_configured && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-4 text-xs text-amber-800 dark:text-amber-300 space-y-2">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Google Drive OAuth Setup Required
            </p>
            <p>
              To enable private Google Drive folder imports, create OAuth 2.0 credentials in Google Cloud Console
              with redirect URI <code className="font-mono px-1 rounded bg-black/10">{status?.redirect_uri || 'http://localhost:8000/api/google-drive/callback'}</code> and add these variables to <code className="font-mono">.env</code>:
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
        <h3 className="font-semibold">Import Authorized Folder</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Target Event</label>
            <select value={selectedEvent} onChange={(e) => setSelectedEvent(e.target.value)} className="input-field">
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Drive Folder URL or Folder ID</label>
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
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
          {importing ? 'Importing Photos...' : 'Start Authorized Import'}
        </button>
      </div>
    </div>
  );
}
