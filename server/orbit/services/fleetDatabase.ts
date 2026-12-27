import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  type FleetTenantState,
  tickFleetVehicles,
} from '../../../src/data/geoFlotte';
import {
  DEFAULT_MAX_SNAPSHOTS_PER_TENANT,
  FLEET_SNAPSHOT_INTERVAL_MS,
  FLEET_SNAPSHOT_INTERVAL_SECONDS,
  type FleetDatabaseQueryFilters,
  type FleetDatabaseQueryResponse,
  type FleetDatabaseSnapshot,
  type FleetDatabaseTenantStore,
  type FleetSnapshotTrigger,
  buildFleetSnapshot,
  filterDatabaseRecords,
  flattenSnapshotsToRecords,
  pruneSnapshots,
  toSnapshotSummary,
} from '../../../src/utils/fleetDatabase';
import { emitFleetDbSnapshot } from './fleetRealtime';
import { getOrInitTenantWorkspace, loadStore, withStoreTransaction } from '../store';

interface FleetDatabaseFile {
  version: 1;
  tenants: Record<string, FleetDatabaseTenantStore>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'fleet-database.json');

let dbCache: FleetDatabaseFile | null = null;
let writeQueue: Promise<void> = Promise.resolve();
let mutationQueue: Promise<unknown> = Promise.resolve();
let recorderTimer: ReturnType<typeof setInterval> | null = null;
let globalNextTickAtMs: number | null = null;

function createEmptyDb(): FleetDatabaseFile {
  return { version: 1, tenants: {} };
}

function getOrCreateTenantDb(db: FleetDatabaseFile, tenantId: string): FleetDatabaseTenantStore {
  const existing = db.tenants[tenantId];
  if (existing && Array.isArray(existing.snapshots)) {
    if (typeof existing.autoCaptureEnabled !== 'boolean') {
      existing.autoCaptureEnabled = true;
    }
    if (!Number.isFinite(existing.intervalSec) || existing.intervalSec <= 0) {
      existing.intervalSec = FLEET_SNAPSHOT_INTERVAL_SECONDS;
    }
    return existing;
  }

  const nextCaptureAt = globalNextTickAtMs
    ? new Date(globalNextTickAtMs).toISOString()
    : new Date(Date.now() + FLEET_SNAPSHOT_INTERVAL_MS).toISOString();

  const created: FleetDatabaseTenantStore = {
    autoCaptureEnabled: true,
    intervalSec: FLEET_SNAPSHOT_INTERVAL_SECONDS,
    lastCaptureAt: null,
    nextCaptureAt,
    snapshots: [],
  };
  db.tenants[tenantId] = created;
  return created;
}

async function persistDb(db: FleetDatabaseFile): Promise<void> {
  const payload = JSON.stringify(db);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpPath = `${DB_FILE}.tmp`;
    await fs.writeFile(tmpPath, payload, 'utf8');
    await fs.rename(tmpPath, DB_FILE);
  });
  await writeQueue;
}

async function loadDb(): Promise<FleetDatabaseFile> {
  if (dbCache) return dbCache;
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FleetDatabaseFile>;
    if (parsed && typeof parsed === 'object' && parsed.tenants && typeof parsed.tenants === 'object') {
      dbCache = {
        version: 1,
        tenants: parsed.tenants as Record<string, FleetDatabaseTenantStore>,
      };
      return dbCache;
    }
  } catch {
    // Initialize fresh database file on first use
  }
  dbCache = createEmptyDb();
  await persistDb(dbCache);
  return dbCache;
}

async function withDbTransaction<T>(
  fn: (db: FleetDatabaseFile) => Promise<T> | T
): Promise<T> {
  const run = mutationQueue.then(async () => {
    const db = await loadDb();
    const result = await fn(db);
    await persistDb(db);
    return result;
  });
  mutationQueue = run.catch(() => undefined);
  return run;
}

export async function flushFleetDatabase(): Promise<void> {
  await mutationQueue.catch(() => undefined);
  await writeQueue.catch(() => undefined);
}

export function resetFleetDatabaseCacheForTests(): void {
  dbCache = null;
  globalNextTickAtMs = null;
}

export function getFleetDatabaseFilePath(): string {
  return DB_FILE;
}

