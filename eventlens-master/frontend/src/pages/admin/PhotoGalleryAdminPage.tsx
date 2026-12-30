import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Upload, Cpu, Trash2, Tag, RefreshCw, X,
  HardDriveDownload, Images, FolderOpen, FileArchive,
  CheckCircle2, AlertCircle, Loader2, ScanFace, Info,
} from 'lucide-react';
import { api, assetUrl, getWsUrl } from '../../services/api';
import { EventItem, PhotographItem } from '../../types';
import { useToast } from '../../context/ToastContext';

interface FaceItem {
  id: string;
  bbox_x: number; bbox_y: number; bbox_w: number; bbox_h: number;
  confidence: number; blur_score: number | null;
  quality_score: number | null; cluster_id: number | null; label: string | null;
}

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  completed:  { bg: 'rgba(16,185,129,0.15)',  color: '#6ee7b7', label: 'Done' },
  no_faces:   { bg: 'rgba(100,116,139,0.15)', color: '#94a3b8', label: 'No Faces' },
  failed:     { bg: 'rgba(239,68,68,0.15)',   color: '#fca5a5', label: 'Failed' },
  processing: { bg: 'rgba(245,158,11,0.15)',  color: '#fcd34d', label: 'Processing' },
  pending:    { bg: 'rgba(99,102,241,0.15)',  color: '#a5b4fc', label: 'Pending' },
};

