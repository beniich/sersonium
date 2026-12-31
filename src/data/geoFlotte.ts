export type FleetRole =
  | 'admin'
  | 'global'
  | 'entity_head'
  | 'restricted'
  | 'technician';

export const FLEET_ROLE_META: Record<
  FleetRole,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  admin: {
    label: 'Administrator (DMC/MG)',
    shortLabel: 'Admin DMC/MG',
    description: 'Full access, account management, remote immobilization approval, and global rules.',
    badgeClass: 'bg-[#EA580C]/15 text-[#EA580C] border-[#EA580C]/30',
  },
  global: {
    label: 'Global Profile',
    shortLabel: 'Global',
    description: 'Supervision and consolidated reporting across all entities, without account administration.',
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
  },
  entity_head: {
    label: 'Entity Head',
    shortLabel: 'Entity Head',
    description: 'Scope strictly limited to vehicles, drivers, and alerts within their entity.',
    badgeClass: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  },
  restricted: {
    label: 'Restricted User',
    shortLabel: 'Restricted',
    description: 'Read-only access limited to authorized vehicles within their scope, without critical commands.',
    badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  },
  technician: {
    label: 'Provider Technician',
    shortLabel: 'Technician',
    description: 'Tracker installation sheets, network diagnostics, and SLA ticket handling.',
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
};

export const FLEET_ROLE_LIST: FleetRole[] = [
  'admin',
  'global',
  'entity_head',
  'restricted',
  'technician',
];

export type FleetVehicleType =
  | 'fourgonnette'
  | 'fourgon'
  | 'berline'
  | '4x4'
  | 'pick-up'
  | 'camion'
  | 'moto'
  | 'kids'
  | 'pet'
  | 'asset';

export type FleetVehicleStatus = 'moving' | 'idle' | 'stopped' | 'offline';

export type FleetLockStatus = 'unlocked' | 'locked';

export type FleetZoneKind = 'circle' | 'polygon';

export type FleetZoneCategory = 'city' | 'worksite' | 'industrial' | 'depot';

export type FleetAlertType =
  | 'overspeed'
  | 'off_hours'
  | 'geofence_enter'
  | 'geofence_exit'
  | 'unauthorized_move'
  | 'extended_idle'
  | 'power_cut'
  | 'keyless_start';

export type FleetAlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export type FleetAlertChannel = 'email' | 'sms' | 'whatsapp';

export interface FleetEntity {
  id: string;
  code: string;
  name: string;
  direction: string;
  department: string;
  division: string;
  service: string;
  hubCity: string;
  lat: number;
  lng: number;
}

export type FleetTrackingSource =
  | 'simulated'
  | 'gps_hardware'
  | 'mobile_gps'
  | 'api_webhook'
  | 'gps_import';

export type FleetDeviceProtocol =
  | 'osmand'
  | 'teltonika'
  | 'queclink'
  | 'concox'
  | 'mobile_app'
  | 'nmea_import';

export type FleetSimStatus = 'active' | 'roaming' | 'suspended' | 'offline';

export type FleetImportFormat = 'csv' | 'gpx' | 'kml' | 'nmea' | 'json' | 'sms';

export interface FleetTelemetryPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  accuracyM?: number | null;
  batteryPct?: number | null;
  fuelPct?: number | null;
  gsmSignalPct?: number | null;
  satellites?: number | null;
  gpsSats?: number | null;
  glonassSats?: number | null;
  galileoSats?: number | null;
  beidouSats?: number | null;
  constellationMode?: string | null;
  networkType?: string | null;
  ignitionOn: boolean;
  iButtonSerial?: string | null;
  note?: string | null;
  source: FleetTrackingSource;
  timestamp: string;
}

export interface FleetDeviceApiKeySummary {
  id: string;
  label: string;
  keyPrefix: string;
  allowedVehicleIds: string[];
  status: 'active' | 'revoked';
  lastUsedAt: string | null;
  requestCount: number;
  createdBy: string;
  createdAt: string;
  revokedAt?: string | null;
}

export interface FleetDeviceApiKeyRecord extends FleetDeviceApiKeySummary {
  keyHash: string;
}

export interface FleetVehicle {
  id: string;
  plate: string;
  brand: string;
  model: string;
  type: FleetVehicleType;
  entityId: string;
  trackerSerial: string;
  deviceImei?: string | null;
  deviceProtocol?: FleetDeviceProtocol;
  simIccid?: string | null;
  simPhoneNumber?: string | null;
  simCarrier?: string | null;
  simApn?: string | null;
  simStatus?: FleetSimStatus;
  networkType?: string | null;
  gsmSignalPct?: number | null;
  satellites?: number | null;
  gpsSats?: number | null;
  glonassSats?: number | null;
  galileoSats?: number | null;
  beidouSats?: number | null;
  constellationMode?: string | null;
  lastTelemetryNote?: string | null;
  hasCanbus: boolean;
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  status: FleetVehicleStatus;
  ignitionOn: boolean;
  fuelPct: number;
  consumptionL100: number;
  odometerKm: number;
  batteryPct: number;
  driverId: string | null;
  iButtonSerial: string | null;
  lockStatus: FleetLockStatus;
  lastLockReason?: string | null;
  lastLockAt?: string | null;
  insuranceDueDate: string;
  inspectionDueDate: string;
  nextOilChangeKm: number;
  circulationPermitDueDate: string;
  lastPingAt: string;
  routeOriginLat: number;
  routeOriginLng: number;
  routeTargetLat: number;
  routeTargetLng: number;
  routePhase: number;
  trackingSource?: FleetTrackingSource;
  lastAccuracyM?: number | null;
  lastRealTelemetryAt?: string | null;
  activeZoneIds?: string[];
  recordedTrack?: FleetTelemetryPoint[];
}

export interface FleetDriver {
  id: string;
  fullName: string;
  badgeCode: string;
  entityId: string;
  phone: string;
  iButtonSerial: string | null;
  authorizedVehicleIds: string[];
  ecoScore: number;
  totalInfractions: number;
  totalDistanceKm: number;
  status: 'active' | 'inactive';
}

export interface FleetIButtonKey {
  serial: string;
  driverId: string | null;
  status: 'assigned' | 'available' | 'revoked';
  assignedAt: string | null;
  revokedAt: string | null;
  note?: string;
}

export interface FleetZone {
  id: string;
  name: string;
  kind: FleetZoneKind;
  category: FleetZoneCategory;
  speedLimitKmh: number;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  polygonPoints?: Array<{ lat: number; lng: number }>;
  active: boolean;
  createdAt: string;
}

export interface FleetAlertRule {
  id: string;
  name: string;
  type: FleetAlertType;
  severity: FleetAlertSeverity;
  thresholdLabel: string;
  thresholdValue: number | null;
  channels: FleetAlertChannel[];
  recipients: string[];
  messageTemplate: string;
  enabled: boolean;
}

export interface FleetAlert {
  id: string;
  ruleId: string;
  type: FleetAlertType;
  severity: FleetAlertSeverity;
  vehicleId: string;
  vehiclePlate: string;
  entityId: string;
  driverName: string | null;
  message: string;
  channelsSent: FleetAlertChannel[];
  status: 'open' | 'acknowledged' | 'resolved';
  speedKmh?: number;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface FleetReservation {
  id: string;
  vehicleId: string;
  vehiclePlate: string;
  entityId: string;
  requesterName: string;
  purpose: string;
  startDate: string;
  endDate: string;
  status: 'pending' | 'approved' | 'rejected';
  approverNote?: string;
  createdAt: string;
}

export interface FleetMissionOrder {
  id: string;
  reference: string;
  vehicleId: string;
  vehiclePlate: string;
  entityId: string;
  driverName: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  objective: string;
  status: 'planned' | 'active' | 'completed';
  createdAt: string;
}

export interface FleetInstallationSheet {
  id: string;
  vehiclePlate: string;
  entityId: string;
  trackerSerial: string;
  simIccid: string;
  iButtonReaderInstalled: boolean;
  installedAt: string;
  technicianName: string;
  supervisorSigned: boolean;
  technicianSigned: boolean;
  notes: string;
}

export interface FleetSupportTicket {
  id: string;
  reference: string;
  vehiclePlate: string;
  entityId: string;
  category:
    | 'signal'
    | 'reporting'
    | 'schedule'
    | 'incomplete_reports'
    | 'latency'
    | 'connectivity'
    | 'intervention';
  slaBusinessDays: 1 | 2;
  dailyPenaltyEur: 6 | 10;
  status: 'open' | 'in_progress' | 'resolved';
  summary: string;
  createdAt: string;
  dueAt: string;
  resolvedAt?: string | null;
  elapsedBusinessDays: number;
}

export interface FleetAccount {
  id: string;
  name: string;
  email: string;
  role: FleetRole;
  entityId: string | null;
  hierarchyPath: string;
  status: 'active' | 'suspended';
  temporaryUntil: string | null;
  lastActiveAt: string;
  createdAt: string;
}

export interface FleetAuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  details: string;
  timestamp: string;
}

export interface FleetScheduledReport {
  id: string;
  name: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  format: 'PDF' | 'Excel (CSV)';
  scope: string;
  recipients: string;
  lastSentAt: string;
  active: boolean;
}

export interface FleetTenantState {
  version: number;
  entities: FleetEntity[];
  vehicles: FleetVehicle[];
  drivers: FleetDriver[];
  iButtons: FleetIButtonKey[];
  zones: FleetZone[];
  alertRules: FleetAlertRule[];
  alerts: FleetAlert[];
  reservations: FleetReservation[];
  missions: FleetMissionOrder[];
  installations: FleetInstallationSheet[];
  tickets: FleetSupportTicket[];
  accounts: FleetAccount[];
  scheduledReports: FleetScheduledReport[];
  auditLogs: FleetAuditEntry[];
  lastTickAt: string;
  contractAvailabilityTargetPct: number;
  contractVehicleCapacity: number;
  iButtonCatalogCapacity: number;
  simulationEnabled?: boolean;
  deviceApiKeys?: FleetDeviceApiKeyRecord[];
}

export interface FleetTripPoint {
  index: number;
  timestamp: string;
  lat: number;
  lng: number;
  speedKmh: number;
  engineOn: boolean;
  label: string;
}

export interface FleetTripSegment {
  id: string;
  type: 'trip' | 'stop';
  startTime: string;
  endTime: string;
  durationMin: number;
  distanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  startLabel: string;
  endLabel: string;
}

export interface FleetVehicleHistoryPayload {
  vehicleId: string;
  vehiclePlate: string;
  period: '24h' | '7d' | '30d';
  driverName: string | null;
  telemetrySource?: 'recorded' | 'baseline';
  summary: {
    totalDistanceKm: number;
    drivingDurationMin: number;
    idleDurationMin: number;
    engineHours: number;
    maxSpeedKmh: number;
    avgSpeedKmh: number;
    estimatedFuelL: number;
    stopCount: number;
  };
  segments: FleetTripSegment[];
  points: FleetTripPoint[];
}

export const FLEET_VEHICLE_TYPE_LABELS: Record<FleetVehicleType, string> = {
  fourgonnette: 'Light Van',
  fourgon: 'Cargo Van',
  berline: 'Sedan',
  '4x4': '4x4 SUV',
  'pick-up': 'Pickup',
  camion: 'Truck',
  moto: 'Motorcycle',
  kids: 'Kids Tracker',
  pet: 'Pet Collar',
  asset: 'Valuable Asset',
};

export const FLEET_TICKET_CATEGORY_META: Record<
  FleetSupportTicket['category'],
  { label: string; slaDays: 1 | 2; penaltyEur: 6 | 10 }
> = {
  signal: { label: 'GPS signal loss', slaDays: 1, penaltyEur: 10 },
  reporting: { label: 'Reporting anomaly', slaDays: 1, penaltyEur: 6 },
  schedule: { label: 'Schedule / timing gap', slaDays: 1, penaltyEur: 6 },
  incomplete_reports: { label: 'Incomplete reports', slaDays: 1, penaltyEur: 6 },
  latency: { label: 'Telemetry latency', slaDays: 2, penaltyEur: 6 },
  connectivity: { label: 'SIM / 4G connectivity', slaDays: 2, penaltyEur: 10 },
  intervention: { label: 'On-site intervention request', slaDays: 2, penaltyEur: 10 },
};

export const FLEET_ALERT_TYPE_LABELS: Record<FleetAlertType, string> = {
  overspeed: 'Overspeed',
  off_hours: 'Off-hours movement',
  geofence_enter: 'Geofence entry',
  geofence_exit: 'Geofence exit',
  unauthorized_move: 'Unauthorized movement',
  extended_idle: 'Extended idle',
  power_cut: 'Power cut',
  keyless_start: 'Keyless start (no iButton)',
};

export const FLEET_ZONE_CATEGORY_LABELS: Record<FleetZoneCategory, string> = {
  city: 'Urban area',
  worksite: 'Worksite',
  industrial: 'Industrial site',
  depot: 'Depot / Port',
};

