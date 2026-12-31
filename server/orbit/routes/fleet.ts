import crypto from 'node:crypto';
import express from 'express';
import {
  FLEET_ROLE_LIST,
  FLEET_TICKET_CATEGORY_META,
  type FleetAlertChannel,
  type FleetAlertSeverity,
  type FleetAlertType,
  type FleetDeviceApiKeyRecord,
  type FleetDeviceApiKeySummary,
  type FleetDeviceProtocol,
  type FleetImportFormat,
  type FleetRole,
  type FleetSimStatus,
  type FleetSupportTicket,
  type FleetTenantState,
  type FleetTrackingSource,
  type FleetVehicle,
  type FleetVehicleType,
  type FleetZoneCategory,
  type FleetZoneKind,
  type IncomingTelemetryFrame,
  buildEmptyFleetState,
  computeVehicleTripHistory,
  evaluateImmobilizationGuard,
  findVehicleByIdentifiers,
  ingestTelemetryFrame,
  parseImportedTelemetryPayload,
  tickFleetVehicles,
} from '../../../src/data/geoFlotte';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { isPaidSubscriptionExpired, requireActiveSubscription } from '../middleware/gates';
import { rateLimit } from '../middleware/rateLimit';
import { emitFleetTelemetry } from '../services/fleetRealtime';
import {
  clearTenantFleetDatabase,
  ensureInitialFleetSnapshot,
  getAllFilteredFleetDatabaseRecords,
  queryFleetDatabase,
  recordTenantFleetSnapshot,
  updateFleetDatabaseSettings,
} from '../services/fleetDatabase';
import {
  buildDatabaseCsv,
  type FleetDatabaseQueryFilters,
  type FleetSnapshotTrigger,
} from '../../../src/utils/fleetDatabase';
import { getOrInitTenantWorkspace, loadStore, withStoreTransaction } from '../store';

export const fleetRouter = express.Router();

const fleetMutationRateLimit = rateLimit({
  keyPrefix: 'fleet-mutate',
  maxRequests: 60,
  windowSeconds: 60,
});

const fleetLiveRateLimit = rateLimit({
  keyPrefix: 'fleet-live',
  maxRequests: 120,
  windowSeconds: 60,
});

const fleetIngestRateLimit = rateLimit({
  keyPrefix: 'fleet-ingest',
  maxRequests: 300,
  windowSeconds: 60,
});

const VALID_ALERT_TYPES = new Set<FleetAlertType>([
  'overspeed',
  'off_hours',
  'geofence_enter',
  'geofence_exit',
  'unauthorized_move',
  'extended_idle',
  'power_cut',
  'keyless_start',
]);

const VALID_SEVERITIES = new Set<FleetAlertSeverity>(['low', 'medium', 'high', 'critical']);
const VALID_CHANNELS = new Set<FleetAlertChannel>(['email', 'sms', 'whatsapp']);
const VALID_ZONE_KINDS = new Set<FleetZoneKind>(['circle', 'polygon']);
const VALID_ZONE_CATEGORIES = new Set<FleetZoneCategory>(['city', 'worksite', 'industrial', 'depot']);
const VALID_ROLES = new Set<FleetRole>(FLEET_ROLE_LIST);
const VALID_VEHICLE_TYPES = new Set<FleetVehicleType>([
  'fourgonnette',
  'fourgon',
  'berline',
  '4x4',
  'pick-up',
  'camion',
  'moto',
  'kids',
  'pet',
  'asset',
]);
const VALID_TICKET_CATEGORIES = new Set<FleetSupportTicket['category']>([
  'signal',
  'reporting',
  'schedule',
  'incomplete_reports',
  'latency',
  'connectivity',
  'intervention',
]);
const VALID_DEVICE_PROTOCOLS = new Set<FleetDeviceProtocol>([
  'osmand',
  'teltonika',
  'queclink',
  'concox',
  'mobile_app',
  'nmea_import',
]);
const VALID_SIM_STATUSES = new Set<FleetSimStatus>(['active', 'roaming', 'suspended', 'offline']);
const VALID_IMPORT_FORMATS = new Set<FleetImportFormat | 'auto'>([
  'auto',
  'csv',
  'gpx',
  'kml',
  'nmea',
  'json',
  'sms',
]);

function ensureFleet(ws: { fleetState?: FleetTenantState }, tenantId: string): FleetTenantState {
  if (!ws.fleetState || !Array.isArray(ws.fleetState.vehicles)) {
    ws.fleetState = buildEmptyFleetState(tenantId);
  }
  if (!Array.isArray(ws.fleetState.deviceApiKeys)) {
    ws.fleetState.deviceApiKeys = [];
  }
  if (typeof ws.fleetState.simulationEnabled !== 'boolean') {
    ws.fleetState.simulationEnabled = false;
  }
  return ws.fleetState;
}

function toDeviceKeySummary(rec: FleetDeviceApiKeyRecord): FleetDeviceApiKeySummary {
  const { keyHash: _omit, ...rest } = rec;
  return rest;
}

function sanitizeFleetForClient(fleet: FleetTenantState): FleetTenantState {
  return {
    ...fleet,
    deviceApiKeys: (fleet.deviceApiKeys ?? []).map((k) => ({
      ...toDeviceKeySummary(k),
      keyHash: '',
    })),
  };
}

function hashFleetDeviceKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

function generateFleetDeviceKey(): { plainKey: string; keyPrefix: string; keyHash: string } {
  const token = crypto.randomBytes(24).toString('base64url');
  const plainKey = `gf_live_${token}`;
  return {
    plainKey,
    keyPrefix: `${plainKey.slice(0, 14)}…`,
    keyHash: hashFleetDeviceKey(plainKey),
  };
}

async function authenticateFleetDeviceKey(
  rawKey: string
): Promise<
  | { ok: true; tenantId: string; key: FleetDeviceApiKeyRecord }
  | { ok: false; statusCode: number; error: string }
> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith('gf_live_') || trimmed.length < 20) {
    return { ok: false, statusCode: 401, error: 'Invalid or malformed GPS device key.' };
  }
  const providedBuf = Buffer.from(hashFleetDeviceKey(trimmed), 'hex');
  const state = await loadStore();
  const workspaces = state.tenantWorkspaces ?? {};
  const nowMs = Date.now();

  for (const [tenantId, ws] of Object.entries(workspaces)) {
    const keys = ws.fleetState?.deviceApiKeys ?? [];
    for (const candidate of keys) {
      if (candidate.status !== 'active') continue;
      const storedBuf = Buffer.from(candidate.keyHash, 'hex');
      if (storedBuf.length !== providedBuf.length) continue;
      if (!crypto.timingSafeEqual(storedBuf, providedBuf)) continue;

      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        return { ok: false, statusCode: 403, error: 'Organization not found.' };
      }
      const subStatus = org.subscriptionStatus ?? 'active';
      const trialExpired =
        subStatus === 'trialing' && org.trialEndsAt ? Date.parse(org.trialEndsAt) <= nowMs : false;
      if (
        (subStatus !== 'active' && subStatus !== 'trialing') ||
        trialExpired ||
        isPaidSubscriptionExpired(org)
      ) {
        return { ok: false, statusCode: 402, error: 'Subscription inactive for this organization.' };
      }

      return { ok: true, tenantId, key: candidate };
    }
  }

  return { ok: false, statusCode: 401, error: 'GPS device key not recognized or revoked.' };
}

function appendAudit(
  fleet: FleetTenantState,
  actor: string,
  action: string,
  target: string,
  details: string
): void {
  fleet.auditLogs = [
    {
      id: `aud-${crypto.randomBytes(6).toString('hex')}`,
      actor: actor.slice(0, 120),
      action: action.slice(0, 60),
      target: target.slice(0, 120),
      details: details.slice(0, 400),
      timestamp: new Date().toISOString(),
    },
    ...fleet.auditLogs,
  ].slice(0, 250);
}

function actorLabel(req: AuthenticatedRequest): string {
  return req.auth?.email || req.auth?.sub || 'User';
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isFiniteInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseOptionalBool(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'on' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  }
  return null;
}

function parseTimestampValue(val: unknown): string | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val < 10_000_000_000 ? val * 1000 : val;
    return new Date(ms).toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      const ms = trimmed.length === 10 ? n * 1000 : n;
      return new Date(ms).toISOString();
    }
    if (!Number.isNaN(Date.parse(trimmed))) {
      return new Date(trimmed).toISOString();
    }
  }
  return null;
}