export async function recordTenantFleetSnapshot(
  tenantId: string,
  fleet: FleetTenantState,
  trigger: FleetSnapshotTrigger,
  options?: { nextCaptureAt?: string | null; emit?: boolean }
): Promise<FleetDatabaseSnapshot> {
  const nowIso = new Date().toISOString();
  const snapshotId = `snap-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const snapshot = buildFleetSnapshot({
    vehicles: fleet.vehicles,
    entities: fleet.entities,
    drivers: fleet.drivers,
    trigger,
    recordedAt: nowIso,
    intervalSec: FLEET_SNAPSHOT_INTERVAL_SECONDS,
    snapshotId,
  });

  const resolvedNextCapture =
    options?.nextCaptureAt !== undefined
      ? options.nextCaptureAt
      : globalNextTickAtMs
        ? new Date(globalNextTickAtMs).toISOString()
        : new Date(Date.now() + FLEET_SNAPSHOT_INTERVAL_MS).toISOString();

  await withDbTransaction((db) => {
    const tenantDb = getOrCreateTenantDb(db, tenantId);
    tenantDb.snapshots = pruneSnapshots(
      [snapshot, ...tenantDb.snapshots],
      DEFAULT_MAX_SNAPSHOTS_PER_TENANT
    );
    tenantDb.lastCaptureAt = snapshot.recordedAt;
    if (tenantDb.autoCaptureEnabled) {
      tenantDb.nextCaptureAt = resolvedNextCapture;
    }
    return snapshot;
  });

  if (options?.emit !== false) {
    emitFleetDbSnapshot(tenantId, {
      snapshot: toSnapshotSummary(snapshot),
      recordedAt: snapshot.recordedAt,
      nextCaptureAt: resolvedNextCapture,
      trigger,
    });
  }

  return snapshot;
}

export async function ensureInitialFleetSnapshot(
  tenantId: string,
  fleet: FleetTenantState
): Promise<void> {
  const db = await loadDb();
  const tenantDb = db.tenants[tenantId];
  if (tenantDb && tenantDb.snapshots.length > 0) {
    return;
  }
  await recordTenantFleetSnapshot(tenantId, fleet, 'initial', { emit: false });
}

export async function queryFleetDatabase(
  tenantId: string,
  filters: FleetDatabaseQueryFilters = {},
  limit = 250
): Promise<FleetDatabaseQueryResponse> {
  const db = await loadDb();
  const tenantDb = getOrCreateTenantDb(db, tenantId);
  const allRecords = flattenSnapshotsToRecords(tenantDb.snapshots);
  const filtered = filterDatabaseRecords(allRecords, filters);
  const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)));
  const realTrackedRecords = allRecords.reduce(
    (sum, r) => sum + (r.trackingSource !== 'simulated' ? 1 : 0),
    0
  );

  const effectiveNextCaptureAt = tenantDb.autoCaptureEnabled
    ? globalNextTickAtMs
      ? new Date(globalNextTickAtMs).toISOString()
      : tenantDb.nextCaptureAt
    : null;

  return {
    autoCaptureEnabled: tenantDb.autoCaptureEnabled,
    intervalSec: tenantDb.intervalSec,
    lastCaptureAt: tenantDb.lastCaptureAt,
    nextCaptureAt: effectiveNextCaptureAt,
    totalSnapshots: tenantDb.snapshots.length,
    totalRecords: allRecords.length,
    filteredCount: filtered.length,
    realTrackedRecords,
    snapshots: tenantDb.snapshots.map(toSnapshotSummary),
    records: filtered.slice(0, safeLimit),
  };
}

export async function getAllFilteredFleetDatabaseRecords(
  tenantId: string,
  filters: FleetDatabaseQueryFilters = {}
) {
  const db = await loadDb();
  const tenantDb = getOrCreateTenantDb(db, tenantId);
  const allRecords = flattenSnapshotsToRecords(tenantDb.snapshots);
  return filterDatabaseRecords(allRecords, filters);
}

export async function updateFleetDatabaseSettings(
  tenantId: string,
  autoCaptureEnabled: boolean
): Promise<FleetDatabaseTenantStore> {
  return withDbTransaction((db) => {
    const tenantDb = getOrCreateTenantDb(db, tenantId);
    tenantDb.autoCaptureEnabled = autoCaptureEnabled;
    tenantDb.nextCaptureAt = autoCaptureEnabled
      ? globalNextTickAtMs
        ? new Date(globalNextTickAtMs).toISOString()
        : new Date(Date.now() + FLEET_SNAPSHOT_INTERVAL_MS).toISOString()
      : null;
    return tenantDb;
  });
}

export async function clearTenantFleetDatabase(tenantId: string): Promise<void> {
  await withDbTransaction((db) => {
    const tenantDb = getOrCreateTenantDb(db, tenantId);
    tenantDb.snapshots = [];
    tenantDb.lastCaptureAt = null;
    tenantDb.nextCaptureAt = tenantDb.autoCaptureEnabled
      ? globalNextTickAtMs
        ? new Date(globalNextTickAtMs).toISOString()
        : new Date(Date.now() + FLEET_SNAPSHOT_INTERVAL_MS).toISOString()
      : null;
  });
}

export async function runAutoCaptureCycle(): Promise<number> {
  const nextTickIso = new Date(Date.now() + FLEET_SNAPSHOT_INTERVAL_MS).toISOString();
  globalNextTickAtMs = Date.parse(nextTickIso);

  const store = await loadStore();
  const workspaces = store.tenantWorkspaces ?? {};
  const activeTenantIds = Object.keys(workspaces).filter((tid) => {
    const ws = workspaces[tid];
    return Boolean(ws?.fleetState && Array.isArray(ws.fleetState.vehicles) && ws.fleetState.vehicles.length > 0);
  });

  if (activeTenantIds.length === 0) {
    return 0;
  }

  const db = await loadDb();
  let capturedCount = 0;

  for (const tenantId of activeTenantIds) {
    const tenantDb = db.tenants[tenantId];
    if (tenantDb && tenantDb.autoCaptureEnabled === false) {
      continue;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      if (!ws.fleetState || !Array.isArray(ws.fleetState.vehicles)) {
        return null;
      }
      const next = tickFleetVehicles(ws.fleetState);
      ws.fleetState = next;
      return next;
    });

    if (!fleet) continue;

    await recordTenantFleetSnapshot(tenantId, fleet, 'auto_2min', {
      nextCaptureAt: nextTickIso,
      emit: true,
    });
    capturedCount += 1;
  }

  return capturedCount;
}

export function startFleetDatabaseRecorder(): void {
  if (recorderTimer) return;
  globalNextTickAtMs = Date.now() + FLEET_SNAPSHOT_INTERVAL_MS;
  recorderTimer = setInterval(() => {
    void runAutoCaptureCycle().catch((err) => {
      console.error('[fleet-db-recorder] Auto-capture cycle failed:', err);
    });
  }, FLEET_SNAPSHOT_INTERVAL_MS);
  recorderTimer.unref?.();
}

export async function stopFleetDatabaseRecorder(): Promise<void> {
  if (recorderTimer) {
    clearInterval(recorderTimer);
    recorderTimer = null;
  }
  await flushFleetDatabase();
}