const SEED_ENTITIES: FleetEntity[] = [
  {
    id: 'ent-dmc-mg',
    code: 'DMC/MG',
    name: 'Headquarters & Project Oversight',
    direction: 'Executive Directorate',
    department: 'General Resources',
    division: 'Central Fleet',
    service: 'DMC/MG Supervision',
    hubCity: 'Paris',
    lat: 48.8566,
    lng: 2.3522,
  },
  {
    id: 'ent-eu-west',
    code: 'OPS-WEST',
    name: 'Western Europe Operations',
    direction: 'Operations Directorate',
    department: 'West Operations',
    division: 'Mobile Maintenance',
    service: 'Lyon–Paris Field Team',
    hubCity: 'Lyon',
    lat: 45.764,
    lng: 4.8357,
  },
  {
    id: 'ent-benelux',
    code: 'OPS-BNL',
    name: 'Benelux Hub & Port Logistics',
    direction: 'Operations Directorate',
    department: 'North Logistics',
    division: 'Port Transit',
    service: 'Brussels–Rotterdam Shuttles',
    hubCity: 'Brussels',
    lat: 50.8503,
    lng: 4.3517,
  },
  {
    id: 'ent-dach',
    code: 'OPS-DACH',
    name: 'DACH Grid & Energy',
    direction: 'Technical Directorate',
    department: 'Grids & Substations',
    division: 'High-Voltage Inspection',
    service: 'Frankfurt–Zurich Units',
    hubCity: 'Frankfurt',
    lat: 50.1109,
    lng: 8.6821,
  },
  {
    id: 'ent-south',
    code: 'OPS-SOUTH',
    name: 'Southern Mediterranean Hub',
    direction: 'Operations Directorate',
    department: 'South Infrastructure',
    division: 'Regional Teams',
    service: 'Milan–Madrid Coverage',
    hubCity: 'Milan',
    lat: 45.4642,
    lng: 9.19,
  },
  {
    id: 'ent-iberia',
    code: 'OPS-IBERIA',
    name: 'Iberian Division',
    direction: 'Operations Directorate',
    department: 'Iberia Deployment',
    division: 'Field Support',
    service: 'Madrid–Barcelona Base',
    hubCity: 'Madrid',
    lat: 40.4168,
    lng: -3.7038,
  },
  {
    id: 'ent-atlantic',
    code: 'LOG-ATL',
    name: 'Atlantic Transport & Support',
    direction: 'Logistics Directorate',
    department: 'Convoys & Equipment',
    division: 'Heavy Vehicles',
    service: 'Toulouse–Lisbon Corridor',
    hubCity: 'Toulouse',
    lat: 43.6047,
    lng: 1.4442,
  },
  {
    id: 'ent-alpine',
    code: 'SVC-ALP',
    name: 'Alpine Technical Services',
    direction: 'Technical Directorate',
    department: 'Dams & Remote Sites',
    division: 'All-Terrain Fleet',
    service: 'Zurich–Geneva Base',
    hubCity: 'Zurich',
    lat: 47.3769,
    lng: 8.5417,
  },
];

const VEHICLE_MODELS: Array<{ type: FleetVehicleType; brand: string; model: string; fuel: number }> = [
  { type: 'fourgonnette', brand: 'Renault', model: 'Kangoo E-Tech / Van', fuel: 6.1 },
  { type: 'fourgon', brand: 'Mercedes', model: 'Sprinter 316 CDI', fuel: 9.4 },
  { type: 'berline', brand: 'Peugeot', model: '508 Hybrid', fuel: 5.2 },
  { type: '4x4', brand: 'Toyota', model: 'Land Cruiser Utility', fuel: 11.2 },
  { type: 'pick-up', brand: 'Ford', model: 'Ranger Double Cab', fuel: 9.8 },
  { type: 'camion', brand: 'Volvo', model: 'FL 280 Atelier', fuel: 19.6 },
];

const DRIVER_NAMES = [
  'Claire Laurent', 'Marc Lefevre', 'Thomas Bernard', 'Nadia Moreau', 'Julien Petit',
  'Sophie Girard', 'David Roux', 'Elena Rossi', 'Lukas Weber', 'Carlos Mendez',
  'Hannah Meyer', 'Olivier Simon', 'Marta Silva', 'Antoine Michel', 'Laura Conti',
  'Martin Keller', 'Sarah Leroy', 'Diego Fernandez', 'Pauline Garnier', 'Kevin Mercier',
  'Nina Novak', 'Hugo Dupont', 'Camille Bonnet', 'Stefan Braun', 'Ines Costa',
  'Roman Fischer', 'Lucie Chevalier', 'Javier Ruiz', 'Bastien Faure', 'Anna Lind',
  'Mathieu Andre', 'Emma Blanc', 'Victor Lopez', 'Jonas Richter', 'Chloe Perrin',
  'Matteo Ferrari', 'Julie Henry', 'Arthur Morin', 'Sofia Almeida', 'Maxime Fontaine',
  'Clara Dubois', 'Fabien Roussel', 'Beatriz Santos', 'Timothee Noel', 'Lea Gauthier',
  'Patrick Denis', 'Eva Wagner', 'Bruno Morel',
];