function normalizeRawTelemetryPayload(
  raw: Record<string, unknown>,
  source: Exclude<FleetTrackingSource, 'simulated'>
): IncomingTelemetryFrame | { error: string } {
  const lat = parseOptionalNumber(raw.lat ?? raw.latitude);
  const lng = parseOptionalNumber(raw.lng ?? raw.lon ?? raw.longitude);
  if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { error: 'Valid lat and lng/lon fields required (-90..90, -180..180).' };
  }

  let speedKmh = parseOptionalNumber(raw.speedKmh ?? raw.speed);
  const speedUnit = typeof raw.speedUnit === 'string' ? raw.speedUnit.trim().toLowerCase() : '';
  if (speedKmh !== null && speedUnit === 'knots') {
    speedKmh = speedKmh * 1.852;
  } else if (speedKmh !== null && speedUnit === 'mps') {
    speedKmh = speedKmh * 3.6;
  }

  const deviceIdent = cleanText(
    raw.trackerSerial ?? raw.deviceId ?? raw.deviceid ?? raw.id,
    64
  );
  const deviceImei = cleanText(raw.deviceImei ?? raw.imei, 32);
  const simIccid = cleanText(raw.simIccid ?? raw.iccid, 32);
  const simPhoneNumber = cleanText(
    raw.simPhoneNumber ?? raw.simPhone ?? raw.msisdn ?? raw.from ?? raw.phone,
    32
  );
  const plateIdent = cleanText(raw.plate ?? raw.vehiclePlate, 24);
  const vehicleIdIdent = cleanText(raw.vehicleId, 64);

  if (!deviceIdent && !plateIdent && !vehicleIdIdent && !deviceImei && !simIccid && !simPhoneNumber) {
    return {
      error:
        'Vehicle identifier required (trackerSerial, IMEI, SIM ICCID/phone, plate, or vehicleId).',
    };
  }

  const attrs =
    raw.attributes && typeof raw.attributes === 'object' && !Array.isArray(raw.attributes)
      ? (raw.attributes as Record<string, unknown>)
      : {};

  const gpsSats = parseOptionalNumber(
    raw.gpsSats ?? raw.gps_sats ?? raw.satGps ?? attrs.gpsSats ?? attrs.gps_sats ?? attrs.satGps
  );
  const glonassSats = parseOptionalNumber(
    raw.glonassSats ??
      raw.glonass_sats ??
      raw.satGlonass ??
      attrs.glonassSats ??
      attrs.glonass_sats ??
      attrs.satGlonass
  );
  const galileoSats = parseOptionalNumber(
    raw.galileoSats ??
      raw.galileo_sats ??
      raw.satGalileo ??
      attrs.galileoSats ??
      attrs.galileo_sats ??
      attrs.satGalileo
  );
  const beidouSats = parseOptionalNumber(
    raw.beidouSats ??
      raw.beidou_sats ??
      raw.satBeidou ??
      raw.bdsSats ??
      attrs.beidouSats ??
      attrs.beidou_sats ??
      attrs.satBeidou ??
      attrs.bdsSats
  );
  const constellationMode = cleanText(
    raw.constellationMode ?? raw.gnssMode ?? raw.gnss ?? attrs.constellationMode ?? attrs.gnssMode,
    48
  );

  const networkType = cleanText(raw.networkType ?? raw.network ?? raw.connectionType, 24);
  const note = cleanText(raw.note ?? raw.message ?? raw.comment, 180);

  return {
    vehicleId: vehicleIdIdent || undefined,
    trackerSerial: deviceIdent || undefined,
    deviceImei: deviceImei || undefined,
    simIccid: simIccid || undefined,
    simPhoneNumber: simPhoneNumber || undefined,
    plate: plateIdent || undefined,
    lat,
    lng,
    speedKmh,
    headingDeg: parseOptionalNumber(raw.headingDeg ?? raw.heading ?? raw.bearing ?? raw.course),
    accuracyM: parseOptionalNumber(raw.accuracyM ?? raw.accuracy ?? raw.hdop ?? attrs.hdop),
    batteryPct: parseOptionalNumber(raw.batteryPct ?? raw.batt ?? raw.battery ?? attrs.batteryLevel),
    fuelPct: parseOptionalNumber(raw.fuelPct ?? raw.fuel ?? attrs.fuel),
    gsmSignalPct: parseOptionalNumber(raw.gsmSignalPct ?? raw.gsm ?? raw.rssi ?? raw.signal ?? attrs.rssi),
    satellites: parseOptionalNumber(raw.satellites ?? raw.sats ?? raw.sat ?? attrs.sat),
    gpsSats,
    glonassSats,
    galileoSats,
    beidouSats,
    constellationMode: constellationMode || undefined,
    networkType: networkType || undefined,
    ignitionOn: parseOptionalBool(raw.ignitionOn ?? raw.ignition ?? attrs.ignition),
    iButtonSerial:
      raw.iButtonSerial === null || raw.ibutton === null
        ? null
        : cleanText(
            raw.iButtonSerial ?? raw.ibutton ?? raw.driverTag ?? attrs.driverUniqueId,
            32
          ) || undefined,
    odometerKm: parseOptionalNumber(raw.odometerKm ?? raw.odometer ?? attrs.odometer),
    note: note || undefined,
    timestamp: parseTimestampValue(raw.timestamp ?? raw.ts ?? raw.fixTime ?? raw.deviceTime),
    source,
  };
}

function isVehicleAllowedByDeviceKey(key: FleetDeviceApiKeyRecord, vehicle: FleetVehicle): boolean {
  if (key.allowedVehicleIds.includes('*')) return true;
  return (
    key.allowedVehicleIds.includes(vehicle.id) ||
    key.allowedVehicleIds.includes(vehicle.plate) ||
    key.allowedVehicleIds.includes(vehicle.trackerSerial) ||
    Boolean(vehicle.deviceImei && key.allowedVehicleIds.includes(vehicle.deviceImei)) ||
    Boolean(vehicle.simIccid && key.allowedVehicleIds.includes(vehicle.simIccid))
  );
}

// ---------------------------------------------------------------------------
// 1. Hardware GPS / Traccar / OsmAnd Ingestion Endpoints (Device API Key Auth)
// ---------------------------------------------------------------------------
fleetRouter.post(
  '/ingest',
  fleetIngestRateLimit,
  asyncHandler(async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerKey =
      typeof req.headers['x-fleet-api-key'] === 'string' ? req.headers['x-fleet-api-key'].trim() : '';
    const rawKey = bearer || headerKey;
    if (!rawKey) {
      res.status(401).json({ error: 'Device API key required (Authorization: Bearer <key> or x-fleet-api-key).' });
      return;
    }

    const auth = await authenticateFleetDeviceKey(rawKey);
    if (!auth.ok) {
      const failure = auth as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawFrames = Array.isArray(body.frames)
      ? body.frames.filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
      : [body];

    if (rawFrames.length === 0 || rawFrames.length > 100) {
      res.status(400).json({ error: 'Provide between 1 and 100 valid GPS frames.' });
      return;
    }

    const rawSource = body.source;
    const defaultSource: Exclude<FleetTrackingSource, 'simulated'> =
      rawSource === 'mobile_gps' ||
      rawSource === 'gps_hardware' ||
      rawSource === 'gps_import' ||
      rawSource === 'api_webhook'
        ? rawSource
        : 'api_webhook';

    const normalizedFrames: IncomingTelemetryFrame[] = [];
    for (const raw of rawFrames) {
      const frameSource: Exclude<FleetTrackingSource, 'simulated'> =
        raw.source === 'mobile_gps' ||
        raw.source === 'gps_hardware' ||
        raw.source === 'gps_import' ||
        raw.source === 'api_webhook'
          ? raw.source
          : defaultSource;
      const parsed = normalizeRawTelemetryPayload(raw, frameSource);
      if ('error' in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      normalizedFrames.push(parsed);
    }

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, auth.tenantId);
      const fleet = ensureFleet(ws, auth.tenantId);
      const keyRec = (fleet.deviceApiKeys ?? []).find((k) => k.id === auth.key.id);
      const touched = new Map<string, FleetVehicle>();
      const generatedAlerts: FleetTenantState['alerts'] = [];

      for (const frame of normalizedFrames) {
        const candidate = findVehicleByIdentifiers(fleet.vehicles, frame);
        if (candidate && !isVehicleAllowedByDeviceKey(auth.key, candidate)) {
          return { status: 403 as const, error: `Key not authorized for vehicle ${candidate.plate}.` };
        }
        const ingested = ingestTelemetryFrame(fleet, frame, { actor: `API · ${auth.key.label}` });
        if (!ingested.ok) {
          const failure = ingested as { ok: false; error: string };
          return { status: 404 as const, error: failure.error };
        }
        touched.set(ingested.vehicle.id, ingested.vehicle);
        generatedAlerts.push(...ingested.generatedAlerts);
      }

      if (keyRec) {
        keyRec.lastUsedAt = new Date().toISOString();
        keyRec.requestCount = (keyRec.requestCount ?? 0) + normalizedFrames.length;
      }

      return {
        status: 200 as const,
        vehicles: Array.from(touched.values()),
        generatedAlerts,
        lastTickAt: fleet.lastTickAt,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(auth.tenantId, {
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
      lastTickAt: outcome.lastTickAt,
      source: defaultSource,
    });

    res.json({
      ok: true,
      processed: normalizedFrames.length,
      alertsTriggered: outcome.generatedAlerts.length,
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
    });
  })
);

const handleOsmAndIngest = asyncHandler(async (req, res) => {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerKey =
    typeof req.headers['x-fleet-api-key'] === 'string' ? req.headers['x-fleet-api-key'].trim() : '';
  const queryKey =
    typeof req.query.token === 'string'
      ? req.query.token.trim()
      : typeof req.query.key === 'string'
        ? req.query.key.trim()
        : '';
  const rawKey = bearer || headerKey || queryKey;

  if (!rawKey) {
    res.status(401).json({ error: 'OsmAnd/Traccar device token required.' });
    return;
  }

  const auth = await authenticateFleetDeviceKey(rawKey);
  if (!auth.ok) {
    const failure = auth as { ok: false; statusCode: number; error: string };
    res.status(failure.statusCode).json({ error: failure.error });
    return;
  }

  const merged: Record<string, unknown> = {
    ...(req.query as Record<string, unknown>),
    ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
  };
  const parsed = normalizeRawTelemetryPayload(merged, 'gps_hardware');
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const outcome = await withStoreTransaction((state) => {
    const ws = getOrInitTenantWorkspace(state, auth.tenantId);
    const fleet = ensureFleet(ws, auth.tenantId);
    const candidate = findVehicleByIdentifiers(fleet.vehicles, parsed);
    if (candidate && !isVehicleAllowedByDeviceKey(auth.key, candidate)) {
      return { status: 403 as const, error: `Key not authorized for ${candidate.plate}.` };
    }
    const ingested = ingestTelemetryFrame(fleet, parsed, { actor: `OsmAnd · ${auth.key.label}` });
    if (!ingested.ok) {
      const failure = ingested as { ok: false; error: string };
      return { status: 404 as const, error: failure.error };
    }
    const keyRec = (fleet.deviceApiKeys ?? []).find((k) => k.id === auth.key.id);
    if (keyRec) {
      keyRec.lastUsedAt = new Date().toISOString();
      keyRec.requestCount = (keyRec.requestCount ?? 0) + 1;
    }
    return {
      status: 200 as const,
      vehicle: ingested.vehicle,
      generatedAlerts: ingested.generatedAlerts,
      lastTickAt: fleet.lastTickAt,
    };
  });

  if (outcome.status !== 200) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }

  emitFleetTelemetry(auth.tenantId, {
    vehicles: [outcome.vehicle],
    generatedAlerts: outcome.generatedAlerts,
    lastTickAt: outcome.lastTickAt,
    source: 'gps_hardware',
  });

  res.json({
    ok: true,
    vehicle: outcome.vehicle,
    generatedAlerts: outcome.generatedAlerts,
  });
});

