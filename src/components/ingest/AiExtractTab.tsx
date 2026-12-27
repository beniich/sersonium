import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileScan,
  FileText,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import {
  resolveIngestionSchema,
  validateAndNormalizeRow,
} from '../../data/ingestionSchemas';
import { ingestApi, type IngestExtractResponse } from '../../services/apiClient';
import { prepareDocumentForAiExtraction } from '../../utils/imageCompress';
import {
  generateIdempotencyKey,
  type OfflineQueueItem,
} from '../../utils/offlineIngestQueue';
import type { OfflineSyncController } from '../FieldCaptureView';
import { IngestionDynamicForm } from '../IngestionDynamicForm';
import { IngestionTargetPicker } from '../IngestionTargetPicker';

interface AiExtractTabProps {
  canSubmit: boolean;
  aiConfigured: boolean;
  targetId: string;
  onTargetChange: (targetId: string) => void;
  offlineSync: OfflineSyncController;
  initialDraft?: OfflineQueueItem | null;
  onConsumeInitialDraft?: () => void;
  onDataMutated: (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

interface PreparedDoc {
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  base64Data: string;
}

export function AiExtractTab({
  canSubmit,
  aiConfigured,
  targetId,
  onTargetChange,
  offlineSync,
  initialDraft,
  onConsumeInitialDraft,
  onDataMutated,
  onNotify,
}: AiExtractTabProps) {
  const [doc, setDoc] = useState<PreparedDoc | null>(null);
  const [loadedDraftId, setLoadedDraftId] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestExtractResponse | null>(null);

  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [mobilePane, setMobilePane] = useState<'form' | 'doc'>('form');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const schema = useMemo(() => resolveIngestionSchema(targetId), [targetId]);
  const savedDrafts = useMemo(
    () => offlineSync.items.filter((i) => i.mode === 'pending_ai_extract' && i.document),
    [offlineSync.items]
  );

  useEffect(() => {
    if (!initialDraft?.document) return;
    onTargetChange(initialDraft.targetId);
    setDoc(initialDraft.document);
    setLoadedDraftId(initialDraft.localId);
    setResult(null);
    setValues({});
    setExtractError(null);
    onConsumeInitialDraft?.();
  }, [initialDraft, onTargetChange, onConsumeInitialDraft]);

  if (!canSubmit) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-8 text-center space-y-2">
        <Lock className="w-5 h-5 text-[#8E929C] mx-auto" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
          AI Extraction is read-only
        </h2>
        <p className="text-xs text-[#8E929C] max-w-md mx-auto">
          Your Viewer role does not permit submitting new records.
        </p>
      </div>
    );
  }

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    setIsPreparing(true);
    setExtractError(null);
    try {
      const prepared = await prepareDocumentForAiExtraction(file);
      setDoc(prepared);
      setLoadedDraftId(null);
      setResult(null);
      setValues({});
      setFieldErrors({});
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Unable to prepare this document.');
    } finally {
      setIsPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleQueueOffline = async () => {
    if (!doc || !schema) return;
    try {
      await offlineSync.queueAiDraft({
        targetId: schema.targetId,
        targetLabel: schema.shortLabel,
        document: doc,
      });
      setDoc(null);
      setHint('');
      onNotify(
        'success',
        'Document saved offline. Return to AI Extraction once back online to analyze it.'
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Offline save failed.');
    }
  };

  const handleExtract = async () => {
    if (!doc || !schema) return;
    setIsExtracting(true);
    setExtractError(null);
    try {
      const res = await ingestApi.extractDocument({
        targetId: schema.targetId,
        mimeType: doc.mimeType,
        base64Data: doc.base64Data,
        fileName: doc.name,
        hint: hint.trim() || undefined,
      });
      setResult(res);
      const nextVals: Record<string, string | boolean> = {};
      for (const field of schema.fields) {
        const extracted = res.fields[field.key];
        if (extracted === null || extracted === undefined) continue;
        nextVals[field.key] = typeof extracted === 'boolean' ? extracted : String(extracted);
      }
      setValues(nextVals);
      setFieldErrors({});
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleConfirmInjection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schema || isSaving) return;
    const validation = validateAndNormalizeRow(schema, values, 0);
    if (!validation.valid) {
      const errs: Record<string, string> = {};
      for (const item of validation.errors) {
        if (!errs[item.field]) errs[item.field] = item.message;
      }
      setFieldErrors(errs);
      setExtractError('Complete the highlighted required fields before confirming.');
      return;
    }

    setIsSaving(true);
    setExtractError(null);
    try {
      const attachments =
        doc && doc.mimeType.startsWith('image/') && schema.supportsPhotos
          ? [
              {
                id: `ai-${Date.now()}`,
                name: doc.name,
                mimeType: doc.mimeType,
                sizeBytes: doc.sizeBytes,
                dataUrl: doc.dataUrl,
                capturedAt: new Date().toISOString(),
              },
            ]
          : [];
      const res = await ingestApi.submitField({
        targetId: schema.targetId,
        payload: validation.normalized,
        attachments,
        idempotencyKey: generateIdempotencyKey('ai'),
        channel: 'ai_extract',
      });
      if (loadedDraftId) {
        await offlineSync.deleteQueuedItem(loadedDraftId);
      }
      setDoc(null);
      setLoadedDraftId(null);
      setResult(null);
      setValues({});
      setHint('');
      onDataMutated({
        touchedClaims: res.touchedClaims,
        touchedInventory: res.touchedInventory,
      });
      onNotify(
        'success',
        res.refId
          ? `Document verified and saved (${res.refId}).`
          : 'Document verified and saved successfully.'
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Error saving extracted record.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="ai-extract-tab">
      {savedDrafts.length > 0 && (
        <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 space-y-2">
          <h3 className="text-xs font-semibold text-[#111317] dark:text-white">
            Documents saved offline ({savedDrafts.length})
          </h3>
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {savedDrafts.map((draft) => (
              <li
                key={draft.localId}
                className="py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#111317] dark:text-white truncate">
                    {draft.document?.name}
                  </div>
                  <div className="text-[11px] text-[#8E929C]">{draft.targetLabel}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!draft.document) return;
                      onTargetChange(draft.targetId);
                      setDoc(draft.document);
                      setLoadedDraftId(draft.localId);
                      setResult(null);
                      setValues({});
                      setExtractError(null);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#111317] dark:text-white hover:border-[#EA580C]/50 cursor-pointer"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => void offlineSync.deleteQueuedItem(draft.localId)}
                    aria-label={`Delete draft ${draft.document?.name ?? ''}`}
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/[0.08] flex items-center justify-center text-[#8E929C] hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Setup / Upload Card */}
      {!result && (
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6">
              <IngestionTargetPicker
                label="Target to pre-fill"
                value={targetId}
                onChange={(next) => {
                  onTargetChange(next);
                  setResult(null);
                  setValues({});
                }}
                testId="ai-target-picker"
              />
            </div>
            <div className="lg:col-span-6">
              <label
                htmlFor="ai-extract-hint"
                className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
              >
                Optional hint (e.g. delivery slip, nameplate)
              </label>
              <input
                id="ai-extract-hint"
                type="text"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="e.g. Extract readings from the main meter"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-sm text-[#111317] dark:text-white placeholder:text-[#8E929C] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35"
              />
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFilePicked(e.target.files?.[0] ?? null)}
            data-testid="ai-file-input"
            aria-label="Select a photo or PDF to analyze"
            className="hidden"
          />

          {!doc ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-[#121418] p-8 text-center">
              {isPreparing ? (
                <Loader2 className="w-6 h-6 text-[#EA580C] animate-spin mx-auto" />
              ) : (
                <div className="flex flex-col items-center gap-2.5">
                  <UploadCloud className="w-7 h-7 text-[#EA580C]" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#111317] dark:text-white">
                    Upload a PDF form or document photo
                  </p>
                  <p className="text-xs text-[#8E929C]">
                    JPEG, PNG, WebP, or PDF · 5 MB max · You review every field before saving
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1 h-10 px-4 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Choose Document
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {doc.mimeType.startsWith('image/') ? (
                  <img
                    src={doc.dataUrl}
                    alt={doc.name}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-white/[0.08] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111317] flex items-center justify-center shrink-0">
                    <FileText className="w-6 h-6 text-[#EA580C]" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#111317] dark:text-white truncate">
                    {doc.name}
                  </div>
                  <div className="text-xs text-[#8E929C] font-mono tabular-nums">
                    {doc.mimeType} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDoc(null);
                    setLoadedDraftId(null);
                    setExtractError(null);
                  }}
                  className="h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] cursor-pointer"
                >
                  Replace
                </button>
                {!offlineSync.isOnline ? (
                  <button
                    type="button"
                    onClick={() => void handleQueueOffline()}
                    data-testid="ai-save-offline-button"
                    className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Save document offline</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isExtracting || !aiConfigured}
                    onClick={() => void handleExtract()}
                    data-testid="ai-run-extract-button"
                    className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isExtracting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{isExtracting ? 'Analyzing…' : 'Extract Fields'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {!offlineSync.isOnline && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Offline mode detected: AI extraction requires a connection, but you can save the document locally to analyze later.
            </p>
          )}
          {offlineSync.isOnline && !aiConfigured && (
            <p className="text-xs text-[#8E929C]">
              AI extraction is not enabled on this server (Gemini API key missing on the server).
            </p>
          )}
          {extractError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {extractError}
            </div>
          )}
        </div>
      )}

      {/* Side-by-side Human Verification */}
      {result && doc && schema && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMobilePane('form')}
                className={`px-3 h-8 rounded-lg text-xs font-medium cursor-pointer ${
                  mobilePane === 'form'
                    ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white'
                    : 'text-[#8E929C]'
                }`}
              >
                Extracted Fields
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('doc')}
                className={`px-3 h-8 rounded-lg text-xs font-medium cursor-pointer ${
                  mobilePane === 'doc'
                    ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white'
                    : 'text-[#8E929C]'
                }`}
              >
                Source Document
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div
              className={`lg:col-span-5 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] overflow-hidden ${
                mobilePane === 'doc' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#111317] dark:text-white truncate">
                  {doc.name}
                </span>
                <span className="text-[#8E929C] font-mono shrink-0">{result.model}</span>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-[#111317] flex items-center justify-center min-h-[360px]">
                {doc.mimeType.startsWith('image/') ? (
                  <img
                    src={doc.dataUrl}
                    alt={doc.name}
                    className="max-h-[600px] w-auto object-contain rounded-lg"
                  />
                ) : (
                  <object
                    data={doc.dataUrl}
                    type="application/pdf"
                    aria-label={doc.name}
                    className="w-full h-[520px] rounded-lg"
                  >
                    <div className="text-center space-y-2 p-6 text-xs text-[#8E929C]">
                      <FileScan className="w-8 h-8 text-[#EA580C] mx-auto" />
                      <p className="font-medium text-[#111317] dark:text-white">{doc.name}</p>
                      <p>Embedded PDF preview is unavailable in this browser.</p>
                    </div>
                  </object>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => void handleConfirmInjection(e)}
              noValidate
              className={`lg:col-span-7 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-4 ${
                mobilePane === 'form' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="pb-3 border-b border-slate-100 dark:border-white/[0.08] space-y-1">
                <div className="text-xs font-semibold text-[#111317] dark:text-white">
                  Verify before saving — {schema.label}
                </div>
                <p className="text-xs text-[#8E929C]">{result.summary}</p>
              </div>

              {result.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-semibold inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Items to review</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {result.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <IngestionDynamicForm
                schema={schema}
                values={values}
                onChange={(k, v) => {
                  setValues((prev) => ({ ...prev, [k]: v }));
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next[k];
                    return next;
                  });
                }}
                errors={fieldErrors}
                confidence={result.confidence}
                columns={2}
              />

              {extractError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                >
                  {extractError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setValues({});
                    setExtractError(null);
                  }}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm &amp; Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