const CITY_WAYPOINTS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Paris', lat: 48.8566, lng: 2.3522 },
  { name: 'Lyon', lat: 45.764, lng: 4.8357 },
  { name: 'Marseille', lat: 43.2965, lng: 5.3698 },
  { name: 'Toulouse', lat: 43.6047, lng: 1.4442 },
  { name: 'Bordeaux', lat: 44.8378, lng: -0.5792 },
  { name: 'Brussels', lat: 50.8503, lng: 4.3517 },
  { name: 'Rotterdam', lat: 51.9244, lng: 4.4777 },
  { name: 'Frankfurt', lat: 50.1109, lng: 8.6821 },
  { name: 'Munich', lat: 48.1351, lng: 11.582 },
  { name: 'Zurich', lat: 47.3769, lng: 8.5417 },
  { name: 'Geneva', lat: 46.2044, lng: 6.1432 },
  { name: 'Milan', lat: 45.4642, lng: 9.19 },
  { name: 'Turin', lat: 45.0703, lng: 7.6869 },
  { name: 'Madrid', lat: 40.4168, lng: -3.7038 },
  { name: 'Barcelona', lat: 41.3874, lng: 2.1686 },
  { name: 'Lisbon', lat: 38.7223, lng: -9.1393 },
];

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function formatIButtonSerial(index: number): string {
  const hexA = ((index * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  const hexB = ((index * 1597334677) >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  return `01-${hexA}-${hexB}`;
}

function computeHeadingDeg(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const dLng = toLng - fromLng;
  const dLat = toLat - fromLat;
  const angle = (Math.atan2(dLng, dLat) * 180) / Math.PI;
  return (Math.round(angle) + 360) % 360;
}

export function buildSeedFleetState(tenantId: string): FleetTenantState {
  const nowIso = new Date().toISOString();
  const entities = SEED_ENTITIES.map((e) => ({ ...e }));

  const drivers: FleetDriver[] = DRIVER_NAMES.map((fullName, idx) => {
    const entity = entities[idx % entities.length];
    const serial = formatIButtonSerial(idx + 101);
    const infractions = idx % 7 === 0 ? 4 : idx % 5 === 0 ? 2 : idx % 3 === 0 ? 1 : 0;
    return {
      id: `drv-${tenantId}-${String(idx + 1).padStart(3, '0')}`,
      fullName,
      badgeCode: `GF-${String(1000 + idx)}`,
      entityId: entity.id,
      phone: `+33 6 ${String(12 + (idx % 79)).padStart(2, '0')} ${String(20 + (idx % 69)).padStart(2, '0')} ${String(10 + (idx % 89)).padStart(2, '0')} ${String(30 + (idx % 59)).padStart(2, '0')}`,
      iButtonSerial: serial,
      authorizedVehicleIds: [],
      ecoScore: Math.max(58, Math.min(98, 94 - infractions * 6 - (idx % 5))),
      totalInfractions: infractions,
      totalDistanceKm: 1200 + (idx * 347) % 8400,
      status: idx === 47 ? 'inactive' : 'active',
    };
  });

  const iButtons: FleetIButtonKey[] = [];
  for (let i = 0; i < 64; i += 1) {
    const linkedDriver = drivers[i];
    if (linkedDriver && linkedDriver.iButtonSerial) {
      iButtons.push({
        serial: linkedDriver.iButtonSerial,
        driverId: linkedDriver.id,
        status: linkedDriver.status === 'active' ? 'assigned' : 'revoked',
        assignedAt: '2026-09-14T08:30:00.000Z',
        revokedAt: linkedDriver.status === 'inactive' ? '2026-12-01T16:15:00.000Z' : null,
      });
    } else {
      iButtons.push({
        serial: formatIButtonSerial(i + 501),
        driverId: null,
        status: i % 11 === 0 ? 'revoked' : 'available',
        assignedAt: null,
        revokedAt: i % 11 === 0 ? '2026-11-18T10:00:00.000Z' : null,
        note: i % 11 === 0 ? 'Key reported lost — revoked' : 'Available stock (3,000+ batch)',
      });
    }
  }

  const platePrefixes = ['GF', 'EU', 'OP', 'TR', 'FL', 'EN'];
  const vehicles: FleetVehicle[] = Array.from({ length: 60 }, (_, idx) => {
    const entity = entities[idx % entities.length];
    const spec = VEHICLE_MODELS[idx % VEHICLE_MODELS.length];
    const driver = drivers[idx % drivers.length];
    const origin = CITY_WAYPOINTS[idx % CITY_WAYPOINTS.length];
    const target = CITY_WAYPOINTS[(idx * 3 + 5) % CITY_WAYPOINTS.length];
    const phase = deterministicRand(idx + 7);
    const lat = Number((origin.lat + (target.lat - origin.lat) * phase).toFixed(4));
    const lng = Number((origin.lng + (target.lng - origin.lng) * phase).toFixed(4));

    let status: FleetVehicleStatus = 'moving';
    if (idx % 12 === 11) status = 'offline';
    else if (idx % 5 === 4) status = 'stopped';
    else if (idx % 7 === 3) status = 'idle';

    const speedKmh =
      status === 'moving'
        ? Math.round(42 + deterministicRand(idx + 23) * 76)
        : 0;
    const odometerKm = 18400 + ((idx * 4391) % 142000);
    const prefix = platePrefixes[idx % platePrefixes.length];
    const plate = `${prefix}-${String(104 + idx * 7).padStart(3, '0')}-${String.fromCharCode(65 + (idx % 24))}${String.fromCharCode(66 + ((idx * 3) % 23))}`;

    const vehicleId = `veh-${String(idx + 1).padStart(3, '0')}`;
    if (driver) {
      driver.authorizedVehicleIds.push(vehicleId);
    }

    const keyless = idx === 14;
    const simCountryPrefixes = ['+33', '+32', '+49', '+39', '+34', '+41'];
    const simCarriers = ['Global IoT M2M', 'Orange Business IoT', 'Vodafone Telematics', 'Swisscom M2M'];
    const protocols: FleetDeviceProtocol[] = ['teltonika', 'osmand', 'queclink', 'concox'];
    const simPrefix = simCountryPrefixes[idx % simCountryPrefixes.length];
    return {
      id: vehicleId,
      plate,
      brand: spec.brand,
      model: spec.model,
      type: spec.type,
      entityId: entity.id,
      trackerSerial: `GT4G-${String(880100 + idx * 13)}`,
      deviceImei: `35982410${String(1000000 + idx * 7919).slice(0, 7)}`,
      deviceProtocol: protocols[idx % protocols.length],
      simIccid: `890141032111185${String(10000 + idx * 17).slice(0, 5)}`,
      simPhoneNumber: `${simPrefix} 7 ${String(40 + (idx % 50)).padStart(2, '0')} ${String(10 + ((idx * 3) % 85)).padStart(2, '0')} ${String(15 + ((idx * 7) % 80)).padStart(2, '0')} ${String(20 + ((idx * 5) % 75)).padStart(2, '0')}`,
      simCarrier: simCarriers[idx % simCarriers.length],
      simApn: 'm2m.telematics.net',
      simStatus: status === 'offline' ? 'offline' : idx % 9 === 0 ? 'roaming' : 'active',
      networkType: status === 'offline' ? null : idx % 5 === 0 ? 'LTE-M' : '4G LTE',
      gsmSignalPct: status === 'offline' ? 0 : Math.round(68 + deterministicRand(idx + 41) * 32),
      satellites: status === 'offline' ? 0 : Math.round(8 + deterministicRand(idx + 53) * 9),
      hasCanbus: idx % 3 !== 2,
      lat,
      lng,
      speedKmh,
      headingDeg: computeHeadingDeg(origin.lat, origin.lng, target.lat, target.lng),
      status,
      ignitionOn: status === 'moving' || status === 'idle',
      fuelPct: Math.round(22 + deterministicRand(idx + 91) * 75),
      consumptionL100: Number((spec.fuel * (0.9 + deterministicRand(idx + 33) * 0.28)).toFixed(1)),
      odometerKm,
      batteryPct: status === 'offline' ? 14 : Math.round(78 + deterministicRand(idx + 17) * 22),
      driverId: keyless ? null : driver?.id ?? null,
      iButtonSerial: keyless ? null : driver?.iButtonSerial ?? null,
      lockStatus: 'unlocked',
      lastLockReason: null,
      lastLockAt: null,
      insuranceDueDate: idx % 9 === 0 ? '2027-01-12' : '2027-08-20',
      inspectionDueDate: idx % 10 === 0 ? '2027-01-18' : '2027-10-05',
      nextOilChangeKm: odometerKm + (idx % 8 === 0 ? 450 : 6200),
      circulationPermitDueDate: '2027-11-30',
      lastPingAt:
        status === 'offline'
          ? new Date(Date.now() - 1000 * 60 * 95).toISOString()
          : nowIso,
      routeOriginLat: origin.lat,
      routeOriginLng: origin.lng,
      routeTargetLat: target.lat,
      routeTargetLng: target.lng,
      routePhase: Number(phase.toFixed(4)),
    };
  });

  const zones: FleetZone[] = [
    {
      id: 'zone-paris-hub',
      name: 'Paris Central Hub — Urban Zone',
      kind: 'circle',
      category: 'city',
      speedLimitKmh: 50,
      centerLat: 48.8566,
      centerLng: 2.3522,
      radiusKm: 45,
      active: true,
      createdAt: '2026-10-01T09:00:00.000Z',
    },
    {
      id: 'zone-rotterdam-port',
      name: 'Rotterdam Port Terminal',
      kind: 'polygon',
      category: 'depot',
      speedLimitKmh: 35,
      centerLat: 51.9244,
      centerLng: 4.4777,
      radiusKm: 32,
      polygonPoints: [
        { lat: 52.15, lng: 3.9 },
        { lat: 52.18, lng: 5.0 },
        { lat: 51.72, lng: 4.95 },
        { lat: 51.7, lng: 3.95 },
      ],
      active: true,
      createdAt: '2026-10-12T14:20:00.000Z',
    },
    {
      id: 'zone-lyon-worksite',
      name: 'Lyon-East Grid Worksite',
      kind: 'circle',
      category: 'worksite',
      speedLimitKmh: 40,
      centerLat: 45.764,
      centerLng: 4.8357,
      radiusKm: 55,
      active: true,
      createdAt: '2026-11-04T07:45:00.000Z',
    },
    {
      id: 'zone-milan-ind',
      name: 'Milan North Industrial Site',
      kind: 'polygon',
      category: 'industrial',
      speedLimitKmh: 60,
      centerLat: 45.4642,
      centerLng: 9.19,
      radiusKm: 40,
      polygonPoints: [
        { lat: 45.8, lng: 8.65 },
        { lat: 45.75, lng: 9.75 },
        { lat: 45.18, lng: 9.65 },
        { lat: 45.2, lng: 8.7 },
      ],
      active: true,
      createdAt: '2026-11-20T11:10:00.000Z',
    },
  ];

  const alertRules: FleetAlertRule[] = [
    {
      id: 'rule-overspeed-high',
      name: 'Severe overspeed (> 110 km/h)',
      type: 'overspeed',
      severity: 'high',
      thresholdLabel: '110 km/h',
      thresholdValue: 110,
      channels: ['email', 'sms', 'whatsapp'],
      recipients: ['fleet-ops@global-corp.io', 'safety@global-corp.io'],
      messageTemplate: 'Speed alert: {plate} at {speed} km/h in {zone}.',
      enabled: true,
    },
    {
      id: 'rule-off-hours',
      name: 'Off-hours movement (22:00–06:00)',
      type: 'off_hours',
      severity: 'medium',
      thresholdLabel: '22:00 – 06:00',
      thresholdValue: null,
      channels: ['email', 'whatsapp'],
      recipients: ['supervisor@global-corp.io'],
      messageTemplate: 'Off-hours departure detected on {plate}.',
      enabled: true,
    },
    {
      id: 'rule-keyless',
      name: 'Start without identified iButton key',
      type: 'keyless_start',
      severity: 'critical',
      thresholdLabel: 'Immediate',
      thresholdValue: null,
      channels: ['email', 'sms', 'whatsapp'],
      recipients: ['dmc-mg@global-corp.io', 'security@global-corp.io'],
      messageTemplate: 'Unidentified usage without iButton badge on {plate}.',
      enabled: true,
    },
    {
      id: 'rule-idle',
      name: 'Extended engine idle (> 20 min)',
      type: 'extended_idle',
      severity: 'low',
      thresholdLabel: '20 min',
      thresholdValue: 20,
      channels: ['email'],
      recipients: ['eco-fleet@global-corp.io'],
      messageTemplate: 'Extended idling detected on {plate}.',
      enabled: true,
    },
    {
      id: 'rule-power-cut',
      name: 'GPS tracker power cut',
      type: 'power_cut',
      severity: 'critical',
      thresholdLabel: 'Voltage < 9 V',
      thresholdValue: 9,
      channels: ['email', 'sms'],
      recipients: ['maintenance@global-corp.io'],
      messageTemplate: 'Main power cut on {plate}.',
      enabled: true,
    },
  ];

  const alerts: FleetAlert[] = [
    {
      id: 'alt-1',
      ruleId: 'rule-keyless',
      type: 'keyless_start',
      severity: 'critical',
      vehicleId: vehicles[14].id,
      vehiclePlate: vehicles[14].plate,
      entityId: vehicles[14].entityId,
      driverName: null,
      message: 'Vehicle started without presenting an authorized iButton key.',
      channelsSent: ['email', 'sms', 'whatsapp'],
      status: 'open',
      speedKmh: vehicles[14].speedKmh,
      createdAt: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    },
    {
      id: 'alt-2',
      ruleId: 'rule-overspeed-high',
      type: 'overspeed',
      severity: 'high',
      vehicleId: vehicles[2].id,
      vehiclePlate: vehicles[2].plate,
      entityId: vehicles[2].entityId,
      driverName: drivers[2].fullName,
      message: 'Speed recorded at 118 km/h on highway (configured threshold 110 km/h).',
      channelsSent: ['email', 'sms'],
      status: 'open',
      speedKmh: 118,
      createdAt: new Date(Date.now() - 1000 * 60 * 32).toISOString(),
    },
    {
      id: 'alt-3',
      ruleId: 'rule-power-cut',
      type: 'power_cut',
      severity: 'critical',
      vehicleId: vehicles[11].id,
      vehiclePlate: vehicles[11].plate,
      entityId: vehicles[11].entityId,
      driverName: drivers[11].fullName,
      message: 'Switched to internal backup battery (estimated 6h runtime).',
      channelsSent: ['email', 'sms'],
      status: 'acknowledged',
      speedKmh: 0,
      createdAt: new Date(Date.now() - 1000 * 60 * 88).toISOString(),
    },
    {
      id: 'alt-4',
      ruleId: 'rule-idle',
      type: 'extended_idle',
      severity: 'low',
      vehicleId: vehicles[3].id,
      vehiclePlate: vehicles[3].plate,
      entityId: vehicles[3].entityId,
      driverName: drivers[3].fullName,
      message: 'Engine idling for 26 minutes while stationary.',
      channelsSent: ['email'],
      status: 'open',
      speedKmh: 0,
      createdAt: new Date(Date.now() - 1000 * 60 * 44).toISOString(),
    },
    {
      id: 'alt-5',
      ruleId: 'rule-off-hours',
      type: 'off_hours',
      severity: 'medium',
      vehicleId: vehicles[7].id,
      vehiclePlate: vehicles[7].plate,
      entityId: vehicles[7].entityId,
      driverName: drivers[7].fullName,
      message: 'Trip recorded at 23:14 outside authorized operating hours.',
      channelsSent: ['email', 'whatsapp'],
      status: 'resolved',
      speedKmh: 64,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 11).toISOString(),
      resolvedAt: new Date(Date.now() - 1000 * 60 * 60 * 9).toISOString(),
    },
  ];

  const reservations: FleetReservation[] = [
    {
      id: 'res-1',
      vehicleId: vehicles[4].id,
      vehiclePlate: vehicles[4].plate,
      entityId: vehicles[4].entityId,
      requesterName: 'Claire Laurent',
      purpose: 'Substation inspection — Lyon North site',
      startDate: '2026-12-27',
      endDate: '2026-12-28',
      status: 'pending',
      createdAt: nowIso,
    },
    {
      id: 'res-2',
      vehicleId: vehicles[8].id,
      vehiclePlate: vehicles[8].plate,
      entityId: vehicles[8].entityId,
      requesterName: 'Lukas Weber',
      purpose: 'Preventive maintenance audit Frankfurt',
      startDate: '2026-12-29',
      endDate: '2026-12-30',
      status: 'approved',
      approverNote: 'Approved by DMC/MG',
      createdAt: nowIso,
    },
  ];

  const missions: FleetMissionOrder[] = [
    {
      id: 'mis-1',
      reference: 'MO-2026-0412',
      vehicleId: vehicles[0].id,
      vehiclePlate: vehicles[0].plate,
      entityId: vehicles[0].entityId,
      driverName: drivers[0].fullName,
      destination: 'Brussels → Rotterdam Port',
      departureDate: '2026-12-26',
      returnDate: '2026-12-27',
      objective: 'Telemetry equipment check and meter readings.',
      status: 'active',
      createdAt: nowIso,
    },
    {
      id: 'mis-2',
      reference: 'MO-2026-0413',
      vehicleId: vehicles[5].id,
      vehiclePlate: vehicles[5].plate,
      entityId: vehicles[5].entityId,
      driverName: drivers[5].fullName,
      destination: 'Milan → Turin',
      departureDate: '2026-12-28',
      returnDate: '2026-12-29',
      objective: 'Field supervision cabinet replacement.',
      status: 'planned',
      createdAt: nowIso,
    },
  ];

  const installations: FleetInstallationSheet[] = [
    {
      id: 'inst-1',
      vehiclePlate: vehicles[0].plate,
      entityId: vehicles[0].entityId,
      trackerSerial: vehicles[0].trackerSerial,
      simIccid: '89014103211118510720',
      iButtonReaderInstalled: true,
      installedAt: '2026-11-12T10:30:00.000Z',
      technicianName: 'Martin Keller',
      supervisorSigned: true,
      technicianSigned: true,
      notes: '4G IP67 unit mounted under dashboard, CANBUS reading verified.',
    },
    {
      id: 'inst-2',
      vehiclePlate: vehicles[5].plate,
      entityId: vehicles[5].entityId,
      trackerSerial: vehicles[5].trackerSerial,
      simIccid: '89014103211118510984',
      iButtonReaderInstalled: true,
      installedAt: '2026-12-03T14:15:00.000Z',
      technicianName: 'Diego Fernandez',
      supervisorSigned: false,
      technicianSigned: true,
      notes: 'Pending counter-signature from DMC/MG project supervisor.',
    },
  ];

  const tickets: FleetSupportTicket[] = [
    {
      id: 'tkt-1',
      reference: 'SLA-2026-108',
      vehiclePlate: vehicles[11].plate,
      entityId: vehicles[11].entityId,
      category: 'signal',
      slaBusinessDays: 1,
      dailyPenaltyEur: 10,
      status: 'open',
      summary: 'No GNSS signal received for 95 minutes after exiting tunnel.',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
      dueAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
      elapsedBusinessDays: 2,
    },
    {
      id: 'tkt-2',
      reference: 'SLA-2026-109',
      vehiclePlate: vehicles[19].plate,
      entityId: vehicles[19].entityId,
      category: 'connectivity',
      slaBusinessDays: 2,
      dailyPenaltyEur: 10,
      status: 'in_progress',
      summary: 'High latency on multi-carrier 4G SIM card.',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
      dueAt: new Date(Date.now() + 1000 * 60 * 60 * 30).toISOString(),
      elapsedBusinessDays: 1,
    },
    {
      id: 'tkt-3',
      reference: 'SLA-2026-104',
      vehiclePlate: vehicles[3].plate,
      entityId: vehicles[3].entityId,
      category: 'reporting',
      slaBusinessDays: 1,
      dailyPenaltyEur: 6,
      status: 'resolved',
      summary: 'Missing fuel column on monthly CANBUS export.',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
      dueAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
      resolvedAt: new Date(Date.now() - 1000 * 60 * 60 * 50).toISOString(),
      elapsedBusinessDays: 1,
    },
  ];

  const accounts: FleetAccount[] = [
    {
      id: 'acc-admin-1',
      name: 'Alexandre Martin',
      email: 'a.martin@global-fleet.io',
      role: 'admin',
      entityId: 'ent-dmc-mg',
      hierarchyPath: 'Executive Directorate > General Resources > Central Fleet',
      status: 'active',
      temporaryUntil: null,
      lastActiveAt: nowIso,
      createdAt: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'acc-global-1',
      name: 'Sophie Laurent',
      email: 's.laurent@global-fleet.io',
      role: 'global',
      entityId: null,
      hierarchyPath: 'Operations Directorate > Audit & Control',
      status: 'active',
      temporaryUntil: null,
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
      createdAt: '2026-09-10T10:00:00.000Z',
    },
    {
      id: 'acc-head-1',
      name: 'Thomas Bernard',
      email: 't.bernard@global-fleet.io',
      role: 'entity_head',
      entityId: 'ent-eu-west',
      hierarchyPath: 'Operations Directorate > West Operations > Lyon–Paris Field Team',
      status: 'active',
      temporaryUntil: null,
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
      createdAt: '2026-09-18T11:30:00.000Z',
    },
    {
      id: 'acc-rest-1',
      name: 'Elena Rossi',
      email: 'e.rossi@global-fleet.io',
      role: 'restricted',
      entityId: 'ent-south',
      hierarchyPath: 'Operations Directorate > South Infrastructure > Milan–Madrid Coverage',
      status: 'active',
      temporaryUntil: '2027-03-31',
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
      createdAt: '2026-10-05T09:15:00.000Z',
    },
    {
      id: 'acc-tech-1',
      name: 'Martin Keller',
      email: 'm.keller@provider-iot.io',
      role: 'technician',
      entityId: 'ent-dach',
      hierarchyPath: 'Technical Provider > Installation & Maintenance',
      status: 'active',
      temporaryUntil: '2027-06-30',
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      createdAt: '2026-10-12T14:00:00.000Z',
    },
  ];

  const scheduledReports: FleetScheduledReport[] = [
    {
      id: 'rep-daily',
      name: 'Daily report — Activity & off-hours movements',
      cadence: 'daily',
      format: 'PDF',
      scope: 'All entities (global)',
      recipients: 'dmc-mg@global-fleet.io, ops@global-fleet.io',
      lastSentAt: new Date(Date.now() - 1000 * 60 * 60 * 7).toISOString(),
      active: true,
    },
    {
      id: 'rep-weekly',
      name: 'Weekly summary — Eco-driving & infractions',
      cadence: 'weekly',
      format: 'Excel (CSV)',
      scope: 'By entity & driver',
      recipients: 'safety@global-fleet.io',
      lastSentAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
      active: true,
    },
    {
      id: 'rep-monthly',
      name: 'Monthly contractual report — Availability & fuel',
      cadence: 'monthly',
      format: 'PDF',
      scope: 'Executive Directorate (DMC/MG)',
      recipients: 'direction@global-fleet.io',
      lastSentAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
      active: true,
    },
  ];

  const auditLogs: FleetAuditEntry[] = [
    {
      id: 'aud-1',
      actor: 'Alexandre Martin (Admin DMC/MG)',
      action: 'CONFIGURATION',
      target: 'Speed rule',
      details: 'Severe overspeed threshold set to 110 km/h.',
      timestamp: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    },
    {
      id: 'aud-2',
      actor: 'Martin Keller (Technician)',
      action: 'INSTALLATION',
      target: vehicles[5].plate,
      details: `Installed unit ${vehicles[5].trackerSerial} + iButton reader.`,
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 14).toISOString(),
    },
    {
      id: 'aud-3',
      actor: 'GeoFleet System',
      action: 'CRITICAL_ALERT',
      target: vehicles[14].plate,
      details: 'Start without iButton key detected and notified.',
      timestamp: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    },
  ];

  return {
    version: 1,
    entities,
    vehicles,
    drivers,
    iButtons,
    zones,
    alertRules,
    alerts,
    reservations,
    missions,
    installations,
    tickets,
    accounts,
    scheduledReports,
    auditLogs,
    lastTickAt: nowIso,
    contractAvailabilityTargetPct: 99,
    contractVehicleCapacity: 520,
    iButtonCatalogCapacity: 3000,
    simulationEnabled: true,
    deviceApiKeys: [],
  };
}

export function buildEmptyFleetState(tenantId: string): FleetTenantState {
  const nowIso = new Date().toISOString();
  const entities: FleetEntity[] = [
    {
      ...SEED_ENTITIES[0],
      id: `ent-${tenantId}-main`,
      code: 'MAIN',
      name: 'Flotte Principale',
    },
  ];
  const alertRules: FleetAlertRule[] = [
    {
      id: 'rule-overspeed-high',
      name: 'Excès de vitesse (> 110 km/h)',
      type: 'overspeed',
      severity: 'high',
      thresholdLabel: '110 km/h',
      thresholdValue: 110,
      channels: ['email'],
      recipients: [],
      messageTemplate: 'Vitesse {speed} km/h détectée sur {plate}.',
      enabled: true,
    },
    {
      id: 'rule-power-cut',
      name: 'Coupure alimentation traceur',
      type: 'power_cut',
      severity: 'critical',
      thresholdLabel: 'Tension < 9 V',
      thresholdValue: 9,
      channels: ['email'],
      recipients: [],
      messageTemplate: 'Coupure alimentation sur {plate}.',
      enabled: true,
    },
  ];
  return {
    version: 1,
    entities,
    vehicles: [],
    drivers: [],
    iButtons: [],
    zones: [],
    alertRules,
    alerts: [],
    reservations: [],
    missions: [],
    installations: [],
    tickets: [],
    accounts: [],
    scheduledReports: [],
    auditLogs: [],
    lastTickAt: nowIso,
    contractAvailabilityTargetPct: 99,
    contractVehicleCapacity: 520,
    iButtonCatalogCapacity: 3000,
    simulationEnabled: false,
    deviceApiKeys: [],
  };
}

const EARTH_RADIUS_KM = 6371;
const MAX_RECORDED_TRACK_POINTS = 360;
const MAX_ALERTS_STORED = 300;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function computeBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const phi1 = toRad(fromLat);
  const phi2 = toRad(toLat);
  const dLambda = toRad(toLng - fromLng);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = (Math.atan2(y, x) * 180) / Math.PI;
  return (Math.round(theta) + 360) % 360;
}

