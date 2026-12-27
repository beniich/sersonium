import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  FileScan,
  Gauge,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  MapPin,
  QrCode,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  CHANNEL_LABELS,
  NATIVE_TARGET_IDS,
  canSubmitFieldRole,
  resolveIngestionSchema,
  validateAndNormalizeRow,
  type IngestionAttachment,
  type IngestionLocation,
  type ServiceRecord,
} from '../data/ingestionSchemas';
import type { OrgMember } from '../data/organizations';
import { ingestApi } from '../services/apiClient';
import { compressFieldPhoto, MAX_PHOTO_ATTACHMENTS } from '../utils/imageCompress';
import {
  generateIdempotencyKey,
  type OfflineQueueItem,
} from '../utils/offlineIngestQueue';
import { isLikelyNetworkError } from '../utils/useOfflineSync';
import { usePWAInstall } from '../utils/usePWAInstall';
import { FieldQrScannerModal } from './FieldQrScannerModal';
import { IngestionDynamicForm } from './IngestionDynamicForm';
import { IngestionTargetPicker } from './IngestionTargetPicker';
import { OfflineQueueList } from './ingest/OfflineQueueList';

export interface OfflineSyncController {
  isOnline: boolean;
  items: OfflineQueueItem[];
  pendingSubmitCount: number;
  errorCount: number;
  aiDraftCount: number;
  totalPendingCount: number;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncNow: (forceAll?: boolean) => Promise<{ synced: number; failed: number }>;
  queueSubmission: (params: {
    targetId: string;
    targetLabel: string;
    summary: string;
    payload: Record<string, unknown>;
    attachments?: IngestionAttachment[];
    location?: IngestionLocation | null;
    idempotencyKey?: string;
  }) => Promise<OfflineQueueItem>;
  queueAiDraft: (params: {
    targetId: string;
    targetLabel: string;
    document: {
      name: string;
      mimeType: string;
      sizeBytes: number;
      dataUrl: string;
      base64Data: string;
    };
  }) => Promise<OfflineQueueItem>;
  deleteQueuedItem: (localId: string) => Promise<void>;
  retryQueuedItem: (localId: string) => Promise<void>;
  reloadQueue: () => Promise<void>;
}

interface FieldCaptureViewProps {
  currentUser: OrgMember | null;
  knownSkus: string[];
  offlineSync: OfflineSyncController;
  initialTargetId?: string | null;
  onConsumeInitialTarget?: () => void;
  onOpenAiExtract: (targetId?: string, draft?: OfflineQueueItem) => void;
  onOpenHub: (targetId?: string) => void;
  onDataMutated: (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const QUICK_ACTIONS = [
  { id: NATIVE_TARGET_IDS.CAFM_CLAIMS, label: 'CAFM Incident', icon: AlertTriangle },
  { id: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS, label: 'Stock Movement', icon: ArrowLeftRight },
  { id: NATIVE_TARGET_IDS.TELEMETRY_READINGS, label: 'Reading / Meter', icon: Gauge },
  { id: NATIVE_TARGET_IDS.FIELD_INTERVENTIONS, label: 'Intervention', icon: Wrench },
  { id: NATIVE_TARGET_IDS.ASSETS_360, label: 'Equipment', icon: Cpu },
  { id: 'custom-service', label: 'Other Service', icon: Layers },
] as const;

export function FieldCaptureView({
  currentUser,
  knownSkus,
  offlineSync,
  initialTargetId,
  onConsumeInitialTarget,
  onOpenAiExtract,
  onOpenHub,
  onDataMutated,
  onNotify,
}: FieldCaptureViewProps) {
  const canSubmit = canSubmitFieldRole(currentUser?.role);
  const [targetId, setTargetId] = useState<string>(
    initialTargetId || NATIVE_TARGET_IDS.CAFM_CLAIMS
  );
  const [showServicePicker, setShowServicePicker] = useState<boolean>(() =>
    Boolean(initialTargetId && initialTargetId.startsWith('service:'))
  );
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<IngestionAttachment[]>([]);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [location, setLocation] = useState<IngestionLocation | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanBanner, setScanBanner] = useState<string | null>(null);
  const [recentRecords, setRecentRecords] = useState<ServiceRecord[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (!initialTargetId) return;
    setTargetId(initialTargetId);
    setShowServicePicker(initialTargetId.startsWith('service:'));
    setValues({});
    setFieldErrors({});
    setSubmitError(null);
    onConsumeInitialTarget?.();
  }, [initialTargetId, onConsumeInitialTarget]);

