import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Camera,
  Upload,
  ScanFace,
  Download,
  Archive,
  X,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  MapPin,
  Calendar,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { api, assetUrl } from '../services/api';
import { FaceSearchResponse, SearchResultItem } from '../types';
import { useToast } from '../context/ToastContext';

interface PublicEventInfo {
  event_id: string;
  event_code: string;
  name: string;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  event_date?: string | null;
  access_type: string;
  requires_passcode: boolean;
  cover_image_url?: string | null;
  photo_count: number;
  face_count: number;
  is_active: boolean;
  qr_token: string;
}

export function EventAccessPage() {
  const { token } = useParams<{ token: string }>();
  const [event, setEvent] = useState<PublicEventInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [threshold, setThreshold] = useState(0.42);
  const [knnK, setKnnK] = useState(25);
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<FaceSearchResponse | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api
      .get<PublicEventInfo>(`/e/${token}`)
      .then((res) => {
        setEvent(res.data);
        setLoadError(null);
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    setSelfieFile(file);
    setSelfiePreview(URL.createObjectURL(file));
    setSearchResult(null);
  };

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 100);
    } catch {
      showToast('Camera permission denied or unavailable. Please upload a selfie instead.', 'error');
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        const f = new File([blob], 'selfie-capture.jpg', { type: 'image/jpeg' });
        handleFilePick(f);
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setCameraOpen(false);
    }, 'image/jpeg', 0.92);
  };

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setCameraOpen(false);
  };

  const handleSearch = async () => {
    if (!event || !selfieFile) return;
    if (!consent) {
      showToast('Please check the biometric consent box to continue.', 'error');
      return;
    }
    setSearching(true);
    try {
      const fd = new FormData();
      fd.append('event_id', event.event_id);
      fd.append('selfie', selfieFile);
      fd.append('consent_given', 'true');
      fd.append('knn_k', String(knnK));
      fd.append('threshold', String(threshold));
      if (passcode) fd.append('passcode', passcode);

      const { data } = await api.post<FaceSearchResponse>('/face-search', fd);
      setSearchResult(data);
      showToast(
        data.matched_count > 0
          ? `Found ${data.matched_count} matching photograph(s) in ${data.latency_ms?.toFixed(1)} ms!`
          : 'No matching photos met the current similarity threshold.',
        data.matched_count > 0 ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const downloadZip = async () => {
    if (!searchResult) return;
    try {
      const resp = await api.post(`/face-search/${searchResult.id}/download-zip`, null, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(resp.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EventLens_${event?.event_code || 'photos'}_matches.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const activePhoto: SearchResultItem | null =
    searchResult && lightboxIdx !== null ? searchResult.results[lightboxIdx] : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#09090b]">
      <Navbar />

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {loading ? (
          <div className="card-surface h-64 animate-pulse bg-slate-200 dark:bg-zinc-900" />
        ) : loadError || !event ? (
          <div className="card-surface p-12 text-center space-y-3">
            <AlertCircle className="w-10 h-10 mx-auto text-rose-500" />
            <h2 className="text-xl font-bold">Event Unavailable</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {loadError || 'This QR code could not be matched to an active event.'}
            </p>
            <Link to="/events" className="btn-primary text-sm inline-flex mt-2">
              Browse Active Events
            </Link>
          </div>
        ) : (
          <>
            {/* Event Hero Banner */}
            <div className="card-surface overflow-hidden">
              <div className="grid md:grid-cols-12">
                <div className="md:col-span-5 h-56 md:h-auto bg-gradient-to-br from-brand-600/30 to-indigo-950 relative">
                  {event.cover_image_url ? (
                    <img src={assetUrl(event.cover_image_url)} alt={event.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/40">
                      <ScanFace className="w-20 h-20" />
                    </div>
                  )}
                </div>
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-full bg-brand-500/10 text-brand-600 dark:text-brand-400">
                      {event.event_code}
                    </span>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-zinc-800">
                      {event.category}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-display font-bold">{event.name}</h1>
                  {event.description && <p className="text-sm text-slate-600 dark:text-zinc-400">{event.description}</p>}
                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-500 pt-1">
                    {event.location && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {event.location}</span>}
                    {event.event_date && <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> {event.event_date}</span>}
                    <span>{event.photo_count} photos indexed · {event.face_count} detected faces</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Selfie Upload & Search Panel */}
            <div className="card-surface p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-display font-bold">Find My Photos</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                    Upload a clear front-facing selfie with only your face visible.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" /> Selfie deleted immediately after search
                </span>
              </div>

              <div className="grid md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-5">
                  {selfiePreview ? (
                    <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-black aspect-square">
                      <img src={selfiePreview} alt="Your selfie preview" className="w-full h-full object-cover" />
                      <button
                        onClick={() => {
                          setSelfieFile(null);
                          setSelfiePreview(null);
                          setSearchResult(null);
                        }}
                        className="absolute top-3 right-3 p-2 rounded-full bg-black/70 text-white hover:bg-rose-600"
                        title="Remove selfie"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 dark:border-zinc-700 flex flex-col items-center justify-center p-6 text-center gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-brand-500/10 text-brand-500 flex items-center justify-center">
                        <ScanFace className="w-7 h-7" />
                      </div>
                      <p className="text-xs text-slate-500">JPG, PNG, or WebP · Single face recommended</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button onClick={() => fileInputRef.current?.click()} className="btn-primary text-xs py-2 px-4">
                          <Upload className="w-3.5 h-3.5" /> Upload Selfie
                        </button>
                        <button onClick={openCamera} className="btn-secondary text-xs py-2 px-4">
                          <Camera className="w-3.5 h-3.5" /> Use Camera
                        </button>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                      />
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 space-y-5">
                  {event.requires_passcode && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" /> Event Passcode Required
                      </label>
                      <input
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Enter the passcode shared by the organizer"
                        className="input-field"
                      />
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        <span>Cosine Similarity Threshold</span>
                        <span className="font-mono text-brand-500">{threshold.toFixed(2)}</span>
                      </label>
                      <input
                        type="range"
                        min={0.2}
                        max={0.85}
                        step={0.02}
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                        className="w-full accent-brand-600"
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                        <span>KNN Neighbors (K)</span>
                        <span className="font-mono text-brand-500">{knnK}</span>
                      </label>
                      <input
                        type="range"
                        min={5}
                        max={50}
                        step={5}
                        value={knnK}
                        onChange={(e) => setKnnK(Number(e.target.value))}
                        className="w-full accent-brand-600"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 cursor-pointer text-xs text-slate-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      <strong>Biometric Processing Consent:</strong> I consent to temporary extraction of facial features from my selfie solely to find matching photos in <em>{event.name}</em>. My selfie is processed in memory and not stored.
                    </span>
                  </label>

                  <button
                    onClick={handleSearch}
                    disabled={!selfieFile || !consent || searching}
                    className="btn-primary w-full sm:w-auto px-8 py-3 text-sm"
                  >
                    <ScanFace className="w-4 h-4" />
                    {searching ? 'Searching with KNN & Cosine Similarity...' : 'Find My Photos'}
                  </button>
                </div>
              </div>
            </div>

            {/* Search Results Gallery */}
            {searchResult && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-display font-bold">
                      Matching Photographs ({searchResult.matched_count})
                    </h2>
                    <p className="text-xs text-slate-500 font-mono">
                      Model: {searchResult.model_name} · Candidates: {searchResult.total_candidates} · Latency: {searchResult.latency_ms?.toFixed(2)} ms · Cosine ≥ {searchResult.similarity_threshold}
                    </p>
                  </div>
                  {searchResult.matched_count > 0 && (
                    <button onClick={downloadZip} className="btn-primary text-sm">
                      <Archive className="w-4 h-4" /> Download All as ZIP
                    </button>
                  )}
                </div>

                {searchResult.results.length === 0 ? (
                  <div className="card-surface p-10 text-center space-y-2">
                    <p className="font-semibold">No photos met the similarity threshold ({searchResult.similarity_threshold}).</p>
                    <p className="text-xs text-slate-500">
                      Try lowering the threshold slightly or uploading a brighter, front-facing selfie.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {searchResult.results.map((item, idx) => (
                      <div key={item.photograph_id} className="card-surface overflow-hidden group">
                        <div
                          className="relative h-52 bg-slate-100 dark:bg-zinc-950 cursor-pointer"
                          onClick={() => setLightboxIdx(idx)}
                        >
                          <img
                            src={assetUrl(item.thumbnail_url)}
                            alt={item.original_filename}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute top-2 left-2 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-black/70 text-white backdrop-blur">
                            cos {item.cosine_similarity.toFixed(3)}
                          </span>
                        </div>
                        <div className="p-3 flex items-center justify-between gap-2">
                          <span className="text-xs truncate text-slate-600 dark:text-zinc-300">#{item.rank} {item.original_filename}</span>
                          <a
                            href={assetUrl(`/api/photos/${item.photograph_id}/download`)}
                            download={item.original_filename}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-brand-500 shrink-0"
                            title="Download"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Camera Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="card-surface max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Capture Selfie</h3>
              <button onClick={closeCamera} className="p-1"><X className="w-5 h-5" /></button>
            </div>
            <video ref={videoRef} autoPlay playsInline className="w-full rounded-xl bg-black aspect-video object-cover" />
            <button onClick={capturePhoto} className="btn-primary w-full">
              <Camera className="w-4 h-4" /> Capture Photo
            </button>
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {activePhoto && lightboxIdx !== null && searchResult && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <button onClick={() => setLightboxIdx(null)} className="absolute top-5 right-5 p-2 rounded-full bg-white/10 text-white hover:bg-white/20">
            <X className="w-6 h-6" />
          </button>
          {lightboxIdx > 0 && (
            <button
              onClick={() => setLightboxIdx(lightboxIdx - 1)}
              className="absolute left-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}
          <div className="max-w-4xl w-full flex flex-col items-center gap-4">
            <img src={assetUrl(activePhoto.image_url)} alt="" className="max-h-[78vh] rounded-xl object-contain" />
            <div className="flex items-center gap-4 text-white text-sm">
              <span className="font-mono text-xs text-slate-300">
                Rank #{activePhoto.rank} · Cosine {activePhoto.cosine_similarity.toFixed(4)}
              </span>
              <a
                href={assetUrl(`/api/photos/${activePhoto.photograph_id}/download`)}
                download={activePhoto.original_filename}
                className="btn-primary text-xs py-2"
              >
                <Download className="w-4 h-4" /> Download
              </a>
            </div>
          </div>
          {lightboxIdx < searchResult.results.length - 1 && (
            <button
              onClick={() => setLightboxIdx(lightboxIdx + 1)}
              className="absolute right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}
        </div>
      )}

      <Footer />
    </div>
  );
}
