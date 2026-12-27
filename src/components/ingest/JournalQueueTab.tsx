import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CHANNEL_LABELS,
  buildErrorsCsv,
  recordsToCsv,
  type IngestionBatch,
  type ServiceRecord,
} from '../../data/ingestionSchemas';
import { ingestApi } from '../../services/apiClient';
import { triggerTextDownload } from '../../utils/imageCompress';
import type { OfflineQueueItem } from '../../utils/offlineIngestQueue';
import type { OfflineSyncController } from '../FieldCaptureView';
import { OfflineQueueList } from './OfflineQueueList';

interface JournalQueueTabProps {
  isAdmin: boolean;
  offlineSync: OfflineSyncController;
  refreshToken: number;
  onOpenAiDraft: (draft: OfflineQueueItem) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

export function JournalQueueTab({
  isAdmin,
  offlineSync,
  refreshToken,
  onOpenAiDraft,
  onNotify,
}: JournalQueueTabProps) {
  const [batches, setBatches] = useState<IngestionBatch[]>([]);
  const [records, setRecords] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<string>('');

  const loadData = useCallback(async () => {
    if (!offlineSync.isOnline) return;
    setLoading(true);
    try {
      const [bRes, rRes] = await Promise.all([
        ingestApi.listBatches(50),
        ingestApi.listRecords({
          channel: channelFilter || undefined,
          q: searchQuery.trim() || undefined,
          limit: 100,
        }),
      ]);
      setBatches(bRes.batches);
      setRecords(rRes.records);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load ingestion log.');
    } finally {
      setLoading(false);
    }
  }, [offlineSync.isOnline, channelFilter, searchQuery, onNotify]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadData, refreshToken, offlineSync.lastSyncedAt]);

