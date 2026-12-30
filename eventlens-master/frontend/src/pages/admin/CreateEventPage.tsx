import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarPlus, Upload, ChevronDown, ChevronUp,
  CheckCircle2, Images, HardDriveDownload, QrCode,
  ScanFace, ArrowRight, Info,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const categories = [
  'College Fest', 'Cultural Event', 'Farewell Party', 'Wedding',
  'Tech Summit', 'Sports Meet', 'Workshop', 'Other',
];

/* Workflow steps shown at top */
const workflowSteps = [
  { step: '1', icon: CalendarPlus, label: 'Create Event',    sub: 'Fill details below',       active: true  },
  { step: '2', icon: Images,       label: 'Upload Photos',   sub: 'Photo Gallery page',        active: false },
  { step: '3', icon: ScanFace,     label: 'AI Processes',    sub: 'Auto — runs in background', active: false },
  { step: '4', icon: QrCode,       label: 'Share QR Code',   sub: 'Students scan to find photos', active: false },
];

export function CreateEventPage() {
  const [name, setName]               = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation]       = useState('');
  const [category, setCategory]       = useState('College Fest');
  const [eventDate, setEventDate]     = useState('');
  const [accessType, setAccessType]   = useState<'public' | 'private'>('public');
  const [visibility, setVisibility]   = useState<'published' | 'draft'>('published');
  const [passcode, setPasscode]       = useState('');
  const [coverFile, setCoverFile]     = useState<File | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [expiresAt, setExpiresAt]           = useState('');
  const [allowedEmailDomain, setAllowedEmailDomain] = useState('');
  const [maxSearchesPerIp, setMaxSearchesPerIp]     = useState(40);
  const [retentionDays, setRetentionDays]           = useState(30);
  const [biometricRetentionDays, setBiometricRetentionDays] = useState(30);
  const [allowDownloads, setAllowDownloads]         = useState(true);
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
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        allowed_email_domain: allowedEmailDomain.trim() || undefined,
        max_searches_per_ip: maxSearchesPerIp,
        retention_days: retentionDays,
        biometric_retention_days: biometricRetentionDays,
        allow_downloads: allowDownloads,
      });

      if (coverFile) {
        const fd = new FormData();
        fd.append('file', coverFile);
        await api.post(`/events/${ev.id}/cover`, fd).catch(() => {});
      }

      showToast(`Event "${ev.name}" created! Now upload your photos.`, 'success');
      /* ➜ Go directly to photo gallery for this event so organizer uploads photos next */
      navigate(`/admin/photos?event=${ev.id}`);
    } catch (err: any) {
      showToast(err.message || 'Could not create event.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">

      {/* ── Page header ── */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">Create New Event</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Step 1 of 4 — Fill in event details. You will upload photos on the next screen.
        </p>
      </div>

      {/* ── Workflow progress bar ── */}
      <div className="rounded-2xl p-5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">Complete Setup Workflow</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {workflowSteps.map((w, i) => (
            <div key={w.step} className="flex items-start gap-3 p-3 rounded-xl transition-all"
              style={{
                background: w.active ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.02)',
                border: w.active ? '1px solid rgba(99,102,241,0.35)' : '1px solid rgba(255,255,255,0.05)',
              }}>
              <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-sm font-black"
                style={{
                  background: w.active ? 'linear-gradient(135deg,#6366f1,#4f46e5)' : 'rgba(255,255,255,0.05)',
                  color: w.active ? 'white' : 'rgba(255,255,255,0.3)',
                }}>
                {w.active ? <w.icon className="w-4 h-4" /> : w.step}
              </div>
              <div>
                <p className="text-xs font-bold" style={{ color: w.active ? '#a5b4fc' : 'rgba(255,255,255,0.4)' }}>
                  {w.label}
                </p>
                <p className="text-[11px] text-zinc-600">{w.sub}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Photo upload info box ── */}
      <div className="rounded-2xl p-4 flex items-start gap-3"
        style={{ background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)' }}>
        <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
        <div className="text-sm text-blue-200 leading-relaxed">
          <strong>Photos are uploaded separately after creating the event.</strong>{' '}
          Once you click "Create Event", you'll be taken to the Photo Gallery where you can:
          <ul className="mt-2 space-y-1 text-blue-300 text-xs">
            <li className="flex items-center gap-1.5">
              <Images className="w-3.5 h-3.5" />
              <strong>Direct Upload</strong> — drag &amp; drop JPG/PNG/ZIP (hundreds of photos at once)
            </li>
            <li className="flex items-center gap-1.5">
              <HardDriveDownload className="w-3.5 h-3.5" />
              <strong>Google Drive Import</strong> — connect your Drive and pick a folder with thousands of photos
            </li>
          </ul>
        </div>
      </div>

      {/* ── Event details form ── */}
      <form onSubmit={handleSubmit} className="rounded-2xl p-6 sm:p-8 space-y-5"
        style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>

        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <CalendarPlus className="w-4 h-4 text-brand-400" />
          Event Details
        </h2>

        <div className="grid sm:grid-cols-2 gap-4">

          {/* Event name */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Event Name *</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g., MLRIT Annual Fest 2027"
              className="input-field" />
          </div>

          {/* Description */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Description</label>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the event..."
              className="input-field resize-none" />
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Location</label>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)}
              placeholder="MLR Institute of Technology"
              className="input-field" />
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field">
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Date */}
          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Event Date</label>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="input-field" />
          </div>

          {/* Visibility */}
          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Visibility</label>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as any)} className="input-field">
              <option value="published">Published</option>
              <option value="draft">Draft (admin only)</option>
            </select>
          </div>

          {/* Access type */}
          <div className="sm:col-span-2 space-y-3">
            <label className="block text-xs font-semibold text-zinc-400">Access Type</label>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => { setAccessType('public'); setPasscode(''); }}
                className="text-left p-4 rounded-xl transition-all border"
                style={{
                  background: accessType === 'public' ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.02)',
                  borderColor: accessType === 'public' ? 'rgba(99,102,241,0.55)' : 'rgba(255,255,255,0.08)',
                }}>
                <p className="text-sm font-bold text-white">Public QR Access</p>
                <p className="text-xs text-zinc-400 mt-1">Anyone with the event QR code or link can directly search for their photos. No passcode required.</p>
              </button>
              <button
                type="button"
                onClick={() => setAccessType('private')}
                className="text-left p-4 rounded-xl transition-all border"
                style={{
                  background: accessType === 'private' ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.02)',
                  borderColor: accessType === 'private' ? 'rgba(99,102,241,0.55)' : 'rgba(255,255,255,0.08)',
                }}>
                <p className="text-sm font-bold text-white">Private (Passcode Protected)</p>
                <p className="text-xs text-zinc-400 mt-1">Visitors must enter your event passcode before searching or downloading photos.</p>
              </button>
            </div>
          </div>

          {/* Passcode */}
          {accessType === 'private' && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Event Passcode * (min 4 characters)</label>
              <input
                type="password"
                required
                minLength={4}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="e.g., MLRIT2027 (stored securely hashed)"
                className="input-field"
              />
              <p className="text-[11px] text-zinc-500 mt-1">Hashed securely on the backend and never placed inside the QR code or URL.</p>
            </div>
          )}

          {/* Cover image */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Cover Image (optional)</label>
            <label className="flex items-center justify-center gap-2 rounded-xl cursor-pointer transition-colors p-5 text-sm text-zinc-500 hover:text-zinc-300"
              style={{ border: '2px dashed rgba(255,255,255,0.1)' }}>
              <Upload className="w-4 h-4" />
              {coverFile ? coverFile.name : 'Choose JPG, PNG, or WebP cover image'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                onChange={(e) => setCoverFile(e.target.files?.[0] || null)} />
            </label>
          </div>
        </div>

        {/* Advanced controls toggle */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }} className="pt-4">
          <button type="button" onClick={() => setShowAdvanced((v) => !v)}
            className="flex items-center gap-2 text-sm font-semibold text-zinc-400 hover:text-brand-400 transition-colors">
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            Advanced Access Controls (optional)
          </button>

          {showAdvanced && (
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Event Expiry</label>
                <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="input-field" />
                <p className="text-[11px] text-zinc-600 mt-1">QR searches disabled after this time.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Restrict to Email Domain</label>
                <input type="text" value={allowedEmailDomain} onChange={(e) => setAllowedEmailDomain(e.target.value)}
                  placeholder="mlrit.ac.in" className="input-field" />
                <p className="text-[11px] text-zinc-600 mt-1">Only @domain emails may search.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Max Searches per IP/hour</label>
                <input type="number" min={1} max={500} value={maxSearchesPerIp}
                  onChange={(e) => setMaxSearchesPerIp(Number(e.target.value))} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Photograph Retention (days)</label>
                <input type="number" min={1} max={3650} value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Biometric Data Retention (days)</label>
                <input type="number" min={1} max={3650} value={biometricRetentionDays}
                  onChange={(e) => setBiometricRetentionDays(Number(e.target.value))} className="input-field" />
                <p className="text-[11px] text-zinc-600 mt-1">Selfies are deleted immediately in memory; this controls stored face embeddings.</p>
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={allowDownloads} onChange={(e) => setAllowDownloads(e.target.checked)}
                    className="rounded w-4 h-4 accent-indigo-500" />
                  <span className="text-sm text-zinc-300">Allow attendees to download photographs</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Submit */}
        <div className="flex items-center justify-between gap-3 pt-2">
          <button type="button" onClick={() => navigate('/admin/events')}
            className="btn-secondary text-sm">
            Cancel
          </button>
          <button type="submit" disabled={submitting}
            className="btn-primary text-sm px-6 py-2.5">
            <CalendarPlus className="w-4 h-4" />
            {submitting ? 'Creating Event...' : 'Create Event & Upload Photos →'}
          </button>
        </div>
      </form>

      {/* ── What happens next ── */}
      <div className="rounded-2xl p-5 space-y-4"
        style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest">What Happens After You Click Create?</p>
        <div className="grid sm:grid-cols-3 gap-3">
          {[
            { icon: Images,            color: '#6366f1', title: 'Photo Gallery Opens',  desc: "You'll be taken to the gallery where you can upload all event photos by drag & drop or ZIP." },
            { icon: ScanFace,          color: '#10b981', title: 'AI Runs Automatically', desc: 'Face detection and embedding extraction run in the background. No action needed from you.' },
            { icon: QrCode,            color: '#f59e0b', title: 'QR Code is Ready',      desc: "Once photos are processed, go to QR Code Management to download and share the QR poster." },
          ].map((item) => (
            <div key={item.title} className="flex gap-3 p-3 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: `${item.color}18` }}>
                <item.icon className="w-4 h-4" style={{ color: item.color }} />
              </div>
              <div>
                <p className="text-xs font-bold text-white">{item.title}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