fleetRouter.get('/ingest/osmand', fleetIngestRateLimit, handleOsmAndIngest);
fleetRouter.post('/ingest/osmand', fleetIngestRateLimit, handleOsmAndIngest);

// Traccar Server Forwarding Webhook (JSON { device, position } or flat payload)
fleetRouter.post(
  '/ingest/traccar',
  fleetIngestRateLimit,
  asyncHandler(async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerKey =
      typeof req.headers['x-fleet-api-key'] === 'string' ? req.headers['x-fleet-api-key'].trim() : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const rawKey = bearer || headerKey || queryToken;
    if (!rawKey) {
      res.status(401).json({ error: 'Traccar device API key required.' });
      return;
    }

    const auth = await authenticateFleetDeviceKey(rawKey);
    if (!auth.ok) {
      const failure = auth as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const deviceObj =
      body.device && typeof body.device === 'object' && !Array.isArray(body.device)
        ? (body.device as Record<string, unknown>)
        : {};
    const posObj =
      body.position && typeof body.position === 'object' && !Array.isArray(body.position)
        ? (body.position as Record<string, unknown>)
        : body;

    const mergedRaw: Record<string, unknown> = {
      ...posObj,
      trackerSerial: posObj.trackerSerial ?? deviceObj.uniqueId ?? body.uniqueId ?? body.deviceId ?? body.id,
      deviceImei: posObj.deviceImei ?? deviceObj.uniqueId ?? body.imei,
      plate: posObj.plate ?? deviceObj.name ?? body.plate,
      speedUnit: posObj.speedUnit ?? (body.position ? 'knots' : undefined),
    };

    const parsed = normalizeRawTelemetryPayload(mergedRaw, 'gps_hardware');
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, auth.tenantId);
      const fleet = ensureFleet(ws, auth.tenantId);
      const candidate = findVehicleByIdentifiers(fleet.vehicles, parsed);
      if (candidate && !isVehicleAllowedByDeviceKey(auth.key, candidate)) {
        return { status: 403 as const, error: `Key not authorized for vehicle ${candidate.plate}.` };
      }
      const ingested = ingestTelemetryFrame(fleet, parsed, {
        actor: `Traccar · ${auth.key.label}`,
        autoCreate: true,
      });
      if (!ingested.ok) {
        const failure = ingested as { ok: false; error: string };
        return { status: 404 as const, error: failure.error };
      }
      const keyRec = (fleet.deviceApiKeys ?? []).find((k) => k.id === auth.key.id);
      if (keyRec) {
        keyRec.lastUsedAt = new Date().toISOString();
        keyRec.requestCount = (keyRec.requestCount ?? 0) + 1;
      }
      return {
        status: 200 as const,
        vehicle: ingested.vehicle,
        generatedAlerts: ingested.generatedAlerts,
        lastTickAt: fleet.lastTickAt,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(auth.tenantId, {
      vehicles: [outcome.vehicle],
      generatedAlerts: outcome.generatedAlerts,
      lastTickAt: outcome.lastTickAt,
      source: 'gps_hardware',
    });

    res.json({
      ok: true,
      vehicle: outcome.vehicle,
      generatedAlerts: outcome.generatedAlerts,
    });
  })
);

// SMS / SIM Gateway Ingestion Webhook (extracts coordinates from phone SMS or SIM tracker text)
fleetRouter.post(
  '/ingest/sms',
  fleetIngestRateLimit,
  asyncHandler(async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerKey =
      typeof req.headers['x-fleet-api-key'] === 'string' ? req.headers['x-fleet-api-key'].trim() : '';
    const rawKey = bearer || headerKey;
    if (!rawKey) {
      res.status(401).json({ error: 'Device API key required (Authorization: Bearer <key>).' });
      return;
    }

    const auth = await authenticateFleetDeviceKey(rawKey);
    if (!auth.ok) {
      const failure = auth as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const smsText = cleanText(body.text ?? body.body ?? body.message ?? body.rawText, 2000);
    if (!smsText) {
      res.status(400).json({ error: 'SMS text or GPS message required.' });
      return;
    }

    const simPhoneNumber = cleanText(
      body.simPhoneNumber ?? body.simPhone ?? body.from ?? body.msisdn ?? body.phone,
      32
    );
    const deviceImei = cleanText(body.deviceImei ?? body.imei, 32);
    const simIccid = cleanText(body.simIccid ?? body.iccid, 32);
    const trackerSerial = cleanText(body.trackerSerial ?? body.deviceId, 64);
    const plate = cleanText(body.plate, 24);
    const vehicleId = cleanText(body.vehicleId, 64);
    const source: Exclude<FleetTrackingSource, 'simulated'> =
      body.source === 'mobile_gps' || body.source === 'gps_import' ? body.source : 'gps_hardware';

    const parsed = parseImportedTelemetryPayload(smsText, 'sms', {
      vehicleId: vehicleId || undefined,
      plate: plate || undefined,
      trackerSerial: trackerSerial || undefined,
      deviceImei: deviceImei || undefined,
      simIccid: simIccid || undefined,
      simPhoneNumber: simPhoneNumber || undefined,
      networkType: cleanText(body.networkType, 24) || 'SMS / GSM SIM',
      source,
    });

    if (!parsed.ok) {
      const failure = parsed as { ok: false; error: string };
      res.status(400).json({ error: failure.error });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, auth.tenantId);
      const fleet = ensureFleet(ws, auth.tenantId);
      const touched = new Map<string, FleetVehicle>();
      const generatedAlerts: FleetTenantState['alerts'] = [];

      for (const frame of parsed.frames) {
        const candidate = findVehicleByIdentifiers(fleet.vehicles, frame);
        if (candidate && !isVehicleAllowedByDeviceKey(auth.key, candidate)) {
          return { status: 403 as const, error: `Key not authorized for ${candidate.plate}.` };
        }
        const ingested = ingestTelemetryFrame(fleet, frame, { actor: `SMS SIM · ${auth.key.label}` });
        if (!ingested.ok) {
          const failure = ingested as { ok: false; error: string };
          return { status: 404 as const, error: failure.error };
        }
        touched.set(ingested.vehicle.id, ingested.vehicle);
        generatedAlerts.push(...ingested.generatedAlerts);
      }

      const keyRec = (fleet.deviceApiKeys ?? []).find((k) => k.id === auth.key.id);
      if (keyRec) {
        keyRec.lastUsedAt = new Date().toISOString();
        keyRec.requestCount = (keyRec.requestCount ?? 0) + parsed.frames.length;
      }

      return {
        status: 200 as const,
        vehicles: Array.from(touched.values()),
        generatedAlerts,
        lastTickAt: fleet.lastTickAt,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(auth.tenantId, {
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
      lastTickAt: outcome.lastTickAt,
      source,
    });

    res.json({
      ok: true,
      processed: parsed.frames.length,
      vehicle: outcome.vehicles[0],
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
    });
  })
);

// ---------------------------------------------------------------------------
// 2. Authenticated Dashboard & Field Operator Routes
// ---------------------------------------------------------------------------
fleetRouter.use(authenticateToken, requireTenant, requireActiveSubscription);

// Full tenant fleet snapshot with a smooth simulation tick (only for simulated units)
fleetRouter.get(
  '/state',
  fleetLiveRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const next = tickFleetVehicles(current);
      ws.fleetState = next;
      return next;
    });
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Lightweight live telemetry tick
fleetRouter.get(
  '/live',
  fleetLiveRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const payload = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const next = tickFleetVehicles(ensureFleet(ws, tenantId));
      ws.fleetState = next;
      return {
        vehicles: next.vehicles,
        lastTickAt: next.lastTickAt,
        simulationEnabled: next.simulationEnabled !== false,
      };
    });
    res.json(payload);
  })
);

