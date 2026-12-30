import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, QrCode, Images, Trash2, Power, ExternalLink, Pencil, X, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../../services/api';
import { EventItem } from '../../types';
import { useToast } from '../../context/ToastContext';

const categories = ['College Fest', 'Cultural Event', 'Farewell Party', 'Wedding', 'Tech Summit', 'Sports Meet', 'Workshop', 'Other'];

export function ManageEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    location: '',
    category: 'College Fest',
    event_date: '',
    visibility: 'published' as 'published' | 'draft' | 'archived',
    access_type: 'public' as 'public' | 'private',
    passcode: '',
    expires_at: '',
    allowed_email_domain: '',
    max_searches_per_ip: 40,
    retention_days: 30,
    biometric_retention_days: 30,
    allow_downloads: true,
  });
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const load = () => {
    setLoading(true);
    api
      .get<EventItem[]>('/events')
      .then((res) => setEvents(res.data))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openEdit = (ev: EventItem) => {
    setEditing(ev);
    setShowAdvanced(false);
    setEditForm({
      name: ev.name,
      description: ev.description || '',
      location: ev.location || '',
      category: ev.category || 'College Fest',
      event_date: ev.event_date || '',
      visibility: ev.visibility,
      access_type: ev.access_type,
      passcode: '',
      expires_at: ev.expires_at ? new Date(ev.expires_at).toISOString().slice(0, 16) : '',
      allowed_email_domain: ev.allowed_email_domain || '',
      max_searches_per_ip: ev.max_searches_per_ip || 40,
      retention_days: ev.retention_days || 30,
      biometric_retention_days: ev.biometric_retention_days || 30,
      allow_downloads: ev.allow_downloads !== false,
    });
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await api.put(`/events/${editing.id}`, {
        ...editForm,
        passcode: editForm.access_type === 'private' && editForm.passcode.trim() ? editForm.passcode.trim() : undefined,
        event_date: editForm.event_date || null,
        expires_at: editForm.expires_at ? new Date(editForm.expires_at).toISOString() : null,
        allowed_email_domain: editForm.allowed_email_domain.trim() || null,
      });
      showToast('Event updated successfully.', 'success');
      setEditing(null);
      load();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (ev: EventItem) => {
    try {
      await api.put(`/events/${ev.id}`, { is_active: !ev.is_active });
      showToast(`Event ${ev.is_active ? 'deactivated' : 'activated'}.`, 'success');
      load();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const deleteEvent = async (ev: EventItem) => {
    if (!window.confirm(`Delete "${ev.name}" and all its photographs and embeddings?`)) return;
    try {
      await api.delete(`/events/${ev.id}`);
      showToast('Event deleted.', 'success');
      load();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">Manage Events</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Create, activate, manage galleries, and control QR codes.</p>
        </div>
        <Link to="/admin/events/create" className="btn-primary text-sm">
          <PlusCircle className="w-4 h-4" />
          Create Event
        </Link>
      </div>

      {loading ? (
        <div className="card-surface h-48 animate-pulse bg-slate-200 dark:bg-zinc-900" />
      ) : events.length === 0 ? (
        <div className="card-surface p-12 text-center space-y-3">
          <p className="text-slate-500">No events yet. Create your first event to start uploading photographs.</p>
          <Link to="/admin/events/create" className="btn-primary text-sm inline-flex">Create Event</Link>
        </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-zinc-950">
                  <th className="px-5 py-3">Event</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Photos / Faces</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{ev.name}</p>
                      <p className="text-xs text-slate-500">{ev.category} {ev.location ? `· ${ev.location}` : ''}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-brand-600 dark:text-brand-400">{ev.event_code}</td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-semibold">{ev.photo_count}</span> photos ·{' '}
                      <span className="font-semibold">{ev.face_count}</span> faces
                    </td>
                    <td className="px-4 py-3.5 space-x-1.5 whitespace-nowrap">
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                        ev.is_active ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 dark:bg-zinc-800 text-slate-500'
                      }`}>
                        {ev.is_active ? 'Active' : 'Inactive'}
                      </span>
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                        ev.access_type === 'private' ? 'bg-amber-500/10 text-amber-500' : 'bg-indigo-500/10 text-indigo-400'
                      }`}>
                        {ev.access_type === 'private' ? 'Private' : 'Public'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => openEdit(ev)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300" title="Edit Event">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <Link to={`/admin/photos?event=${ev.id}`} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300" title="Photo Gallery">
                          <Images className="w-4 h-4" />
                        </Link>
                        <Link to={`/admin/qr?event=${ev.id}`} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300" title="QR Code">
                          <QrCode className="w-4 h-4" />
                        </Link>
                        {ev.qr_token && (
                          <Link to={`/e/${ev.qr_token}`} target="_blank" className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300" title="Open Customer Event Page">
                            <ExternalLink className="w-4 h-4" />
                          </Link>
                        )}
                        <button onClick={() => toggleActive(ev)} className="p-2 rounded-lg hover:bg-amber-500/10 text-amber-600 dark:text-amber-400" title="Toggle Active">
                          <Power className="w-4 h-4" />
                        </button>
                        <button onClick={() => deleteEvent(ev)} className="p-2 rounded-lg hover:bg-rose-500/10 text-rose-500" title="Delete Event">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="card-surface max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg">Edit Event</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Event Name</label>
              <input required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Description</label>
              <textarea rows={2} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Location</label>
                <input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
                <select value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value })} className="input-field">
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Date</label>
                <input type="date" value={editForm.event_date} onChange={(e) => setEditForm({ ...editForm, event_date: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Visibility</label>
                <select value={editForm.visibility} onChange={(e) => setEditForm({ ...editForm, visibility: e.target.value as any })} className="input-field">
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Access Type</label>
                <select value={editForm.access_type} onChange={(e) => setEditForm({ ...editForm, access_type: e.target.value as any })} className="input-field">
                  <option value="public">Public (Open QR)</option>
                  <option value="private">Private (Passcode)</option>
                </select>
              </div>
              {editForm.access_type === 'private' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {editing?.has_passcode ? 'Reset Passcode (optional)' : 'Set Passcode *'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    required={!editing?.has_passcode}
                    value={editForm.passcode}
                    onChange={(e) => setEditForm({ ...editForm, passcode: e.target.value })}
                    placeholder={editing?.has_passcode ? 'Leave blank to keep current' : 'Min 4 characters'}
                    className="input-field"
                  />
                </div>
              )}
            </div>

            {/* Advanced controls */}
            <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
              <button type="button" onClick={() => setShowAdvanced(v => !v)}
                className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-brand-500 transition-colors">
                {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                Advanced Access Controls
              </button>
              {showAdvanced && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Expiry Date/Time</label>
                    <input type="datetime-local" value={editForm.expires_at}
                      onChange={(e) => setEditForm({ ...editForm, expires_at: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Email Domain (optional)</label>
                    <input type="text" value={editForm.allowed_email_domain} placeholder="mlrit.ac.in"
                      onChange={(e) => setEditForm({ ...editForm, allowed_email_domain: e.target.value })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Max Searches/IP/hr</label>
                    <input type="number" min={1} max={500} value={editForm.max_searches_per_ip}
                      onChange={(e) => setEditForm({ ...editForm, max_searches_per_ip: Number(e.target.value) })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Photo Retention (days)</label>
                    <input type="number" min={1} max={3650} value={editForm.retention_days}
                      onChange={(e) => setEditForm({ ...editForm, retention_days: Number(e.target.value) })} className="input-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Biometric Retention (days)</label>
                    <input type="number" min={1} max={3650} value={editForm.biometric_retention_days}
                      onChange={(e) => setEditForm({ ...editForm, biometric_retention_days: Number(e.target.value) })} className="input-field" />
                  </div>
                  <div className="col-span-2">
                    <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-600 dark:text-zinc-300">
                      <input type="checkbox" checked={editForm.allow_downloads}
                        onChange={(e) => setEditForm({ ...editForm, allow_downloads: e.target.checked })}
                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      Allow attendees to download photographs
                    </label>
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary text-sm">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary text-sm">{saving ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
