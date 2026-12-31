import type {
  FleetDriver,
  FleetEntity,
  FleetLockStatus,
  FleetTrackingSource,
  FleetVehicle,
  FleetVehicleStatus,
} from '../data/geoFlotte';

export const FLEET_SNAPSHOT_INTERVAL_MS = 2 * 60 * 1000;
export const FLEET_SNAPSHOT_INTERVAL_SECONDS = 120;
export const DEFAULT_MAX_SNAPSHOTS_PER_TENANT = 180; // 6 hours of 2-minute fleet captures

export type FleetSnapshotTrigger = 'auto_2min' | 'manual' | 'initial';

export interface FleetDatabaseRecord {
  id: string;
  snapshotId: string;
  recordedAt: string;
  intervalSec: number;
  trigger: FleetSnapshotTrigger;
  vehicleId: string;
  plate: string;
  brand: string;
  model: string;
  entityId: string;
  entityCode: string;
  driverName: string | null;
  iButtonSerial: string | null;
  trackerSerial: string;
  simPhoneNumber: string | null;
  trackingSource: FleetTrackingSource;
  status: FleetVehicleStatus;
  ignitionOn: boolean;
  speedKmh: number;
  headingDeg: number;
  lat: number;
  lng: number;
  fuelPct: number;
  batteryPct: number;
  odometerKm: number;
  gsmSignalPct: number | null;
  satellites: number | null;
  gpsSats?: number | null;
  glonassSats?: number | null;
  galileoSats?: number | null;
  beidouSats?: number | null;
  constellationMode?: string | null;
  lockStatus: FleetLockStatus;
}

export interface FleetDatabaseSnapshot {
  id: string;
  recordedAt: string;
  intervalSec: number;
  trigger: FleetSnapshotTrigger;
  vehicleCount: number;
  movingCount: number;
  idleCount: number;
  stoppedCount: number;
  offlineCount: number;
  realTrackedCount: number;
  avgSpeedKmh: number;
  avgFuelPct: number;
  records: FleetDatabaseRecord[];
}

export type FleetDatabaseSnapshotSummary = Omit<FleetDatabaseSnapshot, 'records'>;

export interface FleetDatabaseTenantStore {
  autoCaptureEnabled: boolean;
  intervalSec: number;
  lastCaptureAt: string | null;
  nextCaptureAt: string | null;
  snapshots: FleetDatabaseSnapshot[];
}

export interface FleetDatabaseQueryFilters {
  q?: string;
  snapshotId?: string;
  vehicleId?: string;
  entityId?: string;
  status?: FleetVehicleStatus | 'all';
  trigger?: FleetSnapshotTrigger | 'all';
  source?: FleetTrackingSource | 'all';
}

export interface FleetDatabaseQueryResponse {
  autoCaptureEnabled: boolean;
  intervalSec: number;
  lastCaptureAt: string | null;
  nextCaptureAt: string | null;
  totalSnapshots: number;
  totalRecords: number;
  filteredCount: number;
  realTrackedRecords: number;
  snapshots: FleetDatabaseSnapshotSummary[];
  records: FleetDatabaseRecord[];
}

function makeId(prefix: string, tsMs: number, suffix: string): string {
  return `${prefix}-${tsMs}-${suffix}`;
}