export function isPointInZone(lat: number, lng: number, zone: FleetZone): boolean {
  if (!zone.active) return false;
  if (zone.kind === 'polygon' && zone.polygonPoints && zone.polygonPoints.length >= 3) {
    // Ray-casting point-in-polygon check (x = lng, y = lat)
    let inside = false;
    const pts = zone.polygonPoints;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const xi = pts[i].lng;
      const yi = pts[i].lat;
      const xj = pts[j].lng;
      const yj = pts[j].lat;
      const intersect =
        yi > lat !== yj > lat &&
        lng < ((xj - xi) * (lat - yi)) / (yj - yi === 0 ? 1e-12 : yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }
  return haversineDistanceKm(lat, lng, zone.centerLat, zone.centerLng) <= zone.radiusKm;
}

export function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  return phone.replace(/[^\d]/g, '');
}

export interface IncomingTelemetryFrame {
  vehicleId?: string;
  plate?: string;
  trackerSerial?: string;
  deviceImei?: string;
  simIccid?: string;
  simPhoneNumber?: string;
  lat: number;
  lng: number;
  speedKmh?: number | null;
  headingDeg?: number | null;
  accuracyM?: number | null;
  batteryPct?: number | null;
  fuelPct?: number | null;
  gsmSignalPct?: number | null;
  satellites?: number | null;
  gpsSats?: number | null;
  glonassSats?: number | null;
  galileoSats?: number | null;
  beidouSats?: number | null;
  constellationMode?: string | null;
  networkType?: string | null;
  ignitionOn?: boolean | null;
  iButtonSerial?: string | null;
  odometerKm?: number | null;
  note?: string | null;
  timestamp?: string | null;
  source: Exclude<FleetTrackingSource, 'simulated'>;
}

export function findVehicleByIdentifiers(
  vehicles: FleetVehicle[],
  identifiers: {
    vehicleId?: string;
    plate?: string;
    trackerSerial?: string;
    deviceImei?: string;
    simIccid?: string;
    simPhoneNumber?: string;
  }
): FleetVehicle | undefined {
  const plateKey = identifiers.plate?.trim().toUpperCase();
  const trackerKey = identifiers.trackerSerial?.trim().toUpperCase();
  const imeiKey = identifiers.deviceImei?.trim().toUpperCase();
  const iccidKey = identifiers.simIccid?.trim().toUpperCase();
  const phoneDigits = normalizePhoneDigits(identifiers.simPhoneNumber);

  return vehicles.find(
    (v) =>
      (identifiers.vehicleId && v.id === identifiers.vehicleId) ||
      (trackerKey &&
        (v.trackerSerial.toUpperCase() === trackerKey ||
          (v.deviceImei && v.deviceImei.toUpperCase() === trackerKey))) ||
      (imeiKey &&
        ((v.deviceImei && v.deviceImei.toUpperCase() === imeiKey) ||
          v.trackerSerial.toUpperCase() === imeiKey)) ||
      (iccidKey && v.simIccid && v.simIccid.toUpperCase() === iccidKey) ||
      (phoneDigits.length >= 6 &&
        v.simPhoneNumber &&
        (normalizePhoneDigits(v.simPhoneNumber) === phoneDigits ||
          normalizePhoneDigits(v.simPhoneNumber).endsWith(phoneDigits.slice(-9)) ||
          phoneDigits.endsWith(normalizePhoneDigits(v.simPhoneNumber).slice(-9)))) ||
      (plateKey && v.plate.toUpperCase() === plateKey)
  );
}

function hasRecentAlertCooldown(
  alerts: FleetAlert[],
  vehicleId: string,
  type: FleetAlertType,
  nowMs: number,
  cooldownMs = 5 * 60 * 1000
): boolean {
  return alerts.some(
    (a) =>
      a.vehicleId === vehicleId &&
      a.type === type &&
      a.status !== 'resolved' &&
      nowMs - Date.parse(a.createdAt) < cooldownMs
  );
}

