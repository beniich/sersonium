import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createAppServer } from '../server';
import { flushStore, resetMemoryCacheForTests } from './store';
import { closeKvStore } from './services/redisStore';
import {
  flushFleetDatabase,
  getFleetDatabaseFilePath,
  resetFleetDatabaseCacheForTests,
  runAutoCaptureCycle,
} from './services/fleetDatabase';

const STORE_FILE = path.resolve(process.cwd(), 'data/orchestrator-store.json');
const FLEET_DB_FILE = getFleetDatabaseFilePath();

test('GéoFlotte Production API: device key auth, keyHash redaction, webhook & OsmAnd ingest, mobile check-in, and simulation toggle', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated requests are rejected across all fleet endpoints
    const [unauthState, unauthIngest, unauthOsmand, unauthKeys] = await Promise.all([
      fetch(`${baseUrl}/api/v1/fleet/state`),
      fetch(`${baseUrl}/api/v1/fleet/ingest`, { method: 'POST', body: '{}' }),
      fetch(`${baseUrl}/api/v1/fleet/ingest/osmand?id=GT4G-1&lat=48.85&lon=2.35`),
      fetch(`${baseUrl}/api/v1/fleet/device-keys`),
    ]);
    assert.equal(unauthState.status, 401);
    assert.equal(unauthIngest.status, 401);
    assert.equal(unauthOsmand.status, 401);
    assert.equal(unauthKeys.status, 401);

    // 2. Register Owner user for Tenant A
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Claire FleetOps',
        email: 'claire@fleet-prod.test',
        password: 'Password!123',
        organizationName: 'EuroTrans Global',
      }),
    });
    assert.equal(regRes.status, 201);
    const auth = (await regRes.json()) as { accessToken: string; csrfToken: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.accessToken}`,
      'x-csrf-token': auth.csrfToken,
    };

    // 3. Load initial state & verify default structure
    const stateRes = await fetch(`${baseUrl}/api/v1/fleet/state`, {
      headers: { Authorization: authHeaders.Authorization },
    });
    assert.equal(stateRes.status, 200);
    const { fleet } = (await stateRes.json()) as {
      fleet: {
        simulationEnabled: boolean;
        entities: Array<{ id: string }>;
        vehicles: Array<{ id: string; plate: string; trackerSerial: string; lat: number; lng: number }>;
        zones: Array<{ id: string; centerLat: number; centerLng: number; speedLimitKmh: number }>;
      };
    };
    assert.equal(fleet.simulationEnabled, true);
    assert.ok(fleet.vehicles.length >= 2);
    const targetV1 = fleet.vehicles[0];
    const targetV2 = fleet.vehicles[1];

    // 4. Register a real GPS vehicle
    const createVehRes = await fetch(`${baseUrl}/api/v1/fleet/vehicles`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        plate: 'EU-990-REAL',
        brand: 'Mercedes',
        model: 'Sprinter 4x4',
        type: 'fourgon',
        entityId: fleet.entities[0].id,
        trackerSerial: 'TELTONIKA-FMB920-01',
        hasCanbus: true,
      }),
    });
    assert.equal(createVehRes.status, 201);
    const createdVehData = (await createVehRes.json()) as {
      vehicle: { id: string; plate: string; trackerSerial: string; trackingSource: string };
    };
    assert.equal(createdVehData.vehicle.plate, 'EU-990-REAL');
    assert.equal(createdVehData.vehicle.trackingSource, 'gps_hardware');

    // 5. Generate scoped device API key (restricted to created vehicle & targetV1)
    const createKeyRes = await fetch(`${baseUrl}/api/v1/fleet/device-keys`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        label: 'Passerelle Traccar Production',
        allowedVehicleIds: [createdVehData.vehicle.id, targetV1.id],
      }),
    });
    assert.equal(createKeyRes.status, 201);
    const keyPayload = (await createKeyRes.json()) as {
      plainKey: string;
      key: { id: string; label: string; keyPrefix: string };
      fleet: { deviceApiKeys?: Array<{ keyHash?: string }> };
    };
    assert.ok(keyPayload.plainKey.startsWith('gf_live_'));
    assert.ok(keyPayload.plainKey.length >= 24);
    for (const sanitizedKey of keyPayload.fleet.deviceApiKeys ?? []) {
      assert.equal(sanitizedKey.keyHash || '', '');
    }

    // 6. Verify /state and mutations never leak keyHash
    const afterStateRes = await fetch(`${baseUrl}/api/v1/fleet/state`, {
      headers: { Authorization: authHeaders.Authorization },
    });
    const afterStateJson = await afterStateRes.text();
    assert.equal(afterStateJson.includes(keyPayload.plainKey), false);
    assert.equal(/"keyHash":"[0-9a-f]{16,}"/i.test(afterStateJson), false);

    // 7. Ingest telemetry via Webhook JSON with Bearer gf_live_ key
    const zone0 = fleet.zones[0];
    const ingestRes = await fetch(`${baseUrl}/api/v1/fleet/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyPayload.plainKey}`,
      },
      body: JSON.stringify({
        trackerSerial: 'TELTONIKA-FMB920-01',
        lat: zone0.centerLat,
        lng: zone0.centerLng,
        speedKmh: zone0.speedLimitKmh + 25,
        headingDeg: 112,
        ignitionOn: true,
        batteryPct: 98,
      }),
    });
    assert.equal(ingestRes.status, 200);
    const ingestData = (await ingestRes.json()) as {
      ok: boolean;
      alertsTriggered: number;
      vehicles: Array<{ trackingSource: string; lat: number; lng: number }>;
    };
    assert.equal(ingestData.ok, true);
    assert.ok(ingestData.alertsTriggered >= 1);
    assert.equal(ingestData.vehicles[0].trackingSource, 'api_webhook');
    assert.equal(ingestData.vehicles[0].lat, zone0.centerLat);

    // 8. OsmAnd GET ingestion works and updates recorded track + history
    const osmandRes = await fetch(
      `${baseUrl}/api/v1/fleet/ingest/osmand?token=${encodeURIComponent(keyPayload.plainKey)}&id=${encodeURIComponent(createdVehData.vehicle.trackerSerial)}&lat=${zone0.centerLat + 0.015}&lon=${zone0.centerLng + 0.015}&speed=62&bearing=45`
    );
    assert.equal(osmandRes.status, 200);

    const histRes = await fetch(
      `${baseUrl}/api/v1/fleet/vehicles/${encodeURIComponent(createdVehData.vehicle.id)}/history?period=24h`,
      { headers: { Authorization: authHeaders.Authorization } }
    );
    assert.equal(histRes.status, 200);
    const histData = (await histRes.json()) as {
      history: { telemetrySource?: string; points: unknown[] };
    };
    assert.equal(histData.history.telemetrySource, 'recorded');
    assert.ok(histData.history.points.length >= 2);

    // 9. Scoped allowlist blocks unauthorized vehicle (403)
    const forbiddenVehicleRes = await fetch(`${baseUrl}/api/v1/fleet/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyPayload.plainKey}`,
      },
      body: JSON.stringify({
        trackerSerial: targetV2.trackerSerial,
        lat: 48.8566,
        lng: 2.3522,
        speedKmh: 50,
      }),
    });
    assert.equal(forbiddenVehicleRes.status, 403);

    // 10. Browser / Mobile hardware GPS check-in validates coords & records mobile_gps
    const badGpsRes = await fetch(`${baseUrl}/api/v1/fleet/telemetry/checkin`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ vehicleId: targetV1.id, lat: 140, lng: 2.3522 }),
    });
    assert.equal(badGpsRes.status, 400);

    const mobileGpsRes = await fetch(`${baseUrl}/api/v1/fleet/telemetry/checkin`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        vehicleId: targetV1.id,
        lat: 48.8566,
        lng: 2.3522,
        accuracyM: 12,
        speedKmh: 42,
        source: 'mobile_gps',
      }),
    });
    assert.equal(mobileGpsRes.status, 200);
    const mobileData = (await mobileGpsRes.json()) as {
      vehicle: { trackingSource: string; lastAccuracyM: number; lat: number; lng: number };
    };
    assert.equal(mobileData.vehicle.trackingSource, 'mobile_gps');
    assert.equal(mobileData.vehicle.lastAccuracyM, 12);
    assert.equal(mobileData.vehicle.lat, 48.8566);

    // 11. Disable simulation (Mode Production Live) & confirm /live freezes simulated vehicles
    const toggleRes = await fetch(`${baseUrl}/api/v1/fleet/settings`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ simulationEnabled: false }),
    });
    assert.equal(toggleRes.status, 200);
    const tickBefore = await (
      await fetch(`${baseUrl}/api/v1/fleet/live`, {
        headers: { Authorization: authHeaders.Authorization },
      })
    ).json() as { vehicles: Array<{ id: string; lat: number; lng: number }>; simulationEnabled: boolean };
    assert.equal(tickBefore.simulationEnabled, false);
    const simBefore = tickBefore.vehicles.find((v) => v.id === targetV2.id)!;

    const tickAfter = await (
      await fetch(`${baseUrl}/api/v1/fleet/live`, {
        headers: { Authorization: authHeaders.Authorization },
      })
    ).json() as { vehicles: Array<{ id: string; lat: number; lng: number }> };
    const simAfter = tickAfter.vehicles.find((v) => v.id === targetV2.id)!;
    assert.equal(simAfter.lat, simBefore.lat);
    assert.equal(simAfter.lng, simBefore.lng);

    // 12. Revoking device key blocks subsequent ingestion
    const revokeRes = await fetch(
      `${baseUrl}/api/v1/fleet/device-keys/${encodeURIComponent(keyPayload.key.id)}`,
      { method: 'DELETE', headers: authHeaders }
    );
    assert.equal(revokeRes.status, 200);

    const revokedIngest = await fetch(`${baseUrl}/api/v1/fleet/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyPayload.plainKey}`,
      },
      body: JSON.stringify({
        trackerSerial: createdVehData.vehicle.trackerSerial,
        lat: 48.8566,
        lng: 2.3522,
      }),
    });
    assert.equal(revokedIngest.status, 401);
  } finally {
    await flushStore();
    await closeKvStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
    resetMemoryCacheForTests();
  }
});

test('GéoFlotte SIM/Hardware binding, SMS SIM gateway, IMEI lookup, and GPX/NMEA/CSV import', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Marc FleetAdmin',
        email: 'marc@sim-import.test',
        password: 'Password!123',
        organizationName: 'GlobalLogistics',
      }),
    });
    assert.equal(regRes.status, 201);
    const auth = (await regRes.json()) as { accessToken: string; csrfToken: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.accessToken}`,
      'x-csrf-token': auth.csrfToken,
    };

    const stateRes = await fetch(`${baseUrl}/api/v1/fleet/state`, {
      headers: { Authorization: authHeaders.Authorization },
    });
    const { fleet } = (await stateRes.json()) as {
      fleet: { vehicles: Array<{ id: string; plate: string; trackerSerial: string }> };
    };
    const v0 = fleet.vehicles[0];
    const v1 = fleet.vehicles[1];

    // 1. Bind custom IMEI + SIM card on v0
    const hwRes = await fetch(
      `${baseUrl}/api/v1/fleet/vehicles/${encodeURIComponent(v0.id)}/hardware`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          deviceImei: '359200109988776',
          deviceProtocol: 'teltonika',
          simPhoneNumber: '+33740998877',
          simIccid: '89331029000011223344',
          simCarrier: 'Transatel M2M',
          simApn: 'm2m.global.apn',
          simStatus: 'active',
        }),
      }
    );
    assert.equal(hwRes.status, 200);
    const hwData = (await hwRes.json()) as {
      vehicle: { deviceImei: string; simPhoneNumber: string; simCarrier: string };
    };
    assert.equal(hwData.vehicle.deviceImei, '359200109988776');
    assert.equal(hwData.vehicle.simPhoneNumber, '+33740998877');
    assert.equal(hwData.vehicle.simCarrier, 'Transatel M2M');

    // Duplicate IMEI rejected with 409
    const dupRes = await fetch(
      `${baseUrl}/api/v1/fleet/vehicles/${encodeURIComponent(v1.id)}/hardware`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ deviceImei: '359200109988776' }),
      }
    );
    assert.equal(dupRes.status, 409);

    // 2. Scoped key restricted to v0 accepts IMEI & SMS SIM phone ingestion, blocks v1
    const keyRes = await fetch(`${baseUrl}/api/v1/fleet/device-keys`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ label: 'Passerelle SMS & SIM', allowedVehicleIds: [v0.id] }),
    });
    assert.equal(keyRes.status, 201);
    const { plainKey } = (await keyRes.json()) as { plainKey: string };

    const imeiIngest = await fetch(`${baseUrl}/api/v1/fleet/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${plainKey}`,
      },
      body: JSON.stringify({
        imei: '359200109988776',
        lat: 48.8566,
        lng: 2.3522,
        speedKmh: 52,
        gsmSignalPct: 91,
        satellites: 12,
        networkType: '4G LTE',
      }),
    });
    assert.equal(imeiIngest.status, 200);
    const imeiBody = (await imeiIngest.json()) as {
      vehicles: Array<{ id: string; gsmSignalPct: number; satellites: number }>;
    };
    assert.equal(imeiBody.vehicles[0].id, v0.id);
    assert.equal(imeiBody.vehicles[0].gsmSignalPct, 91);
    assert.equal(imeiBody.vehicles[0].satellites, 12);

    const smsRes = await fetch(`${baseUrl}/api/v1/fleet/ingest/sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${plainKey}`,
      },
      body: JSON.stringify({
        from: '+33740998877',
        text: 'SMS GPS: https://maps.google.com/?q=48.8712,2.3891 spd=68 gsm=87 bat=93',
      }),
    });
    assert.equal(smsRes.status, 200);
    const smsData = (await smsRes.json()) as {
      ok: boolean;
      vehicle: { id: string; lat: number; speedKmh: number; gsmSignalPct: number };
    };
    assert.equal(smsData.ok, true);
    assert.equal(smsData.vehicle.id, v0.id);
    assert.equal(smsData.vehicle.lat, 48.8712);
    assert.equal(smsData.vehicle.speedKmh, 68);
    assert.equal(smsData.vehicle.gsmSignalPct, 87);

    // Unauthorized vehicle on SMS endpoint blocked with 403
    const smsForbidden = await fetch(`${baseUrl}/api/v1/fleet/ingest/sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${plainKey}`,
      },
      body: JSON.stringify({
        vehicleId: v1.id,
        text: '48.85, 2.35',
      }),
    });
    assert.equal(smsForbidden.status, 403);

    // 3. Authenticated multi-format import (NMEA-0183) on v1 updates live state + trip history + redacts keyHash
    const nmeaPayload = [
      '$GPGGA,100000,4545.840,N,00450.142,E,1,10,0.9,175.0,M,46.9,M,,*43',
      '$GPRMC,100000,A,4545.840,N,00450.142,E,032.0,090.0,261226,003.1,W*67',
      '$GPGGA,101000,4547.000,N,00452.000,E,1,11,0.8,180.0,M,46.9,M,,*4A',
      '$GPRMC,101000,A,4547.000,N,00452.000,E,040.0,085.0,261226,003.1,W*60',
    ].join('\n');

    const importRes = await fetch(`${baseUrl}/api/v1/fleet/import`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        vehicleId: v1.id,
        format: 'auto',
        rawText: nmeaPayload,
        source: 'gps_import',
        note: 'Import boîte noire NMEA',
      }),
    });
    assert.equal(importRes.status, 200);
    const importText = await importRes.text();
    assert.equal(/"keyHash":"[0-9a-f]{16,}"/i.test(importText), false);
    const importJson = JSON.parse(importText) as {
      ok: boolean;
      importedCount: number;
      detectedFormat: string;
      vehicle: { trackingSource: string; lastTelemetryNote: string; recordedTrack: unknown[] };
    };
    assert.equal(importJson.ok, true);
    assert.equal(importJson.importedCount, 2);
    assert.equal(importJson.detectedFormat, 'nmea');
    assert.equal(importJson.vehicle.trackingSource, 'gps_import');
    assert.equal(importJson.vehicle.lastTelemetryNote, 'Import boîte noire NMEA');
    assert.ok(importJson.vehicle.recordedTrack.length >= 2);
  } finally {
    await flushStore();
    await closeKvStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
    resetMemoryCacheForTests();
  }
});

