import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ingestApi } from '../services/apiClient';
import {
  computeBackoffMs,
  enqueueOfflineItem,
  generateIdempotencyKey,
  listOfflineItems,
  removeOfflineItem,
  updateOfflineItem,
  type OfflineQueueItem,
} from './offlineIngestQueue';
import type { IngestionAttachment, IngestionLocation } from '../data/ingestionSchemas';

export interface UseOfflineSyncOptions {
  tenantId: string | null | undefined;
  userId: string | null | undefined;
  isAuthenticated: boolean;
  onSynced?: (syncedCount: number) => void;
  onNotify?: (tone: 'success' | 'error', message: string) => void;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  if (typeof status === 'number' && status >= 400 && status < 500) return false;
  if (typeof status === 'number' && status >= 500) return true;
  if (err instanceof TypeError) return true;
  const msg = String((err as { message?: string }).message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  );
}

export function useOfflineSync({
  tenantId,
  userId,
  isAuthenticated,
  onSynced,
  onNotify,
}: UseOfflineSyncOptions) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const syncingRef = useRef(false);
  const onSyncedRef = useRef(onSynced);
  const onNotifyRef = useRef(onNotify);
  onSyncedRef.current = onSynced;
  onNotifyRef.current = onNotify;

  const reloadQueue = useCallback(async () => {
    if (!tenantId || !userId) {
      setItems([]);
      return;
    }
    const list = await listOfflineItems(tenantId, userId);
    setItems(list);
  }, [tenantId, userId]);

  useEffect(() => {
    void reloadQueue();
  }, [reloadQueue]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncNow = useCallback(
    async (forceAll = false): Promise<{ synced: number; failed: number }> => {
      if (!tenantId || !userId || !isAuthenticated) return { synced: 0, failed: 0 };
      if (typeof navigator !== 'undefined' && !navigator.onLine) return { synced: 0, failed: 0 };
      if (syncingRef.current) return { synced: 0, failed: 0 };

      syncingRef.current = true;
      setIsSyncing(true);
      let synced = 0;
      let failed = 0;

      try {
        const current = await listOfflineItems(tenantId, userId);
        const now = Date.now();
        const due = current
          .filter((item) => {
            if (item.mode !== 'direct_submit') return false;
            if (item.status === 'error' && !forceAll) return false;
            if (!forceAll && item.nextRetryAt > now) return false;
            return true;
          })
          .reverse(); // FIFO oldest first

        for (const item of due) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) break;
          await updateOfflineItem(item.localId, { status: 'syncing', lastError: null });
          await reloadQueue();

          try {
            await ingestApi.submitField({
              targetId: item.targetId,
              payload: item.payload,
              attachments: item.attachments,
              location: item.location,
              idempotencyKey: item.idempotencyKey,
              channel: 'field_mobile',
            });
            await removeOfflineItem(item.localId);
            synced += 1;
          } catch (err) {
            const message = err instanceof Error ? err.message : 'Sync error';
            if (isLikelyNetworkError(err)) {
              const nextRetry = item.retryCount + 1;
              await updateOfflineItem(item.localId, {
                status: 'queued',
                retryCount: nextRetry,
                nextRetryAt: Date.now() + computeBackoffMs(nextRetry),
                lastError: 'Connection interrupted — will retry automatically.',
              });
              break;
            } else {
              await updateOfflineItem(item.localId, {
                status: 'error',
                lastError: message,
              });
              failed += 1;
            }
          }
        }

        await reloadQueue();
        if (synced > 0) {
          setLastSyncedAt(new Date().toISOString());
          onSyncedRef.current?.(synced);
          onNotifyRef.current?.(
            'success',
            synced === 1
              ? '1 offline submission synced successfully.'
              : `${synced} offline submissions synced successfully.`
          );
        } else if (failed > 0 && forceAll) {
          onNotifyRef.current?.(
            'error',
            `${failed} submission(s) need attention before sending.`
          );
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }

      return { synced, failed };
    },
    [tenantId, userId, isAuthenticated, reloadQueue]
  );

  // Auto-sync when connectivity returns or tab regains focus
  useEffect(() => {
    if (!isOnline || !isAuthenticated || !tenantId || !userId) return;
    const timer = window.setTimeout(() => {
      void syncNow(false);
    }, 350);
    const handleFocus = () => {
      if (navigator.onLine) void syncNow(false);
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isOnline, isAuthenticated, tenantId, userId, syncNow]);

  const queueSubmission = useCallback(
    async (params: {
      targetId: string;
      targetLabel: string;
      summary: string;
      payload: Record<string, unknown>;
      attachments?: IngestionAttachment[];
      location?: IngestionLocation | null;
      idempotencyKey?: string;
    }): Promise<OfflineQueueItem> => {
      if (!tenantId || !userId) {
        throw new Error('User session is required to save to the local queue.');
      }
      const nowIso = new Date().toISOString();
      const item: OfflineQueueItem = {
        localId: generateIdempotencyKey('loc'),
        idempotencyKey: params.idempotencyKey ?? generateIdempotencyKey('fld'),
        tenantId,
        userId,
        targetId: params.targetId,
        targetLabel: params.targetLabel,
        mode: 'direct_submit',
        summary: params.summary.slice(0, 140),
        payload: params.payload,
        attachments: params.attachments ?? [],
        location: params.location ?? null,
        status: 'queued',
        retryCount: 0,
        nextRetryAt: 0,
        lastError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await enqueueOfflineItem(item);
      await reloadQueue();
      return item;
    },
    [tenantId, userId, reloadQueue]
  );

  const queueAiDraft = useCallback(
    async (params: {
      targetId: string;
      targetLabel: string;
      document: {
        name: string;
        mimeType: string;
        sizeBytes: number;
        dataUrl: string;
        base64Data: string;
      };
    }): Promise<OfflineQueueItem> => {
      if (!tenantId || !userId) {
        throw new Error('User session is required.');
      }
      const nowIso = new Date().toISOString();
      const item: OfflineQueueItem = {
        localId: generateIdempotencyKey('aid'),
        idempotencyKey: generateIdempotencyKey('aidk'),
        tenantId,
        userId,
        targetId: params.targetId,
        targetLabel: params.targetLabel,
        mode: 'pending_ai_extract',
        summary: `Document pending analysis: ${params.document.name}`,
        payload: {},
        attachments: [],
        location: null,
        document: params.document,
        status: 'queued',
        retryCount: 0,
        nextRetryAt: 0,
        lastError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await enqueueOfflineItem(item);
      await reloadQueue();
      return item;
    },
    [tenantId, userId, reloadQueue]
  );

  const deleteQueuedItem = useCallback(
    async (localId: string) => {
      await removeOfflineItem(localId);
      await reloadQueue();
    },
    [reloadQueue]
  );

  const retryQueuedItem = useCallback(
    async (localId: string) => {
      await updateOfflineItem(localId, { status: 'queued', nextRetryAt: 0, lastError: null });
      await reloadQueue();
      await syncNow(true);
    },
    [reloadQueue, syncNow]
  );

  const pendingSubmitCount = useMemo(
    () => items.filter((i) => i.mode === 'direct_submit' && i.status !== 'error').length,
    [items]
  );
  const errorCount = useMemo(
    () => items.filter((i) => i.status === 'error').length,
    [items]
  );
  const aiDraftCount = useMemo(
    () => items.filter((i) => i.mode === 'pending_ai_extract').length,
    [items]
  );

  return {
    isOnline,
    items,
    pendingSubmitCount,
    errorCount,
    aiDraftCount,
    totalPendingCount: items.length,
    isSyncing,
    lastSyncedAt,
    syncNow,
    queueSubmission,
    queueAiDraft,
    deleteQueuedItem,
    retryQueuedItem,
    reloadQueue,
  };
}
