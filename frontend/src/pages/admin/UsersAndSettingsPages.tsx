import React, { useEffect, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import { api } from '../../services/api';
import { UserProfile } from '../../types';
import { useAuth } from '../../context/AuthContext';

export function UserManagementPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    api.get<UserProfile[]>('/auth/users').then((r) => setUsers(r.data)).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-brand-500/10 text-brand-500 flex items-center justify-center">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">User Management</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">All registered organizer and attendee accounts.</p>
        </div>
      </div>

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
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      u.role === 'admin' ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400' : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                    }`}>
                      {u.role}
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
  const { user } = useAuth();
  const [health, setHealth] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{
    id: string;
    action: string;
    summary: string;
    ip_address?: string | null;
    created_at: string;
  }>>([]);

  useEffect(() => {
    api.get('/health').then((r) => setHealth(r.data)).catch(() => {});
    api.get('/events/audit-logs/all').then((r) => setAuditLogs(r.data)).catch(() => {});
  }, []);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">System Settings & Audit Logs</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">Active runtime configuration, database dialect, and security audit trail.</p>
      </div>

      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="w-5 h-5 text-emerald-500" /> Environment Health
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <p className="text-xs text-slate-500">Signed-in Admin</p>
            <p className="font-semibold mt-1">{user?.full_name}</p>
            <p className="text-xs text-slate-500">{user?.email}</p>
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

      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Security Audit Log</h2>
          <span className="text-xs text-slate-500">{auditLogs.length} recent entries</span>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No audit events recorded yet.</p>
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
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-4 font-mono font-semibold text-brand-500">{l.action}</td>
                    <td className="py-2 pr-4 text-slate-600 dark:text-zinc-300">{l.summary}</td>
                    <td className="py-2 pr-4 font-mono text-slate-500">{l.ip_address || '—'}</td>
                    <td className="py-2 text-slate-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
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
