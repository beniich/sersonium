import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSeedFleetState,
  computeBearingDeg,
  computeContractualPenalties,
  computeDriverRanking,
  computeFleetKpis,
  computeVehicleTripHistory,
  evaluateImmobilizationGuard,
  filterVehiclesByScope,
  haversineDistanceKm,
  ingestTelemetryFrame,
  isPointInZone,
  parseImportedTelemetryPayload,
  tickFleetVehicles,
} from './geoFlotte';

test('buildSeedFleetState produces a global fleet with zero regional/Morocco-specific terms', () => {
  const state = buildSeedFleetState('tenant-test');
  const serialized = JSON.stringify(state).toLowerCase();
  const forbidden = ['maroc', 'morocco', 'onee', 'anrt', 'cndp', 'royaume', '09-08', 'casablanca', 'rabat', ' dh '];
  for (const term of forbidden) {
    assert.equal(serialized.includes(term), false, `Found forbidden regional term: ${term}`);
  }
  assert.ok(state.vehicles.length >= 60);
  assert.ok(state.drivers.length >= 40);
  assert.ok(state.iButtons.length >= 60);
  assert.ok(state.entities.length >= 6);
  assert.ok(state.zones.length >= 4);
  assert.ok(state.alertRules.length >= 5);
});

test('filterVehiclesByScope enforces entity isolation for entity_head and restricted roles', () => {
  const state = buildSeedFleetState('tenant-scope');
  const targetEntity = state.entities[1].id;
  assert.equal(filterVehiclesByScope(state.vehicles, 'admin', targetEntity).length, state.vehicles.length);
  assert.equal(filterVehiclesByScope(state.vehicles, 'global', targetEntity).length, state.vehicles.length);
  assert.equal(filterVehiclesByScope(state.vehicles, 'technician', targetEntity).length, state.vehicles.length);

  const scoped = filterVehiclesByScope(state.vehicles, 'entity_head', targetEntity);
  assert.ok(scoped.length > 0 && scoped.length < state.vehicles.length);
  assert.ok(scoped.every((v) => v.entityId === targetEntity));
  assert.equal(filterVehiclesByScope(state.vehicles, 'restricted', null).length, 0);
});

test('evaluateImmobilizationGuard blocks moving vehicles, unconfirmed commands, and non-admins', () => {
  const state = buildSeedFleetState('tenant-lock');
  const moving = state.vehicles.find((v) => v.speedKmh > 0)!;
  const stopped = state.vehicles.find((v) => v.speedKmh === 0)!;

  assert.equal(
    evaluateImmobilizationGuard({ vehicle: stopped, role: 'entity_head', action: 'lock', confirmed: true, reason: 'Sécurité' }).allowed,
    false
  );
  assert.equal(
    evaluateImmobilizationGuard({ vehicle: stopped, role: 'admin', action: 'lock', confirmed: false, reason: 'Sécurité' }).allowed,
    false
  );
  assert.equal(
    evaluateImmobilizationGuard({ vehicle: moving, role: 'admin', action: 'lock', confirmed: true, reason: 'Suspected unauthorized use' }).allowed,
    false
  );
  assert.equal(
    evaluateImmobilizationGuard({ vehicle: stopped, role: 'admin', action: 'lock', confirmed: true, reason: 'Maintenance sécurisée' }).allowed,
    true
  );
});

test('tickFleetVehicles advances moving vehicles without moving stopped, locked, or real-GPS vehicles', () => {
  const state = buildSeedFleetState('tenant-tick');
  const stopped = state.vehicles.find((v) => v.status === 'stopped')!;
  const moving = state.vehicles.find((v) => v.status === 'moving')!;
  const realTracked = state.vehicles.find((v) => v.status === 'moving' && v.id !== moving.id)!;
  realTracked.trackingSource = 'gps_hardware';
  const pinnedLat = realTracked.lat;
  const pinnedLng = realTracked.lng;

  const next = tickFleetVehicles(state);
  const nextStopped = next.vehicles.find((v) => v.id === stopped.id)!;
  const nextMoving = next.vehicles.find((v) => v.id === moving.id)!;
  const nextReal = next.vehicles.find((v) => v.id === realTracked.id)!;
  assert.equal(nextStopped.lat, stopped.lat);
  assert.equal(nextStopped.lng, stopped.lng);
  assert.equal(nextReal.lat, pinnedLat);
  assert.equal(nextReal.lng, pinnedLng);
  assert.ok(nextMoving.odometerKm >= moving.odometerKm);

  next.simulationEnabled = false;
  const frozen = tickFleetVehicles(next);
  assert.equal(frozen.vehicles.find((v) => v.id === moving.id)!.lat, nextMoving.lat);
});

