import React from 'react';
import {
  AlertTriangle,
  Clock,
  FileScan,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { OfflineQueueItem } from '../../utils/offlineIngestQueue';

interface OfflineQueueListProps {
  items: OfflineQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onRetry: (localId: string) => void;
  onDelete: (localId: string) => void;
  onOpenAiDraft?: (item: OfflineQueueItem) => void;
  emptyLabel?: string;
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

export function OfflineQueueList({
  items,
  isOnline,
  isSyncing,
  onRetry,
  onDelete,
  onOpenAiDraft,
  emptyLabel = 'No pending submissions in the local queue.',
}: OfflineQueueListProps) {
  if (items.length === 0) {
    return (
      <p className="text-xs text-[#8E929C] py-5 text-center" data-testid="offline-queue-empty">
        {emptyLabel}
      </p>
    );
  }

  return (
    <ul
      className="divide-y divide-slate-100 dark:divide-white/[0.06]"
      data-testid="offline-queue-list"
    >
      {items.map((item) => {
        const isAiDraft = item.mode === 'pending_ai_extract';
        const statusText = isAiDraft
          ? 'Pending AI document'
          : item.status === 'syncing'
            ? 'Syncing…'
            : item.status === 'error'
              ? 'Validation failed'
              : 'Waiting for network';

        const statusClass =
          item.status === 'error'
            ? 'text-rose-600 dark:text-rose-400'
            : item.status === 'syncing'
              ? 'text-[#EA580C]'
              : 'text-amber-600 dark:text-amber-300';

        return (
          <li
            key={item.localId}
            data-testid="offline-queue-item"
            className="py-3 flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-[#111317] dark:text-white truncate">
                {item.summary || item.targetLabel}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#8E929C] tabular-nums">
                <span>{item.targetLabel}</span>
                <span aria-hidden="true">·</span>
                <span className={`inline-flex items-center gap-1 font-medium ${statusClass}`}>
                  {item.status === 'syncing' ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : item.status === 'error' ? (
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                  ) : isAiDraft ? (
                    <FileScan className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{statusText}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{formatShortTime(item.createdAt)}</span>
                {item.attachments.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.attachments.length} photo{item.attachments.length > 1 ? 's' : ''}
                    </span>
                  </>
                )}
              </div>
              {item.lastError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 pt-0.5 leading-snug">
                  {item.lastError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isAiDraft && onOpenAiDraft ? (
                <button
                  type="button"
                  onClick={() => onOpenAiDraft(item)}
                  className="px-2.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#141619] hover:border-[#EA580C]/50 text-xs font-medium text-[#111317] dark:text-white cursor-pointer whitespace-nowrap"
                >
                  Open in AI
                </button>
              ) : (
                !isAiDraft && (
                  <button
                    type="button"
                    disabled={!isOnline || isSyncing}
                    onClick={() => onRetry(item.localId)}
                    aria-label={`Retry sending ${item.summary || item.targetLabel}`}
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#141619] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-[#d6d9de] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => onDelete(item.localId)}
                aria-label={`Remove ${item.summary || item.targetLabel} from queue`}
                className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#141619] hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center text-[#8E929C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
