import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Upload } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const categories = ['College Fest', 'Cultural Event', 'Farewell Party', 'Wedding', 'Tech Summit', 'Sports Meet', 'Workshop', 'Other'];

export function CreateEventPage() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('College Fest');
  const [eventDate, setEventDate] = useState('');
  const [accessType, setAccessType] = useState<'public' | 'private'>('public');
  const [visibility, setVisibility] = useState<'published' | 'draft'>('published');
  const [passcode, setPasscode] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data: ev } = await api.post('/events', {
        name,
        description: description || undefined,
        location: location || undefined,
        category,
        event_date: eventDate || undefined,
        access_type: accessType,
        visibility,
        passcode: accessType === 'private' && passcode ? passcode : undefined,
      });

      if (coverFile) {
        const fd = new FormData();
        fd.append('file', coverFile);
        await api.post(`/events/${ev.id}/cover`, fd);
      }

      showToast(`Event "${ev.name}" created with QR code!`, 'success');
      navigate(`/admin/qr?event=${ev.id}`);
    } catch (err: any) {
      showToast(err.message || 'Could not create event.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold">Create New Event</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          A collision-resistant Event ID and unique scannable QR code will be generated automatically.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface p-6 sm:p-8 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Event Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., MLRIT Annual Fest 2027"
              className="input-field"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Annual cultural and technical festival..."
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Location</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="MLR Institute of Technology"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field">
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Event Date</label>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="input-field" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Visibility</label>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as any)} className="input-field">
              <option value="published">Published (Visible in Explore)</option>
              <option value="draft">Draft (Admin only)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Access Type</label>
            <select value={accessType} onChange={(e) => setAccessType(e.target.value as any)} className="input-field">
              <option value="public">Public QR Access</option>
              <option value="private">Private (Passcode Protected)</option>
            </select>
          </div>

          {accessType === 'private' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Event Passcode</label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Attendees enter this passcode"
                className="input-field"
              />
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">Cover Image (optional)</label>
            <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 dark:border-zinc-700 p-5 cursor-pointer hover:border-brand-500 transition-colors text-sm text-slate-500">
              <Upload className="w-4 h-4" />
              <span>{coverFile ? coverFile.name : 'Choose JPG, PNG, or WebP cover image'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={() => navigate('/admin/events')} className="btn-secondary text-sm">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary text-sm">
            <CalendarPlus className="w-4 h-4" />
            {submitting ? 'Creating...' : 'Create Event & Generate QR'}
          </button>
        </div>
      </form>
    </div>
  );
}