// Authenticated browser / mobile hardware GPS telemetry check-in
fleetRouter.post(
  '/telemetry/checkin',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin', 'Operator', 'Member'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawSource = body.source;
    const source: 'mobile_gps' | 'gps_hardware' | 'api_webhook' =
      rawSource === 'gps_hardware' || rawSource === 'api_webhook' ? rawSource : 'mobile_gps';

    const parsed = normalizeRawTelemetryPayload(body, source);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const ingested = ingestTelemetryFrame(fleet, parsed, { actor: actorLabel(req) });
      if (!ingested.ok) {
        const failure = ingested as { ok: false; error: string };
        return { status: 404 as const, error: failure.error };
      }
      return {
        status: 200 as const,
        vehicle: ingested.vehicle,
        generatedAlerts: ingested.generatedAlerts,
        fleet,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(tenantId, {
      vehicles: [outcome.vehicle],
      generatedAlerts: outcome.generatedAlerts,
      lastTickAt: outcome.fleet.lastTickAt,
      source,
    });

    res.json({
      ok: true,
      vehicle: outcome.vehicle,
      generatedAlerts: outcome.generatedAlerts,
      fleet: sanitizeFleetForClient(outcome.fleet),
    });
  })
);

// Toggle Demo Simulation vs Live Production Telemetry Only
fleetRouter.patch(
  '/settings',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    if (typeof req.body?.simulationEnabled !== 'boolean') {
      res.status(400).json({ error: 'Boolean simulationEnabled field required.' });
      return;
    }
    const simulationEnabled = req.body.simulationEnabled;

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      current.simulationEnabled = simulationEnabled;
      appendAudit(
        current,
        actorLabel(req),
        simulationEnabled ? 'DEMO_SIMULATION_MODE' : 'LIVE_PRODUCTION_MODE',
        'GeoFleet',
        simulationEnabled
          ? 'Demo simulator re-enabled for virtual units.'
          : 'Live Production Mode enabled: only real GPS frames update the map.'
      );
      return current;
    });

    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Register a new real vehicle & hardware tracker (+ optional SIM & IMEI)
fleetRouter.post(
  '/vehicles',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const plate = cleanText(req.body?.plate, 24).toUpperCase();
    const brand = cleanText(req.body?.brand, 40);
    const model = cleanText(req.body?.model, 60);
    const type = req.body?.type as FleetVehicleType;
    const entityId = cleanText(req.body?.entityId, 64);
    const trackerSerial = cleanText(req.body?.trackerSerial, 40).toUpperCase();
    const deviceImei = cleanText(req.body?.deviceImei, 32) || null;
    const deviceProtocol: FleetDeviceProtocol =
      typeof req.body?.deviceProtocol === 'string' &&
      VALID_DEVICE_PROTOCOLS.has(req.body.deviceProtocol as FleetDeviceProtocol)
        ? (req.body.deviceProtocol as FleetDeviceProtocol)
        : 'teltonika';
    const simIccid = cleanText(req.body?.simIccid, 32) || null;
    const simPhoneNumber = cleanText(req.body?.simPhoneNumber, 32) || null;
    const simCarrier = cleanText(req.body?.simCarrier, 40) || null;
    const simApn = cleanText(req.body?.simApn, 60) || null;
    const simStatus: FleetSimStatus =
      typeof req.body?.simStatus === 'string' &&
      VALID_SIM_STATUSES.has(req.body.simStatus as FleetSimStatus)
        ? (req.body.simStatus as FleetSimStatus)
        : 'active';
    const hasCanbus = Boolean(req.body?.hasCanbus);
    const latRaw = parseOptionalNumber(req.body?.lat);
    const lngRaw = parseOptionalNumber(req.body?.lng);

    if (
      !plate ||
      !brand ||
      !model ||
      !VALID_VEHICLE_TYPES.has(type) ||
      !trackerSerial
    ) {
      res.status(400).json({ error: 'License plate, make, model, type, and tracker serial required.' });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      if (current.vehicles.some((v) => v.plate.toUpperCase() === plate)) {
        return { status: 409 as const, error: `License plate ${plate} already exists.` };
      }
      if (current.vehicles.some((v) => v.trackerSerial.toUpperCase() === trackerSerial)) {
        return { status: 409 as const, error: `Tracker ${trackerSerial} is already assigned.` };
      }
      if (deviceImei && current.vehicles.some((v) => v.deviceImei?.toUpperCase() === deviceImei.toUpperCase())) {
        return { status: 409 as const, error: `IMEI ${deviceImei} is already linked to a vehicle.` };
      }
      if (simIccid && current.vehicles.some((v) => v.simIccid?.toUpperCase() === simIccid.toUpperCase())) {
        return { status: 409 as const, error: `SIM card ${simIccid} is already linked to a vehicle.` };
      }
      const entity = current.entities.find((e) => e.id === entityId) ?? current.entities[0];
      const lat =
        latRaw !== null && latRaw >= -85 && latRaw <= 85 ? Number(latRaw.toFixed(6)) : entity.lat;
      const lng =
        lngRaw !== null && lngRaw >= -180 && lngRaw <= 180 ? Number(lngRaw.toFixed(6)) : entity.lng;
      const nowIso = new Date().toISOString();

      const vehicle: FleetVehicle = {
        id: `veh-${crypto.randomBytes(4).toString('hex')}`,
        plate,
        brand,
        model,
        type,
        entityId: entity.id,
        trackerSerial,
        deviceImei,
        deviceProtocol,
        simIccid,
        simPhoneNumber,
        simCarrier,
        simApn,
        simStatus,
        networkType: '4G LTE',
        gsmSignalPct: simIccid || simPhoneNumber ? 88 : null,
        satellites: 10,
        hasCanbus,
        lat,
        lng,
        speedKmh: 0,
        headingDeg: 0,
        status: 'stopped',
        ignitionOn: false,
        fuelPct: type === 'kids' || type === 'pet' || type === 'asset' ? 0 : 100,
        consumptionL100:
          type === 'camion'
            ? 19.5
            : type === 'berline'
              ? 5.6
              : type === 'moto'
                ? 3.8
                : type === 'kids' || type === 'pet' || type === 'asset'
                  ? 0
                  : 8.4,
        odometerKm: Math.max(0, Math.round(parseOptionalNumber(req.body?.odometerKm) ?? 0)),
        batteryPct: 100,
        driverId: null,
        iButtonSerial: null,
        lockStatus: 'unlocked',
        lastLockReason: null,
        lastLockAt: null,
        insuranceDueDate: '2027-12-31',
        inspectionDueDate: '2027-12-31',
        nextOilChangeKm: 15000,
        circulationPermitDueDate: '2027-12-31',
        lastPingAt: nowIso,
        routeOriginLat: lat,
        routeOriginLng: lng,
        routeTargetLat: lat,
        routeTargetLng: lng,
        routePhase: 0,
        trackingSource: 'gps_hardware',
        recordedTrack: [],
        activeZoneIds: [],
      };

      current.vehicles.unshift(vehicle);
      appendAudit(
        current,
        actorLabel(req),
        'VEHICLE_ADDED',
        plate,
        `Tracker ${trackerSerial}${simPhoneNumber ? ` · SIM ${simPhoneNumber}` : ''} registered under ${entity.code}.`
      );
      return { status: 201 as const, vehicle, fleet: current };
    });

    if (outcome.status !== 201) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(tenantId, {
      vehicles: [outcome.vehicle],
      lastTickAt: outcome.fleet.lastTickAt,
      source: 'vehicle_registered',
    });

    res.status(201).json({
      vehicle: outcome.vehicle,
      fleet: sanitizeFleetForClient(outcome.fleet),
    });
  })
);