export function buildFleetSnapshot(params: {
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  drivers: FleetDriver[];
  trigger: FleetSnapshotTrigger;
  recordedAt?: string;
  intervalSec?: number;
  snapshotId?: string;
}): FleetDatabaseSnapshot {
  const recordedAt = params.recordedAt ?? new Date().toISOString();
  const tsMs = Number.isNaN(Date.parse(recordedAt)) ? Date.now() : Date.parse(recordedAt);
  const intervalSec = params.intervalSec ?? FLEET_SNAPSHOT_INTERVAL_SECONDS;
  const snapshotId =
    params.snapshotId ??
    makeId('snap', tsMs, Math.random().toString(36).slice(2, 7));

  const entityMap = new Map<string, FleetEntity>();
  for (const e of params.entities) {
    entityMap.set(e.id, e);
  }
  const driverMap = new Map<string, FleetDriver>();
  for (const d of params.drivers) {
    driverMap.set(d.id, d);
  }

  let movingCount = 0;
  let idleCount = 0;
  let stoppedCount = 0;
  let offlineCount = 0;
  let realTrackedCount = 0;
  let speedSum = 0;
  let fuelSum = 0;

  const records: FleetDatabaseRecord[] = params.vehicles.map((v, idx) => {
    if (v.status === 'moving') movingCount += 1;
    else if (v.status === 'idle') idleCount += 1;
    else if (v.status === 'offline') offlineCount += 1;
    else stoppedCount += 1;

    const trackingSource: FleetTrackingSource = v.trackingSource ?? 'simulated';
    if (trackingSource !== 'simulated') {
      realTrackedCount += 1;
    }

    speedSum += Number.isFinite(v.speedKmh) ? v.speedKmh : 0;
    fuelSum += Number.isFinite(v.fuelPct) ? v.fuelPct : 0;

    const entity = entityMap.get(v.entityId);
    const driver = v.driverId ? driverMap.get(v.driverId) : undefined;

    return {
      id: `${snapshotId}-${idx}-${v.id}`,
      snapshotId,
      recordedAt,
      intervalSec,
      trigger: params.trigger,
      vehicleId: v.id,
      plate: v.plate,
      brand: v.brand,
      model: v.model,
      entityId: v.entityId,
      entityCode: entity?.code ?? v.entityId,
      driverName: driver?.fullName ?? null,
      iButtonSerial: v.iButtonSerial ?? null,
      trackerSerial: v.trackerSerial,
      simPhoneNumber: v.simPhoneNumber ?? null,
      trackingSource,
      status: v.status,
      ignitionOn: Boolean(v.ignitionOn),
      speedKmh: Number((v.speedKmh ?? 0).toFixed(1)),
      headingDeg: Math.round(v.headingDeg ?? 0),
      lat: Number((v.lat ?? 0).toFixed(6)),
      lng: Number((v.lng ?? 0).toFixed(6)),
      fuelPct: Number((v.fuelPct ?? 0).toFixed(1)),
      batteryPct: Number((v.batteryPct ?? 0).toFixed(1)),
      odometerKm: Math.round(v.odometerKm ?? 0),
      gsmSignalPct: typeof v.gsmSignalPct === 'number' ? Math.round(v.gsmSignalPct) : null,
      satellites: typeof v.satellites === 'number' ? Math.round(v.satellites) : null,
      gpsSats: typeof v.gpsSats === 'number' ? Math.round(v.gpsSats) : null,
      glonassSats: typeof v.glonassSats === 'number' ? Math.round(v.glonassSats) : null,
      galileoSats: typeof v.galileoSats === 'number' ? Math.round(v.galileoSats) : null,
      beidouSats: typeof v.beidouSats === 'number' ? Math.round(v.beidouSats) : null,
      constellationMode: v.constellationMode ?? null,
      lockStatus: v.lockStatus ?? 'unlocked',
    };
  });

  const vehicleCount = records.length;

  return {
    id: snapshotId,
    recordedAt,
    intervalSec,
    trigger: params.trigger,
    vehicleCount,
    movingCount,
    idleCount,
    stoppedCount,
    offlineCount,
    realTrackedCount,
    avgSpeedKmh: vehicleCount > 0 ? Number((speedSum / vehicleCount).toFixed(1)) : 0,
    avgFuelPct: vehicleCount > 0 ? Number((fuelSum / vehicleCount).toFixed(1)) : 0,
    records,
  };
}

export function toSnapshotSummary(snapshot: FleetDatabaseSnapshot): FleetDatabaseSnapshotSummary {
  const { records: _omit, ...summary } = snapshot;
  return summary;
}

export function pruneSnapshots(
  snapshots: FleetDatabaseSnapshot[],
  maxSnapshots = DEFAULT_MAX_SNAPSHOTS_PER_TENANT
): FleetDatabaseSnapshot[] {
  const limit = Math.max(1, Math.floor(maxSnapshots));
  return snapshots.slice(0, limit);
}