  const schema = useMemo(() => resolveIngestionSchema(targetId), [targetId]);

  const loadRecentRecords = useCallback(async () => {
    if (!offlineSync.isOnline) return;
    setLoadingRecent(true);
    try {
      const res = await ingestApi.listRecords({ limit: 8 });
      setRecentRecords(res.records);
    } catch {
      // Keep previous list if offline/transient
    } finally {
      setLoadingRecent(false);
    }
  }, [offlineSync.isOnline]);

  useEffect(() => {
    void loadRecentRecords();
  }, [loadRecentRecords, offlineSync.lastSyncedAt]);

  const handleSelectQuickAction = (actionId: string) => {
    setFieldErrors({});
    setSubmitError(null);
    setScanBanner(null);
    if (actionId === 'custom-service') {
      setShowServicePicker(true);
      if (!targetId.startsWith('service:')) {
        setValues({});
      }
      return;
    }
    setShowServicePicker(false);
    if (actionId !== targetId) {
      setTargetId(actionId);
      setValues({});
    }
  };

  const handleTargetChange = (nextId: string) => {
    setTargetId(nextId);
    setValues({});
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleFieldChange = (key: string, val: string | boolean) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSubmitError(null);
  };

  const handlePhotoFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_PHOTO_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      onNotify('error', `Maximum ${MAX_PHOTO_ATTACHMENTS} photos per submission.`);
      return;
    }
    setIsCompressingPhoto(true);
    try {
      const selected = Array.from(fileList).slice(0, remaining);
      const compressed: IngestionAttachment[] = [];
      for (const file of selected) {
        const item = await compressFieldPhoto(file);
        compressed.push(item);
      }
      setAttachments((prev) => [...prev, ...compressed].slice(0, MAX_PHOTO_ATTACHMENTS));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to attach photo.');
    } finally {
      setIsCompressingPhoto(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by this browser.');
      return;
    }
    setIsLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy),
          capturedAt: new Date().toISOString(),
        });
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        setLocationError(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied. You can continue without coordinates.'
            : 'GPS location is currently unavailable.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const buildSummary = (payload: Record<string, unknown>, fallbackLabel: string) => {
    const candidate =
      payload.title ??
      payload.name ??
      payload.metricName ??
      payload.sku ??
      payload.assetTag ??
      payload.summary ??
      payload.workOrderRef;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 120);
    }
    return fallbackLabel;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schema || !canSubmit || isSubmitting) return;

    const validation = validateAndNormalizeRow(schema, values, 0);
    if (!validation.valid) {
      const nextErrors: Record<string, string> = {};
      for (const err of validation.errors) {
        if (!nextErrors[err.field]) nextErrors[err.field] = err.message;
      }
      setFieldErrors(nextErrors);
      setSubmitError('Please fix the highlighted fields before saving.');
      return;
    }

    const idempotencyKey = generateIdempotencyKey('fld');
    const summary = buildSummary(validation.normalized, schema.shortLabel);
    setIsSubmitting(true);
    setSubmitError(null);

    const resetForm = () => {
      setValues({});
      setFieldErrors({});
      setAttachments([]);
      setLocation(null);
      setScanBanner(null);
    };

    if (!offlineSync.isOnline) {
      try {
        await offlineSync.queueSubmission({
          targetId: schema.targetId,
          targetLabel: schema.shortLabel,
          summary,
          payload: validation.normalized,
          attachments,
          location,
          idempotencyKey,
        });
        resetForm();
        onNotify(
          'success',
          'Saved offline. Sync will run automatically when connectivity returns.'
        );
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Local save failed.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    try {
      const res = await ingestApi.submitField({
        targetId: schema.targetId,
        payload: validation.normalized,
        attachments,
        location,
        idempotencyKey,
        channel: 'field_mobile',
      });
      resetForm();
      onDataMutated({
        touchedClaims: res.touchedClaims,
        touchedInventory: res.touchedInventory,
      });
      void loadRecentRecords();
      onNotify(
        'success',
        res.refId
          ? `${schema.shortLabel} saved (${res.refId}).`
          : `${schema.shortLabel} saved successfully.`
      );
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        try {
          await offlineSync.queueSubmission({
            targetId: schema.targetId,
            targetLabel: schema.shortLabel,
            summary,
            payload: validation.normalized,
            attachments,
            location,
            idempotencyKey,
          });
          resetForm();
          onNotify(
            'success',
            'Unstable connection: entry queued locally for automatic sync.'
          );
        } catch (qErr) {
          setSubmitError(
            qErr instanceof Error ? qErr.message : 'Unable to save to the local queue.'
          );
        }
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Validation rejected by server.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIosInstallGuide((prev) => !prev);
      return;
    }
    const accepted = await install();
    if (!accepted) {
      setShowIosInstallGuide((prev) => !prev);
    }
  };

  const activeQuickId =
    showServicePicker || targetId.startsWith('service:') ? 'custom-service' : targetId;

  return (
    <div className="space-y-4 pb-24 lg:pb-6" data-testid="field-capture-view">
      {/* Compact connectivity & sync bar */}
      <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {offlineSync.isOnline ? (
            <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" aria-hidden="true" />
          )}
          <span
            data-testid="field-connectivity-status"
            className={`text-xs font-semibold ${
              offlineSync.isOnline
                ? 'text-[#111317] dark:text-white'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {offlineSync.isOnline ? 'Online' : 'Offline'}
          </span>
          <span className="text-xs text-[#8E929C] truncate tabular-nums">
            · {offlineSync.totalPendingCount > 0 ? `${offlineSync.totalPendingCount} pending` : 'Queue up to date'}
            {offlineSync.errorCount > 0 ? ` · ${offlineSync.errorCount} error(s)` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!isInstalled && (isInstallable || isIOS) && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#111317] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-slate-700 dark:text-[#d6d9de] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install App</span>
              <span className="sm:hidden">Install</span>
            </button>
          )}
          <button
            type="button"
            disabled={!offlineSync.isOnline || offlineSync.isSyncing || offlineSync.pendingSubmitCount + offlineSync.errorCount === 0}
            onClick={() => void offlineSync.syncNow(true)}
            data-testid="field-sync-now-button"
            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-55 disabled:cursor-not-allowed text-xs font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${offlineSync.isSyncing ? 'animate-spin' : ''}`} />
            <span>{offlineSync.isSyncing ? 'Syncing…' : 'Sync'}</span>
          </button>
        </div>
      </div>

      {showIosInstallGuide && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#16181d] px-4 py-3 text-xs text-slate-700 dark:text-[#d0d3d8] flex items-start justify-between gap-3">
          <p className="leading-relaxed">
            {isIOS
              ? 'On iOS Safari, tap Share and select "Add to Home Screen" to use Sensorium in full-screen field mode.'
              : 'Open your browser menu and choose "Install app" or "Add to Home screen".'}
          </p>
          <button
            type="button"
            onClick={() => setShowIosInstallGuide(false)}
            aria-label="Close installation guide"
            className="text-[#8E929C] hover:text-[#111317] dark:hover:text-white p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!canSubmit ? (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-6 text-center space-y-2">
          <Lock className="w-5 h-5 text-[#8E929C] mx-auto" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
            Read-only access
          </h2>
          <p className="text-xs text-[#8E929C] max-w-md mx-auto">
            Your role ({currentUser?.role ?? 'Viewer'}) cannot submit field entries. You can review records in Import &amp; Data.
          </p>
          <button
            type="button"
            onClick={() => onOpenHub()}
            className="mt-2 inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold cursor-pointer"
          >
            Open Log
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Primary Capture Column */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            {/* Scan QR + Quick Actions */}
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  data-testid="field-open-qr-scanner"
                  className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Scan QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAiExtract(targetId)}
                  data-testid="field-open-ai-extract"
                  className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#111317] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-semibold text-[#111317] dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileScan className="w-4 h-4 text-[#EA580C]" />
                  <span>Scan Form (AI)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenHub(targetId)}
                  className="hidden sm:inline-flex min-h-[44px] px-3 rounded-xl text-xs font-medium text-[#8E929C] hover:text-[#111317] dark:hover:text-white items-center gap-1 ml-auto cursor-pointer"
                >
                  Import &amp; Data →
                </button>
              </div>

              <div
                className="grid grid-cols-2 sm:grid-cols-3 gap-2"
                role="group"
                aria-label="Quick entry type"
              >
                {QUICK_ACTIONS.map((action) => {
                  const Icon = action.icon;
                  const active = activeQuickId === action.id;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => handleSelectQuickAction(action.id)}
                      data-testid={`field-quick-${action.id}`}
                      aria-pressed={active}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#EA580C] bg-[#EA580C]/10 text-[#111317] dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141619] text-slate-700 dark:text-[#d0d3d8] hover:border-slate-300 dark:hover:border-white/20'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#EA580C]' : 'text-[#8E929C]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{action.label}</span>
                    </button>
                  );
                })}
              </div>

              {(showServicePicker || targetId.startsWith('service:')) && (
                <div className="pt-1">
                  <IngestionTargetPicker
                    label="Target service (128 services)"
                    value={targetId}
                    onChange={handleTargetChange}
                    touchFriendly
                    testId="field-service-target-picker"
                  />
                </div>
              )}

              {scanBanner && (
                <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{scanBanner}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setScanBanner(null)}
                    aria-label="Dismiss QR banner"
                    className="text-[#8E929C] hover:text-[#111317] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Dynamic Schema Form */}
            {schema && (
              <form
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
                className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 sm:p-5 space-y-5"
              >
                <div className="pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                  <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
                    {schema.label}
                  </h2>
                  <p className="text-xs text-[#8E929C] mt-0.5">{schema.description}</p>
                </div>

                <IngestionDynamicForm
                  schema={schema}
                  values={values}
                  onChange={handleFieldChange}
                  errors={fieldErrors}
                  disabled={isSubmitting}
                  touchFriendly
                  columns={2}
                />

                {/* Photos & GPS */}
                {(schema.supportsPhotos || schema.supportsGps) && (
                  <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {schema.supportsPhotos && (
                        <>
                          <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            capture="environment"
                            onChange={(e) => void handlePhotoFiles(e.target.files)}
                            className="hidden"
                          />
                          <input
                            ref={galleryInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            onChange={(e) => void handlePhotoFiles(e.target.files)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isCompressingPhoto || attachments.length >= MAX_PHOTO_ATTACHMENTS}
                            onClick={() => cameraInputRef.current?.click()}
                            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#141619] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45 text-xs font-medium text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isCompressingPhoto ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Camera className="w-4 h-4 text-[#EA580C]" />
                            )}
                            <span>Take photo ({attachments.length}/{MAX_PHOTO_ATTACHMENTS})</span>
                          </button>
                          <button
                            type="button"
                            disabled={isCompressingPhoto || attachments.length >= MAX_PHOTO_ATTACHMENTS}
                            onClick={() => galleryInputRef.current?.click()}
                            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ImagePlus className="w-4 h-4" />
                            <span>Gallery</span>
                          </button>
                        </>
                      )}

                      {schema.supportsGps && (
                        <button
                          type="button"
                          disabled={isLocating}
                          onClick={handleCaptureGps}
                          className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isLocating ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <MapPin className={`w-4 h-4 ${location ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                          )}
                          <span>{location ? 'Location captured' : 'Attach GPS'}</span>
                        </button>
                      )}
                    </div>

                    {location && (
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-[#c4c7c9] font-mono tabular-nums">
                        <span>
                          {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                          {location.accuracyMeters ? ` (±${location.accuracyMeters} m)` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLocation(null)}
                          className="text-[#8E929C] hover:text-rose-600 text-[11px] font-sans cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    {locationError && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">{locationError}</p>
                    )}

                    {attachments.length > 0 && (
                      <div className="grid grid-cols-4 gap-2">
                        {attachments.map((att) => (
                          <div
                            key={att.id}
                            className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-slate-100 dark:bg-[#111317]"
                          >
                            <img
                              src={att.dataUrl}
                              alt={att.name}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                              }
                              aria-label={`Remove photo ${att.name}`}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                  >
                    {submitError}
                  </div>
                )}

                {/* Desktop inline CTA */}
                <div className="hidden lg:flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setValues({});
                      setFieldErrors({});
                      setAttachments([]);
                      setLocation(null);
                      setSubmitError(null);
                    }}
                    className="h-11 px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    data-testid="field-submit-button"
                    className="h-11 px-5 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>
                      {offlineSync.isOnline ? 'Save & Send' : 'Save Offline'}
                    </span>
                  </button>
                </div>

                {/* Mobile sticky bottom CTA */}
                <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#111317]/95 backdrop-blur px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    data-testid="field-submit-button-mobile"
                    className="w-full h-12 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>
                      {offlineSync.isOnline ? 'Save & Send' : 'Save Offline'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Secondary Column: Offline Queue & Recent Submissions */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-4">
            <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-white/[0.08]">
                <h3 className="text-xs font-semibold text-[#111317] dark:text-white">
                  Offline Queue
                </h3>
                <span
                  data-testid="field-queue-count"
                  className="text-xs font-mono tabular-nums text-[#8E929C]"
                >
                  {offlineSync.totalPendingCount}
                </span>
              </div>
              <OfflineQueueList
                items={offlineSync.items}
                isOnline={offlineSync.isOnline}
                isSyncing={offlineSync.isSyncing}
                onRetry={(id) => void offlineSync.retryQueuedItem(id)}
                onDelete={(id) => void offlineSync.deleteQueuedItem(id)}
                onOpenAiDraft={(draft) => onOpenAiExtract(draft.targetId, draft)}
              />
            </section>

            <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-white/[0.08]">
                <h3 className="text-xs font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Recent Submissions</span>
                </h3>
                <button
                  type="button"
                  disabled={!offlineSync.isOnline || loadingRecent}
                  onClick={() => void loadRecentRecords()}
                  aria-label="Refresh recent submissions"
                  className="text-[11px] text-[#8E929C] hover:text-[#111317] dark:hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  {loadingRecent ? 'Loading…' : 'Refresh'}
                </button>
              </div>
              {recentRecords.length === 0 ? (
                <p className="text-xs text-[#8E929C] py-5 text-center">
                  {offlineSync.isOnline
                    ? 'No recent submissions recorded.'
                    : 'Connect to load recent history.'}
                </p>
              ) : (
                <ul
                  className="divide-y divide-slate-100 dark:divide-white/[0.06]"
                  data-testid="field-recent-records"
                >
                  {recentRecords.map((rec) => (
                    <li key={rec.id} className="py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#111317] dark:text-white truncate">
                          {rec.title}
                        </span>
                        {rec.severity && rec.severity !== 'normal' && (
                          <span
                            className={`text-[11px] font-medium shrink-0 ${
                              rec.severity === 'alert'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-300'
                            }`}
                          >
                            {rec.severity === 'alert' ? 'Alert' : 'Warning'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8E929C] tabular-nums truncate">
                        {CHANNEL_LABELS[rec.sourceChannel]}
                        {rec.siteName ? ` · ${rec.siteName}` : ''}
                        {' · '}
                        {new Date(rec.recordedAt).toLocaleString('en-US', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      <FieldQrScannerModal
        isOpen={isScannerOpen}
        knownSkus={knownSkus}
        onClose={() => setIsScannerOpen(false)}
        onResolved={(intent) => {
          setTargetId(intent.suggestedTargetId);
          setShowServicePicker(intent.suggestedTargetId.startsWith('service:'));
          setValues((prev) => ({ ...prev, ...intent.prefill }));
          setFieldErrors({});
          setSubmitError(null);
          setScanBanner(
            intent.label ? `Code detected: ${intent.label}` : 'QR code applied to the form.'
          );
        }}
      />
    </div>
  );
}
