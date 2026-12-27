import type { IngestionAttachment, IngestionLocation } from '../data/ingestionSchemas';

export type OfflineQueueMode = 'direct_submit' | 'pending_ai_extract';
export type OfflineQueueStatus = 'queued' | 'syncing' | 'error';

export interface OfflineQueueItem {
  localId: string;
  idempotencyKey: string;
  tenantId: string;
  userId: string;
  targetId: string;
  targetLabel: string;
  mode: OfflineQueueMode;
  summary: string;
  payload: Record<string, unknown>;
  attachments: IngestionAttachment[];
  location: IngestionLocation | null;
  document?: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
    base64Data: string;
  } | null;
  status: OfflineQueueStatus;
  retryCount: number;
  nextRetryAt: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

const DB_NAME = 'sensorium-field-ingest-v1';
const DB_VERSION = 1;
const STORE_NAME = 'queue';

// Fallback in-memory map if IndexedDB is blocked (private mode / SSR)
const memoryFallback = new Map<string, OfflineQueueItem>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'localId' });
        store.createIndex('by_scope', ['tenantId', 'userId'], { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

export function generateIdempotencyKey(prefix = 'fld'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function computeBackoffMs(retryCount: number): number {
  const clamped = Math.max(0, Math.min(retryCount, 6));
  return Math.min(5 * 60 * 1000, 3000 * Math.pow(2, clamped));
}

export async function enqueueOfflineItem(item: OfflineQueueItem): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallback.set(item.localId, item);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    memoryFallback.set(item.localId, item);
  }
}

export async function listOfflineItems(
  tenantId: string,
  userId: string
): Promise<OfflineQueueItem[]> {
  if (!tenantId || !userId) return [];
  let items: OfflineQueueItem[] = [];
  if (hasIndexedDb()) {
    try {
      const db = await openDb();
      items = await new Promise<OfflineQueueItem[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('by_scope');
        const req = index.getAll([tenantId, userId]);
        req.onsuccess = () => resolve((req.result as OfflineQueueItem[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      items = Array.from(memoryFallback.values()).filter(
        (i) => i.tenantId === tenantId && i.userId === userId
      );
    }
  } else {
    items = Array.from(memoryFallback.values()).filter(
      (i) => i.tenantId === tenantId && i.userId === userId
    );
  }
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function updateOfflineItem(
  localId: string,
  patch: Partial<OfflineQueueItem>
): Promise<OfflineQueueItem | null> {
  if (!hasIndexedDb()) {
    const existing = memoryFallback.get(localId);
    if (!existing) return null;
    const next = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    memoryFallback.set(localId, next);
    return next;
  }
  try {
    const db = await openDb();
    const updated = await new Promise<OfflineQueueItem | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(localId);
      getReq.onsuccess = () => {
        const existing = getReq.result as OfflineQueueItem | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const next: OfflineQueueItem = {
          ...existing,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        store.put(next);
        tx.oncomplete = () => resolve(next);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return updated;
  } catch {
    const existing = memoryFallback.get(localId);
    if (!existing) return null;
    const next = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    memoryFallback.set(localId, next);
    return next;
  }
}

export async function removeOfflineItem(localId: string): Promise<void> {
  memoryFallback.delete(localId);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup failure
  }
}