export function PhotoGalleryAdminPage() {
  const [params, setParams] = useSearchParams();
  const [events, setEvents]           = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<string>(params.get('event') || '');
  const [photos, setPhotos]           = useState<PhotographItem[]>([]);
  const [loading, setLoading]         = useState(false);
  const [uploading, setUploading]     = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [processMsg, setProcessMsg]   = useState<string | null>(null);
  const [processProgress, setProcessProgress] = useState<{ processed: number; total: number } | null>(null);
  const [retryingId, setRetryingId]   = useState<string | null>(null);
  const [dragActive, setDragActive]   = useState(false);
  const [inspectPhoto, setInspectPhoto] = useState<PhotographItem | null>(null);
  const [faces, setFaces]             = useState<FaceItem[]>([]);
  const [labelInputs, setLabelInputs] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  /* Load events list */
  useEffect(() => {
    api.get<EventItem[]>('/events').then((res) => {
      setEvents(res.data);
      if (!selectedEvent && res.data.length > 0) {
        setSelectedEvent(params.get('event') || res.data[0].id);
      }
    });
  }, []);

  /* Load photos + WebSocket on event change */
  const loadPhotos = (evId: string, silent = false) => {
    if (!evId) return;
    if (!silent) setLoading(true);
    api.get<PhotographItem[]>(`/events/${evId}/photos`)
      .then((res) => setPhotos(res.data))
      .catch((err) => {
        if (!silent) showToast(err.message, 'error');
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  /* Auto-poll whenever any photo is pending or processing (fallback if WebSocket drops on mobile) */
  useEffect(() => {
    if (!selectedEvent) return;
    const hasInFlight = photos.some(
      (p) => p.processing_status === 'pending' || p.processing_status === 'processing'
    );
    if (!hasInFlight) return;
    const timer = setInterval(() => {
      loadPhotos(selectedEvent, true);
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedEvent, photos]);

  useEffect(() => {
    if (!selectedEvent) return;
    setParams({ event: selectedEvent }, { replace: true });
    loadPhotos(selectedEvent);

    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(getWsUrl(`events/${selectedEvent}`));
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'processing_progress') {
            setProcessMsg(`Processing ${msg.processed}/${msg.total} photos · ${msg.faces_found ?? 0} faces found`);
            setProcessProgress({ processed: msg.processed, total: msg.total });
            loadPhotos(selectedEvent, true);
          } else if (msg.type === 'processing_complete') {
            setProcessMsg(msg.message);
            setProcessProgress(null);
            showToast(msg.message, msg.status === 'failed' ? 'error' : 'success');
            loadPhotos(selectedEvent, true);
            setTimeout(() => setProcessMsg(null), 5000);
          }
        } catch {}
      };
    } catch {}
    return () => ws?.close();
  }, [selectedEvent]);

  /* Upload handler */
  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || !selectedEvent || fileList.length === 0) return;
    setUploading(true);
    setUploadProgress(`Uploading ${fileList.length} file(s)...`);
    const fd = new FormData();
    Array.from(fileList).forEach((f) => fd.append('files', f));
    try {
      const { data } = await api.post(
        `/events/${selectedEvent}/photos/upload?auto_process=true`, fd
      );
      const skipped = data.skipped_duplicates?.length || 0;
      setUploadProgress(null);
      showToast(
        `✅ Uploaded ${data.uploaded_count} photo(s)${skipped ? ` · ${skipped} duplicate(s) skipped` : ''}. Face AI started!`,
        'success'
      );
      if (data.errors?.length) showToast(`${data.errors.length} file(s) failed.`, 'error');
      loadPhotos(selectedEvent);
    } catch (err: any) {
      setUploadProgress(null);
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  /* Delete photo */
  const deletePhoto = async (photo: PhotographItem) => {
    if (!window.confirm(`Delete "${photo.original_filename}"?`)) return;
    try {
      await api.delete(`/photos/${photo.id}`);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      showToast('Photo deleted.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  /* Retry single photo */
  const retrySinglePhoto = async (photo: PhotographItem) => {
    setRetryingId(photo.id);
    try {
      const { data } = await api.post(`/photos/${photo.id}/process`);
      if (data.status === 'failed') {
        showToast(`Retry failed: ${data.error || 'Unknown error'}`, 'error');
      } else {
        showToast(`Processed "${photo.original_filename}" — ${data.face_count} face(s) detected.`, 'success');
      }
      loadPhotos(selectedEvent, true);
    } catch (err: any) {
      showToast(err.message || 'Retry failed.', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  /* Reprocess pending */
  const reprocessPending = async () => {
    if (!selectedEvent) return;
    try {
      const { data } = await api.post(`/events/${selectedEvent}/process?reprocess_all=false`);
      showToast(data.job_id ? `Queued ${data.total} photo(s) for processing.` : data.message, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  /* Inspect faces */
  const openInspect = async (photo: PhotographItem) => {
    setInspectPhoto(photo);
    try {
      const { data } = await api.get<FaceItem[]>(`/photos/${photo.id}/faces`);
      setFaces(data);
      const map: Record<string, string> = {};
      data.forEach((f) => { map[f.id] = f.label || ''; });
      setLabelInputs(map);
    } catch { setFaces([]); }
  };

  const saveLabel = async (faceId: string) => {
    const lbl = (labelInputs[faceId] || '').trim();
    if (!lbl) return;
    try {
      await api.patch(`/dmml/faces/${faceId}/label?label=${encodeURIComponent(lbl)}`);
      showToast('Label saved for DMML evaluation.', 'success');
      setFaces((prev) => prev.map((f) => (f.id === faceId ? { ...f, label: lbl } : f)));
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  /* Stats */
  const totalPhotos = photos.length;
  const donePhotos  = photos.filter((p) => p.processing_status === 'completed').length;
  const pendingPhotos = photos.filter((p) => ['pending','processing'].includes(p.processing_status)).length;
  const failedPhotos = photos.filter((p) => p.processing_status === 'failed').length;

  /* ─────────────────────────────────────────── */
  return (
    <div className="space-y-6">

      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">Photo Gallery &amp; Upload</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Upload your event photos here — drag &amp; drop, ZIP archive, or use Google Drive Import.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={selectedEvent} onChange={(e) => setSelectedEvent(e.target.value)}
            className="input-field w-full sm:w-auto sm:min-w-[220px] text-sm">
            <option value="">Select Event</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_code})</option>
            ))}
          </select>
          <button onClick={reprocessPending} className="btn-secondary text-sm py-2 px-3">
            <Cpu className="w-4 h-4" /> Process Pending
          </button>
          <button onClick={() => loadPhotos(selectedEvent)} className="btn-secondary p-2.5" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Stats row ── */}
      {totalPhotos > 0 && (
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Total',      value: totalPhotos,                       color: '#818cf8' },
            { label: 'Processed',  value: donePhotos,                        color: '#6ee7b7' },
            { label: 'Pending',    value: pendingPhotos,                     color: '#fcd34d' },
            { label: 'Failed',     value: failedPhotos,                      color: '#fca5a5' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl p-4 text-center"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <p className="text-2xl font-display font-black text-white">{s.value}</p>
              <p className="text-xs text-zinc-500 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Upload section ── */}
      {selectedEvent && (
        <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid rgba(255,255,255,0.07)' }}>

          {/* Upload header */}
          <div className="px-6 py-4 flex items-center gap-3"
            style={{ background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(99,102,241,0.14)' }}>
              <Upload className="w-4 h-4 text-brand-400" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Upload Event Photos</p>
              <p className="text-xs text-zinc-500">JPG · PNG · WebP · ZIP archive · Thousands of photos supported</p>
            </div>
            <div className="ml-auto">
              <Link to="/admin/drive-import" className="btn-secondary text-xs py-2 px-3 gap-1.5">
                <HardDriveDownload className="w-3.5 h-3.5" />
                Google Drive Import
              </Link>
            </div>
          </div>

          {/* Two upload methods explained */}
          <div className="grid sm:grid-cols-2 gap-px" style={{ background: 'rgba(255,255,255,0.05)' }}>

            {/* Method A: Direct upload */}
            <div className="p-5 space-y-3" style={{ background: 'rgba(9,9,11,0.95)' }}>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black text-white"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#4f46e5)' }}>A</div>
                <p className="text-sm font-bold text-white">Direct Upload</p>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                  style={{ background: 'rgba(16,185,129,0.14)', color: '#6ee7b7' }}>Recommended</span>
              </div>
              <p className="text-xs text-zinc-500">
                Drag &amp; drop individual photos or a <strong className="text-zinc-300">ZIP file</strong> containing
                all event photos. Supports thousands of files.
              </p>
              <ul className="space-y-1 text-xs text-zinc-500">
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> No Google account needed</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Automatic duplicate detection</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Face detection starts immediately</li>
              </ul>
            </div>

            {/* Method B: Google Drive */}
            <div className="p-5 space-y-3" style={{ background: 'rgba(9,9,11,0.95)' }}>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black text-white"
                  style={{ background: 'linear-gradient(135deg,#06b6d4,#0891b2)' }}>B</div>
                <p className="text-sm font-bold text-white">Google Drive Import</p>
              </div>
              <p className="text-xs text-zinc-500">
                Connect your Google account and select any Drive folder. EventLens downloads
                all images from that folder automatically.
              </p>
              <ul className="space-y-1 text-xs text-zinc-500">
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Thousands of photos in one click</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> No re-upload needed</li>
                <li className="flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 text-amber-400" /> Requires Google OAuth setup in .env</li>
              </ul>
              <Link to="/admin/drive-import"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors">
                Go to Google Drive Import →
              </Link>
            </div>
          </div>

          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => { e.preventDefault(); setDragActive(false); handleUpload(e.dataTransfer.files); }}
            onClick={() => fileRef.current?.click()}
            className="mx-5 my-4 rounded-2xl cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-3 p-10 text-center"
            style={{
              border: `2px dashed ${dragActive ? '#6366f1' : 'rgba(255,255,255,0.1)'}`,
              background: dragActive ? 'rgba(99,102,241,0.08)' : 'rgba(255,255,255,0.01)',
            }}>
            {uploading ? (
              <>
                <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
                <p className="text-sm font-semibold text-white">{uploadProgress || 'Uploading...'}</p>
                <p className="text-xs text-zinc-500">Please wait — large batches may take a moment</p>
              </>
            ) : (
              <>
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ background: 'rgba(99,102,241,0.12)' }}>
                  {dragActive
                    ? <FolderOpen className="w-7 h-7 text-brand-400" />
                    : <Upload className="w-7 h-7 text-brand-400" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-white">
                    {dragActive ? 'Drop files here!' : 'Drag & drop photos or click to browse'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    JPG · PNG · WebP · <strong className="text-zinc-300">ZIP archive</strong> (put all photos in a ZIP for bulk upload)
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-zinc-600">
                  <span className="flex items-center gap-1"><FileArchive className="w-3.5 h-3.5" /> ZIP supported</span>
                  <span className="flex items-center gap-1"><Images className="w-3.5 h-3.5" /> Multi-select supported</span>
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Auto duplicate skip</span>
                </div>
              </>
            )}
          </div>

          <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,.zip"
            className="hidden" onChange={(e) => handleUpload(e.target.files)} />
        </div>
      )}

      {/* ── Processing progress ── */}
      {processMsg && (
        <div className="rounded-xl px-4 py-3 text-sm font-medium space-y-2"
          style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)', color: '#a5b4fc' }}>
          <div className="flex items-center gap-2">
            <ScanFace className="w-4 h-4 shrink-0" />
            <span>{processMsg}</span>
          </div>
          {processProgress && processProgress.total > 0 && (
            <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/30">
              <div
                className="h-full rounded-full bg-indigo-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((processProgress.processed / processProgress.total) * 100))}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* ── Empty state ── */}
      {!loading && photos.length === 0 && selectedEvent && (
        <div className="rounded-2xl p-14 text-center space-y-4"
          style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: 'rgba(99,102,241,0.1)' }}>
            <Images className="w-8 h-8 text-zinc-600" />
          </div>
          <p className="text-white font-bold text-lg">No photos yet</p>
          <p className="text-zinc-500 text-sm max-w-sm mx-auto">
            Upload photos above by dragging files or a ZIP archive. Or use Google Drive Import
            to pull from your Drive folder.
          </p>
        </div>
      )}

      {/* ── Photo grid ── */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {[1,2,3,4,5,6,7,8].map((i) => (
            <div key={i} className="rounded-2xl h-48 animate-pulse"
              style={{ background: 'rgba(255,255,255,0.04)' }} />
          ))}
        </div>
      ) : photos.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {photos.map((p) => {
            const st = STATUS_STYLE[p.processing_status] || STATUS_STYLE['pending'];
            return (
              <div key={p.id}
                className="rounded-2xl overflow-hidden group transition-all duration-200 hover:-translate-y-1"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                {/* Thumbnail */}
                <div className="relative h-44 cursor-pointer" onClick={() => openInspect(p)}>
                  <img src={assetUrl(p.thumbnail_url)} alt={p.original_filename}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {/* Status badge */}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{ background: st.bg, color: st.color }}>
                    {st.label}
                  </span>
                  {/* Delete */}
                  <button onClick={(e) => { e.stopPropagation(); deletePhoto(p); }}
                    className="absolute top-2 right-2 p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ background: 'rgba(239,68,68,0.8)' }}>
                    <Trash2 className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
                {/* Info */}
                <div className="px-3 py-2.5 space-y-1">
                  <p className="text-xs font-medium text-zinc-300 truncate">{p.original_filename}</p>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{p.face_count} face{p.face_count !== 1 ? 's' : ''} detected</span>
                    <span>{p.processing_time_ms ? `${p.processing_time_ms.toFixed(0)}ms` : p.source}</span>
                  </div>
                  {p.processing_status === 'failed' && (
                    <div className="space-y-1.5 pt-1">
                      {p.processing_error && (
                        <p className="text-[10px] text-rose-400 line-clamp-2" title={p.processing_error}>
                          {p.processing_error}
                        </p>
                      )}
                      <button
                        onClick={() => retrySinglePhoto(p)}
                        disabled={retryingId === p.id}
                        className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition-colors"
                      >
                        <RefreshCw className={`w-3 h-3 ${retryingId === p.id ? 'animate-spin' : ''}`} />
                        {retryingId === p.id ? 'Retrying...' : 'Retry Processing'}
                      </button>
                    </div>
                  )}
                  {/* Quality warnings */}
                  <div className="flex flex-wrap gap-1">
                    {p.is_near_duplicate && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded"
                        style={{ background: 'rgba(245,158,11,0.15)', color: '#fcd34d' }}>near-dup</span>
                    )}
                    {(p.quality_warnings as string[] | null)?.filter(w => w !== 'no_faces').map(w => (
                      <span key={w} className="text-[10px] px-1.5 py-0.5 rounded"
                        style={{ background: 'rgba(239,68,68,0.12)', color: '#fca5a5' }}>{w}</span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* ── Inspect faces modal ── */}
      {inspectPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)' }}>
          <div className="max-w-4xl w-full max-h-[90vh] overflow-y-auto rounded-2xl p-6 space-y-5"
            style={{ background: '#141418', border: '1px solid rgba(255,255,255,0.1)' }}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg text-white">{inspectPhoto.original_filename}</h3>
                <p className="text-xs text-zinc-500">
                  {inspectPhoto.width}×{inspectPhoto.height} · {inspectPhoto.face_count} face(s) detected · Blur: {inspectPhoto.blur_score ?? '—'}
                </p>
              </div>
              <button onClick={() => setInspectPhoto(null)}
                className="p-2 rounded-xl transition-colors text-zinc-400 hover:text-white"
                style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <img src={assetUrl(inspectPhoto.image_url)} alt="" className="rounded-xl w-full max-h-[400px] object-contain"
                style={{ background: 'black' }} />
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Tag className="w-4 h-4 text-brand-400" />
                  Detected Faces
                  <span className="text-[11px] text-zinc-500 font-normal">(optional evaluation labels)</span>
                </h4>
                {faces.length === 0 ? (
                  <p className="text-xs text-zinc-500 p-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)' }}>
                    No faces detected in this photograph.
                  </p>
                ) : faces.map((f, idx) => (
                  <div key={f.id} className="p-3 rounded-xl space-y-2"
                    style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">Face #{idx + 1}</span>
                      <span className="text-zinc-500">Conf: {(f.confidence * 100).toFixed(1)}% · Quality: {f.quality_score?.toFixed(2) ?? '—'}</span>
                    </div>
                    {f.label && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full"
                        style={{ background: 'rgba(99,102,241,0.14)', color: '#a5b4fc' }}>
                        Labeled: {f.label}
                      </span>
                    )}
                    <div className="flex gap-2">
                      <input type="text" placeholder="Identity label (e.g. person_a)"
                        value={labelInputs[f.id] || ''}
                        onChange={(e) => setLabelInputs(prev => ({ ...prev, [f.id]: e.target.value }))}
                        className="input-field py-1.5 text-xs flex-1" />
                      <button onClick={() => saveLabel(f.id)} className="btn-primary py-1.5 px-3 text-xs">
                        Save
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