  const handleDeleteRecord = async (rec: ServiceRecord) => {
    try {
      await ingestApi.deleteRecord(rec.id);
      setRecords((prev) => prev.filter((r) => r.id !== rec.id));
      onNotify('success', 'Record deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  return (
    <div className="space-y-4" data-testid="journal-queue-tab">
      {/* Offline Queue */}
      <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
              Local Offline Queue ({offlineSync.totalPendingCount})
            </h2>
            <p className="text-xs text-[#8E929C]">
              Field submissions saved on this device automatically sync when connectivity returns.
            </p>
          </div>
          <button
            type="button"
            disabled={!offlineSync.isOnline || offlineSync.isSyncing || offlineSync.pendingSubmitCount + offlineSync.errorCount === 0}
            onClick={() => void offlineSync.syncNow(true)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-[#111317] dark:text-white disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${offlineSync.isSyncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
        <OfflineQueueList
          items={offlineSync.items}
          isOnline={offlineSync.isOnline}
          isSyncing={offlineSync.isSyncing}
          onRetry={(id) => void offlineSync.retryQueuedItem(id)}
          onDelete={(id) => void offlineSync.deleteQueuedItem(id)}
          onOpenAiDraft={onOpenAiDraft}
        />
      </section>

      {/* Batches */}
      <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
            Batch History ({batches.length})
          </h2>
          <button
            type="button"
            disabled={!offlineSync.isOnline || loading}
            onClick={() => void loadData()}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-[#d0d3d8] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {batches.length === 0 ? (
          <p className="text-xs text-[#8E929C] py-5 text-center">
            No ingestion batches recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs" data-testid="journal-batches-table">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                  <th className="py-2 w-7" aria-label="Details" />
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Author</th>
                  <th className="py-2 pr-3">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {batches.map((b) => {
                  const expanded = expandedBatchId === b.id;
                  const hasDetails = b.errors.length > 0 || Boolean(b.fileName);
                  return (
                    <React.Fragment key={b.id}>
                      <tr className="h-10">
                        <td className="py-2 pr-1">
                          {hasDetails && (
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-label={`Show details for batch ${b.targetLabel}`}
                              onClick={() => setExpandedBatchId(expanded ? null : b.id)}
                              className="p-1 text-[#8E929C] hover:text-[#111317] dark:hover:text-white cursor-pointer"
                            >
                              {expanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[#8E929C] whitespace-nowrap">
                          {new Date(b.createdAt).toLocaleString('en-US', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </td>
                        <td className="py-2 pr-3 text-slate-700 dark:text-[#d0d3d8] whitespace-nowrap">
                          {CHANNEL_LABELS[b.channel]}
                        </td>
                        <td className="py-2 pr-3 font-medium text-[#111317] dark:text-white truncate max-w-[220px]">
                          {b.targetLabel}
                        </td>
                        <td className="py-2 pr-3 text-[#8E929C] truncate max-w-[160px]">
                          {b.actorName}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap">
                          <span className="text-emerald-600 dark:text-emerald-400">+{b.createdCount}</span>
                          {' · '}
                          <span className="text-[#8E929C]">{b.updatedCount} upd</span>
                          {' · '}
                          <span className={b.errorCount > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-[#8E929C]'}>
                            {b.errorCount} err.
                          </span>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={6} className="py-3 px-4 bg-slate-50/70 dark:bg-[#121418] space-y-2">
                            {b.fileName && (
                              <div className="text-[11px] text-[#8E929C]">
                                File: <span className="font-mono text-[#111317] dark:text-white">{b.fileName}</span>
                              </div>
                            )}
                            {b.errors.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                    Errors ({b.errors.length})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerTextDownload(
                                        buildErrorsCsv(b.errors, ';'),
                                        `rejected-${b.id}.csv`,
                                        'text/csv;charset=utf-8'
                                      )
                                    }
                                    className="text-[11px] text-slate-700 dark:text-[#d0d3d8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Export CSV</span>
                                  </button>
                                </div>
                                <ul className="space-y-0.5 text-[11px] text-rose-700 dark:text-rose-300 font-mono">
                                  {b.errors.slice(0, 10).map((err, i) => (
                                    <li key={i}>
                                      L{err.rowIndex + 1} {err.field ? `[${err.field}] ` : ''}— {err.message}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Ingested Records */}
      <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
            Ingested Records ({records.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E929C] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search…"
                aria-label="Filter ingested records"
                className="h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs text-[#111317] dark:text-white"
              />
            </div>
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs text-[#111317] dark:text-white"
            >
              <option value="">All channels</option>
              <option value="field_mobile">Mobile Field</option>
              <option value="file_import">File Import</option>
              <option value="ai_extract">AI Extraction</option>
              <option value="api_webhook">API / Webhook</option>
            </select>
            <button
              type="button"
              disabled={records.length === 0}
              onClick={() =>
                triggerTextDownload(
                  recordsToCsv(records, ';'),
                  `ingested-records-${new Date().toISOString().slice(0, 10)}.csv`,
                  'text/csv;charset=utf-8'
                )
              }
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#111317] dark:text-white disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-[#8E929C] py-5 text-center">
            No records match these filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs" data-testid="journal-records-table">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Site / Asset</th>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Author</th>
                  <th className="py-2 pr-3">Date</th>
                  {isAdmin && <th className="py-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {records.map((rec) => (
                  <tr key={rec.id} className="h-10">
                    <td className="py-2 pr-3 font-medium text-[#111317] dark:text-white max-w-[260px] truncate">
                      {rec.title}
                    </td>
                    <td className="py-2 pr-3 text-[#8E929C] truncate max-w-[180px]">
                      {[rec.siteName, rec.assetTag].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-[#d0d3d8] whitespace-nowrap">
                      {CHANNEL_LABELS[rec.sourceChannel]}
                    </td>
                    <td className="py-2 pr-3 text-[#8E929C] truncate max-w-[140px]">
                      {rec.recordedBy}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#8E929C] whitespace-nowrap">
                      {new Date(rec.recordedAt).toLocaleString('en-US', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </td>
                    {isAdmin && (
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRecord(rec)}
                          aria-label={`Delete ${rec.title}`}
                          className="p-1.5 rounded-lg text-[#8E929C] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
