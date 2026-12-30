import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode, Camera, X, ArrowRight } from 'lucide-react';
import { useToast } from '../context/ToastContext';

export function QRScannerModal({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const extractToken = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/\/e\/([A-Za-z0-9_-]+)/);
    if (match) return match[1];
    if (/^[A-Za-z0-9_-]{8,}$/.test(trimmed)) return trimmed;
    return null;
  };

  const handleResolved = (raw: string) => {
    const token = extractToken(raw);
    if (!token) {
      showToast('Could not recognize a valid EventLens QR URL or token.', 'error');
      return;
    }
    stopCamera();
    onClose();
    navigate(`/e/${token}`);
  };

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    let active = true;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setScanning(true);

        const DetectorCtor = (window as any).BarcodeDetector;
        if (!DetectorCtor) {
          setCameraError('Live QR decoding is not supported by this browser. Paste the event QR URL below instead.');
          return;
        }

        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const tick = async () => {
          if (!active || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              handleResolved(barcodes[0].rawValue);
              return;
            }
          } catch {}
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        setCameraError('Camera access was blocked or unavailable. You can paste the event QR URL below.');
      }
    };
    start();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="card-surface max-w-md w-full p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <QrCode className="w-5 h-5 text-brand-500" />
            Scan Event QR Code
          </div>
          <button onClick={() => { stopCamera(); onClose(); }} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
          <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
          {scanning && !cameraError && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-40 h-40 rounded-2xl border-2 border-brand-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}
          {!scanning && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 gap-2 text-xs">
              <Camera className="w-6 h-6" />
              <span>Starting camera...</span>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
            {cameraError}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleResolved(manualInput);
          }}
          className="space-y-2"
        >
          <label className="block text-xs font-medium text-slate-500">Or paste an EventLens QR link / token</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="http://.../e/your-event-token"
              className="input-field text-xs"
            />
            <button type="submit" className="btn-primary text-xs px-3 shrink-0">
              Open <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
