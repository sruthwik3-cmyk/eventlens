import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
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
  AlertTriangle,
  Flag,
  Sparkles,
  Images,
  SlidersHorizontal,
  CheckCircle2,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { api, assetUrl } from '../services/api';
import { FaceSearchResponse, SearchResultItem } from '../types';
import { useToast } from '../context/ToastContext';

const SELFIE_WARNING_LABELS: Record<string, string> = {
  low_resolution: 'Low resolution — try a higher-quality selfie.',
  blurry: 'Image appears blurry — please hold the camera steady.',
  dark_exposure: 'Image is too dark — improve your lighting.',
  overexposed: 'Image is overexposed — avoid very bright backgrounds.',
};

interface PublicEventInfo {
  event_id: string;
  event_code: string;
  name: string;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  event_date?: string | null;
  expires_at?: string | null;
  access_type: string;
  requires_passcode: boolean;
  requires_email_domain?: string | null;
  cover_image_url?: string | null;
  photo_count: number;
  face_count: number;
  is_active: boolean;
  allow_downloads: boolean;
  retention_days: number;
  qr_token: string;
}

export function EventAccessPage() {
  const { token } = useParams<{ token: string }>();
  const [event, setEvent] = useState<PublicEventInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [consent, setConsent] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [eventAccessToken, setEventAccessToken] = useState<string | null>(null);
  const [verifyingPasscode, setVerifyingPasscode] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [attendeeEmail, setAttendeeEmail] = useState('');
  const [threshold, setThreshold] = useState(0.38);
  const [knnK, setKnnK] = useState(25);
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<FaceSearchResponse | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const { showToast } = useToast();

  const loadEvent = () => {
    if (!token) return;
    setLoading(true);
    api
      .get<PublicEventInfo>(`/e/${token}?t=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-cache' },
      })
      .then((res) => {
        setEvent(res.data);
        setLoadError(null);
        const saved = sessionStorage.getItem(`eventlens_access_${res.data.event_id}`);
        if (saved) setEventAccessToken(saved);
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };

  const handleVerifyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !event) return;
    setVerifyingPasscode(true);
    setPasscodeError(null);
    try {
      const { data } = await api.post(`/e/${token}/verify-passcode`, { passcode });
      if (data.event_access_token) {
        setEventAccessToken(data.event_access_token);
        sessionStorage.setItem(`eventlens_access_${event.event_id}`, data.event_access_token);
      }
      showToast('Passcode verified! You can now search for your photos.', 'success');
    } catch (err: any) {
      setPasscodeError(err.message || 'Incorrect event passcode.');
    } finally {
      setVerifyingPasscode(false);
    }
  };

  useEffect(() => {
    loadEvent();
  }, [token]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIdx === null || !searchResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowLeft' && lightboxIdx > 0) setLightboxIdx(lightboxIdx - 1);
      if (e.key === 'ArrowRight' && lightboxIdx < searchResult.results.length - 1) setLightboxIdx(lightboxIdx + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, searchResult]);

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
    canvas.toBlob(
      (blob) => {
        if (blob) {
          handleFilePick(new File([blob], 'selfie-capture.jpg', { type: 'image/jpeg' }));
        }
        streamRef.current?.getTracks().forEach((t) => t.stop());
        setCameraOpen(false);
      },
      'image/jpeg',
      0.92
    );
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
      if (eventAccessToken) fd.append('event_access_token', eventAccessToken);
      if (attendeeEmail) fd.append('attendee_email', attendeeEmail);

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

  const reportMismatch = async (photoId: string) => {
    if (!searchResult || reportedIds.has(photoId)) return;
    try {
      await api.post(`/face-search/${searchResult.id}/report-mismatch`, {
        photograph_id: photoId,
        reason: 'Not me in this photo',
      });
      setReportedIds((prev) => new Set(prev).add(photoId));
      showToast('Reported incorrect match. Thank you for helping calibrate the system!', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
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
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#09090b] relative overflow-x-hidden">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] rounded-full bg-indigo-600/15 dark:bg-indigo-600/12 blur-[130px]" />
        <div className="absolute top-1/3 -right-32 w-[500px] h-[500px] rounded-full bg-cyan-500/10 dark:bg-violet-600/10 blur-[130px]" />
      </div>

      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-16 space-y-8">
        {loading ? (
          <div className="space-y-6">
            <div className="rounded-3xl h-56 animate-pulse bg-slate-200 dark:bg-zinc-900/80 border border-white/5" />
            <div className="rounded-3xl h-96 animate-pulse bg-slate-200 dark:bg-zinc-900/80 border border-white/5" />
          </div>
        ) : loadError || !event ? (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-3xl bg-white/80 dark:bg-zinc-900/70 backdrop-blur-xl border border-slate-200 dark:border-zinc-800 p-14 text-center space-y-4 shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto">
              <AlertCircle className="w-8 h-8 text-rose-500" />
            </div>
            <h2 className="text-2xl font-display font-bold">Event Unavailable</h2>
            <p className="text-sm text-slate-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
              {loadError || 'This QR code could not be matched to an active event.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button onClick={loadEvent} className="btn-primary text-sm">
                Check Again
              </button>
              <Link to="/" className="btn-secondary text-sm">
                Return Home
              </Link>
            </div>
          </motion.div>
        ) : (
          <>
            {/* Event Hero Banner */}
            <motion.section
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="relative rounded-3xl overflow-hidden bg-white/80 dark:bg-zinc-900/70 backdrop-blur-xl border border-slate-200/80 dark:border-white/10 shadow-2xl shadow-indigo-950/10"
            >
              <div className="grid md:grid-cols-12">
                {/* Visual cover / animated emblem */}
                <div className="md:col-span-5 relative min-h-[210px] overflow-hidden bg-gradient-to-br from-indigo-950 via-brand-900 to-slate-950 flex items-center justify-center">
                  {event.cover_image_url ? (
                    <img
                      src={assetUrl(event.cover_image_url)}
                      alt={event.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(99,102,241,0.35),transparent_65%)]" />
                      <motion.div
                        animate={{ scale: [1, 1.08, 1], opacity: [0.35, 0.65, 0.35] }}
                        transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute w-44 h-44 rounded-full border border-indigo-400/30"
                      />
                      <motion.div
                        animate={{ scale: [1.1, 0.96, 1.1], opacity: [0.2, 0.45, 0.2] }}
                        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute w-64 h-64 rounded-full border border-cyan-400/20"
                      />
                      <div className="relative z-10 w-20 h-20 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-xl">
                        <ScanFace className="w-10 h-10 text-indigo-200" />
                      </div>
                    </>
                  )}
                </div>

                {/* Event Details */}
                <div className="md:col-span-7 p-7 sm:p-9 flex flex-col justify-center gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                      <Sparkles className="w-3 h-3" /> {event.event_code}
                    </span>
                    {event.category && (
                      <span className="text-[11px] font-medium px-3 py-1 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300">
                        {event.category}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
                    </span>
                  </div>

                  <div>
                    <h1 className="text-3xl sm:text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {event.name}
                    </h1>
                    {event.description && (
                      <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
                        {event.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1 text-xs">
                    {event.location && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-zinc-950/70 border border-slate-200/70 dark:border-zinc-800 text-slate-600 dark:text-zinc-300">
                        <MapPin className="w-3.5 h-3.5 text-indigo-400" /> {event.location}
                      </span>
                    )}
                    {event.event_date && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-zinc-950/70 border border-slate-200/70 dark:border-zinc-800 text-slate-600 dark:text-zinc-300">
                        <Calendar className="w-3.5 h-3.5 text-indigo-400" /> {event.event_date}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-zinc-950/70 border border-slate-200/70 dark:border-zinc-800 text-slate-600 dark:text-zinc-300">
                      <Images className="w-3.5 h-3.5 text-cyan-400" />
                      <strong>{event.photo_count}</strong> photos · <strong>{event.face_count}</strong> faces
                    </span>
                  </div>
                </div>
              </div>
            </motion.section>

            {/* Private Event Passcode Gate */}
            {event.requires_passcode && !eventAccessToken ? (
              <motion.section
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-3xl bg-white/80 dark:bg-zinc-900/75 backdrop-blur-xl border border-amber-500/30 p-7 sm:p-10 text-center space-y-5 max-w-lg mx-auto shadow-2xl"
              >
                <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                    This is a Private Event
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-zinc-400">
                    Enter the event passcode provided by the organizer to access photo search for <strong>{event.name}</strong>.
                  </p>
                </div>
                <form onSubmit={handleVerifyPasscode} className="space-y-3 text-left">
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter event passcode"
                    className="input-field text-center text-base tracking-widest"
                  />
                  {passcodeError && (
                    <p className="text-xs text-rose-500 text-center font-medium">{passcodeError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={verifyingPasscode || !passcode.trim()}
                    className="btn-primary w-full py-3 text-sm"
                  >
                    <Lock className="w-4 h-4" />
                    {verifyingPasscode ? 'Verifying...' : 'Unlock Event Gallery'}
                  </button>
                </form>
              </motion.section>
            ) : (
            <>
            {/* Selfie Upload & Search Panel */}
            <motion.section
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-3xl bg-white/80 dark:bg-zinc-900/70 backdrop-blur-xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-9 space-y-7 shadow-2xl shadow-indigo-950/10"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-white/5">
                <div>
                  <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-indigo-700 text-white flex items-center justify-center shadow-lg shadow-brand-600/30">
                      <ScanFace className="w-5 h-5" />
                    </span>
                    Find My Photos
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
                    Upload or capture a clear front-facing selfie to retrieve your moments instantly.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-1.5 rounded-full self-start sm:self-center">
                  <ShieldCheck className="w-4 h-4 shrink-0" /> Selfie processed in memory & deleted immediately
                </span>
              </div>

              <div className="grid lg:grid-cols-12 gap-8 items-start">
                {/* Left: Selfie dropzone / preview */}
                <div className="lg:col-span-5">
                  <AnimatePresence mode="wait">
                    {selfiePreview ? (
                      <motion.div
                        key="preview"
                        initial={{ opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.94 }}
                        transition={{ duration: 0.25 }}
                        className="relative rounded-2xl overflow-hidden border border-indigo-500/40 bg-black aspect-square shadow-xl shadow-indigo-950/30"
                      >
                        <img src={selfiePreview} alt="Your selfie preview" className="w-full h-full object-cover" />

                        {/* Animated laser scan line while searching */}
                        {searching && (
                          <div className="absolute inset-0 bg-indigo-950/40 backdrop-blur-[1px]">
                            <motion.div
                              initial={{ top: '0%' }}
                              animate={{ top: ['0%', '96%', '0%'] }}
                              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                              className="absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_20px_rgba(34,211,238,0.9)]"
                            />
                            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/75 border border-cyan-400/40 text-cyan-300 text-xs font-mono whitespace-nowrap">
                              Extracting embeddings...
                            </div>
                          </div>
                        )}

                        {!searching && (
                          <button
                            onClick={() => {
                              setSelfieFile(null);
                              setSelfiePreview(null);
                              setSearchResult(null);
                            }}
                            className="absolute top-3 right-3 p-2 rounded-full bg-black/70 hover:bg-rose-600 text-white backdrop-blur-md transition-colors"
                            title="Remove selfie"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="dropzone"
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          const f = e.dataTransfer.files?.[0];
                          if (f) handleFilePick(f);
                        }}
                        className={`aspect-square rounded-2xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center p-6 text-center gap-5 ${
                          dragging
                            ? 'border-brand-500 bg-brand-500/10 scale-[1.01]'
                            : 'border-slate-300 dark:border-zinc-700 hover:border-brand-500/70 bg-slate-50/50 dark:bg-zinc-950/40'
                        }`}
                      >
                        <motion.div
                          animate={{ y: [0, -5, 0] }}
                          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                          className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500/20 to-indigo-600/20 border border-brand-500/30 text-brand-500 dark:text-brand-400 flex items-center justify-center shadow-lg shadow-brand-600/10"
                        >
                          <ScanFace className="w-8 h-8" />
                        </motion.div>

                        <div className="space-y-1">
                          <p className="font-semibold text-sm text-slate-800 dark:text-white">
                            Drop your selfie here
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            JPG, PNG, or WebP · Single clear face recommended
                          </p>
                        </div>

                        <div className="flex flex-wrap justify-center gap-2.5">
                          <button onClick={() => fileInputRef.current?.click()} className="btn-primary text-xs py-2.5 px-4 shadow-lg shadow-brand-600/25">
                            <Upload className="w-3.5 h-3.5" /> Upload Selfie
                          </button>
                          <button onClick={openCamera} className="btn-secondary text-xs py-2.5 px-4">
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
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Right: Controls & Consent */}
                <div className="lg:col-span-7 space-y-6">
                  {event.requires_passcode && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-brand-400" /> Event Access Password Required
                      </label>
                      <input
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Enter the password shared by the organizer"
                        className="input-field"
                      />
                    </div>
                  )}

                  {event.requires_email_domain && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-brand-400" /> Institution Email Required (@{event.requires_email_domain})
                      </label>
                      <input
                        type="email"
                        value={attendeeEmail}
                        onChange={(e) => setAttendeeEmail(e.target.value)}
                        placeholder={`yourname@${event.requires_email_domain}`}
                        className="input-field"
                        required
                      />
                    </div>
                  )}

                  {/* Styled DMML controls */}
                  <div className="rounded-2xl bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-zinc-800 p-5 space-y-5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
                      DMML Search Parameters
                    </div>

                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span className="text-slate-600 dark:text-zinc-300">Cosine Threshold</span>
                          <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            {threshold.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={0.85}
                          step={0.02}
                          value={threshold}
                          onChange={(e) => setThreshold(Number(e.target.value))}
                          className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-zinc-800 accent-indigo-500"
                        />
                        <p className="text-[11px] text-slate-500">Angular distance cutoff (not a probability).</p>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span className="text-slate-600 dark:text-zinc-300">KNN Neighbors (K)</span>
                          <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            {knnK}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={50}
                          step={5}
                          value={knnK}
                          onChange={(e) => setKnnK(Number(e.target.value))}
                          className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-zinc-800 accent-indigo-500"
                        />
                        <p className="text-[11px] text-slate-500">Max closest faces retrieved per search.</p>
                      </div>
                    </div>
                  </div>

                  {/* Consent card */}
                  <label
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all text-xs leading-relaxed ${
                      consent
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-slate-800 dark:text-zinc-100'
                        : 'bg-slate-50/70 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 hover:border-indigo-500/40 text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                    />
                    <span>
                      <strong className="text-slate-900 dark:text-white">Biometric Processing Consent:</strong> I consent to temporary extraction of facial features from my selfie solely to find matching photos in <em>{event.name}</em>. My selfie is processed strictly in memory and never stored.
                    </span>
                  </label>

                  {/* Primary Action Button */}
                  <motion.button
                    whileHover={selfieFile && consent && !searching ? { scale: 1.02 } : {}}
                    whileTap={selfieFile && consent && !searching ? { scale: 0.98 } : {}}
                    onClick={handleSearch}
                    disabled={!selfieFile || !consent || searching}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl px-8 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 shadow-lg shadow-indigo-600/30 disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none transition-all"
                  >
                    <ScanFace className={`w-4 h-4 ${searching ? 'animate-pulse' : ''}`} />
                    {searching ? 'Matching Faces with KNN...' : 'Find My Photos'}
                  </motion.button>
                </div>
              </div>
            </motion.section>

            {/* Results Gallery */}
            <AnimatePresence>
              {searchResult && (
                <motion.section
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45 }}
                  className="space-y-5"
                >
                  {searchResult.selfie_warnings && searchResult.selfie_warnings.length > 0 && (
                    <div className="rounded-2xl px-5 py-3.5 bg-amber-500/10 border border-amber-500/25 space-y-1">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" /> Selfie quality notices:
                      </p>
                      {searchResult.selfie_warnings.map((w) => (
                        <p key={w} className="text-xs text-amber-700 dark:text-amber-300 pl-5">
                          {SELFIE_WARNING_LABELS[w] || w}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-display font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                        Matching Photographs ({searchResult.matched_count})
                      </h2>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">
                        {searchResult.model_name} · {searchResult.total_candidates} candidates · {searchResult.latency_ms?.toFixed(2)} ms · cosine ≥ {searchResult.similarity_threshold}
                      </p>
                    </div>
                    {searchResult.matched_count > 0 && searchResult.allow_downloads && (
                      <button onClick={downloadZip} className="btn-primary text-sm shadow-lg shadow-brand-600/25">
                        <Archive className="w-4 h-4" /> Download All as ZIP
                      </button>
                    )}
                  </div>

                  {searchResult.results.length === 0 ? (
                    <div className="rounded-3xl bg-white/80 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 p-12 text-center space-y-2">
                      <p className="font-semibold text-base">
                        No photos met the similarity threshold ({searchResult.similarity_threshold}).
                      </p>
                      <p className="text-xs text-slate-500">
                        Try adjusting the cosine threshold slider or uploading a brighter, front-facing selfie.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      {searchResult.results.map((item, idx) => (
                        <motion.div
                          key={item.photograph_id}
                          initial={{ opacity: 0, y: 18, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.35, delay: Math.min(idx * 0.05, 0.4) }}
                          className="rounded-2xl overflow-hidden bg-white dark:bg-zinc-900/80 border border-slate-200 dark:border-white/10 group hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-950/20 transition-all"
                        >
                          <div
                            className="relative h-52 bg-slate-100 dark:bg-zinc-950 cursor-pointer overflow-hidden"
                            onClick={() => setLightboxIdx(idx)}
                          >
                            <img
                              src={assetUrl(item.thumbnail_url)}
                              alt={item.original_filename}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                            <span className="absolute top-2.5 left-2.5 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-black/70 border border-white/15 text-white backdrop-blur-md">
                              cos {item.cosine_similarity.toFixed(3)}
                            </span>
                            <span className="absolute top-2.5 right-2.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600/90 text-white backdrop-blur-md">
                              #{item.rank}
                            </span>
                          </div>
                          <div className="p-3 flex items-center justify-between gap-2">
                            <span className="text-xs truncate text-slate-600 dark:text-zinc-300">
                              {item.original_filename}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => reportMismatch(item.photograph_id)}
                                disabled={reportedIds.has(item.photograph_id)}
                                className={`p-1.5 rounded-lg transition-colors ${
                                  reportedIds.has(item.photograph_id)
                                    ? 'text-emerald-500 opacity-70 cursor-default'
                                    : 'text-slate-400 hover:text-rose-500 hover:bg-rose-500/10'
                                }`}
                                title={reportedIds.has(item.photograph_id) ? 'Reported' : 'Report incorrect match'}
                              >
                                <Flag className="w-3.5 h-3.5" />
                              </button>
                              {item.download_url && (
                                <a
                                  href={assetUrl(item.download_url)}
                                  download={item.original_filename}
                                  className="p-1.5 rounded-lg hover:bg-indigo-500/10 text-brand-500"
                                  title="Download"
                                >
                                  <Download className="w-4 h-4" />
                                </a>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.section>
              )}
            </AnimatePresence>
            </>
            )}
          </>
        )}
      </main>

      {/* Camera Modal */}
      <AnimatePresence>
        {cameraOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 max-w-md w-full p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <Camera className="w-4 h-4 text-indigo-400" /> Capture Selfie
                </h3>
                <button onClick={closeCamera} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <video ref={videoRef} autoPlay playsInline className="w-full rounded-2xl bg-black aspect-video object-cover" />
              <button onClick={capturePhoto} className="btn-primary w-full py-3">
                <Camera className="w-4 h-4" /> Capture Photo
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {activePhoto && lightboxIdx !== null && searchResult && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setLightboxIdx(null)}
          >
            <button
              onClick={() => setLightboxIdx(null)}
              className="absolute top-5 right-5 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
            {lightboxIdx > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx(lightboxIdx - 1);
                }}
                className="absolute left-4 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
            <motion.div
              key={activePhoto.photograph_id}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl w-full flex flex-col items-center gap-4"
            >
              <img src={assetUrl(activePhoto.image_url)} alt="" className="max-h-[76vh] rounded-2xl object-contain shadow-2xl" />
              <div className="flex flex-wrap items-center justify-center gap-3 text-white text-sm">
                <span className="font-mono text-xs px-3 py-1.5 rounded-full bg-white/10 border border-white/15">
                  Rank #{activePhoto.rank} · cosine {activePhoto.cosine_similarity.toFixed(4)}
                </span>
                {activePhoto.download_url && (
                  <a
                    href={assetUrl(activePhoto.download_url)}
                    download={activePhoto.original_filename}
                    className="btn-primary text-xs py-2"
                  >
                    <Download className="w-4 h-4" /> Download
                  </a>
                )}
                <button
                  onClick={() => reportMismatch(activePhoto.photograph_id)}
                  disabled={reportedIds.has(activePhoto.photograph_id)}
                  className="btn-secondary text-xs py-2"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {reportedIds.has(activePhoto.photograph_id) ? 'Reported' : 'Not me?'}
                </button>
              </div>
            </motion.div>
            {lightboxIdx < searchResult.results.length - 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx(lightboxIdx + 1);
                }}
                className="absolute right-4 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
    </div>
  );
}