export function ingestTelemetryFrame(
  state: FleetTenantState,
  frame: IncomingTelemetryFrame,
  options?: { actor?: string; autoCreate?: boolean }
): {
  ok: true;
  vehicle: FleetVehicle;
  generatedAlerts: FleetAlert[];
  distanceDeltaKm: number;
} | {
  ok: false;
  error: string;
} {
  if (
    !Number.isFinite(frame.lat) ||
    !Number.isFinite(frame.lng) ||
    frame.lat < -90 ||
    frame.lat > 90 ||
    frame.lng < -180 ||
    frame.lng > 180
  ) {
    return { ok: false, error: 'GPS coordinates out of range (-90..90, -180..180).' };
  }

  let vehicle = findVehicleByIdentifiers(state.vehicles, frame);

  if (!vehicle && options?.autoCreate) {
    const nowIso = new Date().toISOString();
    const rawIdent =
      frame.plate?.trim() ||
      frame.trackerSerial?.trim() ||
      frame.deviceImei?.trim() ||
      frame.vehicleId?.trim() ||
      frame.simPhoneNumber?.trim() ||
      `IMPORT-${String(state.vehicles.length + 1).padStart(3, '0')}`;
    const plate = rawIdent.toUpperCase().slice(0, 24);
    const defaultEntityId = state.entities[0]?.id ?? 'ent-main';
    const created: FleetVehicle = {
      id:
        frame.vehicleId?.trim() ||
        `veh-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      plate,
      brand: 'Importé',
      model: frame.source === 'gps_import' ? 'Trace GPX/CSV' : 'Balise GPS',
      type: 'fourgon',
      entityId: defaultEntityId,
      trackerSerial: frame.trackerSerial?.trim() || `TRK-${plate}`,
      deviceImei: frame.deviceImei?.trim() || undefined,
      simIccid: frame.simIccid?.trim() || undefined,
      simPhoneNumber: frame.simPhoneNumber?.trim() || undefined,
      simCarrier: 'Orange IoT',
      simStatus: 'active',
      hasCanbus: false,
      driverId: null,
      iButtonSerial: frame.iButtonSerial?.trim() || null,
      status: (frame.speedKmh ?? 0) > 2 ? 'moving' : 'stopped',
      lockStatus: 'unlocked',
      ignitionOn: (frame.speedKmh ?? 0) > 2,
      speedKmh: Math.max(0, Math.round(frame.speedKmh ?? 0)),
      headingDeg: Math.round(frame.headingDeg ?? 0),
      lat: frame.lat,
      lng: frame.lng,
      odometerKm: Math.max(0, Math.round(frame.odometerKm ?? 0)),
      fuelPct: frame.fuelPct ?? 100,
      consumptionL100: 6.5,
      batteryPct: frame.batteryPct ?? 100,
      insuranceDueDate: nowIso.slice(0, 10),
      inspectionDueDate: nowIso.slice(0, 10),
      nextOilChangeKm: Math.max(0, Math.round(frame.odometerKm ?? 0)) + 15000,
      circulationPermitDueDate: nowIso.slice(0, 10),
      routeOriginLat: frame.lat,
      routeOriginLng: frame.lng,
      routeTargetLat: frame.lat,
      routeTargetLng: frame.lng,
      routePhase: 0,
      lastPingAt: nowIso,
      lastRealTelemetryAt: nowIso,
      trackingSource: frame.source,
      recordedTrack: [],
    };
    state.vehicles.unshift(created);
    vehicle = created;
  }

  if (!vehicle) {
    return { ok: false, error: 'No matching vehicle found (ID, plate, IMEI, tracker, or SIM card).' };
  }

  const parsedTs =
    frame.timestamp && !Number.isNaN(Date.parse(frame.timestamp))
      ? new Date(frame.timestamp).toISOString()
      : new Date().toISOString();
  const nowMs = Date.parse(parsedTs);
  const lastRealMs = vehicle.lastRealTelemetryAt ? Date.parse(vehicle.lastRealTelemetryAt) : 0;
  const prevMs = Date.parse(vehicle.lastRealTelemetryAt || vehicle.lastPingAt);
  const shouldUpdateLiveHead = !lastRealMs || nowMs >= lastRealMs;

  const prevLat = vehicle.lat;
  const prevLng = vehicle.lng;
  const rawDeltaKm = haversineDistanceKm(prevLat, prevLng, frame.lat, frame.lng);
  const dtHours = prevMs > 0 && nowMs > prevMs ? (nowMs - prevMs) / 3_600_000 : 0;

  const isFirstRealFix = !vehicle.trackingSource || vehicle.trackingSource === 'simulated';
  const effectiveDeltaKm = isFirstRealFix || !shouldUpdateLiveHead ? 0 : rawDeltaKm;

  let speedKmh: number;
  if (typeof frame.speedKmh === 'number' && Number.isFinite(frame.speedKmh)) {
    speedKmh = Math.max(0, Math.min(260, Math.round(frame.speedKmh)));
  } else if (!isFirstRealFix && shouldUpdateLiveHead && dtHours > 0.0005 && rawDeltaKm > 0.005) {
    speedKmh = Math.max(0, Math.min(220, Math.round(rawDeltaKm / dtHours)));
  } else {
    speedKmh = 0;
  }

  const headingDeg =
    typeof frame.headingDeg === 'number' && Number.isFinite(frame.headingDeg)
      ? ((Math.round(frame.headingDeg) % 360) + 360) % 360
      : rawDeltaKm > 0.002
      ? computeBearingDeg(prevLat, prevLng, frame.lat, frame.lng)
      : vehicle.headingDeg;

  const ignitionOn =
    typeof frame.ignitionOn === 'boolean'
      ? frame.ignitionOn
      : speedKmh > 0
      ? true
      : vehicle.ignitionOn;

  const nextStatus: FleetVehicleStatus =
    speedKmh >= 3 ? 'moving' : ignitionOn ? 'idle' : 'stopped';

  const nextGsmSignal =
    typeof frame.gsmSignalPct === 'number' && Number.isFinite(frame.gsmSignalPct)
      ? Math.max(0, Math.min(100, Math.round(frame.gsmSignalPct)))
      : vehicle.gsmSignalPct ?? null;

  const clampSat = (val: number | null | undefined, fallback: number | null | undefined): number | null =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(64, Math.round(val)))
      : fallback ?? null;

  const nextGpsSats = clampSat(frame.gpsSats, vehicle.gpsSats);
  const nextGlonassSats = clampSat(frame.glonassSats, vehicle.glonassSats);
  const nextGalileoSats = clampSat(frame.galileoSats, vehicle.galileoSats);
  const nextBeidouSats = clampSat(frame.beidouSats, vehicle.beidouSats);

  const hasConstellationBreakdown =
    nextGpsSats !== null ||
    nextGlonassSats !== null ||
    nextGalileoSats !== null ||
    nextBeidouSats !== null;

  const computedSumSats = hasConstellationBreakdown
    ? (nextGpsSats ?? 0) + (nextGlonassSats ?? 0) + (nextGalileoSats ?? 0) + (nextBeidouSats ?? 0)
    : null;

  const nextSatellites =
    typeof frame.satellites === 'number' && Number.isFinite(frame.satellites)
      ? Math.max(0, Math.min(64, Math.round(frame.satellites)))
      : computedSumSats !== null
      ? Math.max(0, Math.min(64, computedSumSats))
      : vehicle.satellites ?? null;

  const activeConstellations: string[] = [];
  if ((nextGpsSats ?? 0) > 0) activeConstellations.push('GPS');
  if ((nextGlonassSats ?? 0) > 0) activeConstellations.push('GLONASS');
  if ((nextGalileoSats ?? 0) > 0) activeConstellations.push('GALILEO');
  if ((nextBeidouSats ?? 0) > 0) activeConstellations.push('BEIDOU');

  const nextConstellationMode =
    typeof frame.constellationMode === 'string' && frame.constellationMode.trim()
      ? frame.constellationMode.trim().toUpperCase().slice(0, 48)
      : activeConstellations.length > 0
      ? activeConstellations.join('+')
      : vehicle.constellationMode ?? null;
  const nextNetwork =
    typeof frame.networkType === 'string' && frame.networkType.trim()
      ? frame.networkType.trim().slice(0, 24)
      : frame.source === 'mobile_gps'
      ? vehicle.networkType || 'Cellular 4G/5G'
      : frame.source === 'gps_import'
      ? vehicle.networkType || 'File import'
      : vehicle.networkType || '4G LTE';

  if (shouldUpdateLiveHead) {
    if (frame.iButtonSerial !== undefined) {
      const cleanSerial = frame.iButtonSerial ? frame.iButtonSerial.trim().toUpperCase() : null;
      vehicle.iButtonSerial = cleanSerial;
      if (cleanSerial) {
        const matchedDriver = state.drivers.find(
          (d) => d.iButtonSerial?.toUpperCase() === cleanSerial && d.status === 'active'
        );
        if (matchedDriver) {
          vehicle.driverId = matchedDriver.id;
        }
      } else {
        vehicle.driverId = null;
      }
    }

    vehicle.lat = Number(frame.lat.toFixed(6));
    vehicle.lng = Number(frame.lng.toFixed(6));
    vehicle.speedKmh = speedKmh;
    vehicle.headingDeg = headingDeg;
    vehicle.ignitionOn = ignitionOn;
    vehicle.status = nextStatus;
    vehicle.trackingSource = frame.source;
    vehicle.lastAccuracyM =
      typeof frame.accuracyM === 'number' && Number.isFinite(frame.accuracyM)
        ? Math.max(0, Math.min(50_000, Math.round(frame.accuracyM)))
        : vehicle.lastAccuracyM ?? null;
    vehicle.lastPingAt = parsedTs;
    vehicle.lastRealTelemetryAt = parsedTs;
    vehicle.networkType = nextNetwork;
    vehicle.gsmSignalPct = nextGsmSignal;
    vehicle.satellites = nextSatellites;
    vehicle.gpsSats = nextGpsSats;
    vehicle.glonassSats = nextGlonassSats;
    vehicle.galileoSats = nextGalileoSats;
    vehicle.beidouSats = nextBeidouSats;
    vehicle.constellationMode = nextConstellationMode;
    if (vehicle.simStatus === 'offline') {
      vehicle.simStatus = 'active';
    }
    if (typeof frame.note === 'string' && frame.note.trim()) {
      vehicle.lastTelemetryNote = frame.note.trim().slice(0, 180);
    }

    if (typeof frame.batteryPct === 'number' && Number.isFinite(frame.batteryPct)) {
      vehicle.batteryPct = Math.max(0, Math.min(100, Math.round(frame.batteryPct)));
    }
    if (typeof frame.fuelPct === 'number' && Number.isFinite(frame.fuelPct)) {
      vehicle.fuelPct = Math.max(0, Math.min(100, Math.round(frame.fuelPct)));
    }

    if (typeof frame.odometerKm === 'number' && Number.isFinite(frame.odometerKm) && frame.odometerKm >= 0) {
      vehicle.odometerKm = Math.round(frame.odometerKm);
    } else if (effectiveDeltaKm > 0.02 && effectiveDeltaKm < 800) {
      vehicle.odometerKm = Number((vehicle.odometerKm + effectiveDeltaKm).toFixed(1));
    }
  }

  const driver = vehicle.driverId
    ? state.drivers.find((d) => d.id === vehicle.driverId) ?? null
    : null;

  if (shouldUpdateLiveHead && driver && effectiveDeltaKm > 0.02 && effectiveDeltaKm < 800) {
    driver.totalDistanceKm = Math.round(driver.totalDistanceKm + effectiveDeltaKm);
  }

  const point: FleetTelemetryPoint = {
    lat: Number(frame.lat.toFixed(6)),
    lng: Number(frame.lng.toFixed(6)),
    speedKmh,
    headingDeg,
    accuracyM:
      typeof frame.accuracyM === 'number' && Number.isFinite(frame.accuracyM)
        ? Math.max(0, Math.min(50_000, Math.round(frame.accuracyM)))
        : vehicle.lastAccuracyM ?? null,
    batteryPct:
      typeof frame.batteryPct === 'number' && Number.isFinite(frame.batteryPct)
        ? Math.max(0, Math.min(100, Math.round(frame.batteryPct)))
        : vehicle.batteryPct,
    fuelPct:
      typeof frame.fuelPct === 'number' && Number.isFinite(frame.fuelPct)
        ? Math.max(0, Math.min(100, Math.round(frame.fuelPct)))
        : vehicle.fuelPct,
    gsmSignalPct: nextGsmSignal,
    satellites: nextSatellites,
    networkType: nextNetwork,
    ignitionOn,
    iButtonSerial:
      frame.iButtonSerial !== undefined
        ? frame.iButtonSerial
          ? frame.iButtonSerial.trim().toUpperCase()
          : null
        : vehicle.iButtonSerial,
    note: typeof frame.note === 'string' && frame.note.trim() ? frame.note.trim().slice(0, 180) : null,
    source: frame.source,
    timestamp: parsedTs,
  };

  const track = Array.isArray(vehicle.recordedTrack) ? [...vehicle.recordedTrack, point] : [point];
  track.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  vehicle.recordedTrack = track.slice(-MAX_RECORDED_TRACK_POINTS);

  // Evaluate geofence transitions and automated alerts
  const generatedAlerts: FleetAlert[] = [];
  const prevZones = new Set(vehicle.activeZoneIds ?? []);
  const matchingZones = state.zones.filter((z) => isPointInZone(vehicle.lat, vehicle.lng, z));
  const nextZoneIds = matchingZones.map((z) => z.id);
  const nextZonesSet = new Set(nextZoneIds);

  const pushAlert = (params: {
    ruleId: string;
    type: FleetAlertType;
    severity: FleetAlertSeverity;
    message: string;
    channels: FleetAlertChannel[];
  }) => {
    const alert: FleetAlert = {
      id: `alt-${nowMs}-${Math.random().toString(16).slice(2, 7)}`,
      ruleId: params.ruleId,
      type: params.type,
      severity: params.severity,
      vehicleId: vehicle.id,
      vehiclePlate: vehicle.plate,
      entityId: vehicle.entityId,
      driverName: driver?.fullName ?? null,
      message: params.message,
      channelsSent: params.channels.length > 0 ? params.channels : ['email'],
      status: 'open',
      speedKmh,
      createdAt: parsedTs,
    };
    state.alerts = [alert, ...state.alerts].slice(0, MAX_ALERTS_STORED);
    generatedAlerts.push(alert);
    if (driver) {
      driver.totalInfractions += 1;
      driver.ecoScore = Math.max(40, driver.ecoScore - 1);
    }
  };

  for (const zone of matchingZones) {
    if (!prevZones.has(zone.id) && !hasRecentAlertCooldown(state.alerts, vehicle.id, 'geofence_enter', nowMs)) {
      pushAlert({
        ruleId: 'rule-geofence',
        type: 'geofence_enter',
        severity: 'medium',
        message: `Entered zone "${zone.name}" (${vehicle.lat.toFixed(4)}, ${vehicle.lng.toFixed(4)}).`,
        channels: ['email', 'whatsapp'],
      });
    }
    if (
      speedKmh > zone.speedLimitKmh &&
      !hasRecentAlertCooldown(state.alerts, vehicle.id, 'overspeed', nowMs)
    ) {
      pushAlert({
        ruleId: `zone-speed-${zone.id}`,
        type: 'overspeed',
        severity: speedKmh > zone.speedLimitKmh + 25 ? 'critical' : 'high',
        message: `Overspeed in zone "${zone.name}": ${speedKmh} km/h (limit ${zone.speedLimitKmh} km/h).`,
        channels: ['email', 'sms', 'whatsapp'],
      });
    }
  }

  for (const prevZoneId of prevZones) {
    if (!nextZonesSet.has(prevZoneId)) {
      const exited = state.zones.find((z) => z.id === prevZoneId);
      if (exited && !hasRecentAlertCooldown(state.alerts, vehicle.id, 'geofence_exit', nowMs)) {
        pushAlert({
          ruleId: 'rule-geofence',
          type: 'geofence_exit',
          severity: 'low',
          message: `Exited zone "${exited.name}".`,
          channels: ['email'],
        });
      }
    }
  }

  vehicle.activeZoneIds = nextZoneIds;

  // Global enabled alert rules (overspeed, keyless_start, power_cut)
  for (const rule of state.alertRules) {
    if (!rule.enabled) continue;
    if (
      rule.type === 'overspeed' &&
      typeof rule.thresholdValue === 'number' &&
      speedKmh > rule.thresholdValue &&
      !hasRecentAlertCooldown(state.alerts, vehicle.id, 'overspeed', nowMs)
    ) {
      pushAlert({
        ruleId: rule.id,
        type: 'overspeed',
        severity: rule.severity,
        message: `Exceeded global speed threshold (${speedKmh} km/h > ${rule.thresholdValue} km/h).`,
        channels: rule.channels,
      });
    } else if (
      rule.type === 'keyless_start' &&
      speedKmh >= 5 &&
      !vehicle.iButtonSerial &&
      !hasRecentAlertCooldown(state.alerts, vehicle.id, 'keyless_start', nowMs)
    ) {
      pushAlert({
        ruleId: rule.id,
        type: 'keyless_start',
        severity: rule.severity,
        message: `Movement detected at ${speedKmh} km/h without an identified iButton key.`,
        channels: rule.channels,
      });
    } else if (
      rule.type === 'power_cut' &&
      vehicle.batteryPct <= 15 &&
      !hasRecentAlertCooldown(state.alerts, vehicle.id, 'power_cut', nowMs)
    ) {
      pushAlert({
        ruleId: rule.id,
        type: 'power_cut',
        severity: rule.severity,
        message: `Critical tracker battery / power level (${vehicle.batteryPct}%).`,
        channels: rule.channels,
      });
    }
  }

  state.lastTickAt = parsedTs;
  if (options?.actor && generatedAlerts.length > 0) {
    state.auditLogs = [
      {
        id: `aud-${nowMs}-${Math.random().toString(16).slice(2, 6)}`,
        actor: options.actor,
        action: 'TELEMETRY_ALERT',
        target: vehicle.plate,
        details: `${generatedAlerts.length} alert(s) triggered by live GPS telemetry (${frame.source}).`,
        timestamp: parsedTs,
      },
      ...state.auditLogs,
    ].slice(0, 250);
  }

  return {
    ok: true,
    vehicle,
    generatedAlerts,
    distanceDeltaKm: Number(effectiveDeltaKm.toFixed(3)),
  };
}

export function tickFleetVehicles(state: FleetTenantState): FleetTenantState {
  if (state.simulationEnabled === false) {
    return state;
  }
  const nowIso = new Date().toISOString();
  const nextVehicles = state.vehicles.map((v, idx) => {
    // Never overwrite vehicles fed by real hardware, mobile GPS, or webhooks
    if (v.trackingSource && v.trackingSource !== 'simulated') {
      return v;
    }
    if (v.status === 'offline' || v.status === 'stopped' || v.lockStatus === 'locked') {
      return v;
    }
    if (v.status === 'idle') {
      return {
        ...v,
        speedKmh: 0,
        lastPingAt: nowIso,
      };
    }
    const step = 0.012 + (idx % 4) * 0.004;
    let nextPhase = v.routePhase + step;
    let originLat = v.routeOriginLat;
    let originLng = v.routeOriginLng;
    let targetLat = v.routeTargetLat;
    let targetLng = v.routeTargetLng;
    if (nextPhase >= 1) {
      nextPhase = 0;
      originLat = v.routeTargetLat;
      originLng = v.routeTargetLng;
      targetLat = v.routeOriginLat;
      targetLng = v.routeOriginLng;
    }
    const lat = Number((originLat + (targetLat - originLat) * nextPhase).toFixed(4));
    const lng = Number((originLng + (targetLng - originLng) * nextPhase).toFixed(4));
    const speedJitter = Math.round(Math.sin(Date.now() / 4000 + idx) * 6);
    const speedKmh = Math.max(28, Math.min(126, v.speedKmh + speedJitter));
    return {
      ...v,
      lat,
      lng,
      speedKmh,
      headingDeg: computeHeadingDeg(originLat, originLng, targetLat, targetLng),
      odometerKm: v.odometerKm + Math.round(speedKmh / 36),
      routeOriginLat: originLat,
      routeOriginLng: originLng,
      routeTargetLat: targetLat,
      routeTargetLng: targetLng,
      routePhase: Number(nextPhase.toFixed(4)),
      lastPingAt: nowIso,
    };
  });
  return {
    ...state,
    vehicles: nextVehicles,
    lastTickAt: nowIso,
  };
}

export function filterVehiclesByScope(
  vehicles: FleetVehicle[],
  role: FleetRole,
  scopedEntityId: string | null
): FleetVehicle[] {
  if (role === 'admin' || role === 'global' || role === 'technician') {
    return vehicles;
  }
  if (!scopedEntityId) {
    return [];
  }
  return vehicles.filter((v) => v.entityId === scopedEntityId);
}

export function filterByEntityScope<T extends { entityId: string }>(
  items: T[],
  role: FleetRole,
  scopedEntityId: string | null
): T[] {
  if (role === 'admin' || role === 'global' || role === 'technician') {
    return items;
  }
  if (!scopedEntityId) {
    return [];
  }
  return items.filter((item) => item.entityId === scopedEntityId);
}

export function evaluateImmobilizationGuard(params: {
  vehicle: FleetVehicle;
  role: FleetRole;
  action: 'lock' | 'unlock';
  confirmed: boolean;
  reason?: string;
}): { allowed: boolean; error?: string } {
  if (params.role !== 'admin') {
    return {
      allowed: false,
      error: 'Only the lead administrator (DMC/MG) can approve this critical command.',
    };
  }
  if (!params.confirmed) {
    return {
      allowed: false,
      error: 'Explicit double confirmation is required before execution.',
    };
  }
  if (params.action === 'lock' && params.vehicle.speedKmh > 0) {
    return {
      allowed: false,
      error: `Moving cutoff prohibited: vehicle is currently traveling at ${params.vehicle.speedKmh} km/h. Restart inhibition is only allowed when stopped (0 km/h).`,
    };
  }
  if (params.action === 'lock' && (!params.reason || params.reason.trim().length < 5)) {
    return {
      allowed: false,
      error: 'Please enter a reason (at least 5 characters) for the audit log.',
    };
  }
  return { allowed: true };
}

export function computeFleetKpis(vehicles: FleetVehicle[], alerts: FleetAlert[]) {
  const total = vehicles.length;
  const moving = vehicles.filter((v) => v.status === 'moving').length;
  const idle = vehicles.filter((v) => v.status === 'idle').length;
  const stopped = vehicles.filter((v) => v.status === 'stopped').length;
  const offline = vehicles.filter((v) => v.status === 'offline').length;
  const online = total - offline;
  const availabilityPct = total > 0 ? Number(((online / total) * 100).toFixed(1)) : 0;
  const avgFuelL100 =
    total > 0
      ? Number(
          (vehicles.reduce((sum, v) => sum + v.consumptionL100, 0) / total).toFixed(1)
        )
      : 0;
  const utilizationPct =
    total > 0 ? Number((((moving + idle) / total) * 100).toFixed(1)) : 0;
  const openAlerts = alerts.filter((a) => a.status === 'open').length;
  const criticalAlerts = alerts.filter(
    (a) => a.status !== 'resolved' && a.severity === 'critical'
  ).length;
  const lockedCount = vehicles.filter((v) => v.lockStatus === 'locked').length;
  const keylessCount = vehicles.filter((v) => !v.iButtonSerial).length;
  return {
    total,
    moving,
    idle,
    stopped,
    offline,
    online,
    availabilityPct,
    avgFuelL100,
    utilizationPct,
    openAlerts,
    criticalAlerts,
    lockedCount,
    keylessCount,
  };
}

export function computeEntityBreakdown(
  entities: FleetEntity[],
  vehicles: FleetVehicle[],
  alerts: FleetAlert[]
) {
  return entities.map((entity) => {
    const list = vehicles.filter((v) => v.entityId === entity.id);
    const active = list.filter((v) => v.status === 'moving' || v.status === 'idle').length;
    const online = list.filter((v) => v.status !== 'offline').length;
    const entAlerts = alerts.filter((a) => a.entityId === entity.id && a.status !== 'resolved').length;
    const avgFuel =
      list.length > 0
        ? Number((list.reduce((s, v) => s + v.consumptionL100, 0) / list.length).toFixed(1))
        : 0;
    const totalKm = list.reduce((s, v) => s + Math.round(v.odometerKm / 100), 0);
    return {
      entityId: entity.id,
      code: entity.code,
      name: entity.name,
      hubCity: entity.hubCity,
      vehicleCount: list.length,
      activeCount: active,
      availabilityPct: list.length > 0 ? Number(((online / list.length) * 100).toFixed(1)) : 0,
      utilizationPct: list.length > 0 ? Number(((active / list.length) * 100).toFixed(1)) : 0,
      avgFuelL100: avgFuel,
      monthlyKm: totalKm,
      openAlerts: entAlerts,
    };
  });
}

export function computeDriverRanking(drivers: FleetDriver[], limit = 10) {
  return [...drivers]
    .sort((a, b) => b.totalInfractions - a.totalInfractions || a.ecoScore - b.ecoScore)
    .slice(0, limit);
}

export function computeContractualPenalties(tickets: FleetSupportTicket[]) {
  let rawTotalEur = 0;
  let overdueCount = 0;
  for (const t of tickets) {
    if (t.status !== 'resolved' && t.elapsedBusinessDays > t.slaBusinessDays) {
      overdueCount += 1;
      rawTotalEur += (t.elapsedBusinessDays - t.slaBusinessDays) * t.dailyPenaltyEur;
    }
  }
  const monthlyContractCapEur = 1200;
  return {
    overdueCount,
    rawTotalEur,
    cappedTotalEur: Math.min(rawTotalEur, monthlyContractCapEur),
    monthlyContractCapEur,
  };
}

export function computeVehicleTripHistory(
  vehicle: FleetVehicle,
  driver: FleetDriver | null,
  period: '24h' | '7d' | '30d'
): FleetVehicleHistoryPayload {
  const periodHours = period === '24h' ? 24 : period === '7d' ? 24 * 7 : 24 * 30;
  const cutoffMs = Date.now() - periodHours * 3_600_000;
  const recordedInPeriod = (vehicle.recordedTrack ?? []).filter((pt) => {
    const t = Date.parse(pt.timestamp);
    return Number.isFinite(t) && t >= cutoffMs;
  });

  if (recordedInPeriod.length >= 2) {
    const points: FleetTripPoint[] = recordedInPeriod.map((pt, i) => ({
      index: i,
      timestamp: pt.timestamp,
      lat: pt.lat,
      lng: pt.lng,
      speedKmh: pt.speedKmh,
      engineOn: pt.ignitionOn,
      label: new Date(pt.timestamp).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    }));

    let totalDistanceKm = 0;
    let drivingDurationMin = 0;
    let idleDurationMin = 0;
    let maxSpeedKmh = 0;
    let movingSpeedSum = 0;
    let movingCount = 0;

    const segments: FleetTripSegment[] = [];
    let currentType: 'trip' | 'stop' = points[0].speedKmh >= 3 ? 'trip' : 'stop';
    let segStartIdx = 0;
    let segDistanceKm = 0;
    let segMaxSpeed = points[0].speedKmh;
    let segSpeedSum = points[0].speedKmh >= 3 ? points[0].speedKmh : 0;
    let segMovingPts = points[0].speedKmh >= 3 ? 1 : 0;

    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i];
      if (pt.speedKmh > maxSpeedKmh) maxSpeedKmh = pt.speedKmh;
      if (pt.speedKmh >= 3) {
        movingSpeedSum += pt.speedKmh;
        movingCount += 1;
      }

      if (i > 0) {
        const prev = points[i - 1];
        const stepKm = haversineDistanceKm(prev.lat, prev.lng, pt.lat, pt.lng);
        const dtMin = Math.max(0.1, (Date.parse(pt.timestamp) - Date.parse(prev.timestamp)) / 60_000);
        if (stepKm < 250) {
          totalDistanceKm += stepKm;
        }
        if (prev.speedKmh >= 3 || pt.speedKmh >= 3) {
          drivingDurationMin += dtMin;
        } else if (pt.engineOn) {
          idleDurationMin += dtMin;
        }

        const ptType: 'trip' | 'stop' = pt.speedKmh >= 3 ? 'trip' : 'stop';
        if (ptType !== currentType) {
          const segStartPt = points[segStartIdx];
          const segEndPt = points[i - 1];
          const segDur = Math.max(
            1,
            Math.round((Date.parse(segEndPt.timestamp) - Date.parse(segStartPt.timestamp)) / 60_000)
          );
          segments.push({
            id: `seg-real-${segments.length + 1}`,
            type: currentType,
            startTime: segStartPt.label,
            endTime: segEndPt.label,
            durationMin: segDur,
            distanceKm: currentType === 'trip' ? Number(segDistanceKm.toFixed(2)) : 0,
            maxSpeedKmh: currentType === 'trip' ? segMaxSpeed : 0,
            avgSpeedKmh:
              currentType === 'trip' && segMovingPts > 0 ? Math.round(segSpeedSum / segMovingPts) : 0,
            startLabel: `${segStartPt.lat.toFixed(4)}, ${segStartPt.lng.toFixed(4)}`,
            endLabel: `${segEndPt.lat.toFixed(4)}, ${segEndPt.lng.toFixed(4)}`,
          });
          currentType = ptType;
          segStartIdx = i;
          segDistanceKm = 0;
          segMaxSpeed = pt.speedKmh;
          segSpeedSum = pt.speedKmh >= 3 ? pt.speedKmh : 0;
          segMovingPts = pt.speedKmh >= 3 ? 1 : 0;
        } else {
          if (stepKm < 250) segDistanceKm += stepKm;
          if (pt.speedKmh > segMaxSpeed) segMaxSpeed = pt.speedKmh;
          if (pt.speedKmh >= 3) {
            segSpeedSum += pt.speedKmh;
            segMovingPts += 1;
          }
        }
      }
    }

    const lastStart = points[segStartIdx];
    const lastEnd = points[points.length - 1];
    segments.push({
      id: `seg-real-${segments.length + 1}`,
      type: currentType,
      startTime: lastStart.label,
      endTime: lastEnd.label,
      durationMin: Math.max(
        1,
        Math.round((Date.parse(lastEnd.timestamp) - Date.parse(lastStart.timestamp)) / 60_000)
      ),
      distanceKm: currentType === 'trip' ? Number(segDistanceKm.toFixed(2)) : 0,
      maxSpeedKmh: currentType === 'trip' ? segMaxSpeed : 0,
      avgSpeedKmh:
        currentType === 'trip' && segMovingPts > 0 ? Math.round(segSpeedSum / segMovingPts) : 0,
      startLabel: `${lastStart.lat.toFixed(4)}, ${lastStart.lng.toFixed(4)}`,
      endLabel: `${lastEnd.lat.toFixed(4)}, ${lastEnd.lng.toFixed(4)}`,
    });

    const roundedDist = Number(totalDistanceKm.toFixed(2));
    const roundedDriving = Math.max(1, Math.round(drivingDurationMin));
    const roundedIdle = Math.round(idleDurationMin);
    return {
      vehicleId: vehicle.id,
      vehiclePlate: vehicle.plate,
      period,
      driverName: driver?.fullName ?? null,
      telemetrySource: 'recorded',
      summary: {
        totalDistanceKm: roundedDist,
        drivingDurationMin: roundedDriving,
        idleDurationMin: roundedIdle,
        engineHours: Number(((roundedDriving + roundedIdle) / 60).toFixed(2)),
        maxSpeedKmh,
        avgSpeedKmh: movingCount > 0 ? Math.round(movingSpeedSum / movingCount) : 0,
        estimatedFuelL: Number(((roundedDist * vehicle.consumptionL100) / 100).toFixed(2)),
        stopCount: segments.filter((s) => s.type === 'stop').length,
      },
      segments,
      points,
    };
  }

  const multiplier = period === '24h' ? 1 : period === '7d' ? 5 : 14;
  const pointCount = 24;
  const points: FleetTripPoint[] = [];
  const baseTime = Date.now() - 1000 * 60 * 60 * (period === '24h' ? 12 : period === '7d' ? 72 : 240);
  const stepMs = (1000 * 60 * 60 * (period === '24h' ? 12 : period === '7d' ? 72 : 240)) / (pointCount - 1);

  let maxSpeedKmh = 0;
  let movingSum = 0;
  let movingCount = 0;
  let idleCount = 0;

  for (let i = 0; i < pointCount; i += 1) {
    const t = i / (pointCount - 1);
    const lat = Number(
      (vehicle.routeOriginLat + (vehicle.routeTargetLat - vehicle.routeOriginLat) * t + Math.sin(i * 0.6) * 0.14).toFixed(4)
    );
    const lng = Number(
      (vehicle.routeOriginLng + (vehicle.routeTargetLng - vehicle.routeOriginLng) * t + Math.cos(i * 0.5) * 0.18).toFixed(4)
    );
    const isStop = i === 0 || i === 7 || i === 8 || i === 15 || i === pointCount - 1;
    const isIdle = i === 7 || i === 15;
    const speedKmh = isStop
      ? 0
      : Math.round(48 + Math.abs(Math.sin(i * 0.8 + vehicle.odometerKm * 0.01)) * 66);
    if (speedKmh > maxSpeedKmh) maxSpeedKmh = speedKmh;
    if (speedKmh > 0) {
      movingSum += speedKmh;
      movingCount += 1;
    } else if (isIdle) {
      idleCount += 1;
    }
    const ts = new Date(baseTime + i * stepMs);
    const label = ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    points.push({
      index: i,
      timestamp: ts.toISOString(),
      lat,
      lng,
      speedKmh,
      engineOn: !isStop || isIdle,
      label,
    });
  }

  const avgSpeedKmh = movingCount > 0 ? Math.round(movingSum / movingCount) : 0;
  const totalDistanceKm = Math.round((movingCount * 14.5 + 18) * multiplier);
  const drivingDurationMin = Math.round((totalDistanceKm / Math.max(35, avgSpeedKmh)) * 60);
  const idleDurationMin = (idleCount * 18 + 12) * Math.max(1, Math.round(multiplier * 0.7));
  const engineHours = Number(((drivingDurationMin + idleDurationMin) / 60).toFixed(1));
  const estimatedFuelL = Number(((totalDistanceKm * vehicle.consumptionL100) / 100).toFixed(1));

  const segments: FleetTripSegment[] = [
    {
      id: 'seg-1',
      type: 'trip',
      startTime: points[0].label,
      endTime: points[6].label,
      durationMin: Math.round(drivingDurationMin * 0.34),
      distanceKm: Math.round(totalDistanceKm * 0.34),
      maxSpeedKmh: Math.min(maxSpeedKmh, 112),
      avgSpeedKmh,
      startLabel: 'Departure depot',
      endLabel: 'Service point A',
    },
    {
      id: 'seg-2',
      type: 'stop',
      startTime: points[7].label,
      endTime: points[8].label,
      durationMin: Math.round(idleDurationMin * 0.55),
      distanceKm: 0,
      maxSpeedKmh: 0,
      avgSpeedKmh: 0,
      startLabel: 'Service point A',
      endLabel: 'Idle stop / check',
    },
    {
      id: 'seg-3',
      type: 'trip',
      startTime: points[9].label,
      endTime: points[14].label,
      durationMin: Math.round(drivingDurationMin * 0.36),
      distanceKm: Math.round(totalDistanceKm * 0.36),
      maxSpeedKmh,
      avgSpeedKmh: Math.max(36, avgSpeedKmh + 4),
      startLabel: 'Service point A',
      endLabel: 'Logistics zone B',
    },
    {
      id: 'seg-4',
      type: 'stop',
      startTime: points[15].label,
      endTime: points[16].label,
      durationMin: Math.round(idleDurationMin * 0.45),
      distanceKm: 0,
      maxSpeedKmh: 0,
      avgSpeedKmh: 0,
      startLabel: 'Logistics zone B',
      endLabel: 'Delivery stop / break',
    },
    {
      id: 'seg-5',
      type: 'trip',
      startTime: points[16].label,
      endTime: points[pointCount - 1].label,
      durationMin: Math.round(drivingDurationMin * 0.3),
      distanceKm: Math.max(1, totalDistanceKm - Math.round(totalDistanceKm * 0.7)),
      maxSpeedKmh: Math.max(60, maxSpeedKmh - 8),
      avgSpeedKmh: Math.max(34, avgSpeedKmh - 3),
      startLabel: 'Logistics zone B',
      endLabel: 'Return to hub',
    },
  ];

  return {
    vehicleId: vehicle.id,
    vehiclePlate: vehicle.plate,
    period,
    driverName: driver?.fullName ?? null,
    telemetrySource: 'baseline',
    summary: {
      totalDistanceKm,
      drivingDurationMin,
      idleDurationMin,
      engineHours,
      maxSpeedKmh,
      avgSpeedKmh,
      estimatedFuelL,
      stopCount: segments.filter((s) => s.type === 'stop').length,
    },
    segments,
    points,
  };
}

export interface TelemetryImportDefaults {
  vehicleId?: string;
  plate?: string;
  trackerSerial?: string;
  deviceImei?: string;
  simIccid?: string;
  simPhoneNumber?: string;
  networkType?: string;
  source?: Exclude<FleetTrackingSource, 'simulated'>;
}

export type TelemetryImportParseResult =
  | {
      ok: true;
      detectedFormat: FleetImportFormat;
      frames: IncomingTelemetryFrame[];
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

function parseNmeaCoord(raw: string, hemi: string): number | null {
  if (!raw || !hemi) return null;
  const val = Number(raw);
  if (!Number.isFinite(val)) return null;
  const deg = Math.floor(val / 100);
  const min = val - deg * 100;
  let dec = deg + min / 60;
  const upper = hemi.trim().toUpperCase();
  if (upper === 'S' || upper === 'W') dec = -dec;
  return Number.isFinite(dec) ? Number(dec.toFixed(6)) : null;
}

function parseNmeaTimestamp(timeStr?: string, dateStr?: string): string | null {
  if (!timeStr || timeStr.length < 6) return null;
  const hh = Number(timeStr.slice(0, 2));
  const mm = Number(timeStr.slice(2, 4));
  const ss = Math.floor(Number(timeStr.slice(4, 6)));
  if (![hh, mm, ss].every((n) => Number.isFinite(n))) return null;
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth();
  let day = now.getUTCDate();
  if (dateStr && /^\d{6}$/.test(dateStr)) {
    day = Number(dateStr.slice(0, 2));
    month = Number(dateStr.slice(2, 4)) - 1;
    year = 2000 + Number(dateStr.slice(4, 6));
  }
  const dt = new Date(Date.UTC(year, month, day, hh, mm, ss));
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

function splitDelimitedLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function attachDefaults(
  partial: Omit<IncomingTelemetryFrame, 'source'> & { source?: IncomingTelemetryFrame['source'] },
  defaults?: TelemetryImportDefaults
): IncomingTelemetryFrame {
  return {
    ...partial,
    vehicleId: partial.vehicleId ?? defaults?.vehicleId,
    plate: partial.plate ?? defaults?.plate,
    trackerSerial: partial.trackerSerial ?? defaults?.trackerSerial,
    deviceImei: partial.deviceImei ?? defaults?.deviceImei,
    simIccid: partial.simIccid ?? defaults?.simIccid,
    simPhoneNumber: partial.simPhoneNumber ?? defaults?.simPhoneNumber,
    networkType: partial.networkType ?? defaults?.networkType,
    source: partial.source ?? defaults?.source ?? 'gps_import',
  };
}

export function parseImportedTelemetryPayload(
  rawText: string,
  formatHint: 'auto' | FleetImportFormat = 'auto',
  defaults?: TelemetryImportDefaults
): TelemetryImportParseResult {
  const text = rawText.trim();
  if (!text) {
    return { ok: false, error: 'Empty GPS payload. Upload a file or paste coordinates.' };
  }

  const warnings: string[] = [];
  let format: FleetImportFormat;

  if (formatHint !== 'auto') {
    format = formatHint;
  } else if (text.startsWith('{') || text.startsWith('[')) {
    format = 'json';
  } else if (/<gpx[\s>]/i.test(text) || /<trkpt[\s>]/i.test(text) || /<wpt[\s>]/i.test(text)) {
    format = 'gpx';
  } else if (/<kml[\s>]/i.test(text) || /<coordinates>/i.test(text)) {
    format = 'kml';
  } else if (/^\$(GP|GN|GL|GA)(RMC|GGA|VTG)/im.test(text)) {
    format = 'nmea';
  } else if (
    text.includes('\n') &&
    /(lat|latitude|lng|lon|longitude)/i.test(text.split(/\r?\n/)[0] || '')
  ) {
    format = 'csv';
  } else if (text.split(/\r?\n/).length > 1 && /^[^,\t;]+[,\t;][^,\t;]+/.test(text) && !/https?:\/\//i.test(text) && !/lat\s*[:=]/i.test(text)) {
    format = 'csv';
  } else {
    format = 'sms';
  }

  const frames: IncomingTelemetryFrame[] = [];

  if (format === 'nmea') {
    const lines = text.split(/\r?\n/);
    let lastSatellites: number | null = null;
    for (const rawLine of lines) {
      const line = rawLine.trim().replace(/\*[0-9A-Fa-f]{2}$/, '');
      if (!line.startsWith('$')) continue;
      const parts = line.split(',');
      const talkerType = parts[0].slice(3).toUpperCase();
      if (talkerType === 'GGA' && parts.length >= 8) {
        const sat = Number(parts[7]);
        if (Number.isFinite(sat)) lastSatellites = sat;
        const lat = parseNmeaCoord(parts[2], parts[3]);
        const lng = parseNmeaCoord(parts[4], parts[5]);
        if (lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          // Only synthesize standalone point from GGA if no RMC exists at same time; keep satellite metadata
          if (!lines.some((l) => l.includes('RMC,'))) {
            frames.push(
              attachDefaults(
                {
                  lat,
                  lng,
                  satellites: lastSatellites,
                  timestamp: parseNmeaTimestamp(parts[1]),
                  networkType: 'NMEA Receiver',
                },
                defaults
              )
            );
          }
        }
      } else if (talkerType === 'RMC' && parts.length >= 10) {
        if (parts[2]?.toUpperCase() === 'V') continue;
        const lat = parseNmeaCoord(parts[3], parts[4]);
        const lng = parseNmeaCoord(parts[5], parts[6]);
        if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          continue;
        }
        const knots = Number(parts[7]);
        const speedKmh = Number.isFinite(knots) ? Math.round(knots * 1.852) : 0;
        const course = Number(parts[8]);
        const headingDeg = Number.isFinite(course) ? Math.round(course) : null;
        frames.push(
          attachDefaults(
            {
              lat,
              lng,
              speedKmh,
              headingDeg,
              satellites: lastSatellites,
              ignitionOn: speedKmh > 0,
              timestamp: parseNmeaTimestamp(parts[1], parts[9]),
              networkType: 'NMEA Receiver',
            },
            defaults
          )
        );
      }
    }
  } else if (format === 'gpx') {
    const ptRegex = /<(?:trkpt|wpt|rtept)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|wpt|rtept)>|<(?:trkpt|wpt|rtept)\b([^>]*)\/>/gi;
    let match: RegExpExecArray | null;
    while ((match = ptRegex.exec(text)) !== null) {
      const attrs = match[1] || match[3] || '';
      const body = match[2] || '';
      const latM = attrs.match(/lat=["'](-?\d+(?:\.\d+)?)["']/i);
      const lonM = attrs.match(/lon=["'](-?\d+(?:\.\d+)?)["']/i);
      if (!latM || !lonM) continue;
      const lat = Number(latM[1]);
      const lng = Number(lonM[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        continue;
      }
      const timeM = body.match(/<time>([^<]+)<\/time>/i);
      const speedM = body.match(/<(?:speed|gpxtpx:speed)>([^<]+)<\/(?:speed|gpxtpx:speed)>/i);
      const courseM = body.match(/<course>([^<]+)<\/course>/i);
      const satM = body.match(/<sat>([^<]+)<\/sat>/i);
      const rawSpeed = speedM ? Number(speedM[1]) : null;
      const speedKmh = rawSpeed !== null && Number.isFinite(rawSpeed) ? Math.round(rawSpeed * 3.6) : null;
      const headingDeg = courseM && Number.isFinite(Number(courseM[1])) ? Math.round(Number(courseM[1])) : null;
      const satellites = satM && Number.isFinite(Number(satM[1])) ? Math.round(Number(satM[1])) : null;
      frames.push(
        attachDefaults(
          {
            lat,
            lng,
            speedKmh,
            headingDeg,
            satellites,
            timestamp: timeM ? timeM[1].trim() : null,
            networkType: 'GPX Import',
          },
          defaults
        )
      );
    }
  } else if (format === 'kml') {
    const coordBlocks = text.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/gi);
    const whenMatches = Array.from(text.matchAll(/<when>([^<]+)<\/when>/gi)).map((m) => m[1].trim());
    let idx = 0;
    for (const block of coordBlocks) {
      const tuples = block[1].trim().split(/\s+/);
      for (const tuple of tuples) {
        const parts = tuple.split(',');
        if (parts.length < 2) continue;
        const lng = Number(parts[0]);
        const lat = Number(parts[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          continue;
        }
        frames.push(
          attachDefaults(
            {
              lat,
              lng,
              timestamp: whenMatches[idx] ?? null,
              networkType: 'KML Import',
            },
            defaults
          )
        );
        idx += 1;
      }
    }
  } else if (format === 'json') {
    try {
      const parsed = JSON.parse(text) as unknown;
      let items: Array<Record<string, unknown>> = [];
      if (Array.isArray(parsed)) {
        items = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.frames)) {
          items = obj.frames.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
        } else if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
          for (const feat of obj.features as Array<Record<string, unknown>>) {
            const geom = feat?.geometry as { type?: string; coordinates?: unknown } | undefined;
            const props = (feat?.properties ?? {}) as Record<string, unknown>;
            if (geom?.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
              items.push({ ...props, lng: geom.coordinates[0], lat: geom.coordinates[1] });
            } else if (geom?.type === 'LineString' && Array.isArray(geom.coordinates)) {
              for (const coord of geom.coordinates as unknown[]) {
                if (Array.isArray(coord) && coord.length >= 2) {
                  items.push({ ...props, lng: coord[0], lat: coord[1] });
                }
              }
            }
          }
        } else if (obj.lat !== undefined || obj.latitude !== undefined) {
          items = [obj];
        }
      }
      for (const item of items) {
        const lat = Number(item.lat ?? item.latitude);
        const lng = Number(item.lng ?? item.lon ?? item.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          continue;
        }
        const spd = item.speedKmh ?? item.speed;
        const speedKmh = spd !== undefined && spd !== null && Number.isFinite(Number(spd)) ? Number(spd) : null;
        frames.push(
          attachDefaults(
            {
              lat,
              lng,
              speedKmh,
              headingDeg:
                item.headingDeg !== undefined || item.heading !== undefined
                  ? Number(item.headingDeg ?? item.heading)
                  : null,
              batteryPct: item.batteryPct !== undefined ? Number(item.batteryPct) : null,
              gsmSignalPct: item.gsmSignalPct !== undefined ? Number(item.gsmSignalPct) : null,
              satellites: item.satellites !== undefined ? Number(item.satellites) : null,
              iButtonSerial: typeof item.iButtonSerial === 'string' ? item.iButtonSerial : undefined,
              plate: typeof item.plate === 'string' ? item.plate : undefined,
              deviceImei: typeof item.imei === 'string' ? item.imei : typeof item.deviceImei === 'string' ? item.deviceImei : undefined,
              simIccid: typeof item.iccid === 'string' ? item.iccid : typeof item.simIccid === 'string' ? item.simIccid : undefined,
              simPhoneNumber: typeof item.simPhone === 'string' ? item.simPhone : typeof item.phone === 'string' ? item.phone : undefined,
              timestamp: typeof item.timestamp === 'string' ? item.timestamp : null,
              networkType: typeof item.networkType === 'string' ? item.networkType : 'JSON Import',
            },
            defaults
          )
        );
      }
    } catch {
      return { ok: false, error: 'Invalid JSON/GeoJSON.' };
    }
  } else if (format === 'csv') {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      return { ok: false, error: 'Empty CSV file.' };
    }
    const first = lines[0];
    const sep = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
    const firstCols = splitDelimitedLine(first, sep).map((c) => c.toLowerCase());
    const hasHeader = firstCols.some((c) => /^(lat|latitude|lng|lon|longitude|speed|vitesse|timestamp|date|time|plate|imei|iccid|sim)/.test(c));
    const headers = hasHeader ? firstCols : ['lat', 'lng', 'speed', 'timestamp'];
    const startIdx = hasHeader ? 1 : 0;

    const colIndex = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));
    const latIdx = colIndex(['lat', 'latitude', 'y']);
    const lngIdx = colIndex(['lng', 'lon', 'longitude', 'long', 'x']);
    const speedIdx = colIndex(['speed', 'speedkmh', 'speed_kmh', 'vitesse']);
    const headingIdx = colIndex(['heading', 'headingdeg', 'course', 'cap', 'bearing']);
    const tsIdx = colIndex(['timestamp', 'time', 'date', 'datetime', 'ts']);
    const plateIdx = colIndex(['plate', 'immatriculation', 'vehicleplate']);
    const imeiIdx = colIndex(['imei', 'deviceimei', 'tracker', 'trackerserial']);
    const iccidIdx = colIndex(['iccid', 'simiccid', 'sim']);
    const phoneIdx = colIndex(['phone', 'simphone', 'msisdn', 'tel']);
    const battIdx = colIndex(['battery', 'batterypct', 'batt']);
    const gsmIdx = colIndex(['gsm', 'gsmsignalpct', 'rssi', 'signal']);
    const satIdx = colIndex(['sat', 'satellites']);
    const ibuttonIdx = colIndex(['ibutton', 'ibuttonserial']);

    if (latIdx === -1 || lngIdx === -1) {
      return { ok: false, error: 'Latitude (lat) and longitude (lng/lon) columns not found in CSV.' };
    }

    for (let i = startIdx; i < lines.length; i += 1) {
      const cols = splitDelimitedLine(lines[i], sep);
      const lat = Number((cols[latIdx] || '').replace(',', '.'));
      const lng = Number((cols[lngIdx] || '').replace(',', '.'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        warnings.push(`Row ${i + 1} skipped (invalid coordinates).`);
        continue;
      }
      const rawSpd = speedIdx >= 0 && cols[speedIdx] ? Number(cols[speedIdx].replace(',', '.')) : null;
      const rawHead = headingIdx >= 0 && cols[headingIdx] ? Number(cols[headingIdx].replace(',', '.')) : null;
      const rawBatt = battIdx >= 0 && cols[battIdx] ? Number(cols[battIdx]) : null;
      const rawGsm = gsmIdx >= 0 && cols[gsmIdx] ? Number(cols[gsmIdx]) : null;
      const rawSat = satIdx >= 0 && cols[satIdx] ? Number(cols[satIdx]) : null;

      frames.push(
        attachDefaults(
          {
            lat,
            lng,
            speedKmh: rawSpd !== null && Number.isFinite(rawSpd) ? rawSpd : null,
            headingDeg: rawHead !== null && Number.isFinite(rawHead) ? rawHead : null,
            batteryPct: rawBatt !== null && Number.isFinite(rawBatt) ? rawBatt : null,
            gsmSignalPct: rawGsm !== null && Number.isFinite(rawGsm) ? rawGsm : null,
            satellites: rawSat !== null && Number.isFinite(rawSat) ? rawSat : null,
            plate: plateIdx >= 0 && cols[plateIdx] ? cols[plateIdx] : undefined,
            deviceImei: imeiIdx >= 0 && cols[imeiIdx] ? cols[imeiIdx] : undefined,
            simIccid: iccidIdx >= 0 && cols[iccidIdx] ? cols[iccidIdx] : undefined,
            simPhoneNumber: phoneIdx >= 0 && cols[phoneIdx] ? cols[phoneIdx] : undefined,
            iButtonSerial: ibuttonIdx >= 0 && cols[ibuttonIdx] ? cols[ibuttonIdx] : undefined,
            timestamp: tsIdx >= 0 && cols[tsIdx] ? cols[tsIdx] : null,
            networkType: 'CSV Import',
          },
          defaults
        )
      );
    }
  } else {
    // SMS / Phone text line-by-line parser (e.g. "lat:48.8566 lon:2.3522 spd:68", "48.8566, 2.3522", or Maps URL)
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      let lat: number | null = null;
      let lng: number | null = null;

      const taggedLat = line.match(/lat(?:itude)?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i);
      const taggedLon = line.match(/(?:lon|lng|longitude)\s*[:=]\s*(-?\d+(?:\.\d+)?)/i);
      if (taggedLat && taggedLon) {
        lat = Number(taggedLat[1]);
        lng = Number(taggedLon[1]);
      } else {
        const pairMatch = line.match(/(-?\d{1,2}\.\d{2,})\s*[,;\s/]\s*(-?\d{1,3}\.\d{2,})/);
        if (pairMatch) {
          lat = Number(pairMatch[1]);
          lng = Number(pairMatch[2]);
        }
      }

      if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        continue;
      }

      const spdMatch = line.match(/(?:spd|speed|vit(?:esse)?)\s*[:=]\s*(\d+(?:\.\d+)?)/i);
      const battMatch = line.match(/(?:bat(?:t(?:ery)?)?)\s*[:=]\s*(\d{1,3})/i);
      const gsmMatch = line.match(/(?:gsm|sig(?:nal)?)\s*[:=]\s*(\d{1,3})/i);
      const imeiMatch = line.match(/imei\s*[:=]\s*([A-Z0-9-]{6,24})/i);
      const plateMatch = line.match(/(?:plate|plaque)\s*[:=]\s*([A-Z0-9-]{4,20})/i);

      frames.push(
        attachDefaults(
          {
            lat,
            lng,
            speedKmh: spdMatch ? Number(spdMatch[1]) : 0,
            batteryPct: battMatch ? Number(battMatch[1]) : null,
            gsmSignalPct: gsmMatch ? Number(gsmMatch[1]) : null,
            deviceImei: imeiMatch ? imeiMatch[1] : undefined,
            plate: plateMatch ? plateMatch[1] : undefined,
            note: `Entry / SMS: ${line.slice(0, 120)}`,
            networkType: 'SMS / Phone',
            source: defaults?.source ?? 'mobile_gps',
          },
          defaults
        )
      );
    }
  }

  if (frames.length === 0) {
    return {
      ok: false,
      error: `No valid GPS coordinates detected (parsed format: ${format.toUpperCase()}).`,
    };
  }

  // Ensure chronological order when timestamps are provided so trip tracks compute accurately
  const hasAnyTimestamp = frames.some((f) => Boolean(f.timestamp));
  if (hasAnyTimestamp) {
    frames.sort((a, b) => {
      const ta = a.timestamp ? Date.parse(a.timestamp) : 0;
      const tb = b.timestamp ? Date.parse(b.timestamp) : 0;
      return ta - tb;
    });
  }

  return {
    ok: true,
    detectedFormat: format,
    frames: frames.slice(0, 360),
    warnings,
  };
}

