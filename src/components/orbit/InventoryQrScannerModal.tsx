import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  Camera,
  Keyboard,
  Pencil,
  QrCode,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import {
  buildInventoryQrPayload,
  computeInventoryStatus,
  findInventoryItemByScan,
  normalizeBarcodeInput,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementKind,
  type InventorySettings,
} from '../../data/inventoryStock';
import type { OrgMember } from '../../data/organizations';
import { inventoryApi } from '../../services/orbitApiClient';
import { getBrowserOrigin } from '../../utils/qrCode';
import { QrCodeSvg } from './QrCodeGraphic';

interface InventoryQrScannerModalProps {
  items: InventoryItem[];
  settings: InventorySettings;
  currentUser: OrgMember | null;
  initialItem?: InventoryItem | null;
  onItemsChange: (items: InventoryItem[]) => void;
  onMovementsChange: (movements: InventoryMovement[]) => void;
  onEditItem: (item: InventoryItem) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onAuthError?: (status: number, message: string) => boolean;
  onClose: () => void;
}

type BarcodeDetectorLike = {
  detect: (source: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
};

export function InventoryQrScannerModal({
  items,
  settings,
  currentUser,
  initialItem = null,
  onItemsChange,
  onMovementsChange,
  onEditItem,
  onNotify,
  onAuthError,
  onClose,
}: InventoryQrScannerModalProps) {
  const [scanMode, setScanMode] = useState<'camera' | 'barcode' | 'manual'>(
    initialItem ? 'manual' : 'camera'
  );
  const [scanInput, setScanInput] = useState(initialItem?.sku ?? '');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [stripSymbologyPrefix, setStripSymbologyPrefix] = useState(true);
  const [autoIssueOnBarcodeScan, setAutoIssueOnBarcodeScan] = useState(false);
  const [lastBarcodeTrace, setLastBarcodeTrace] = useState<{
    raw: string;
    strippedPrefix: string | null;
    resolvedSku: string;
  } | null>(null);
  const [matchedItemId, setMatchedItemId] = useState<string | null>(initialItem?.id ?? null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Camera state
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Quick IN/OUT form on resolved item
  const [moveKind, setMoveKind] = useState<InventoryMovementKind>('OUT');
  const [moveQty, setMoveQty] = useState('1');
  const [moveWoRef, setMoveWoRef] = useState('');
  const [moveReason, setMoveReason] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const woInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);

  const matchedItem = useMemo(
    () => (matchedItemId ? items.find((i) => i.id === matchedItemId) ?? null : null),
    [items, matchedItemId]
  );

  const handleResolveScan = async (
    rawText: string,
    source: 'qr' | 'barcode' = scanMode === 'barcode' ? 'barcode' : 'qr'
  ) => {
    const cleaned = rawText.replace(/[\x00-\x1F\x7F]/g, '').trim();
    if (!cleaned) {
      setScanError(
        source === 'barcode'
          ? 'Scan a 1D barcode or enter a legacy barcode string.'
          : 'Enter or scan a SKU or QR code.'
      );
      return;
    }

    const usePrefixStrip = source === 'barcode' ? stripSymbologyPrefix : true;
    const normInfo = normalizeBarcodeInput(cleaned, { stripSymbologyPrefix: usePrefixStrip });
    const found = findInventoryItemByScan(items, cleaned, {
      stripSymbologyPrefix: usePrefixStrip,
    });

    if (!found) {
      setMatchedItemId(null);
      setLastBarcodeTrace(null);
      setScanError(`No inventory item matched "${cleaned.slice(0, 64)}".`);
      return;
    }

    setScanError(null);
    setMatchedItemId(found.id);
    if (source === 'barcode') {
      setBarcodeInput(cleaned);
      setLastBarcodeTrace({
        raw: cleaned,
        strippedPrefix: normInfo.strippedPrefix,
        resolvedSku: found.sku,
      });
    } else {
      setScanInput(found.sku);
      setLastBarcodeTrace(null);
    }

    if (source === 'barcode' && autoIssueOnBarcodeScan) {
      if (found.quantity <= 0) {
        setScanError(`${found.sku} is currently out of stock (0 units).`);
        return;
      }
      if (settings.requireWorkOrderOnOut && !moveWoRef.trim()) {
        setMoveKind('OUT');
        setScanError(
          'Work order / PO reference is required by Stock Settings before auto-issuing.'
        );
        window.setTimeout(() => woInputRef.current?.focus(), 40);
        return;
      }

      setIsBusy(true);
      try {
        const res = await inventoryApi.adjust(found.id, {
          delta: -1,
          kind: 'OUT',
          reason: `Legacy barcode gun auto-issue (-1) by ${currentUser?.name ?? 'Operator'}`,
          workOrderRef: moveWoRef.trim() || null,
        });
        onItemsChange(res.items);
        onMovementsChange(res.movements);
        onNotify(
          'success',
          `${found.sku} auto-issued (-1) via barcode scan -> ${res.item.quantity} units left.`
        );
        setBarcodeInput('');
        window.setTimeout(() => barcodeInputRef.current?.focus(), 40);
      } catch (err) {
        const errObj = err as { status?: number; message?: string };
        const message = errObj?.message || 'Failed to record barcode auto-issue.';
        if (errObj?.status && onAuthError?.(errObj.status, message)) return;
        setScanError(message);
      } finally {
        setIsBusy(false);
      }
    }
  };

  // Camera stream & real frame decoding loop (BarcodeDetector 2D + 1D & jsQR fallback)
  useEffect(() => {
    if (scanMode !== 'camera' || matchedItemId) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId: number | null = null;
    let lastDecodeMs = 0;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    let detector: BarcodeDetectorLike | null = null;
    if (DetectorCtor) {
      try {
        detector = new DetectorCtor({
          formats: [
            'qr_code',
            'code_128',
            'code_39',
            'ean_13',
            'ean_8',
            'upc_a',
            'upc_e',
            'itf',
            'codabar',
          ],
        });
      } catch {
        try {
          detector = new DetectorCtor({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }
    }

    const startCamera = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Browser camera API is unavailable here. Use USB barcode scanner or manual SKU input.'
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);

        const tick = async (now: number) => {
          if (cancelled) return;
          if (
            now - lastDecodeMs >= 140 &&
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            lastDecodeMs = now;
            const canvas = canvasRef.current;
            if (canvas) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                let detectedText: string | null = null;

                if (detector) {
                  try {
                    const barcodes = await detector.detect(canvas);
                    const hit = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue.trim());
                    if (hit?.rawValue) detectedText = hit.rawValue;
                  } catch {
                    // fall back to jsQR
                  }
                }

                if (!detectedText) {
                  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (decoded?.data) {
                    detectedText = decoded.data;
                  }
                }

                if (detectedText && !cancelled) {
                  void handleResolveScan(detectedText, 'qr');
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame((t) => void tick(t));
        };

        rafId = requestAnimationFrame((t) => void tick(t));
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Camera access denied';
          setCameraError(
            `Camera unavailable (${msg}). Switch to USB / Manual SKU mode below.`
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [scanMode, facingMode, matchedItemId]);

  const executeAdjustment = async (
    delta: number,
    kind: InventoryMovementKind,
    reason: string,
    workOrderRef: string | null
  ) => {
    if (!matchedItem) return;
    if (settings.requireWorkOrderOnOut && kind === 'OUT' && !workOrderRef) {
      setScanError('Work order / PO reference is required by Stock Settings for OUT movements.');
      woInputRef.current?.focus();
      return;
    }

    setIsBusy(true);
    setScanError(null);
    try {
      const res = await inventoryApi.adjust(matchedItem.id, {
        delta,
        kind,
        reason,
        workOrderRef,
      });
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      onNotify(
        'success',
        `${matchedItem.sku} updated to ${res.item.quantity} units via QR quick action.`
      );
      setMoveWoRef('');
      setMoveReason('');
    } catch (err) {
      const errObj = err as { status?: number; message?: string };
      const message = errObj?.message || 'Failed to record scanned movement.';
      if (errObj?.status && onAuthError?.(errObj.status, message)) return;
      setScanError(message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedItem) return;
    const rawQty = Number.parseInt(moveQty, 10);
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      setScanError('Enter a non-zero integer quantity.');
      return;
    }
    const delta =
      moveKind === 'OUT'
        ? -Math.abs(rawQty)
        : moveKind === 'IN'
          ? Math.abs(rawQty)
          : rawQty;
    const reason =
      moveReason.trim() ||
      (moveKind === 'OUT'
        ? `QR scanned dispatch by ${currentUser?.name ?? 'Operator'}`
        : moveKind === 'IN'
          ? `QR scanned restock by ${currentUser?.name ?? 'Operator'}`
          : `QR count adjustment by ${currentUser?.name ?? 'Operator'}`);
    await executeAdjustment(delta, moveKind, reason, moveWoRef.trim() || null);
  };

  const resetForNextScan = () => {
    setMatchedItemId(null);
    setScanInput('');
    setBarcodeInput('');
    setLastBarcodeTrace(null);
    setScanError(null);
    window.setTimeout(() => {
      if (scanMode === 'barcode') {
        barcodeInputRef.current?.focus();
      } else {
        manualInputRef.current?.focus();
      }
    }, 50);
  };

  const matchedStatus = matchedItem
    ? computeInventoryStatus(matchedItem.quantity, matchedItem.minThreshold)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-modal-title"
      data-testid="qr-scanner-modal"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !isBusy && onClose()}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#1a1c1f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-[#EA580C]" />
            <div>
              <h3
                id="qr-scanner-modal-title"
                className="text-base font-bold text-[#111317] dark:text-white"
              >
                QR Stock Scanner &amp; Quick Dispatch
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                QR camera decode, legacy hardware barcode gun (HID), or manual SKU lookup
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Scanner input mode"
              className="inline-flex flex-wrap items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.06]"
            >
              <button
                type="button"
                role="tab"
                data-testid="scanner-mode-camera"
                aria-selected={scanMode === 'camera'}
                onClick={() => setScanMode('camera')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  scanMode === 'camera'
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                role="tab"
                data-testid="scanner-mode-barcode"
                aria-selected={scanMode === 'barcode'}
                onClick={() => {
                  setScanMode('barcode');
                  setScanError(null);
                  window.setTimeout(() => barcodeInputRef.current?.focus(), 40);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  scanMode === 'barcode'
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Barcode Gun</span>
              </button>
              <button
                type="button"
                role="tab"
                data-testid="scanner-mode-manual"
                aria-selected={scanMode === 'manual'}
                onClick={() => {
                  setScanMode('manual');
                  setScanError(null);
                  window.setTimeout(() => manualInputRef.current?.focus(), 40);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  scanMode === 'manual'
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Manual / SKU</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close QR scanner"
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-white/20 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Camera feed when active and no item resolved yet */}
          {scanMode === 'camera' && !matchedItem && (
            <div className="space-y-2">
              {cameraError ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <div className="font-semibold">Camera Scanner Notice</div>
                    <p>{cameraError}</p>
                  </div>
                </div>
              ) : (
                <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-300 dark:border-white/15 aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-44 h-44 border-2 border-[#EA580C] rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                    }
                    aria-label="Switch camera"
                    className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-black/70 text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Flip Camera</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Supplementary Legacy Hardware Barcode Mode */}
          {scanMode === 'barcode' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleResolveScan(barcodeInput, 'barcode');
              }}
              data-testid="barcode-scanner-panel"
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141619] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111317] dark:text-white">
                  <Barcode className="w-4 h-4 text-[#EA580C]" />
                  <span>Legacy Hardware Barcode Input (1D Wedge / RS-232 / USB HID)</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Code-128 · Code-39 · EAN-13 · Enter / Tab
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Barcode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={barcodeInputRef}
                    id="barcode-scanner-input"
                    data-testid="barcode-scanner-input"
                    type="text"
                    autoFocus
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab' && barcodeInput.trim()) {
                        e.preventDefault();
                        void handleResolveScan(barcodeInput, 'barcode');
                      }
                    }}
                    placeholder="Focus here & pull trigger (e.g. ]C1HVACFLT01, CODE128:ELEC-BRK-32)..."
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#1a1c1f] border border-slate-200 dark:border-white/15 text-xs font-mono text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="barcode-scanner-lookup-button"
                  className="px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                >
                  Resolve Barcode
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="barcode-strip-prefix-toggle"
                    checked={stripSymbologyPrefix}
                    onChange={(e) => setStripSymbologyPrefix(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-[#EA580C]"
                  />
                  <span>Strip AIM / wedge prefixes (]C1, ]E0, CODE128:)</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="barcode-auto-dispatch-toggle"
                    checked={autoIssueOnBarcodeScan}
                    onChange={(e) => setAutoIssueOnBarcodeScan(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-[#EA580C]"
                  />
                  <span>Auto-issue (-1) immediately on scan</span>
                </label>
              </div>

              {lastBarcodeTrace && (
                <div
                  data-testid="barcode-scan-trace"
                  className="text-[11px] font-mono text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/80 dark:border-white/[0.06]"
                >
                  Raw: {lastBarcodeTrace.raw}
                  {lastBarcodeTrace.strippedPrefix
                    ? ` · Stripped prefix: ${lastBarcodeTrace.strippedPrefix}`
                    : ''}
                  {` · Matched SKU: ${lastBarcodeTrace.resolvedSku}`}
                </div>
              )}

              {!matchedItem && items.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                    Simulate 1D gun read:
                  </span>
                  {[
                    `]C1${items[0].sku.replace(/-/g, '')}`,
                    ...(items[1] ? [`CODE128:${items[1].sku}`] : []),
                    ...(items[2] ? [`]E0${items[2].sku}`] : []),
                  ].map((sampleCode) => (
                    <button
                      key={sampleCode}
                      type="button"
                      onClick={() => void handleResolveScan(sampleCode, 'barcode')}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#1a1c1f] hover:bg-orange-50 dark:hover:bg-orange-950/40 border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer transition"
                    >
                      {sampleCode}
                    </button>
                  ))}
                </div>
              )}
            </form>
          ) : (
            /* QR / Manual SKU Bar */
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleResolveScan(scanInput, 'qr');
              }}
              className="space-y-2.5"
            >
              <label
                htmlFor="qr-scanner-sku-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Manual SKU or QR Payload Lookup
              </label>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={manualInputRef}
                    id="qr-scanner-sku-input"
                    data-testid="qr-scanner-input"
                    type="text"
                    autoFocus={scanMode === 'manual'}
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Scan QR or type SKU (e.g. HVAC-FLT-01, ?stockSku=..., JSON)..."
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="qr-scanner-lookup-button"
                  className="px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                >
                  Lookup Item
                </button>
              </div>

              {!matchedItem && items.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                    Quick SKUs:
                  </span>
                  {items.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleResolveScan(item.sku, 'qr')}
                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#141619] hover:bg-orange-50 dark:hover:bg-orange-950/40 border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer transition"
                    >
                      {item.sku}
                    </button>
                  ))}
                </div>
              )}
            </form>
          )}

          {scanError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Resolved Item Sheet + Quick IN/OUT Actions */}
          {matchedItem && (
            <div
              data-testid="scanned-item-sheet"
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141619] p-4 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="p-1.5 rounded-xl bg-white border border-slate-200 shrink-0">
                    <QrCodeSvg
                      payload={buildInventoryQrPayload(
                        matchedItem,
                        settings.qrConfig,
                        getBrowserOrigin()
                      )}
                      errorCorrection={settings.qrConfig.errorCorrection}
                      size={76}
                      title={`QR ${matchedItem.sku}`}
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="text-[11px] font-mono font-bold text-[#EA580C]">
                      {matchedItem.sku} · {matchedItem.category}
                    </div>
                    <h4 className="text-sm sm:text-base font-bold text-[#111317] dark:text-white leading-snug">
                      {matchedItem.name}
                    </h4>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {matchedItem.location} · Supplier: {matchedItem.supplier}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Current Stock</div>
                  <div
                    data-testid="scanned-item-qty"
                    className="text-2xl font-bold tabular-nums text-[#111317] dark:text-white"
                  >
                    {matchedItem.quantity}
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      matchedStatus === 'In Stock'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : matchedStatus === 'Low Stock'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {matchedStatus} (Min: {matchedItem.minThreshold})
                  </div>
                </div>
              </div>

              {/* Instant +/- Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Quick Adjust:
                  </span>
                  {[-5, -1].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={isBusy || matchedItem.quantity === 0}
                      onClick={() =>
                        void executeAdjustment(
                          delta,
                          'OUT',
                          `QR quick issue (${delta})`,
                          moveWoRef.trim() || null
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 hover:border-rose-400 text-xs font-bold tabular-nums text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                    >
                      {delta}
                    </button>
                  ))}
                  {[1, 5, 10].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void executeAdjustment(
                          delta,
                          'IN',
                          `QR quick restock (+${delta})`,
                          moveWoRef.trim() || null
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 hover:border-emerald-500 text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400 disabled:opacity-40 cursor-pointer"
                    >
                      +{delta}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditItem(matchedItem);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Item</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetForNextScan}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#EA580C] hover:underline cursor-pointer"
                  >
                    Scan Another
                  </button>
                </div>
              </div>

              {/* Detailed Movement Form */}
              <form
                onSubmit={(e) => void handleSubmitForm(e)}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]"
              >
                <div className="sm:col-span-4">
                  <label
                    htmlFor="scan-mov-kind"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Action
                  </label>
                  <select
                    id="scan-mov-kind"
                    value={moveKind}
                    onChange={(e) => setMoveKind(e.target.value as InventoryMovementKind)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-xs"
                  >
                    <option value="OUT">OUT · Issue (-)</option>
                    <option value="IN">IN · Restock (+)</option>
                    <option value="ADJUST">ADJUST · Count (+/-)</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="scan-mov-qty"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Quantity
                  </label>
                  <input
                    id="scan-mov-qty"
                    type="number"
                    required
                    value={moveQty}
                    onChange={(e) => setMoveQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-xs tabular-nums"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="scan-mov-wo"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                  >
                    WO / PO Ref {settings.requireWorkOrderOnOut && moveKind === 'OUT' ? '*' : '(opt.)'}
                  </label>
                  <input
                    ref={woInputRef}
                    id="scan-mov-wo"
                    type="text"
                    value={moveWoRef}
                    onChange={(e) => setMoveWoRef(e.target.value)}
                    placeholder="e.g. WO-2026-1140"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-xs font-mono"
                  />
                </div>

                <div className="sm:col-span-8">
                  <input
                    type="text"
                    aria-label="Movement reason"
                    value={moveReason}
                    onChange={(e) => setMoveReason(e.target.value)}
                    placeholder="Intervention note or delivery reference (optional)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>

                <div className="sm:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={isBusy}
                    data-testid="scanned-item-apply-button"
                    className="w-full px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Saving...' : 'Apply Movement'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