test('KPI, trip history, driver ranking, and SLA penalty helpers return consistent values', () => {
  const state = buildSeedFleetState('tenant-metrics');
  const kpis = computeFleetKpis(state.vehicles, state.alerts);
  assert.equal(kpis.moving + kpis.idle + kpis.stopped + kpis.offline, kpis.total);
  const ranking = computeDriverRanking(state.drivers, 5);
  assert.equal(ranking.length, 5);
  assert.ok(ranking[0].totalInfractions >= ranking[1].totalInfractions);

  const hist = computeVehicleTripHistory(state.vehicles[0], state.drivers[0], '24h');
  assert.ok(hist.points.length >= 20);
  assert.ok(hist.segments.length >= 3);
  assert.ok(hist.summary.totalDistanceKm > 0);
  assert.equal(hist.telemetrySource, 'baseline');

  const penalties = computeContractualPenalties(state.tickets);
  assert.ok(penalties.cappedTotalEur <= penalties.monthlyContractCapEur);
});

test('haversineDistanceKm, computeBearingDeg, and isPointInZone evaluate circle and polygon zones accurately', () => {
  const parisToLyonKm = haversineDistanceKm(48.8566, 2.3522, 45.764, 4.8357);
  assert.ok(parisToLyonKm > 385 && parisToLyonKm < 400);

  const headingSouth = computeBearingDeg(48.8566, 2.3522, 45.764, 2.3522);
  assert.equal(headingSouth, 180);

  const state = buildSeedFleetState('tenant-geo');
  const parisZone = state.zones.find((z) => z.id === 'zone-paris-hub')!;
  const rotterdamPolygon = state.zones.find((z) => z.id === 'zone-rotterdam-port')!;
  assert.equal(isPointInZone(48.8566, 2.3522, parisZone), true);
  assert.equal(isPointInZone(45.764, 4.8357, parisZone), false);
  assert.equal(isPointInZone(51.9244, 4.4777, rotterdamPolygon), true);
  assert.equal(isPointInZone(48.8566, 2.3522, rotterdamPolygon), false);
});

test('ingestTelemetryFrame records real tracks, detects geofence entry/exit, overspeed, keyless usage, and rebuilds real trip history', () => {
  const state = buildSeedFleetState('tenant-ingest');
  const target = state.vehicles[0];
  target.activeZoneIds = [];
  target.iButtonSerial = null;
  target.driverId = null;

  const t0 = new Date(Date.now() - 12 * 60_000).toISOString();
  const t1 = new Date(Date.now() - 6 * 60_000).toISOString();
  const t2 = new Date(Date.now() - 1 * 60_000).toISOString();

  // Frame 1: enter Hub Central Paris (limit 50 km/h) at 84 km/h without iButton -> geofence_enter + overspeed + keyless_start
  const r1 = ingestTelemetryFrame(state, {
    vehicleId: target.id,
    lat: 48.8566,
    lng: 2.3522,
    speedKmh: 84,
    accuracyM: 8,
    timestamp: t0,
    source: 'gps_hardware',
  });
  assert.equal(r1.ok, true);
  if (r1.ok) {
    const types = r1.generatedAlerts.map((a) => a.type);
    assert.ok(types.includes('geofence_enter'));
    assert.ok(types.includes('overspeed'));
    assert.ok(types.includes('keyless_start'));
    assert.equal(r1.vehicle.trackingSource, 'gps_hardware');
  }

  // Frame 2: drive inside Paris with valid driver iButton at 42 km/h
  const driver = state.drivers[2];
  const r2 = ingestTelemetryFrame(state, {
    trackerSerial: target.trackerSerial,
    lat: 48.872,
    lng: 2.41,
    speedKmh: 42,
    iButtonSerial: driver.iButtonSerial,
    timestamp: t1,
    source: 'gps_hardware',
  });
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.vehicle.driverId, driver.id);
    assert.ok(r2.distanceDeltaKm > 3 && r2.distanceDeltaKm < 7);
  }

  // Frame 3: exit Paris zone and park (0 km/h, ignition off)
  const r3 = ingestTelemetryFrame(state, {
    plate: target.plate,
    lat: 47.9029,
    lng: 1.9093,
    speedKmh: 0,
    ignitionOn: false,
    timestamp: t2,
    source: 'mobile_gps',
  });
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.ok(r3.generatedAlerts.some((a) => a.type === 'geofence_exit'));
    assert.equal(r3.vehicle.status, 'stopped');
  }

  // Reconstruct real recorded trip history
  const realHist = computeVehicleTripHistory(target, driver, '24h');
  assert.equal(realHist.telemetrySource, 'recorded');
  assert.equal(realHist.points.length, 3);
  assert.ok(realHist.summary.totalDistanceKm > 100);
  assert.ok(realHist.segments.some((s) => s.type === 'trip'));
  assert.ok(realHist.segments.some((s) => s.type === 'stop'));
});

