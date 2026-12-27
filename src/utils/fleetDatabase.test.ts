import test from 'node:test';
import assert from 'node:assert/strict';
import type { FleetDriver, FleetEntity, FleetVehicle } from '../data/geoFlotte';
import {
  FLEET_SNAPSHOT_INTERVAL_MS,
  FLEET_SNAPSHOT_INTERVAL_SECONDS,
  buildDatabaseCsv,
  buildFleetSnapshot,
  filterDatabaseRecords,
  flattenSnapshotsToRecords,
  formatSnapshotCountdown,
  pruneSnapshots,
} from './fleetDatabase';

const ENTITIES: FleetEntity[] = [
  {
    id: 'ent-a',
    code: 'EU-WEST',
    name: 'West Europe Ops',
    direction: 'Operations',
    department: 'Fleet',
    division: 'West',
    service: 'Dispatch',
    hubCity: 'Paris',
    lat: 48.8566,
    lng: 2.3522,
  },
  {
    id: 'ent-b',
    code: 'EU-NORTH',
    name: 'North Europe Ops',
    direction: 'Operations',
    department: 'Fleet',
    division: 'North',
    service: 'Dispatch',
    hubCity: 'Brussels',
    lat: 50.8503,
    lng: 4.3517,
  },
];

const DRIVERS: FleetDriver[] = [
  {
    id: 'drv-1',
    fullName: 'Claire Martin',
    badgeCode: 'BDG-001',
    entityId: 'ent-a',
    phone: '+33600000001',
    iButtonSerial: 'IB-9001',
    authorizedVehicleIds: ['veh-1'],
    ecoScore: 91,
    totalInfractions: 0,
    totalDistanceKm: 1200,
    status: 'active',
  },
];

function makeVehicle(overrides: Partial<FleetVehicle>): FleetVehicle {
  return {
    id: 'veh-1',
    plate: 'GF-101-AA',
    brand: 'Renault',
    model: 'Master',
    type: 'fourgon',
    entityId: 'ent-a',
    trackerSerial: 'TRK-001',
    simPhoneNumber: '+33700000001',
    hasCanbus: true,
    lat: 48.856612,
    lng: 2.352245,
    speedKmh: 62,
    headingDeg: 90,
    status: 'moving',
    ignitionOn: true,
    fuelPct: 74.5,
    consumptionL100: 8.2,
    odometerKm: 45210,
    batteryPct: 98,
    driverId: 'drv-1',
    iButtonSerial: 'IB-9001',
    lockStatus: 'unlocked',
    insuranceDueDate: '2027-06-01',
    inspectionDueDate: '2027-06-01',
    nextOilChangeKm: 55000,
    circulationPermitDueDate: '2027-06-01',
    lastPingAt: '2026-12-26T12:00:00.000Z',
    routeOriginLat: 48.85,
    routeOriginLng: 2.35,
    routeTargetLat: 48.95,
    routeTargetLng: 2.45,
    routePhase: 0.2,
    trackingSource: 'gps_hardware',
    gsmSignalPct: 88,
    satellites: 11,
    ...overrides,
  };
}

test('interval constants match 2 minutes exactly', () => {
  assert.equal(FLEET_SNAPSHOT_INTERVAL_SECONDS, 120);
  assert.equal(FLEET_SNAPSHOT_INTERVAL_MS, 120_000);
});

test('buildFleetSnapshot aggregates counts, averages, and resolves entity/driver names', () => {
  const vehicles = [
    makeVehicle({ id: 'veh-1', plate: 'GF-101-AA', status: 'moving', speedKmh: 60, fuelPct: 80, trackingSource: 'gps_hardware' }),
    makeVehicle({ id: 'veh-2', plate: 'GF-202-BB', entityId: 'ent-b', driverId: null, iButtonSerial: null, status: 'idle', speedKmh: 0, fuelPct: 50, trackingSource: 'simulated' }),
    makeVehicle({ id: 'veh-3', plate: 'GF-303-CC', status: 'offline', speedKmh: 0, fuelPct: 20, ignitionOn: false, trackingSource: 'mobile_gps' }),
  ];

  const snap = buildFleetSnapshot({
    vehicles,
    entities: ENTITIES,
    drivers: DRIVERS,
    trigger: 'auto_2min',
    recordedAt: '2026-12-26T12:02:00.000Z',
    snapshotId: 'snap-test-1',
  });

  assert.equal(snap.id, 'snap-test-1');
  assert.equal(snap.intervalSec, 120);
  assert.equal(snap.vehicleCount, 3);
  assert.equal(snap.movingCount, 1);
  assert.equal(snap.idleCount, 1);
  assert.equal(snap.offlineCount, 1);
  assert.equal(snap.stoppedCount, 0);
  assert.equal(snap.realTrackedCount, 2);
  assert.equal(snap.avgSpeedKmh, 20);
  assert.equal(snap.avgFuelPct, 50);

  assert.equal(snap.records[0].entityCode, 'EU-WEST');
  assert.equal(snap.records[0].driverName, 'Claire Martin');
  assert.equal(snap.records[1].entityCode, 'EU-NORTH');
  assert.equal(snap.records[1].driverName, null);
});

