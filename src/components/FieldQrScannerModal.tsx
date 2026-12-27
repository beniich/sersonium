import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Keyboard, QrCode, RotateCw, X } from 'lucide-react';
import {
  parseQrFieldPayload,
  type ResolvedQrFieldIntent,
} from '../utils/ingestionFileParser';

interface FieldQrScannerModalProps {
  isOpen: boolean;
  knownSkus: string[];
  onClose: () => void;
  onResolved: (intent: ResolvedQrFieldIntent) => void;
}

export function FieldQrScannerModal({
  isOpen,
  knownSkus,
  onClose,
  onResolved,
}: FieldQrScannerModalProps) {
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualValue, setManualValue] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handledRef = useRef(false);

  const handleDecoded = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setManualError('Enter or scan a QR code, SKU, or equipment tag.');
      return;
    }
    const intent = parseQrFieldPayload(trimmed, knownSkus);
    onResolved(intent);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    handledRef.current = false;
    setManualValue('');
    setManualError(null);
    setCameraError(null);
    setMode('camera');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || mode !== 'camera') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const stopStream = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera unavailable on this device. Use manual entry.');
        setMode('manual');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
        if (cancelled) {
          stopStream();
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const scanFrame = () => {
          if (cancelled || handledRef.current) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data) {
                handledRef.current = true;
                stopStream();
                handleDecoded(decoded.data);
                return;
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };
        rafId = window.requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera access denied or unavailable. Enter the code manually below.'
          );
          setMode('manual');
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, mode, facingMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sampleSkus = knownSkus.slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan a field QR code"
        data-testid="field-qr-scanner-modal"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#16181d] overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
              Scan a field QR code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#24272c] hover:bg-slate-200 dark:hover:bg-[#30343b] flex items-center justify-center text-slate-600 dark:text-[#c4c7c9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div
            role="tablist"
            aria-label="Scan mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#111317] border border-slate-200/70 dark:border-white/[0.06]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'camera'}
              onClick={() => {
                setCameraError(null);
                setMode('camera');
              }}
              className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'camera'
                  ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white border border-slate-200/80 dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              onClick={() => setMode('manual')}
              className={`min-h-[38px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white border border-slate-200/80 dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Manual Entry</span>
            </button>
          </div>

          {mode === 'camera' ? (
            <div className="space-y-3">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#0C0E11] border border-slate-200 dark:border-white/[0.08]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-48 h-48 rounded-2xl border-2 border-[#EA580C]/85" />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  aria-label="Flip camera"
                  className="absolute bottom-3 right-3 h-10 px-3 rounded-xl bg-black/65 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/80 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Flip</span>
                </button>
              </div>
              <p className="text-xs text-[#8E929C] text-center">
                Point at the QR code on an asset, spare part, or service label.
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDecoded(manualValue);
              }}
              className="space-y-3"
            >
              {cameraError && (
                <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
                  {cameraError}
                </p>
              )}
              <div>
                <label
                  htmlFor="field-qr-manual-input"
                  className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
                >
                  QR code, SKU, or equipment tag
                </label>
                <input
                  id="field-qr-manual-input"
                  type="text"
                  autoFocus
                  value={manualValue}
                  onChange={(e) => {
                    setManualValue(e.target.value);
                    setManualError(null);
                  }}
                  placeholder="e.g. SKU:HVAC-FLT-042, AST:AHU-04, or service:…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-sm font-mono text-[#111317] dark:text-white placeholder:text-[#8E929C] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35"
                />
                {manualError && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{manualError}</p>
                )}
              </div>
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Apply Code
              </button>
            </form>
          )}

          {sampleSkus.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
              <div className="text-[11px] font-medium text-[#8E929C]">
                Quick access (known parts)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sampleSkus.map((sku) => (
                  <button
                    key={sku}
                    type="button"
                    onClick={() => handleDecoded(`SKU:${sku}`)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111317] hover:border-[#EA580C]/50 text-xs font-mono text-slate-700 dark:text-[#d6d9de] cursor-pointer"
                  >
                    {sku}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