test('ingestTelemetryFrame matches vehicles by SIM phone number, SIM ICCID, and IMEI', () => {
  const state = buildSeedFleetState('tenant-sim');
  const v = state.vehicles[0];
  assert.ok(v.simPhoneNumber && v.simIccid && v.deviceImei);

  const byImei = ingestTelemetryFrame(state, {
    deviceImei: v.deviceImei!,
    lat: 48.85,
    lng: 2.34,
    speedKmh: 55,
    gsmSignalPct: 86,
    satellites: 11,
    networkType: '4G LTE',
    source: 'gps_hardware',
  });
  assert.equal(byImei.ok, true);
  if (byImei.ok) {
    assert.equal(byImei.vehicle.id, v.id);
    assert.equal(byImei.vehicle.gsmSignalPct, 86);
    assert.equal(byImei.vehicle.satellites, 11);
  }

  const normalizedPhone = v.simPhoneNumber!.replace(/[^\d]/g, '');
  const bySimPhone = ingestTelemetryFrame(state, {
    simPhoneNumber: normalizedPhone,
    lat: 48.86,
    lng: 2.35,
    speedKmh: 12,
    note: 'SMS test',
    source: 'mobile_gps',
  });
  assert.equal(bySimPhone.ok, true);
  if (bySimPhone.ok) {
    assert.equal(bySimPhone.vehicle.id, v.id);
    assert.equal(bySimPhone.vehicle.lastTelemetryNote, 'SMS test');
  }

  const byIccid = ingestTelemetryFrame(state, {
    simIccid: v.simIccid!,
    lat: 48.87,
    lng: 2.36,
    speedKmh: 0,
    source: 'api_webhook',
  });
  assert.equal(byIccid.ok, true);
  if (byIccid.ok) {
    assert.equal(byIccid.vehicle.id, v.id);
  }
});

test('parseImportedTelemetryPayload parses GPX, KML, NMEA-0183, CSV, JSON, and phone SMS text', () => {
  const gpx = `<?xml version="1.0"?><gpx><trk><trkseg>
    <trkpt lat="48.8566" lon="2.3522"><time>2026-12-26T08:00:00Z</time><speed>15.0</speed><sat>10</sat></trkpt>
    <trkpt lat="48.8666" lon="2.3622"><time>2026-12-26T08:05:00Z</time><speed>20.0</speed></trkpt>
  </trkseg></trk></gpx>`;
  const gpxRes = parseImportedTelemetryPayload(gpx, 'auto', { vehicleId: 'veh-001' });
  assert.equal(gpxRes.ok, true);
  if (gpxRes.ok) {
    assert.equal(gpxRes.detectedFormat, 'gpx');
    assert.equal(gpxRes.frames.length, 2);
    assert.equal(gpxRes.frames[0].speedKmh, 54);
    assert.equal(gpxRes.frames[0].satellites, 10);
  }

  const nmea = [
    '$GPGGA,123519,4851.396,N,00221.132,E,1,09,0.9,545.4,M,46.9,M,,*47',
    '$GPRMC,123519,A,4851.396,N,00221.132,E,030.0,084.4,261226,003.1,W*6A',
  ].join('\n');
  const nmeaRes = parseImportedTelemetryPayload(nmea, 'auto', { plate: 'GF-104-AB' });
  assert.equal(nmeaRes.ok, true);
  if (nmeaRes.ok) {
    assert.equal(nmeaRes.detectedFormat, 'nmea');
    assert.equal(nmeaRes.frames.length, 1);
    assert.ok(Math.abs(nmeaRes.frames[0].lat - 48.8566) < 0.001);
    assert.ok(Math.abs(nmeaRes.frames[0].lng - 2.3522) < 0.001);
    assert.equal(nmeaRes.frames[0].speedKmh, 56);
    assert.equal(nmeaRes.frames[0].satellites, 9);
  }

  const kml = `<kml><Placemark><LineString><coordinates>2.3522,48.8566,35 4.8357,45.7640,170</coordinates></LineString></Placemark></kml>`;
  const kmlRes = parseImportedTelemetryPayload(kml, 'auto', { vehicleId: 'veh-002' });
  assert.equal(kmlRes.ok, true);
  if (kmlRes.ok) {
    assert.equal(kmlRes.detectedFormat, 'kml');
    assert.equal(kmlRes.frames.length, 2);
    assert.equal(kmlRes.frames[1].lat, 45.764);
  }

  const csv = `timestamp;lat;lng;vitesse;gsm;battery\n2026-12-26T09:00:00Z;45.7640;4.8357;68;82;94\n2026-12-26T09:10:00Z;45.7840;4.8557;74;85;93`;
  const csvRes = parseImportedTelemetryPayload(csv, 'auto', { vehicleId: 'veh-003' });
  assert.equal(csvRes.ok, true);
  if (csvRes.ok) {
    assert.equal(csvRes.detectedFormat, 'csv');
    assert.equal(csvRes.frames.length, 2);
    assert.equal(csvRes.frames[0].gsmSignalPct, 82);
  }

  const sms = 'Position mobile SMS: https://maps.google.com/?q=50.8503,4.3517 spd=62 bat=88 gsm=91';
  const smsRes = parseImportedTelemetryPayload(sms, 'auto', { simPhoneNumber: '+33740101520' });
  assert.equal(smsRes.ok, true);
  if (smsRes.ok) {
    assert.equal(smsRes.detectedFormat, 'sms');
    assert.equal(smsRes.frames.length, 1);
    assert.equal(smsRes.frames[0].lat, 50.8503);
    assert.equal(smsRes.frames[0].speedKmh, 62);
    assert.equal(smsRes.frames[0].gsmSignalPct, 91);
  }
});