export function flattenSnapshotsToRecords(
  snapshots: FleetDatabaseSnapshot[]
): FleetDatabaseRecord[] {
  const rows: FleetDatabaseRecord[] = [];
  for (const snap of snapshots) {
    for (const rec of snap.records) {
      rows.push(rec);
    }
  }
  return rows;
}

export function filterDatabaseRecords(
  records: FleetDatabaseRecord[],
  filters: FleetDatabaseQueryFilters
): FleetDatabaseRecord[] {
  const q = (filters.q ?? '').trim().toLowerCase();
  const snapshotId = filters.snapshotId?.trim() || '';
  const vehicleId = filters.vehicleId?.trim() || '';
  const entityId = filters.entityId?.trim() || '';
  const status = filters.status && filters.status !== 'all' ? filters.status : '';
  const trigger = filters.trigger && filters.trigger !== 'all' ? filters.trigger : '';
  const source = filters.source && filters.source !== 'all' ? filters.source : '';

  return records.filter((rec) => {
    if (snapshotId && rec.snapshotId !== snapshotId) return false;
    if (vehicleId && rec.vehicleId !== vehicleId) return false;
    if (entityId && rec.entityId !== entityId) return false;
    if (status && rec.status !== status) return false;
    if (trigger && rec.trigger !== trigger) return false;
    if (source && rec.trackingSource !== source) return false;
    if (q) {
      const hay = [
        rec.plate,
        rec.brand,
        rec.model,
        rec.entityCode,
        rec.driverName ?? '',
        rec.iButtonSerial ?? '',
        rec.trackerSerial,
        rec.simPhoneNumber ?? '',
        rec.snapshotId,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function formatSnapshotCountdown(nextCaptureAt: string | null, nowMs = Date.now()): string {
  if (!nextCaptureAt) return '--:--';
  const targetMs = Date.parse(nextCaptureAt);
  if (Number.isNaN(targetMs)) return '--:--';
  const remainingSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildDatabaseCsv(records: FleetDatabaseRecord[]): string {
  const headers = [
    'Recorded At (ISO)',
    'Snapshot ID',
    'Interval (sec)',
    'Trigger',
    'License Plate',
    'Brand',
    'Model',
    'Entity',
    'Driver',
    'iButton Key',
    'Tracker Serial',
    'SIM Phone',
    'Source',
    'Status',
    'Ignition',
    'Speed (km/h)',
    'Heading (deg)',
    'Latitude',
    'Longitude',
    'Fuel (%)',
    'Battery (%)',
    'Odometer (km)',
    'GSM Signal (%)',
    'Satellites',
    'GPS Sats',
    'GLONASS Sats',
    'GALILEO Sats',
    'BEIDOU Sats',
    'Constellation Mode',
    'Lock Status',
  ];

  const rows = records.map((r) => [
    r.recordedAt,
    r.snapshotId,
    r.intervalSec,
    r.trigger,
    r.plate,
    r.brand,
    r.model,
    r.entityCode,
    r.driverName ?? '',
    r.iButtonSerial ?? '',
    r.trackerSerial,
    r.simPhoneNumber ?? '',
    r.trackingSource,
    r.status,
    r.ignitionOn ? 'ON' : 'OFF',
    r.speedKmh,
    r.headingDeg,
    r.lat,
    r.lng,
    r.fuelPct,
    r.batteryPct,
    r.odometerKm,
    r.gsmSignalPct ?? '',
    r.satellites ?? '',
    r.gpsSats ?? '',
    r.glonassSats ?? '',
    r.galileoSats ?? '',
    r.beidouSats ?? '',
    r.constellationMode ?? '',
    r.lockStatus,
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(';'))
    .join('\n');
}

export function triggerLabel(trigger: FleetSnapshotTrigger): string {
  if (trigger === 'auto_2min') return 'Auto 2m';
  if (trigger === 'manual') return 'Manual';
  return 'Initial';
}

export function sourceDisplayLabel(source: FleetTrackingSource): string {
  switch (source) {
    case 'gps_hardware':
      return 'Hardware GPS';
    case 'mobile_gps':
      return 'Mobile GPS';
    case 'api_webhook':
      return 'API Webhook';
    case 'gps_import':
      return 'File Import';
    default:
      return 'Simulated';
  }
}
