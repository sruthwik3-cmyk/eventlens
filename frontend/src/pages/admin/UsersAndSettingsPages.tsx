import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Users, KeyRound, Trash2, Copy, Ban } from 'lucide-react';
import { api } from '../../services/api';
import { UserProfile } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface InviteCodeItem {
  id: string;
  code_prefix: string;
  label?: string | null;
  role: string;
  max_uses: number;
  used_count: number;
  expires_at?: string | null;
  is_revoked: boolean;
  created_at: string;
  plaintext_code?: string | null;
}

export function UserManagementPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [codes, setCodes] = useState<InviteCodeItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState(1);
  const [newExpiry, setNewExpiry] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  const loadAll = () => {
    api
      .get<UserProfile[]>('/auth/users')
      .then((r) => {
        setUsers(r.data);
        setError(null);
      })
      .catch((err) => setError(err.message));

    api
      .get<InviteCodeItem[]>('/auth/invite-codes')
      .then((r) => setCodes(r.data))
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const generateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post<InviteCodeItem>('/auth/invite-codes', {
        label: newLabel.trim() || undefined,
        role: 'admin',
        max_uses: newMaxUses,
        expires_at: newExpiry ? new Date(newExpiry).toISOString() : undefined,
      });
      setCreatedCode(data.plaintext_code || null);
      setNewLabel('');
      setNewMaxUses(1);
      setNewExpiry('');
      showToast('Invitation code created. Copy it now — it will not be shown again.', 'success');
      loadAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const revokeCode = async (id: string) => {
    if (!window.confirm('Revoke this invitation code immediately?')) return;
    try {
      await api.delete(`/auth/invite-codes/${id}`);
      showToast('Invitation code revoked.', 'success');
      loadAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  if (!user?.is_platform_admin || error) {
    return (
      <div className="card-surface p-10 text-center space-y-2 max-w-xl">
        <ShieldCheck className="w-8 h-8 mx-auto text-amber-500" />
        <h2 className="font-semibold text-lg">Administrator Access Required</h2>
        <p className="text-sm text-slate-500">
          {error || 'User directory and invitation code management are restricted to authorized platform administrators.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-brand-500/10 text-brand-500 flex items-center justify-center">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">User Management & Invite Codes</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Authorized platform administrator console for accounts and organizer invitation codes.
          </p>
        </div>
      </div>

      {/* Invite Codes */}
      <div className="card-surface p-6 space-y-5">
        <h2 className="font-semibold flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-brand-500" /> Organizer Invitation Codes
        </h2>
        <form onSubmit={generateCode} className="grid sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Label (optional)</label>
            <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g., CSE Dept" className="input-field text-xs" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Max Uses</label>
            <input type="number" min={1} max={500} value={newMaxUses} onChange={(e) => setNewMaxUses(Number(e.target.value))} className="input-field text-xs" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Expires (optional)</label>
            <input type="datetime-local" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} className="input-field text-xs" />
          </div>
          <button type="submit" className="btn-primary text-xs py-2.5">Generate Code</button>
        </form>

        {createdCode && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-semibold text-emerald-500">New Invitation Code (shown once only!):</p>
              <code className="font-mono text-sm font-bold">{createdCode}</code>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(createdCode);
                showToast('Copied invite code.', 'success');
              }}
              className="btn-secondary text-xs py-1.5"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 uppercase text-slate-500">
                <th className="py-2 pr-4">Prefix</th>
                <th className="py-2 pr-4">Label</th>
                <th className="py-2 pr-4">Usage</th>
                <th className="py-2 pr-4">Expires</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {codes.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 pr-4 font-mono">{c.code_prefix}...</td>
                  <td className="py-2 pr-4">{c.label || '—'}</td>
                  <td className="py-2 pr-4">{c.used_count} / {c.max_uses}</td>
                  <td className="py-2 pr-4 text-slate-500">{c.expires_at ? new Date(c.expires_at).toLocaleString() : 'Never'}</td>
                  <td className="py-2 pr-4">
                    <span className={c.is_revoked ? 'text-rose-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                      {c.is_revoked ? 'Revoked' : 'Active'}
                    </span>
                  </td>
                  <td className="py-2 text-right">
                    {!c.is_revoked && (
                      <button onClick={() => revokeCode(c.id)} className="text-rose-500 hover:underline inline-flex items-center gap-1">
                        <Ban className="w-3 h-3" /> Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {codes.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">No invitation codes issued yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users Directory */}
      <div className="card-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-zinc-950">
                <th className="px-5 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Biometric Consent</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3 text-slate-500">{u.email}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        u.is_platform_admin
                          ? 'bg-amber-500/15 text-amber-500'
                          : u.role === 'admin'
                          ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
                          : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {u.is_platform_admin ? 'platform admin' : u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">{u.biometric_consent ? 'Given' : 'Not yet'}</td>
                  <td className="px-5 py-3 text-xs text-emerald-500 font-semibold">{u.is_active ? 'Active' : 'Inactive'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [health, setHealth] = useState<any>(null);
  const [actionFilter, setActionFilter] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      action: string;
      summary: string;
      ip_address?: string | null;
      created_at: string;
    }>
  >([]);

  const loadLogs = () => {
    const endpoint = user?.is_platform_admin
      ? `/auth/audit-logs/platform${actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : ''}`
      : '/events/audit-logs/all';
    api.get(endpoint).then((r) => setAuditLogs(r.data)).catch(() => {});
  };

  useEffect(() => {
    api.get('/health').then((r) => setHealth(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    loadLogs();
  }, [user?.is_platform_admin, actionFilter]);

  const handleDeleteAccount = async () => {
    const confirmed = window.prompt(
      'This permanently deletes your account, ALL your events, photographs, embeddings, and Google Drive connection.\nType DELETE to confirm:'
    );
    if (confirmed !== 'DELETE') return;
    setDeleting(true);
    try {
      const { data } = await api.delete('/auth/account');
      showToast(data.message, 'success');
      logout();
      navigate('/');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filteredLogs = !user?.is_platform_admin && actionFilter
    ? auditLogs.filter((l) => l.action.includes(actionFilter.toUpperCase()))
    : auditLogs;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">System Settings & Audit Logs</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Active runtime configuration, database dialect, privacy deletion, and security audit trail.
        </p>
      </div>

      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="w-5 h-5 text-emerald-500" /> Environment Health
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <p className="text-xs text-slate-500">Signed-in Account</p>
            <p className="font-semibold mt-1">{user?.full_name}</p>
            <p className="text-xs text-slate-500">
              {user?.email} · {user?.is_platform_admin ? 'Platform Admin' : 'Organizer'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <p className="text-xs text-slate-500">Database Dialect</p>
            <p className="font-mono font-semibold mt-1 uppercase">{health?.database_dialect || '—'}</p>
            <p className="text-xs text-slate-500">Environment: {health?.environment || '—'}</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <p className="text-xs text-slate-500">Google Drive OAuth</p>
            <p className="font-semibold mt-1">{health?.google_drive_configured ? 'Configured' : 'Not Configured'}</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <p className="text-xs text-slate-500">Face Model Backend</p>
            <p className="font-mono font-semibold mt-1">{health?.face_model?.model_name || '—'}</p>
          </div>
        </div>
      </div>

      {/* Audit Log Viewer */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">
              {user?.is_platform_admin ? 'Platform Security Audit Log' : 'My Event Security Audit Log'}
            </h2>
            <p className="text-xs text-slate-500">{filteredLogs.length} entries (zero biometrics or secrets logged)</p>
          </div>
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="Filter by action (e.g. EVENT_DELETED)"
            className="input-field sm:w-64 text-xs"
          />
        </div>
        {filteredLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No matching audit events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 uppercase text-slate-500">
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Summary</th>
                  <th className="py-2 pr-4">IP</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                {filteredLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-4 font-mono font-semibold text-brand-500 whitespace-nowrap">{l.action}</td>
                    <td className="py-2 pr-4 text-slate-600 dark:text-zinc-300">{l.summary}</td>
                    <td className="py-2 pr-4 font-mono text-slate-500 whitespace-nowrap">{l.ip_address || '—'}</td>
                    <td className="py-2 text-slate-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Danger Zone: Organizer Data Deletion */}
      <div className="card-surface p-6 border border-rose-500/30 space-y-3">
        <h2 className="font-semibold text-rose-500 flex items-center gap-2">
          <Trash2 className="w-4 h-4" /> Delete Organizer Account & All Data
        </h2>
        <p className="text-xs text-slate-500">
          Permanently deletes your account, all owned events, private stored photographs, facial embeddings, QR tokens,
          and Google Drive OAuth credentials. This action cannot be undone.
        </p>
        <button
          onClick={handleDeleteAccount}
          disabled={deleting}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {deleting ? 'Deleting...' : 'Delete My Account & All Biometric Data'}
        </button>
      </div>
    </div>
  );
}