// Bind / update hardware GPS tracker & SIM card metadata on a vehicle
fleetRouter.patch(
  '/vehicles/:id/hardware',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.params.id, 64);
    const trackerSerial = cleanText(req.body?.trackerSerial, 40).toUpperCase();
    const deviceImei =
      req.body?.deviceImei !== undefined ? cleanText(req.body.deviceImei, 32) || null : undefined;
    const deviceProtocol =
      typeof req.body?.deviceProtocol === 'string' &&
      VALID_DEVICE_PROTOCOLS.has(req.body.deviceProtocol as FleetDeviceProtocol)
        ? (req.body.deviceProtocol as FleetDeviceProtocol)
        : undefined;
    const simIccid =
      req.body?.simIccid !== undefined ? cleanText(req.body.simIccid, 32) || null : undefined;
    const simPhoneNumber =
      req.body?.simPhoneNumber !== undefined
        ? cleanText(req.body.simPhoneNumber, 32) || null
        : undefined;
    const simCarrier =
      req.body?.simCarrier !== undefined ? cleanText(req.body.simCarrier, 40) || null : undefined;
    const simApn = req.body?.simApn !== undefined ? cleanText(req.body.simApn, 60) || null : undefined;
    const simStatus =
      typeof req.body?.simStatus === 'string' &&
      VALID_SIM_STATUSES.has(req.body.simStatus as FleetSimStatus)
        ? (req.body.simStatus as FleetSimStatus)
        : undefined;
    const networkType =
      req.body?.networkType !== undefined ? cleanText(req.body.networkType, 24) || null : undefined;
    const hasCanbus = typeof req.body?.hasCanbus === 'boolean' ? req.body.hasCanbus : undefined;

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const vehicle = fleet.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) {
        return { status: 404 as const, error: 'Vehicle not found.' };
      }

      if (
        trackerSerial &&
        fleet.vehicles.some(
          (v) => v.id !== vehicle.id && v.trackerSerial.toUpperCase() === trackerSerial
        )
      ) {
        return { status: 409 as const, error: `Tracker ${trackerSerial} is already assigned.` };
      }
      if (
        deviceImei &&
        fleet.vehicles.some(
          (v) => v.id !== vehicle.id && v.deviceImei?.toUpperCase() === deviceImei.toUpperCase()
        )
      ) {
        return { status: 409 as const, error: `IMEI ${deviceImei} is already assigned.` };
      }
      if (
        simIccid &&
        fleet.vehicles.some(
          (v) => v.id !== vehicle.id && v.simIccid?.toUpperCase() === simIccid.toUpperCase()
        )
      ) {
        return { status: 409 as const, error: `SIM card ${simIccid} is already assigned.` };
      }

      if (trackerSerial) vehicle.trackerSerial = trackerSerial;
      if (deviceImei !== undefined) vehicle.deviceImei = deviceImei;
      if (deviceProtocol !== undefined) vehicle.deviceProtocol = deviceProtocol;
      if (simIccid !== undefined) vehicle.simIccid = simIccid;
      if (simPhoneNumber !== undefined) vehicle.simPhoneNumber = simPhoneNumber;
      if (simCarrier !== undefined) vehicle.simCarrier = simCarrier;
      if (simApn !== undefined) vehicle.simApn = simApn;
      if (simStatus !== undefined) vehicle.simStatus = simStatus;
      if (networkType !== undefined) vehicle.networkType = networkType;
      if (hasCanbus !== undefined) vehicle.hasCanbus = hasCanbus;

      appendAudit(
        fleet,
        actorLabel(req),
        'HARDWARE_SIM_UPDATED',
        vehicle.plate,
        `Tracker ${vehicle.trackerSerial}${vehicle.deviceImei ? ` · IMEI ${vehicle.deviceImei}` : ''}${vehicle.simPhoneNumber ? ` · SIM ${vehicle.simPhoneNumber}` : ''}`
      );
      return { status: 200 as const, vehicle, fleet };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(tenantId, {
      vehicles: [outcome.vehicle],
      lastTickAt: outcome.fleet.lastTickAt,
      source: 'hardware_updated',
    });

    res.json({
      vehicle: outcome.vehicle,
      fleet: sanitizeFleetForClient(outcome.fleet),
    });
  })
);

// Bulk Import or Phone/SIM/Manual Entry Telemetry (CSV, GPX, KML, NMEA-0183, JSON, SMS text, manual coordinates)
fleetRouter.post(
  '/import',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin', 'Operator', 'Member'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawFormat = typeof body.format === 'string' ? body.format.trim().toLowerCase() : 'auto';
    const formatHint: FleetImportFormat | 'auto' = VALID_IMPORT_FORMATS.has(
      rawFormat as FleetImportFormat | 'auto'
    )
      ? (rawFormat as FleetImportFormat | 'auto')
      : 'auto';

    const rawSource = body.source;
    const requestedSource: Exclude<FleetTrackingSource, 'simulated'> =
      rawSource === 'mobile_gps' ||
      rawSource === 'gps_hardware' ||
      rawSource === 'api_webhook' ||
      rawSource === 'gps_import'
        ? rawSource
        : 'gps_import';

    const defaults = {
      vehicleId: cleanText(body.vehicleId, 64) || undefined,
      plate: cleanText(body.plate, 24) || undefined,
      trackerSerial: cleanText(body.trackerSerial, 40) || undefined,
      deviceImei: cleanText(body.deviceImei, 32) || undefined,
      simIccid: cleanText(body.simIccid, 32) || undefined,
      simPhoneNumber: cleanText(body.simPhoneNumber, 32) || undefined,
      networkType: cleanText(body.networkType, 24) || undefined,
      source: requestedSource,
    };

    let framesToIngest: IncomingTelemetryFrame[] = [];
    let detectedFormat: FleetImportFormat = formatHint === 'auto' ? 'csv' : formatHint;
    let warnings: string[] = [];

    if (typeof body.rawText === 'string' && body.rawText.trim()) {
      const parsed = parseImportedTelemetryPayload(body.rawText, formatHint, defaults);
      if (!parsed.ok) {
        const failure = parsed as { ok: false; error: string };
        res.status(400).json({ error: failure.error });
        return;
      }
      framesToIngest = parsed.frames;
      detectedFormat = parsed.detectedFormat;
      warnings = parsed.warnings;
      if (typeof body.note === 'string' && body.note.trim()) {
        const cleanNote = body.note.trim().slice(0, 180);
        framesToIngest = framesToIngest.map((f) => ({ ...f, note: f.note || cleanNote }));
      }
    } else if (Array.isArray(body.frames) && body.frames.length > 0) {
      if (body.frames.length > 360) {
        res.status(400).json({ error: 'Maximum 360 points per import.' });
        return;
      }
      for (const raw of body.frames) {
        if (!raw || typeof raw !== 'object') continue;
        const normalized = normalizeRawTelemetryPayload(
          { ...defaults, ...(raw as Record<string, unknown>) },
          requestedSource
        );
        if ('error' in normalized) {
          res.status(400).json({ error: normalized.error });
          return;
        }
        framesToIngest.push(normalized);
      }
      detectedFormat = 'json';
    } else if (body.lat !== undefined && (body.lng !== undefined || body.lon !== undefined)) {
      const normalized = normalizeRawTelemetryPayload(body, requestedSource);
      if ('error' in normalized) {
        res.status(400).json({ error: normalized.error });
        return;
      }
      framesToIngest = [normalized];
      detectedFormat = 'sms';
    } else {
      res.status(400).json({
        error: 'Provide content (CSV, GPX, KML, NMEA, JSON, SMS text) or GPS coordinates.',
      });
      return;
    }

    if (framesToIngest.length === 0) {
      res.status(400).json({ error: 'No usable GPS points found in the provided data.' });
      return;
    }

    framesToIngest.sort((a, b) => {
      const ta = a.timestamp ? Date.parse(a.timestamp) : 0;
      const tb = b.timestamp ? Date.parse(b.timestamp) : 0;
      return ta - tb;
    });

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const touched = new Map<string, FleetVehicle>();
      const generatedAlerts: FleetTenantState['alerts'] = [];

      for (const frame of framesToIngest) {
        const ingested = ingestTelemetryFrame(fleet, frame, { autoCreate: true });
        if (!ingested.ok) {
          const failure = ingested as { ok: false; error: string };
          return { status: 404 as const, error: failure.error };
        }
        touched.set(ingested.vehicle.id, ingested.vehicle);
        generatedAlerts.push(...ingested.generatedAlerts);
      }

      const touchedPlates = Array.from(touched.values())
        .map((v) => v.plate)
        .join(', ');
      appendAudit(
        fleet,
        actorLabel(req),
        'TELEMETRY_IMPORT',
        touchedPlates.slice(0, 120) || 'Fleet',
        `${framesToIngest.length} point(s) imported (${detectedFormat.toUpperCase()} · ${requestedSource}).`
      );

      return {
        status: 200 as const,
        vehicles: Array.from(touched.values()),
        generatedAlerts,
        fleet,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    emitFleetTelemetry(tenantId, {
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
      lastTickAt: outcome.fleet.lastTickAt,
      source: requestedSource,
    });

    res.json({
      ok: true,
      importedCount: framesToIngest.length,
      detectedFormat,
      warnings,
      vehicle: outcome.vehicles[0],
      vehicles: outcome.vehicles,
      generatedAlerts: outcome.generatedAlerts,
      fleet: sanitizeFleetForClient(outcome.fleet),
    });
  })
);