test('GéoFlotte 2-minute Fleet Database API: initial seed, auto-cycle, manual capture, toggle, CSV export, and clear', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  const originalDb = await fs.readFile(FLEET_DB_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  await fs.rm(FLEET_DB_FILE, { force: true });
  resetMemoryCacheForTests();
  resetFleetDatabaseCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const unauthDb = await fetch(`${baseUrl}/api/v1/fleet/database`);
    assert.equal(unauthDb.status, 401);

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Elena DB',
        email: 'elena@fleet-db.test',
        password: 'Password!123',
        organizationName: 'Atlas Fleet Corp',
      }),
    });
    assert.equal(regRes.status, 201);
    const auth = (await regRes.json()) as { accessToken: string; csrfToken: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.accessToken}`,
      'x-csrf-token': auth.csrfToken,
    };

    // 1. First read initializes fleet and records initial snapshot
    const initialRes = await fetch(`${baseUrl}/api/v1/fleet/database`, {
      headers: { Authorization: authHeaders.Authorization },
    });
    assert.equal(initialRes.status, 200);
    const initialDb = (await initialRes.json()) as {
      autoCaptureEnabled: boolean;
      intervalSec: number;
      totalSnapshots: number;
      totalRecords: number;
      records: Array<{ trigger: string; plate: string }>;
    };
    assert.equal(initialDb.autoCaptureEnabled, true);
    assert.equal(initialDb.intervalSec, 120);
    assert.equal(initialDb.totalSnapshots, 1);
    assert.ok(initialDb.totalRecords > 0);
    assert.equal(initialDb.records[0].trigger, 'initial');

    // 2. Run one automated 2-minute capture cycle
    const captured = await runAutoCaptureCycle();
    assert.equal(captured, 1);

    const afterAuto = (await (
      await fetch(`${baseUrl}/api/v1/fleet/database?trigger=auto_2min`, {
        headers: { Authorization: authHeaders.Authorization },
      })
    ).json()) as { totalSnapshots: number; records: Array<{ trigger: string }> };
    assert.equal(afterAuto.totalSnapshots, 2);
    assert.ok(afterAuto.records.length > 0);
    assert.equal(afterAuto.records[0].trigger, 'auto_2min');

    // 3. Manual capture persists a third snapshot
    const manualRes = await fetch(`${baseUrl}/api/v1/fleet/database/capture`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(manualRes.status, 201);
    const manualData = (await manualRes.json()) as {
      ok: boolean;
      database: { totalSnapshots: number; records: Array<{ trigger: string }> };
    };
    assert.equal(manualData.ok, true);
    assert.equal(manualData.database.totalSnapshots, 3);
    assert.equal(manualData.database.records[0].trigger, 'manual');

    // 4. Pause & resume auto-capture
    const pauseRes = await fetch(`${baseUrl}/api/v1/fleet/database/settings`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ autoCaptureEnabled: false }),
    });
    assert.equal(pauseRes.status, 200);
    const pausedDb = (await pauseRes.json()) as { database: { autoCaptureEnabled: boolean; nextCaptureAt: string | null } };
    assert.equal(pausedDb.database.autoCaptureEnabled, false);
    assert.equal(pausedDb.database.nextCaptureAt, null);

    // Paused tenant is skipped during auto capture cycle
    const skipped = await runAutoCaptureCycle();
    assert.equal(skipped, 0);

    // 5. Export CSV contains headers and recorded rows
    const csvRes = await fetch(`${baseUrl}/api/v1/fleet/database/export`, {
      headers: { Authorization: authHeaders.Authorization },
    });
    assert.equal(csvRes.status, 200);
    assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('"Recorded At (ISO)"'));
    assert.ok(csvText.includes('"auto_2min"'));
    assert.ok(csvText.includes('"manual"'));

    // 6. Clear database wipes snapshots cleanly
    const clearRes = await fetch(`${baseUrl}/api/v1/fleet/database`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(clearRes.status, 200);
    const clearedData = (await clearRes.json()) as { database: { totalSnapshots: number; totalRecords: number } };
    assert.equal(clearedData.database.totalSnapshots, 0);
    assert.equal(clearedData.database.totalRecords, 0);
  } finally {
    await flushFleetDatabase();
    await flushStore();
    await closeKvStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
    if (originalDb !== null) {
      await fs.writeFile(FLEET_DB_FILE, originalDb, 'utf8');
    } else {
      await fs.rm(FLEET_DB_FILE, { force: true });
    }
    resetMemoryCacheForTests();
    resetFleetDatabaseCacheForTests();
  }
});
