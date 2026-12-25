import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Upload, Cpu, Trash2, Tag, RefreshCw, X } from 'lucide-react';
import { api, assetUrl, getWsUrl } from '../../services/api';
import { EventItem, PhotographItem } from '../../types';
import { useToast } from '../../context/ToastContext';

interface FaceItem {
  id: string;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  confidence: number;
  blur_score: number | null;
  quality_score: number | null;
  cluster_id: number | null;
  label: string | null;
}

export function PhotoGalleryAdminPage() {
  const [params, setParams] = useSearchParams();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<string>(params.get('event') || '');
  const [photos, setPhotos] = useState<PhotographItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [inspectPhoto, setInspectPhoto] = useState<PhotographItem | null>(null);
  const [faces, setFaces] = useState<FaceItem[]>([]);
  const [labelInputs, setLabelInputs] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    api.get<EventItem[]>('/events').then((res) => {
      setEvents(res.data);
      if (!selectedEvent && res.data.length > 0) {
        setSelectedEvent(res.data[0].id);
      }
    });
  }, []);

  const loadPhotos = (evId: string) => {
    if (!evId) return;
    setLoading(true);
    api
      .get<PhotographItem[]>(`/events/${evId}/photos`)
      .then((res) => setPhotos(res.data))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  };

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
            setProgressMsg(`Processing ${msg.processed}/${msg.total} photos · ${msg.faces_found ?? 0} faces found`);
          } else if (msg.type === 'processing_complete') {
            setProgressMsg(msg.message);
            showToast(msg.message, 'success');
            loadPhotos(selectedEvent);
          }
        } catch {}
      };
    } catch {}
    return () => ws?.close();
  }, [selectedEvent]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || !selectedEvent || fileList.length === 0) return;
    setUploading(true);
    const fd = new FormData();
    Array.from(fileList).forEach((f) => fd.append('files', f));
    try {
      const { data } = await api.post(`/events/${selectedEvent}/photos/upload?auto_process=true`, fd);
      showToast(
        `Uploaded ${data.uploaded_count} file(s)${data.skipped_duplicates.length ? `, skipped ${data.skipped_duplicates.length} duplicate(s)` : ''}. Face detection started!`,
        'success'
      );
      if (data.errors?.length) {
        showToast(`${data.errors.length} file(s) failed validation.`, 'error');
      }
      loadPhotos(selectedEvent);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const triggerBatchProcess = async () => {
    if (!selectedEvent) return;
    try {
      const { data } = await api.post(`/events/${selectedEvent}/process?reprocess_all=false`);
      showToast(data.job_id ? `Started processing ${data.total} photo(s).` : data.message, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const deletePhoto = async (photo: PhotographItem) => {
    try {
      await api.delete(`/photos/${photo.id}`);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      showToast('Photograph deleted.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const openInspect = async (photo: PhotographItem) => {
    setInspectPhoto(photo);
    try {
      const { data } = await api.get<FaceItem[]>(`/photos/${photo.id}/faces`);
      setFaces(data);
      const map: Record<string, string> = {};
      data.forEach((f) => (map[f.id] = f.label || ''));
      setLabelInputs(map);
    } catch {
      setFaces([]);
    }
  };

  const saveLabel = async (faceId: string) => {
    const lbl = (labelInputs[faceId] || '').trim();
    if (!lbl) return;
    try {
      await api.patch(`/dmml/faces/${faceId}/label?label=${encodeURIComponent(lbl)}`);
      showToast('Face label saved for DMML evaluation.', 'success');
      setFaces((prev) => prev.map((f) => (f.id === faceId ? { ...f, label: lbl } : f)));
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold">Photo Gallery & Upload</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Upload JPG, PNG, WebP, or ZIP archives. Faces are detected & embedded automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedEvent}
            onChange={(e) => setSelectedEvent(e.target.value)}
            className="input-field w-auto min-w-[220px]"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_code})</option>
            ))}
          </select>
          <button onClick={triggerBatchProcess} className="btn-secondary text-sm">
            <Cpu className="w-4 h-4" />
            Process Pending
          </button>
          <button onClick={() => loadPhotos(selectedEvent)} className="btn-secondary p-2.5" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleUpload(e.dataTransfer.files);
        }}
        className="card-surface p-8 border-2 border-dashed border-slate-300 dark:border-zinc-700 hover:border-brand-500 transition-colors text-center space-y-3"
      >
        <div className="w-12 h-12 rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto">
          <Upload className="w-6 h-6" />
        </div>
        <div>
          <p className="font-semibold text-sm">
            {uploading ? 'Uploading photographs...' : 'Drag & drop event photos or a ZIP file here'}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Supports JPG, JPEG, PNG, WebP, and ZIP archives · SHA-256 duplicate protection enabled
          </p>
        </div>
        <button
          disabled={uploading || !selectedEvent}
          onClick={() => fileRef.current?.click()}
          className="btn-primary text-sm"
        >
          Select Files
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,.zip"
          className="hidden"
          onChange={(e) => handleUpload(e.target.files)}
        />
      </div>

      {progressMsg && (
        <div className="rounded-xl px-4 py-3 bg-brand-500/10 border border-brand-500/20 text-sm text-brand-700 dark:text-brand-300">
          {progressMsg}
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card-surface h-52 animate-pulse bg-slate-200 dark:bg-zinc-900" />
          ))}
        </div>
      ) : photos.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No photographs in this event yet. Upload photos above or use Google Drive Import.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {photos.map((p) => (
            <div key={p.id} className="card-surface overflow-hidden group">
              <div className="relative h-44 bg-slate-100 dark:bg-zinc-950 cursor-pointer" onClick={() => openInspect(p)}>
                <img src={assetUrl(p.thumbnail_url)} alt={p.original_filename} className="w-full h-full object-cover" />
                <span className={`absolute top-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur ${
                  p.processing_status === 'completed'
                    ? 'bg-emerald-500/85 text-white'
                    : p.processing_status === 'no_faces'
                    ? 'bg-slate-600/85 text-white'
                    : p.processing_status === 'failed'
                    ? 'bg-rose-500/85 text-white'
                    : 'bg-amber-500/85 text-white'
                }`}>
                  {p.processing_status}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deletePhoto(p);
                  }}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition-all"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-3 space-y-1">
                <p className="text-xs font-medium truncate">{p.original_filename}</p>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{p.face_count} face(s)</span>
                  <span>{p.processing_time_ms ? `${p.processing_time_ms.toFixed(0)} ms` : p.source}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inspect Faces Modal */}
      {inspectPhoto && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="card-surface max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-lg">{inspectPhoto.original_filename}</h3>
                <p className="text-xs text-slate-500">
                  {inspectPhoto.width}×{inspectPhoto.height} · {inspectPhoto.face_count} detected face(s) · Blur score {inspectPhoto.blur_score ?? '—'}
                </p>
              </div>
              <button onClick={() => setInspectPhoto(null)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <img src={assetUrl(inspectPhoto.image_url)} alt="" className="rounded-xl w-full max-h-[420px] object-contain bg-black" />
              <div className="space-y-3">
                <h4 className="text-sm font-semibold flex items-center gap-2">
                  <Tag className="w-4 h-4 text-brand-500" />
                  Detected Faces (Optional Evaluation Labels)
                </h4>
                {faces.length === 0 ? (
                  <p className="text-xs text-slate-500">No faces detected in this photograph.</p>
                ) : (
                  faces.map((f, idx) => (
                    <div key={f.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">Face #{idx + 1}</span>
                        <span className="text-slate-500">Conf: {(f.confidence * 100).toFixed(1)}% · Quality: {f.quality_score ?? '—'}</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Identity label (e.g., person_a)"
                          value={labelInputs[f.id] || ''}
                          onChange={(e) => setLabelInputs((prev) => ({ ...prev, [f.id]: e.target.value }))}
                          className="input-field py-1.5 text-xs"
                        />
                        <button onClick={() => saveLabel(f.id)} className="btn-primary py-1.5 px-3 text-xs">
                          Save
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