// Scoped GPS Hardware Device API Keys (Admin/Owner only)
fleetRouter.get(
  '/device-keys',
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const store = await loadStore();
    const ws = getOrInitTenantWorkspace(store, tenantId);
    const fleet = ensureFleet(ws, tenantId);
    res.json({ keys: (fleet.deviceApiKeys ?? []).map(toDeviceKeySummary) });
  })
);

fleetRouter.post(
  '/device-keys',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const label = cleanText(req.body?.label, 80);
    if (label.length < 2) {
      res.status(400).json({ error: 'Device key label must be at least 2 characters.' });
      return;
    }
    const allowedVehicleIds = Array.isArray(req.body?.allowedVehicleIds)
      ? req.body.allowedVehicleIds
          .filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v: string) => v.trim())
          .slice(0, 50)
      : ['*'];

    const secret = generateFleetDeviceKey();
    const nowIso = new Date().toISOString();
    const record: FleetDeviceApiKeyRecord = {
      id: `gfkey-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      label,
      keyPrefix: secret.keyPrefix,
      keyHash: secret.keyHash,
      allowedVehicleIds: allowedVehicleIds.length > 0 ? allowedVehicleIds : ['*'],
      status: 'active',
      lastUsedAt: null,
      requestCount: 0,
      createdBy: actorLabel(req),
      createdAt: nowIso,
    };

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      current.deviceApiKeys = [record, ...(current.deviceApiKeys ?? [])].slice(0, 40);
      appendAudit(current, actorLabel(req), 'DEVICE_KEY_CREATED', label, `Prefix ${secret.keyPrefix}`);
      return current;
    });

    res.status(201).json({
      key: toDeviceKeySummary(record),
      plainKey: secret.plainKey,
      fleet: sanitizeFleetForClient(fleet),
    });
  })
);

fleetRouter.delete(
  '/device-keys/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const keyId = cleanText(req.params.id, 64);

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const target = (current.deviceApiKeys ?? []).find((k) => k.id === keyId);
      if (!target) return null;
      target.status = 'revoked';
      target.revokedAt = new Date().toISOString();
      appendAudit(current, actorLabel(req), 'DEVICE_KEY_REVOKED', target.label, `Prefix ${target.keyPrefix}`);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Device key not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Vehicle trip history & replay points
fleetRouter.get(
  '/vehicles/:id/history',
  fleetLiveRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.params.id, 64);
    const periodRaw = cleanText(req.query.period, 10);
    const period: '24h' | '7d' | '30d' =
      periodRaw === '7d' || periodRaw === '30d' ? periodRaw : '24h';

    const store = await loadStore();
    const ws = getOrInitTenantWorkspace(store, tenantId);
    const fleet = ensureFleet(ws, tenantId);
    const vehicle = fleet.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }
    const driver = vehicle.driverId
      ? fleet.drivers.find((d) => d.id === vehicle.driverId) ?? null
      : null;
    res.json({ history: computeVehicleTripHistory(vehicle, driver, period) });
  })
);

// Safe remote restart-inhibitor command (stopped vehicles + admin role + double confirmation)
fleetRouter.post(
  '/vehicles/:id/immobilize',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.params.id, 64);
    const action = req.body?.action === 'unlock' ? 'unlock' : 'lock';
    const confirmed = req.body?.confirmed === true;
    const reason = cleanText(req.body?.reason, 240);

    const outcome = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const vehicle = fleet.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) {
        return { status: 404 as const, error: 'Vehicle not found.' };
      }

      const guard = evaluateImmobilizationGuard({
        vehicle,
        role: 'admin',
        action,
        confirmed,
        reason,
      });
      if (!guard.allowed) {
        return { status: 400 as const, error: guard.error || 'Command rejected.' };
      }

      vehicle.lockStatus = action === 'lock' ? 'locked' : 'unlocked';
      vehicle.lastLockReason = action === 'lock' ? reason : 'Unlock approved by administrator';
      vehicle.lastLockAt = new Date().toISOString();
      if (action === 'lock') {
        vehicle.ignitionOn = false;
        vehicle.status = 'stopped';
        vehicle.speedKmh = 0;
      }

      appendAudit(
        fleet,
        actorLabel(req),
        action === 'lock' ? 'RESTART_INHIBITED' : 'VEHICLE_UNLOCKED',
        vehicle.plate,
        vehicle.lastLockReason
      );
      return { status: 200 as const, vehicle, fleet };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ vehicle: outcome.vehicle, fleet: sanitizeFleetForClient(outcome.fleet) });
  })
);

// Odometer recalibration
fleetRouter.post(
  '/vehicles/:id/odometer',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.params.id, 64);
    const odometerKm = Number(req.body?.odometerKm);
    if (!isFiniteInRange(odometerKm, 0, 2_000_000)) {
      res.status(400).json({ error: 'Invalid odometer reading (0 to 2,000,000 km).' });
      return;
    }

    const result = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const vehicle = fleet.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) return null;
      const previous = vehicle.odometerKm;
      vehicle.odometerKm = Math.round(odometerKm);
      appendAudit(
        fleet,
        actorLabel(req),
        'ODOMETER_RECALIBRATED',
        vehicle.plate,
        `Odometer recalibrated from ${previous} km to ${vehicle.odometerKm} km.`
      );
      return fleet;
    });

    if (!result) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(result) });
  })
);

// Alert status transition
fleetRouter.post(
  '/alerts/:id/status',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const alertId = cleanText(req.params.id, 64);
    const status = req.body?.status;
    if (status !== 'open' && status !== 'acknowledged' && status !== 'resolved') {
      res.status(400).json({ error: 'Invalid alert status.' });
      return;
    }

    const result = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const fleet = ensureFleet(ws, tenantId);
      const alert = fleet.alerts.find((a) => a.id === alertId);
      if (!alert) return null;
      alert.status = status;
      alert.resolvedAt = status === 'resolved' ? new Date().toISOString() : null;
      appendAudit(
        fleet,
        actorLabel(req),
        `ALERT_${status.toUpperCase()}`,
        alert.vehiclePlate,
        alert.message
      );
      return fleet;
    });

    if (!result) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(result) });
  })
);

// Alert rules create / toggle
fleetRouter.post(
  '/alert-rules',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const name = cleanText(req.body?.name, 100);
    const type = req.body?.type as FleetAlertType;
    const severity = req.body?.severity as FleetAlertSeverity;
    const thresholdLabel = cleanText(req.body?.thresholdLabel, 40) || 'Custom';
    const messageTemplate =
      cleanText(req.body?.messageTemplate, 220) || 'Alert triggered on {plate}.';
    const rawChannels = Array.isArray(req.body?.channels) ? req.body.channels : ['email'];
    const channels = rawChannels.filter((c: unknown): c is FleetAlertChannel =>
      typeof c === 'string' && VALID_CHANNELS.has(c as FleetAlertChannel)
    );
    const recipientsRaw = cleanText(req.body?.recipients, 300);
    const recipients = recipientsRaw
      .split(',')
      .map((r) => r.trim())
      .filter((r) => r.length > 0 && r.length <= 120)
      .slice(0, 10);

    if (!name || !VALID_ALERT_TYPES.has(type) || !VALID_SEVERITIES.has(severity)) {
      res.status(400).json({ error: 'Invalid alert rule fields.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      current.alertRules = [
        {
          id: `rule-${crypto.randomBytes(4).toString('hex')}`,
          name,
          type,
          severity,
          thresholdLabel,
          thresholdValue: isFiniteInRange(Number(req.body?.thresholdValue), 0, 10000)
            ? Number(req.body.thresholdValue)
            : null,
          channels: channels.length > 0 ? channels : ['email'],
          recipients: recipients.length > 0 ? recipients : ['fleet-ops@global-fleet.io'],
          messageTemplate,
          enabled: true,
        },
        ...current.alertRules,
      ];
      appendAudit(current, actorLabel(req), 'ALERT_RULE_CREATED', name, `Channels: ${channels.join(', ') || 'email'}`);
      return current;
    });

    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.patch(
  '/alert-rules/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const ruleId = cleanText(req.params.id, 64);
    const enabled = Boolean(req.body?.enabled);

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const rule = current.alertRules.find((r) => r.id === ruleId);
      if (!rule) return null;
      rule.enabled = enabled;
      appendAudit(current, actorLabel(req), 'ALERT_RULE_UPDATED', rule.name, enabled ? 'Enabled' : 'Disabled');
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Geofence zones
fleetRouter.post(
  '/zones',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const name = cleanText(req.body?.name, 100);
    const kind = req.body?.kind as FleetZoneKind;
    const category = req.body?.category as FleetZoneCategory;
    const speedLimitKmh = Number(req.body?.speedLimitKmh);
    const centerLat = Number(req.body?.centerLat);
    const centerLng = Number(req.body?.centerLng);
    const radiusKm = Number(req.body?.radiusKm ?? 35);

    if (
      !name ||
      !VALID_ZONE_KINDS.has(kind) ||
      !VALID_ZONE_CATEGORIES.has(category) ||
      !isFiniteInRange(speedLimitKmh, 10, 140) ||
      !isFiniteInRange(centerLat, -85, 85) ||
      !isFiniteInRange(centerLng, -180, 180) ||
      !isFiniteInRange(radiusKm, 1, 500)
    ) {
      res.status(400).json({ error: 'Invalid geofence parameters.' });
      return;
    }

    const delta = radiusKm / 111;
    const polygonPoints =
      kind === 'polygon'
        ? [
            { lat: Number((centerLat + delta).toFixed(4)), lng: Number((centerLng - delta * 1.2).toFixed(4)) },
            { lat: Number((centerLat + delta * 0.9).toFixed(4)), lng: Number((centerLng + delta * 1.2).toFixed(4)) },
            { lat: Number((centerLat - delta).toFixed(4)), lng: Number((centerLng + delta).toFixed(4)) },
            { lat: Number((centerLat - delta * 0.9).toFixed(4)), lng: Number((centerLng - delta).toFixed(4)) },
          ]
        : undefined;

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      current.zones = [
        {
          id: `zone-${crypto.randomBytes(4).toString('hex')}`,
          name,
          kind,
          category,
          speedLimitKmh: Math.round(speedLimitKmh),
          centerLat: Number(centerLat.toFixed(4)),
          centerLng: Number(centerLng.toFixed(4)),
          radiusKm: Math.round(radiusKm),
          polygonPoints,
          active: true,
          createdAt: new Date().toISOString(),
        },
        ...current.zones,
      ];
      appendAudit(current, actorLabel(req), 'ZONE_CREATED', name, `${kind} · limit ${Math.round(speedLimitKmh)} km/h`);
      return current;
    });

    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.delete(
  '/zones/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const zoneId = cleanText(req.params.id, 64);

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const target = current.zones.find((z) => z.id === zoneId);
      if (!target) return null;
      current.zones = current.zones.filter((z) => z.id !== zoneId);
      appendAudit(current, actorLabel(req), 'ZONE_DELETED', target.name, 'Zone removed from geofencing.');
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Zone not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// iButton assignment & revocation
fleetRouter.post(
  '/ibuttons/assign',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const serial = cleanText(req.body?.serial, 32).toUpperCase();
    const driverId = cleanText(req.body?.driverId, 64);
    if (!serial || !driverId) {
      res.status(400).json({ error: 'iButton serial and driver ID required.' });
      return;
    }

    const result = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const driver = current.drivers.find((d) => d.id === driverId);
      if (!driver) return { status: 404 as const, error: 'Driver not found.' };
      let key = current.iButtons.find((k) => k.serial === serial);
      if (!key) {
        key = {
          serial,
          driverId: null,
          status: 'available',
          assignedAt: null,
          revokedAt: null,
        };
        current.iButtons.unshift(key);
      }
      if (key.status === 'revoked') {
        return { status: 400 as const, error: 'This iButton key is revoked and cannot be reassigned.' };
      }
      // Detach previous key if any
      for (const k of current.iButtons) {
        if (k.driverId === driver.id && k.serial !== serial) {
          k.driverId = null;
          k.status = 'available';
          k.assignedAt = null;
        }
      }
      key.driverId = driver.id;
      key.status = 'assigned';
      key.assignedAt = new Date().toISOString();
      driver.iButtonSerial = serial;
      for (const v of current.vehicles) {
        if (v.driverId === driver.id) v.iButtonSerial = serial;
      }
      appendAudit(current, actorLabel(req), 'IBUTTON_ASSIGNED', serial, `Assigned to ${driver.fullName}.`);
      return { status: 200 as const, fleet: current };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(result.fleet) });
  })
);

fleetRouter.post(
  '/ibuttons/revoke',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const serial = cleanText(req.body?.serial, 32).toUpperCase();
    const note = cleanText(req.body?.note, 180) || 'Security revocation';

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const key = current.iButtons.find((k) => k.serial === serial);
      if (!key) return null;
      const prevDriver = key.driverId ? current.drivers.find((d) => d.id === key.driverId) : null;
      key.status = 'revoked';
      key.driverId = null;
      key.revokedAt = new Date().toISOString();
      key.note = note;
      if (prevDriver && prevDriver.iButtonSerial === serial) {
        prevDriver.iButtonSerial = null;
      }
      for (const v of current.vehicles) {
        if (v.iButtonSerial === serial) v.iButtonSerial = null;
      }
      appendAudit(current, actorLabel(req), 'IBUTTON_REVOKED', serial, note);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'iButton key not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Reservations & Mission orders
fleetRouter.post(
  '/reservations',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.body?.vehicleId, 64);
    const requesterName = cleanText(req.body?.requesterName, 80) || actorLabel(req);
    const purpose = cleanText(req.body?.purpose, 200);
    const startDate = cleanText(req.body?.startDate, 20);
    const endDate = cleanText(req.body?.endDate, 20);

    if (!vehicleId || !purpose || !startDate || !endDate) {
      res.status(400).json({ error: 'Vehicle, purpose, and dates required.' });
      return;
    }

    const result = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const vehicle = current.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) return null;
      current.reservations.unshift({
        id: `res-${crypto.randomBytes(4).toString('hex')}`,
        vehicleId: vehicle.id,
        vehiclePlate: vehicle.plate,
        entityId: vehicle.entityId,
        requesterName,
        purpose,
        startDate,
        endDate,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      appendAudit(current, actorLabel(req), 'RESERVATION_CREATED', vehicle.plate, purpose);
      return current;
    });

    if (!result) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }
    res.status(201).json({ fleet: sanitizeFleetForClient(result) });
  })
);

fleetRouter.patch(
  '/reservations/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const id = cleanText(req.params.id, 64);
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'rejected') {
      res.status(400).json({ error: 'Invalid decision.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const rsv = current.reservations.find((r) => r.id === id);
      if (!rsv) return null;
      rsv.status = status;
      rsv.approverNote = cleanText(req.body?.note, 160) || (status === 'approved' ? 'Approved' : 'Rejected');
      appendAudit(current, actorLabel(req), `RESERVATION_${status.toUpperCase()}`, rsv.vehiclePlate, rsv.approverNote);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.post(
  '/missions',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehicleId = cleanText(req.body?.vehicleId, 64);
    const driverName = cleanText(req.body?.driverName, 80);
    const destination = cleanText(req.body?.destination, 140);
    const departureDate = cleanText(req.body?.departureDate, 20);
    const returnDate = cleanText(req.body?.returnDate, 20);
    const objective = cleanText(req.body?.objective, 220);

    if (!vehicleId || !driverName || !destination || !departureDate || !returnDate || !objective) {
      res.status(400).json({ error: 'All mission order fields are required.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const vehicle = current.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) return null;
      const refNum = 414 + current.missions.length;
      current.missions.unshift({
        id: `mis-${crypto.randomBytes(4).toString('hex')}`,
        reference: `MO-2026-${String(refNum).padStart(4, '0')}`,
        vehicleId: vehicle.id,
        vehiclePlate: vehicle.plate,
        entityId: vehicle.entityId,
        driverName,
        destination,
        departureDate,
        returnDate,
        objective,
        status: 'planned',
        createdAt: new Date().toISOString(),
      });
      appendAudit(current, actorLabel(req), 'MISSION_ORDER_CREATED', vehicle.plate, `${driverName} → ${destination}`);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }
    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// SLA support tickets & installation sheets
fleetRouter.post(
  '/tickets',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehiclePlate = cleanText(req.body?.vehiclePlate, 24);
    const category = req.body?.category as FleetSupportTicket['category'];
    const summary = cleanText(req.body?.summary, 280);

    if (!vehiclePlate || !VALID_TICKET_CATEGORIES.has(category) || !summary) {
      res.status(400).json({ error: 'Plate, category, and summary required.' });
      return;
    }

    const meta = FLEET_TICKET_CATEGORY_META[category];
    const now = Date.now();
    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const vehicle = current.vehicles.find((v) => v.plate === vehiclePlate);
      const refNum = 110 + current.tickets.length;
      current.tickets.unshift({
        id: `tkt-${crypto.randomBytes(4).toString('hex')}`,
        reference: `SLA-2026-${refNum}`,
        vehiclePlate,
        entityId: vehicle?.entityId ?? current.entities[0].id,
        category,
        slaBusinessDays: meta.slaDays,
        dailyPenaltyEur: meta.penaltyEur,
        status: 'open',
        summary,
        createdAt: new Date(now).toISOString(),
        dueAt: new Date(now + meta.slaDays * 24 * 60 * 60 * 1000).toISOString(),
        elapsedBusinessDays: 0,
      });
      appendAudit(current, actorLabel(req), 'SLA_TICKET_CREATED', vehiclePlate, `${meta.label} (${meta.slaDays}d)`);
      return current;
    });

    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.patch(
  '/tickets/:id',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const id = cleanText(req.params.id, 64);
    const status = req.body?.status;
    if (status !== 'open' && status !== 'in_progress' && status !== 'resolved') {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const ticket = current.tickets.find((t) => t.id === id);
      if (!ticket) return null;
      ticket.status = status;
      ticket.resolvedAt = status === 'resolved' ? new Date().toISOString() : null;
      appendAudit(current, actorLabel(req), `TICKET_${status.toUpperCase()}`, ticket.reference, ticket.vehiclePlate);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.post(
  '/installations',
  csrfProtection,
  fleetMutationRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const vehiclePlate = cleanText(req.body?.vehiclePlate, 24);
    const trackerSerial = cleanText(req.body?.trackerSerial, 40);
    const simIccid = cleanText(req.body?.simIccid, 32);
    const technicianName = cleanText(req.body?.technicianName, 80) || actorLabel(req);
    const notes = cleanText(req.body?.notes, 280);
    const iButtonReaderInstalled = Boolean(req.body?.iButtonReaderInstalled);

    if (!vehiclePlate || !trackerSerial || !simIccid) {
      res.status(400).json({ error: 'Plate, tracker serial number, and SIM ICCID required.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const vehicle = current.vehicles.find((v) => v.plate === vehiclePlate);
      current.installations.unshift({
        id: `inst-${crypto.randomBytes(4).toString('hex')}`,
        vehiclePlate,
        entityId: vehicle?.entityId ?? current.entities[0].id,
        trackerSerial,
        simIccid,
        iButtonReaderInstalled,
        installedAt: new Date().toISOString(),
        technicianName,
        supervisorSigned: false,
        technicianSigned: true,
        notes,
      });
      appendAudit(current, actorLabel(req), 'INSTALLATION_SHEET', vehiclePlate, `Tracker ${trackerSerial} installed.`);
      return current;
    });

    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// Unlimited RBAC Fleet Accounts (Admin only)
fleetRouter.post(
  '/accounts',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const name = cleanText(req.body?.name, 80);
    const email = cleanText(req.body?.email, 120).toLowerCase();
    const role = req.body?.role as FleetRole;
    const entityId = cleanText(req.body?.entityId, 64) || null;
    const temporaryUntil = cleanText(req.body?.temporaryUntil, 20) || null;
    const hierarchyPath = cleanText(req.body?.hierarchyPath, 160);

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'Name, valid email, and authorized role required.' });
      return;
    }

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const entity = entityId ? current.entities.find((e) => e.id === entityId) : null;
      const computedHierarchy =
        hierarchyPath ||
        (entity
          ? `${entity.direction} > ${entity.department} > ${entity.division} > ${entity.service}`
          : 'Executive Directorate > Global Scope');
      current.accounts.unshift({
        id: `acc-${crypto.randomBytes(4).toString('hex')}`,
        name,
        email,
        role,
        entityId: entity?.id ?? null,
        hierarchyPath: computedHierarchy,
        status: 'active',
        temporaryUntil,
        lastActiveAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      });
      appendAudit(current, actorLabel(req), 'ACCOUNT_CREATED', email, `Role ${role}${temporaryUntil ? ` (expires ${temporaryUntil})` : ''}`);
      return current;
    });

    res.status(201).json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.patch(
  '/accounts/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const id = cleanText(req.params.id, 64);
    const status = req.body?.status;
    const role = req.body?.role;

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const acc = current.accounts.find((a) => a.id === id);
      if (!acc) return null;
      if (status === 'active' || status === 'suspended') acc.status = status;
      if (typeof role === 'string' && VALID_ROLES.has(role as FleetRole)) acc.role = role as FleetRole;
      if (req.body?.temporaryUntil !== undefined) {
        acc.temporaryUntil = cleanText(req.body.temporaryUntil, 20) || null;
      }
      appendAudit(current, actorLabel(req), 'ACCOUNT_UPDATED', acc.email, `Status: ${acc.status}, role: ${acc.role}`);
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

fleetRouter.delete(
  '/accounts/:id',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const id = cleanText(req.params.id, 64);

    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const acc = current.accounts.find((a) => a.id === id);
      if (!acc) return null;
      current.accounts = current.accounts.filter((a) => a.id !== id);
      appendAudit(current, actorLabel(req), 'ACCOUNT_DELETED', acc.email, 'Account removed.');
      return current;
    });

    if (!fleet) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ fleet: sanitizeFleetForClient(fleet) });
  })
);

// ---------------------------------------------------------------------------
// 3. Persistent 2-Minute Fleet Database Snapshots Table
// ---------------------------------------------------------------------------
const VALID_DB_TRIGGERS = new Set<FleetSnapshotTrigger>(['auto_2min', 'manual', 'initial']);
const VALID_DB_STATUSES = new Set<FleetVehicle['status']>(['moving', 'idle', 'stopped', 'offline']);
const VALID_DB_SOURCES = new Set<FleetTrackingSource>([
  'simulated',
  'gps_hardware',
  'mobile_gps',
  'api_webhook',
  'gps_import',
]);

function parseDbFilters(query: Record<string, unknown>): FleetDatabaseQueryFilters {
  const q = cleanText(query.q, 80);
  const snapshotId = cleanText(query.snapshotId, 80);
  const vehicleId = cleanText(query.vehicleId, 80);
  const entityId = cleanText(query.entityId, 80);
  const rawStatus = typeof query.status === 'string' ? query.status : '';
  const rawTrigger = typeof query.trigger === 'string' ? query.trigger : '';
  const rawSource = typeof query.source === 'string' ? query.source : '';

  return {
    q: q || undefined,
    snapshotId: snapshotId || undefined,
    vehicleId: vehicleId || undefined,
    entityId: entityId || undefined,
    status: VALID_DB_STATUSES.has(rawStatus as FleetVehicle['status'])
      ? (rawStatus as FleetVehicle['status'])
      : 'all',
    trigger: VALID_DB_TRIGGERS.has(rawTrigger as FleetSnapshotTrigger)
      ? (rawTrigger as FleetSnapshotTrigger)
      : 'all',
    source: VALID_DB_SOURCES.has(rawSource as FleetTrackingSource)
      ? (rawSource as FleetTrackingSource)
      : 'all',
  };
}

fleetRouter.get(
  '/database',
  fleetLiveRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      return ensureFleet(ws, tenantId);
    });
    await ensureInitialFleetSnapshot(tenantId, fleet);

    const limitRaw = parseOptionalNumber(req.query.limit);
    const limit = limitRaw !== null ? Math.max(10, Math.min(2000, Math.floor(limitRaw))) : 250;
    const filters = parseDbFilters(req.query as Record<string, unknown>);
    const data = await queryFleetDatabase(tenantId, filters, limit);
    res.json(data);
  })
);

fleetRouter.post(
  '/database/capture',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin', 'Operator', 'Member'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const fleet = await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      const next = tickFleetVehicles(current);
      ws.fleetState = next;
      appendAudit(
        next,
        actorLabel(req),
        'DB_SNAPSHOT_CAPTURED',
        'Fleet Database',
        `Manual snapshot captured for ${next.vehicles.length} vehicle(s).`
      );
      return next;
    });

    const snapshot = await recordTenantFleetSnapshot(tenantId, fleet, 'manual');
    const data = await queryFleetDatabase(tenantId, {}, 250);
    res.status(201).json({
      ok: true,
      snapshotId: snapshot.id,
      recordedAt: snapshot.recordedAt,
      database: data,
    });
  })
);

fleetRouter.patch(
  '/database/settings',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    if (typeof req.body?.autoCaptureEnabled !== 'boolean') {
      res.status(400).json({ error: 'Boolean autoCaptureEnabled field required.' });
      return;
    }
    const autoCaptureEnabled = req.body.autoCaptureEnabled;
    await updateFleetDatabaseSettings(tenantId, autoCaptureEnabled);
    await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      appendAudit(
        current,
        actorLabel(req),
        autoCaptureEnabled ? 'DB_AUTO_CAPTURE_ON' : 'DB_AUTO_CAPTURE_OFF',
        'Fleet Database',
        autoCaptureEnabled
          ? 'Automatic 2-minute fleet recording enabled.'
          : 'Automatic 2-minute fleet recording paused.'
      );
    });
    const data = await queryFleetDatabase(tenantId, {}, 250);
    res.json({ ok: true, database: data });
  })
);

fleetRouter.delete(
  '/database',
  csrfProtection,
  fleetMutationRateLimit,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    await clearTenantFleetDatabase(tenantId);
    await withStoreTransaction((state) => {
      const ws = getOrInitTenantWorkspace(state, tenantId);
      const current = ensureFleet(ws, tenantId);
      appendAudit(
        current,
        actorLabel(req),
        'DB_SNAPSHOTS_CLEARED',
        'Fleet Database',
        'All recorded fleet database snapshots were cleared.'
      );
    });
    const data = await queryFleetDatabase(tenantId, {}, 250);
    res.json({ ok: true, database: data });
  })
);

fleetRouter.get(
  '/database/export',
  fleetLiveRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const filters = parseDbFilters(req.query as Record<string, unknown>);
    const records = await getAllFilteredFleetDatabaseRecords(tenantId, filters);
    const csvBody = buildDatabaseCsv(records);
    const filename = `geofleet-database-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${csvBody}`);
  })
);