test('filterDatabaseRecords filters accurately by query, entity, status, source, trigger, and snapshotId', () => {
  const s1 = buildFleetSnapshot({
    vehicles: [
      makeVehicle({ id: 'veh-1', plate: 'GF-101-AA', status: 'moving', trackingSource: 'gps_hardware' }),
      makeVehicle({ id: 'veh-2', plate: 'GF-202-BB', entityId: 'ent-b', driverId: null, status: 'stopped', speedKmh: 0, trackingSource: 'simulated' }),
    ],
    entities: ENTITIES,
    drivers: DRIVERS,
    trigger: 'auto_2min',
    snapshotId: 'snap-1',
  });
  const s2 = buildFleetSnapshot({
    vehicles: [
      makeVehicle({ id: 'veh-1', plate: 'GF-101-AA', status: 'idle', speedKmh: 0, trackingSource: 'mobile_gps' }),
    ],
    entities: ENTITIES,
    drivers: DRIVERS,
    trigger: 'manual',
    snapshotId: 'snap-2',
  });

  const all = flattenSnapshotsToRecords([s2, s1]);
  assert.equal(all.length, 3);
  assert.equal(filterDatabaseRecords(all, { snapshotId: 'snap-1' }).length, 2);
  assert.equal(filterDatabaseRecords(all, { trigger: 'manual' }).length, 1);
  assert.equal(filterDatabaseRecords(all, { entityId: 'ent-b' }).length, 1);
  assert.equal(filterDatabaseRecords(all, { status: 'moving' }).length, 1);
  assert.equal(filterDatabaseRecords(all, { source: 'mobile_gps' }).length, 1);
  assert.equal(filterDatabaseRecords(all, { q: 'claire' }).length, 2);
  assert.equal(filterDatabaseRecords(all, { q: 'gf-202' }).length, 1);
});

test('formatSnapshotCountdown formats MM:SS and handles invalid or past values', () => {
  const base = Date.parse('2026-12-26T12:00:00.000Z');
  assert.equal(formatSnapshotCountdown('2026-12-26T12:02:00.000Z', base), '02:00');
  assert.equal(formatSnapshotCountdown('2026-12-26T12:00:45.000Z', base), '00:45');
  assert.equal(formatSnapshotCountdown('2026-12-26T11:59:00.000Z', base), '00:00');
  assert.equal(formatSnapshotCountdown(null, base), '--:--');
  assert.equal(formatSnapshotCountdown('invalid', base), '--:--');
});

test('pruneSnapshots caps rolling database history and buildDatabaseCsv escapes values', () => {
  const snaps = Array.from({ length: 5 }, (_, i) =>
    buildFleetSnapshot({
      vehicles: [makeVehicle({ plate: `GF-"00${i}"` })],
      entities: ENTITIES,
      drivers: DRIVERS,
      trigger: 'auto_2min',
      snapshotId: `snap-${i}`,
    })
  );
  const pruned = pruneSnapshots(snaps, 3);
  assert.equal(pruned.length, 3);
  assert.equal(pruned[0].id, 'snap-0');

  const csv = buildDatabaseCsv(flattenSnapshotsToRecords([pruned[0]]));
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('"Recorded At (ISO)"'));
  assert.ok(lines[0].includes('"Interval (sec)"'));
  assert.ok(lines[1].includes('"GF-""000"""'));
});
