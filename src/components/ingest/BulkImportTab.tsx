import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import {
  autoMapColumns,
  buildErrorsCsv,
  buildTemplateCsv,
  buildTemplateJson,
  resolveIngestionSchema,
  type DuplicatePolicy,
} from '../../data/ingestionSchemas';
import { ingestApi, type IngestBatchResponse } from '../../services/apiClient';
import { triggerTextDownload } from '../../utils/imageCompress';
import {
  applyColumnMapping,
  parseImportFile,
  type ParsedImportFile,
} from '../../utils/ingestionFileParser';
import { IngestionTargetPicker } from '../IngestionTargetPicker';

interface BulkImportTabProps {
  isAdmin: boolean;
  targetId: string;
  onTargetChange: (targetId: string) => void;
  onOpenFieldMode: () => void;
  onOpenJournal: () => void;
  onDataMutated: (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Array<{ step: WizardStep; label: string }> = [
  { step: 1, label: '1. Target & File' },
  { step: 2, label: '2. Columns' },
  { step: 3, label: '3. Validation' },
  { step: 4, label: '4. Summary' },
];

export function BulkImportTab({
  isAdmin,
  targetId,
  onTargetChange,
  onOpenFieldMode,
  onOpenJournal,
  onDataMutated,
  onNotify,
}: BulkImportTabProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [parsedFile, setParsedFile] = useState<ParsedImportFile | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [keepUnmapped, setKeepUnmapped] = useState(false);

  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [previewFilter, setPreviewFilter] = useState<'all' | 'errors'>('all');
  const [dryRunResult, setDryRunResult] = useState<IngestBatchResponse | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [commitResult, setCommitResult] = useState<IngestBatchResponse | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const schema = useMemo(() => resolveIngestionSchema(targetId), [targetId]);
  const activeSheet = parsedFile?.sheets[sheetIndex] ?? null;

  if (!isAdmin) {
    return (
      <div
        data-testid="bulk-import-restricted"
        className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-8 text-center space-y-3"
      >
        <Lock className="w-5 h-5 text-[#8E929C] mx-auto" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
          Bulk import is restricted to administrators
        </h2>
        <p className="text-xs text-[#8E929C] max-w-md mx-auto leading-relaxed">
          Only Owner and Admin roles can import CSV, Excel, or JSON files in bulk. Use Field Mode or AI Extraction for individual entries.
        </p>
        <button
          type="button"
          onClick={onOpenFieldMode}
          className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] text-white text-xs font-semibold cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Open Field Mode</span>
        </button>
      </div>
    );
  }

  const handleTargetSelection = (nextId: string) => {
    onTargetChange(nextId);
    const nextSchema = resolveIngestionSchema(nextId);
    if (activeSheet && nextSchema) {
      setMapping(autoMapColumns(activeSheet.headers, nextSchema));
    }
    setDryRunResult(null);
    setCommitResult(null);
  };

  const handleFilePicked = async (file: File | null) => {
    if (!file || !schema) return;
    setIsParsing(true);
    setParseError(null);
    try {
      const parsed = await parseImportFile(file);
      const firstSheet = parsed.sheets[0];
      if (!firstSheet || firstSheet.rows.length === 0) {
        throw new Error('The file contains no usable data rows.');
      }
      setParsedFile(parsed);
      setSheetIndex(0);
      setMapping(autoMapColumns(firstSheet.headers, schema));
      setDryRunResult(null);
      setCommitResult(null);
      setStep(2);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to read this file.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSheetChange = (nextIdx: number) => {
    setSheetIndex(nextIdx);
    const sheet = parsedFile?.sheets[nextIdx];
    if (sheet && schema) {
      setMapping(autoMapColumns(sheet.headers, schema));
    }
    setDryRunResult(null);
  };

  const runDryRun = async (policy: DuplicatePolicy = duplicatePolicy) => {
    if (!schema || !activeSheet || !parsedFile) return;
    setIsValidating(true);
    setValidationError(null);
    try {
      const mappedRows = applyColumnMapping(activeSheet.rows, mapping, keepUnmapped);
      const res = await ingestApi.runBatch({
        targetId: schema.targetId,
        rows: mappedRows,
        duplicatePolicy: policy,
        dryRun: true,
        fileName: parsedFile.fileName,
      });
      setDryRunResult(res);
      setStep(3);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleCommit = async () => {
    if (!schema || !activeSheet || !parsedFile) return;
    setIsCommitting(true);
    setValidationError(null);
    try {
      const mappedRows = applyColumnMapping(activeSheet.rows, mapping, keepUnmapped);
      const res = await ingestApi.runBatch({
        targetId: schema.targetId,
        rows: mappedRows,
        duplicatePolicy,
        dryRun: false,
        fileName: parsedFile.fileName,
      });
      setCommitResult(res);
      setStep(4);
      onDataMutated({
        touchedClaims: res.touchedClaims,
        touchedInventory: res.touchedInventory,
      });
      const written = res.batch.createdCount + res.batch.updatedCount;
      onNotify(
        written > 0 ? 'success' : 'error',
        written > 0
          ? `Import complete: ${res.batch.createdCount} created, ${res.batch.updatedCount} updated, ${res.batch.errorCount} error(s).`
          : 'No rows imported. Check the detected errors.'
      );
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setIsCommitting(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setParsedFile(null);
    setSheetIndex(0);
    setMapping({});
    setKeepUnmapped(false);
    setDryRunResult(null);
    setCommitResult(null);
    setParseError(null);
    setValidationError(null);
  };

  const handleDownloadTemplate = (format: 'csv' | 'json') => {
    if (!schema) return;
    const slug = schema.targetId.replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
    if (format === 'csv') {
      triggerTextDownload(buildTemplateCsv(schema, ';'), `template-${slug}.csv`, 'text/csv;charset=utf-8');
    } else {
      triggerTextDownload(buildTemplateJson(schema), `template-${slug}.json`, 'application/json;charset=utf-8');
    }
  };

  const filteredPreview = useMemo(() => {
    if (!dryRunResult) return [];
    if (previewFilter === 'errors') {
      return dryRunResult.preview.filter((r) => r.action === 'error');
    }
    return dryRunResult.preview;
  }, [dryRunResult, previewFilter]);

  const missingRequiredFields = useMemo(() => {
    if (!schema) return [];
    return schema.fields.filter((f) => f.required && !mapping[f.key]);
  }, [schema, mapping]);

  return (
    <div className="space-y-4" data-testid="bulk-import-tab">
      {/* Compact step bar */}
      <nav
        aria-label="Import steps"
        className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]"
      >
        {STEP_LABELS.map((item) => {
          const isCurrent = step === item.step;
          const isDone = step > item.step;
          const canJump =
            item.step < step && (item.step === 1 || (item.step === 2 && Boolean(parsedFile)));
          return (
            <button
              key={item.step}
              type="button"
              disabled={!canJump}
              onClick={() => canJump && setStep(item.step)}
              className={`text-xs transition-colors ${
                isCurrent
                  ? 'font-semibold text-[#EA580C]'
                  : isDone
                    ? 'font-medium text-[#111317] dark:text-white hover:text-[#EA580C] cursor-pointer'
                    : 'text-[#8E929C] cursor-default'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* STEP 1: Target & File */}
      {step === 1 && (
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-7">
              <IngestionTargetPicker
                label="Destination module or service"
                value={targetId}
                onChange={handleTargetSelection}
                testId="bulk-target-picker"
              />
            </div>
            <div className="lg:col-span-5 flex flex-wrap items-center gap-2 lg:justify-end">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('csv')}
                data-testid="bulk-download-template-csv"
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#141619] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>CSV Template</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                data-testid="bulk-download-template-json"
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#141619] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#8E929C]" />
                <span>JSON Template</span>
              </button>
            </div>
          </div>

          {schema && (
            <p className="text-xs text-[#8E929C]">
              {schema.description} · {schema.fields.length} fields ({schema.fields.filter((f) => f.required).length} required)
              {schema.dedupKeyField ? ` · Deduplication key: ${schema.dedupKeyField}` : ''}.
            </p>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              void handleFilePicked(file);
            }}
            className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[#EA580C] bg-[#EA580C]/5'
                : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-[#121418]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => void handleFilePicked(e.target.files?.[0] ?? null)}
              data-testid="bulk-file-input"
              aria-label="Select a CSV, Excel, or JSON file to import"
              className="hidden"
            />
            {isParsing ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="w-6 h-6 text-[#EA580C] animate-spin" />
                <p className="text-xs text-[#8E929C]">Reading file and detecting columns…</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5">
                <UploadCloud className="w-7 h-7 text-[#EA580C]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-[#111317] dark:text-white">
                    Drop your CSV, Excel (.xlsx), or JSON file
                  </p>
                  <p className="text-xs text-[#8E929C] mt-0.5">
                    Up to 1,000 rows · 5 MB max · Automatic delimiter and encoding detection
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 h-10 px-4 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  Choose File
                </button>
              </div>
            )}
          </div>

          {parseError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {parseError}
            </div>
          )}
        </div>
      )}

      {/* STEP 2: Column Mapping */}
      {step === 2 && parsedFile && activeSheet && schema && (
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#111317] dark:text-white truncate">
                  {parsedFile.fileName}
                </div>
                <div className="text-xs text-[#8E929C] tabular-nums">
                  {parsedFile.format.toUpperCase()} · {activeSheet.rows.length} row(s) ·{' '}
                  {activeSheet.headers.length} column(s) → {schema.shortLabel}
                </div>
              </div>
            </div>

            {parsedFile.sheets.length > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="xlsx-sheet-select"
                  className="text-xs text-[#8E929C] whitespace-nowrap"
                >
                  Sheet
                </label>
                <select
                  id="xlsx-sheet-select"
                  value={sheetIndex}
                  onChange={(e) => handleSheetChange(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs text-[#111317] dark:text-white"
                >
                  {parsedFile.sheets.map((s, idx) => (
                    <option key={s.name} value={idx}>
                      {s.name} ({s.rows.length})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                  <th className="py-2 pr-4">Target Field</th>
                  <th className="py-2 pr-4">File Column</th>
                  <th className="py-2">Sample (row 1)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {schema.fields.map((field) => {
                  const selectedHeader = mapping[field.key] ?? '';
                  const sampleVal = selectedHeader ? activeSheet.rows[0]?.[selectedHeader] ?? '' : '';
                  const isMissingReq = field.required && !selectedHeader;
                  return (
                    <tr key={field.key} className="h-11">
                      <td className="py-2 pr-4 align-middle">
                        <div className="font-medium text-[#111317] dark:text-white">
                          {field.label}
                          {field.required && <span className="text-[#EA580C] ml-0.5">*</span>}
                        </div>
                        <div className="text-[11px] font-mono text-[#8E929C]">{field.key}</div>
                      </td>
                      <td className="py-2 pr-4 align-middle min-w-[220px]">
                        <select
                          aria-label={`Column for ${field.label}`}
                          value={selectedHeader}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className={`w-full h-9 px-2.5 rounded-lg border bg-white dark:bg-[#141619] text-xs text-[#111317] dark:text-white ${
                            isMissingReq
                              ? 'border-amber-500/70'
                              : 'border-slate-200 dark:border-white/[0.1]'
                          }`}
                        >
                          <option value="">— Ignore —</option>
                          {activeSheet.headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 align-middle text-[#8E929C] font-mono truncate max-w-[240px]">
                        {sampleVal || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#d0d3d8] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={keepUnmapped}
              onChange={(e) => setKeepUnmapped(e.target.checked)}
              className="w-4 h-4 accent-[#EA580C] rounded"
            />
            <span>Keep unmapped columns in the record</span>
          </label>

          {missingRequiredFields.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Unmapped required fields:{' '}
              {missingRequiredFields.map((f) => f.label).join(', ')}. Validation will flag incomplete rows.
            </p>
          )}

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={resetWizard}
              className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change File</span>
            </button>
            <button
              type="button"
              disabled={isValidating}
              onClick={() => void runDryRun(duplicatePolicy)}
              data-testid="bulk-run-dryrun-button"
              className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isValidating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
              <span>Simulate &amp; Validate</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Dry-Run Validation Preview */}
      {step === 3 && dryRunResult && (
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
              <div>
                <div className="text-[11px] text-[#8E929C]">To Create</div>
                <div
                  data-testid="bulk-dryrun-created"
                  className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400"
                >
                  {dryRunResult.batch.createdCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E929C]">Updates</div>
                <div className="text-lg font-bold font-mono text-[#111317] dark:text-white">
                  {dryRunResult.batch.updatedCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E929C]">Skipped</div>
                <div className="text-lg font-bold font-mono text-[#8E929C]">
                  {dryRunResult.batch.skippedCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E929C]">Errors</div>
                <div
                  data-testid="bulk-dryrun-errors"
                  className={`text-lg font-bold font-mono ${
                    dryRunResult.batch.errorCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[#8E929C]'
                  }`}
                >
                  {dryRunResult.batch.errorCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Duplicate handling"
                className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-[#111317] border border-slate-200/80 dark:border-white/[0.08]"
              >
                {(
                  [
                    { id: 'skip', label: 'Skip duplicates' },
                    { id: 'update', label: 'Update existing' },
                    { id: 'create', label: 'Always create' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isValidating}
                    onClick={() => {
                      setDuplicatePolicy(opt.id);
                      void runDryRun(opt.id);
                    }}
                    className={`px-2.5 h-8 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                      duplicatePolicy === opt.id
                        ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white'
                        : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setPreviewFilter('all')}
                className={`cursor-pointer ${
                  previewFilter === 'all'
                    ? 'font-semibold text-[#111317] dark:text-white underline underline-offset-4 decoration-[#EA580C]'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                All ({dryRunResult.preview.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('errors')}
                className={`cursor-pointer ${
                  previewFilter === 'errors'
                    ? 'font-semibold text-rose-600 dark:text-rose-400 underline underline-offset-4'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                Errors only ({dryRunResult.batch.errorCount})
              </button>
            </div>

            {dryRunResult.batch.errors.length > 0 && (
              <button
                type="button"
                data-testid="bulk-download-errors-csv"
                onClick={() =>
                  triggerTextDownload(
                    buildErrorsCsv(dryRunResult.batch.errors, ';'),
                    `import-errors-${Date.now()}.csv`,
                    'text/csv;charset=utf-8'
                  )
                }
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] hover:bg-slate-50 dark:hover:bg-white/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download errors (CSV)</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-auto border-y border-slate-100 dark:border-white/[0.08]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#121418] text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                <tr>
                  <th className="py-2 px-2 w-14">Row</th>
                  <th className="py-2 px-2 w-28">Action</th>
                  <th className="py-2 px-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredPreview.map((row) => {
                  const actionLabel =
                    row.action === 'create'
                      ? 'Create'
                      : row.action === 'update'
                        ? 'Update'
                        : row.action === 'skip'
                          ? 'Skip'
                          : 'Error';
                  const actionClass =
                    row.action === 'create'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.action === 'update'
                        ? 'text-sky-600 dark:text-sky-400'
                        : row.action === 'error'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#8E929C]';
                  return (
                    <tr key={row.rowIndex} className="h-10">
                      <td className="py-2 px-2 font-mono tabular-nums text-[#8E929C]">
                        #{row.rowIndex + 1}
                      </td>
                      <td className={`py-2 px-2 font-semibold ${actionClass}`}>{actionLabel}</td>
                      <td className="py-2 px-2 text-slate-700 dark:text-[#d0d3d8]">
                        <div>{row.summary || '—'}</div>
                        {row.errors.length > 0 && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                            {row.errors.map((e) => `${e.field}: ${e.message}`).join(' · ')}
                          </div>
                        )}
                        {row.warnings.length > 0 && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-300 mt-0.5">
                            {row.warnings.join(' · ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Adjust Columns</span>
            </button>
            <button
              type="button"
              disabled={
                isCommitting ||
                dryRunResult.batch.createdCount + dryRunResult.batch.updatedCount === 0
              }
              onClick={() => void handleCommit()}
              data-testid="bulk-commit-button"
              className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isCommitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                Import {dryRunResult.batch.createdCount + dryRunResult.batch.updatedCount} valid row(s)
              </span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Commit Summary */}
      {step === 4 && commitResult && (
        <div
          data-testid="bulk-commit-summary"
          className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            {commitResult.batch.errorCount > 0 ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#111317] dark:text-white">
                Import saved — {commitResult.batch.targetLabel}
              </h3>
              <p className="text-xs text-[#8E929C] tabular-nums">
                {commitResult.batch.createdCount} created · {commitResult.batch.updatedCount} updated ·{' '}
                {commitResult.batch.skippedCount} skipped · {commitResult.batch.errorCount} error(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onOpenJournal}
              className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] text-white text-xs font-semibold cursor-pointer"
            >
              View in Log
            </button>
            <button
              type="button"
              onClick={resetWizard}
              className="h-10 px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#111317] dark:text-white hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer"
            >
              New Import
            </button>
            {commitResult.batch.errors.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    buildErrorsCsv(commitResult.batch.errors, ';'),
                    `rejected-${commitResult.batch.id}.csv`,
                    'text/csv;charset=utf-8'
                  )
                }
                className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Rejections</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
