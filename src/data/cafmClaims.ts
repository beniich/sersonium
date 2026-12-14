export type ClaimCategory = string;
export type ClaimImpact = 'critical' | 'high' | 'medium' | 'low';
export type ClaimUrgency = 'immediate' | 'urgent' | 'normal' | 'planned';
export type ClaimPriority = 'P1' | 'P2' | 'P3' | 'P4';
export type ClaimStatus =
  | 'NEW'
  | 'TRIAGED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'RESOLVED'
  | 'CLOSED';

export interface ClaimEvent {
  id: string;
  at: string;
  actor: string;
  kind: 'created' | 'status' | 'assignment' | 'comment' | 'work_order' | 'ai_triage' | 'sla';
  message: string;
}

export interface ClaimAiTriage {
  analyzedAt: string;
  recommendedPriority: ClaimPriority;
  probableCause: string;
  recommendedTrade: string;
  estimatedHours: number;
  checklist: string[];
  model: string;
}

export interface CafmClaim {
  id: string;
  reference: string;
  tenantId: string;
  title: string;
  description: string;
  category: ClaimCategory;
  priority: ClaimPriority;
  impact: ClaimImpact;
  urgency: ClaimUrgency;
  status: ClaimStatus;
  siteName: string;
  building: string;
  floor: string;
  zone: string;
  assetTag: string;
  assetName: string;
  requesterName: string;
  requesterEmail: string;
  assigneeName: string | null;
  assigneeTeam: string | null;
  workOrderId: string | null;
  estimatedCostEur: number;
  actualCostEur: number;
  slaResponseMinutes: number;
  slaResolutionHours: number;
  slaResponseDueAt: string;
  slaResolutionDueAt: string;
  respondedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  escalated: boolean;
  rootCause: string;
  resolutionNotes: string;
  csatRating: number | null;
  aiTriage: ClaimAiTriage | null;
  history: ClaimEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface ClaimsKpiSummary {
  totalCount: number;
  openCount: number;
  p1OpenCount: number;
  slaBreachedCount: number;
  slaCompliancePct: number;
  avgResolutionHours: number;
  workOrdersCount: number;
  totalEstimatedCostEur: number;
  totalActualCostEur: number;
}

export interface CafmRubriqueConfig {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultTeam: string | null;
  defaultPriority: ClaimPriority;
  slaOverrideHours: number | null;
  active: boolean;
  order: number;
}

export interface CafmSiteConfig {
  id: string;
  siteName: string;
  buildings: string[];
  floors: string[];
  active: boolean;
}

export interface CafmTeamConfig {
  id: string;
  team: string;
  lead: string;
  active: boolean;
}

export interface CafmSlaRule {
  label: string;
  responseMinutes: number;
  resolutionHours: number;
}

export interface CafmDefaultParams {
  defaultCategory: string;
  defaultSite: string;
  defaultTeam: string | null;
  defaultPriority: ClaimPriority;
  defaultImpact: ClaimImpact;
  defaultUrgency: ClaimUrgency;
  defaultSlaHours: number | null;
}

export interface CafmSettings {
  rubriques: CafmRubriqueConfig[];
  sites: CafmSiteConfig[];
  teams: CafmTeamConfig[];
  slaRules: Record<ClaimPriority, CafmSlaRule>;
  defaults: CafmDefaultParams;
  approvalThresholdEur: number;
  autoEscalateP1: boolean;
  allowManualPriorityOverride: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

export const CLAIM_CATEGORIES: ClaimCategory[] = [
  'HVAC & Climate Control',
  'Electrical & Main Switchgear',
  'Plumbing & Piping',
  'Fire Safety / FAS',
  'Elevators & Access',
  'Building & Envelope',
  'IT & BMS / IoT',
  'Cleaning & Hygiene',
];

export const CLAIM_SITES: Array<{
  siteName: string;
  buildings: string[];
  floors: string[];
}> = [
  {
    siteName: 'Paris-La Défense Campus',
    buildings: ['Horizon Tower A', 'Atrium Building B', 'North Technical Annex'],
    floors: ['B2', 'B1', 'GF', 'L+01', 'L+04', 'L+08', 'L+12', 'Roof'],
  },
  {
    siteName: 'Lyon-Gerland Industrial Site',
    buildings: ['Production Hall C1', 'South Logistics Center', 'R&D Laboratory'],
    floors: ['GF', 'Mezzanine', 'L+01', 'L+02', 'Technical Room'],
  },
  {
    siteName: 'Marseille-Euromed Tertiary Hub',
    buildings: ['Mediterranean Building', 'Reception & Conference Hub'],
    floors: ['B1', 'GF', 'L+02', 'L+05', 'L+07'],
  },
];

export const CLAIM_TRADE_TEAMS: Array<{ team: string; lead: string }> = [
  { team: 'HVAC & Thermal Team', lead: 'Karim Mansouri' },
  { team: 'HV/LV & Switchgear Cell', lead: 'Claire Delacroix' },
  { team: 'Multi-Technical Maintenance', lead: 'Lucas Bernard' },
  { team: 'Fire Safety & FAS', lead: 'Sofia Benali' },
  { team: 'Otis / Access Contractor', lead: 'Marc Lefèvre' },
  { team: 'BMS / IoT Supervision', lead: 'Nadia Cherif' },
];

export const CLAIM_STATUS_META: Record<
  ClaimStatus,
  { label: string; shortLabel: string; stepOrder: number }
> = {
  NEW: { label: 'New', shortLabel: 'New', stepOrder: 0 },
  TRIAGED: { label: 'Triaged', shortLabel: 'Triaged', stepOrder: 1 },
  ASSIGNED: { label: 'Assigned', shortLabel: 'Assigned', stepOrder: 2 },
  IN_PROGRESS: { label: 'In Progress', shortLabel: 'In Progress', stepOrder: 3 },
  ON_HOLD: { label: 'On Hold', shortLabel: 'On Hold', stepOrder: 3 },
  RESOLVED: { label: 'Resolved', shortLabel: 'Resolved', stepOrder: 4 },
  CLOSED: { label: 'Closed', shortLabel: 'Closed', stepOrder: 5 },
};

export const CLAIM_PRIORITY_SLA: Record<ClaimPriority, CafmSlaRule> = {
  P1: { label: 'Critical (P1)', responseMinutes: 15, resolutionHours: 2 },
  P2: { label: 'High (P2)', responseMinutes: 60, resolutionHours: 8 },
  P3: { label: 'Normal (P3)', responseMinutes: 240, resolutionHours: 24 },
  P4: { label: 'Planned (P4)', responseMinutes: 1440, resolutionHours: 72 },
};

export function computePriorityFromMatrix(
  impact: ClaimImpact,
  urgency: ClaimUrgency
): ClaimPriority {
  if (impact === 'critical' && (urgency === 'immediate' || urgency === 'urgent')) return 'P1';
  if (impact === 'high' && urgency === 'immediate') return 'P1';
  if (impact === 'critical' || (impact === 'high' && urgency === 'urgent')) return 'P2';
  if (impact === 'medium' && urgency === 'immediate') return 'P2';
  if (impact === 'low' && urgency === 'planned') return 'P4';
  if (impact === 'medium' && urgency === 'planned') return 'P4';
  return 'P3';
}

const DEFAULT_RUBRIQUE_BLUEPRINTS: Array<Omit<CafmRubriqueConfig, 'active' | 'order'>> = [
  {
    id: 'rub-hvac',
    code: 'HVAC',
    name: 'HVAC & Climate Control',
    description: 'Air handling units, chillers, fan coil units, and IT server rooms.',
    defaultTeam: 'HVAC & Thermal Team',
    defaultPriority: 'P2',
    slaOverrideHours: null,
  },
  {
    id: 'rub-elec',
    code: 'ELEC',
    name: 'Electrical & Main Switchgear',
    description: 'HV/LV distribution panels, UPS inverters, backup generators, and emergency lighting.',
    defaultTeam: 'HV/LV & Switchgear Cell',
    defaultPriority: 'P2',
    slaOverrideHours: null,
  },
  {
    id: 'rub-plomb',
    code: 'PLB',
    name: 'Plumbing & Piping',
    description: 'DHW/cold water networks, manifolds, booster pumps, restrooms, and leak detectors.',
    defaultTeam: 'Multi-Technical Maintenance',
    defaultPriority: 'P3',
    slaOverrideHours: null,
  },
  {
    id: 'rub-ssi',
    code: 'FAS',
    name: 'Fire Safety / FAS',
    description:
      'Fire alarm control panels, smoke extraction, emergency exit units, fire dampers, and detection.',
    defaultTeam: 'Fire Safety & FAS',
    defaultPriority: 'P1',
    slaOverrideHours: 2,
  },
  {
    id: 'rub-asc',
    code: 'ELV',
    name: 'Elevators & Access',
    description: 'Elevator banks, freight lifts, automatic doors, and access control systems.',
    defaultTeam: 'Otis / Access Contractor',
    defaultPriority: 'P2',
    slaOverrideHours: 4,
  },
  {
    id: 'rub-bat',
    code: 'BLD',
    name: 'Building & Envelope',
    description: 'Joinery, facades, roof waterproofing, locksmithing, and architectural fit-out.',
    defaultTeam: 'Multi-Technical Maintenance',
    defaultPriority: 'P3',
    slaOverrideHours: null,
  },
  {
    id: 'rub-gtb',
    code: 'BMS',
    name: 'IT & BMS / IoT',
    description: 'BACnet/Modbus PLCs, IoT sensors, VAV regulation, and energy sub-metering.',
    defaultTeam: 'BMS / IoT Supervision',
    defaultPriority: 'P3',
    slaOverrideHours: null,
  },
  {
    id: 'rub-hyg',
    code: 'HYG',
    name: 'Cleaning & Hygiene',
    description: 'Technical cleaning, indoor air quality, waste management, and sanitization.',
    defaultTeam: 'Multi-Technical Maintenance',
    defaultPriority: 'P4',
    slaOverrideHours: null,
  },
];

export function buildDefaultCafmDefaults(): CafmDefaultParams {
  return {
    defaultCategory: DEFAULT_RUBRIQUE_BLUEPRINTS[0]?.name ?? 'HVAC & Climate Control',
    defaultSite: CLAIM_SITES[0]?.siteName ?? 'Paris-La Défense Campus',
    defaultTeam: null,
    defaultPriority: 'P3',
    defaultImpact: 'high',
    defaultUrgency: 'urgent',
    defaultSlaHours: null,
  };
}

export function buildDefaultCafmSettings(nowIso = new Date().toISOString()): CafmSettings {
  return {
    rubriques: DEFAULT_RUBRIQUE_BLUEPRINTS.map((item, idx) => ({
      ...item,
      active: true,
      order: idx + 1,
    })),
    sites: CLAIM_SITES.map((s, idx) => ({
      id: `site-${idx + 1}`,
      siteName: s.siteName,
      buildings: [...s.buildings],
      floors: [...s.floors],
      active: true,
    })),
    teams: CLAIM_TRADE_TEAMS.map((t, idx) => ({
      id: `team-${idx + 1}`,
      team: t.team,
      lead: t.lead,
      active: true,
    })),
    slaRules: {
      P1: { ...CLAIM_PRIORITY_SLA.P1 },
      P2: { ...CLAIM_PRIORITY_SLA.P2 },
      P3: { ...CLAIM_PRIORITY_SLA.P3 },
      P4: { ...CLAIM_PRIORITY_SLA.P4 },
    },
    defaults: buildDefaultCafmDefaults(),
    approvalThresholdEur: 1500,
    autoEscalateP1: true,
    allowManualPriorityOverride: true,
    updatedAt: nowIso,
    updatedBy: 'CAFM System',
  };
}

export function normalizeCafmSettings(raw?: Partial<CafmSettings> | null): CafmSettings {
  const base = buildDefaultCafmSettings();
  if (!raw || typeof raw !== 'object') return base;

  const rubriques =
    Array.isArray(raw.rubriques) && raw.rubriques.length > 0 ? raw.rubriques : base.rubriques;
  const sites = Array.isArray(raw.sites) && raw.sites.length > 0 ? raw.sites : base.sites;
  const teams = Array.isArray(raw.teams) && raw.teams.length > 0 ? raw.teams : base.teams;
  const slaRules: Record<ClaimPriority, CafmSlaRule> = {
    P1: raw.slaRules?.P1 ?? base.slaRules.P1,
    P2: raw.slaRules?.P2 ?? base.slaRules.P2,
    P3: raw.slaRules?.P3 ?? base.slaRules.P3,
    P4: raw.slaRules?.P4 ?? base.slaRules.P4,
  };

  const activeRubriqueNames = rubriques.filter((r) => r.active).map((r) => r.name);
  const activeSiteNames = sites.filter((s) => s.active).map((s) => s.siteName);
  const rawDef = raw.defaults;
  const fallbackCat = activeRubriqueNames[0] ?? rubriques[0]?.name ?? base.defaults.defaultCategory;
  const fallbackSite = activeSiteNames[0] ?? sites[0]?.siteName ?? base.defaults.defaultSite;

  const defaults: CafmDefaultParams = {
    defaultCategory:
      typeof rawDef?.defaultCategory === 'string' && rawDef.defaultCategory.trim()
        ? rawDef.defaultCategory.trim().slice(0, 70)
        : fallbackCat,
    defaultSite:
      typeof rawDef?.defaultSite === 'string' && rawDef.defaultSite.trim()
        ? rawDef.defaultSite.trim().slice(0, 80)
        : fallbackSite,
    defaultTeam:
      typeof rawDef?.defaultTeam === 'string' && rawDef.defaultTeam.trim()
        ? rawDef.defaultTeam.trim().slice(0, 80)
        : null,
    defaultPriority:
      rawDef?.defaultPriority === 'P1' ||
      rawDef?.defaultPriority === 'P2' ||
      rawDef?.defaultPriority === 'P3' ||
      rawDef?.defaultPriority === 'P4'
        ? rawDef.defaultPriority
        : base.defaults.defaultPriority,
    defaultImpact:
      rawDef?.defaultImpact === 'critical' ||
      rawDef?.defaultImpact === 'high' ||
      rawDef?.defaultImpact === 'medium' ||
      rawDef?.defaultImpact === 'low'
        ? rawDef.defaultImpact
        : base.defaults.defaultImpact,
    defaultUrgency:
      rawDef?.defaultUrgency === 'immediate' ||
      rawDef?.defaultUrgency === 'urgent' ||
      rawDef?.defaultUrgency === 'normal' ||
      rawDef?.defaultUrgency === 'planned'
        ? rawDef.defaultUrgency
        : base.defaults.defaultUrgency,
    defaultSlaHours:
      typeof rawDef?.defaultSlaHours === 'number' &&
      Number.isFinite(rawDef.defaultSlaHours) &&
      rawDef.defaultSlaHours > 0
        ? Math.min(720, Math.round(rawDef.defaultSlaHours))
        : null,
  };

  return {
    rubriques,
    sites,
    teams,
    slaRules,
    defaults,
    approvalThresholdEur:
      typeof raw.approvalThresholdEur === 'number' && Number.isFinite(raw.approvalThresholdEur)
        ? Math.max(0, raw.approvalThresholdEur)
        : base.approvalThresholdEur,
    autoEscalateP1:
      typeof raw.autoEscalateP1 === 'boolean' ? raw.autoEscalateP1 : base.autoEscalateP1,
    allowManualPriorityOverride:
      typeof raw.allowManualPriorityOverride === 'boolean'
        ? raw.allowManualPriorityOverride
        : base.allowManualPriorityOverride,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
    updatedBy:
      typeof raw.updatedBy === 'string' || raw.updatedBy === null
        ? raw.updatedBy
        : base.updatedBy,
  };
}

export function computeSlaDeadlines(
  priority: ClaimPriority,
  createdAtMs = Date.now(),
  customSlaRules?: Record<ClaimPriority, CafmSlaRule>,
  overrideResolutionHours?: number | null
): {
  slaResponseMinutes: number;
  slaResolutionHours: number;
  slaResponseDueAt: string;
  slaResolutionDueAt: string;
} {
  const source = customSlaRules ?? CLAIM_PRIORITY_SLA;
  const cfg = source[priority] ?? CLAIM_PRIORITY_SLA[priority] ?? CLAIM_PRIORITY_SLA.P3;
  const resolutionHours =
    typeof overrideResolutionHours === 'number' && overrideResolutionHours > 0
      ? overrideResolutionHours
      : cfg.resolutionHours;
  return {
    slaResponseMinutes: cfg.responseMinutes,
    slaResolutionHours: resolutionHours,
    slaResponseDueAt: new Date(createdAtMs + cfg.responseMinutes * 60_000).toISOString(),
    slaResolutionDueAt: new Date(createdAtMs + resolutionHours * 3_600_000).toISOString(),
  };
}

export function isClaimClosed(status: ClaimStatus): boolean {
  return status === 'RESOLVED' || status === 'CLOSED';
}

export function isClaimSlaBreached(claim: CafmClaim, nowMs = Date.now()): boolean {
  const targetMs = Date.parse(claim.slaResolutionDueAt);
  if (Number.isNaN(targetMs)) return false;
  if (claim.resolvedAt) {
    return Date.parse(claim.resolvedAt) > targetMs;
  }
  if (claim.status === 'CLOSED' && claim.closedAt) {
    return Date.parse(claim.closedAt) > targetMs;
  }
  return !isClaimClosed(claim.status) && nowMs > targetMs;
}

export function formatSlaRemaining(
  claim: CafmClaim,
  nowMs = Date.now()
): { label: string; state: 'ok' | 'warning' | 'breached' | 'met' } {
  const targetMs = Date.parse(claim.slaResolutionDueAt);
  if (Number.isNaN(targetMs)) return { label: '—', state: 'ok' };
  if (isClaimClosed(claim.status)) {
    const doneMs = claim.resolvedAt ? Date.parse(claim.resolvedAt) : Date.parse(claim.updatedAt);
    if (!Number.isNaN(doneMs) && doneMs > targetMs) {
      return { label: 'Resolved out of SLA', state: 'breached' };
    }
    return { label: 'SLA met', state: 'met' };
  }
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) {
    const mins = Math.max(1, Math.round(Math.abs(remainingMs) / 60_000));
    return mins < 60
      ? { label: `Overdue ${mins}m`, state: 'breached' }
      : { label: `Overdue ${Math.round(mins / 60)}h`, state: 'breached' };
  }
  const minsLeft = Math.ceil(remainingMs / 60_000);
  if (minsLeft < 60) {
    return { label: `${minsLeft}m left`, state: 'warning' };
  }
  const hours = Math.floor(minsLeft / 60);
  const remMins = minsLeft % 60;
  const totalWindowMs = claim.slaResolutionHours * 3_600_000;
  const isNear = totalWindowMs > 0 && remainingMs / totalWindowMs < 0.25;
  return {
    label: remMins > 0 && hours < 12 ? `${hours}h ${remMins}m` : `${hours}h left`,
    state: isNear ? 'warning' : 'ok',
  };
}

export function computeClaimsKpis(claims: CafmClaim[], nowMs = Date.now()): ClaimsKpiSummary {
  const totalCount = claims.length;
  const openClaims = claims.filter((c) => !isClaimClosed(c.status));
  const openCount = openClaims.length;
  const p1OpenCount = openClaims.filter((c) => c.priority === 'P1').length;
  const slaBreachedCount = claims.filter((c) => isClaimSlaBreached(c, nowMs)).length;
  const slaCompliancePct =
    totalCount === 0 ? 100 : Math.round(((totalCount - slaBreachedCount) / totalCount) * 100);

  const resolvedWithDuration = claims
    .filter((c) => c.resolvedAt)
    .map((c) => {
      const start = Date.parse(c.createdAt);
      const end = Date.parse(c.resolvedAt!);
      if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
      return (end - start) / 3_600_000;
    })
    .filter((h): h is number => h !== null);

  const avgResolutionHours =
    resolvedWithDuration.length === 0
      ? 0
      : Number(
          (
            resolvedWithDuration.reduce((sum, h) => sum + h, 0) / resolvedWithDuration.length
          ).toFixed(1)
        );

  const workOrdersCount = claims.filter((c) => Boolean(c.workOrderId)).length;
  const totalEstimatedCostEur = claims.reduce((sum, c) => sum + (c.estimatedCostEur || 0), 0);
  const totalActualCostEur = claims.reduce((sum, c) => sum + (c.actualCostEur || 0), 0);

  return {
    totalCount,
    openCount,
    p1OpenCount,
    slaBreachedCount,
    slaCompliancePct,
    avgResolutionHours,
    workOrdersCount,
    totalEstimatedCostEur,
    totalActualCostEur,
  };
}

export function buildSeedClaims(tenantId: string, nowMs = Date.now()): CafmClaim[] {
  const min = 60_000;
  const hr = 3_600_000;
  const makeItem = (
    idx: number,
    opts: {
      reference: string;
      title: string;
      description: string;
      category: ClaimCategory;
      impact: ClaimImpact;
      urgency: ClaimUrgency;
      status: ClaimStatus;
      siteName: string;
      building: string;
      floor: string;
      zone: string;
      assetTag: string;
      assetName: string;
      requesterName: string;
      requesterEmail: string;
      assigneeName: string | null;
      assigneeTeam: string | null;
      workOrderId: string | null;
      estimatedCostEur: number;
      actualCostEur: number;
      ageHours: number;
      resolvedAgoHours?: number;
      escalated?: boolean;
      rootCause?: string;
      resolutionNotes?: string;
      csatRating?: number | null;
    }
  ): CafmClaim => {
    const createdAtMs = nowMs - opts.ageHours * hr;
    const priority = computePriorityFromMatrix(opts.impact, opts.urgency);
    const sla = computeSlaDeadlines(priority, createdAtMs);
    const createdAt = new Date(createdAtMs).toISOString();
    const resolvedAt =
      opts.resolvedAgoHours !== undefined
        ? new Date(nowMs - opts.resolvedAgoHours * hr).toISOString()
        : null;
    const closedAt = opts.status === 'CLOSED' ? resolvedAt : null;
    const respondedAt =
      opts.status !== 'NEW' ? new Date(createdAtMs + 12 * min).toISOString() : null;

    const history: ClaimEvent[] = [
      {
        id: `evt-${idx}-1`,
        at: createdAt,
        actor: opts.requesterName,
        kind: 'created',
        message: `Claim ${opts.reference} created (${priority} · ${opts.assetTag})`,
      },
    ];
    if (opts.workOrderId) {
      history.unshift({
        id: `evt-${idx}-2`,
        at: new Date(createdAtMs + 18 * min).toISOString(),
        actor: 'CAFM Dispatch',
        kind: 'work_order',
        message: `Work order ${opts.workOrderId} generated and dispatched to ${opts.assigneeTeam ?? 'Maintenance'}`,
      });
    }
    if (resolvedAt) {
      history.unshift({
        id: `evt-${idx}-3`,
        at: resolvedAt,
        actor: opts.assigneeName ?? 'CAFM Technician',
        kind: 'status',
        message:
          opts.resolutionNotes || 'Intervention verified and return to service confirmed.',
      });
    }

    return {
      id: `clm-seed-${idx}`,
      reference: opts.reference,
      tenantId,
      title: opts.title,
      description: opts.description,
      category: opts.category,
      priority,
      impact: opts.impact,
      urgency: opts.urgency,
      status: opts.status,
      siteName: opts.siteName,
      building: opts.building,
      floor: opts.floor,
      zone: opts.zone,
      assetTag: opts.assetTag,
      assetName: opts.assetName,
      requesterName: opts.requesterName,
      requesterEmail: opts.requesterEmail,
      assigneeName: opts.assigneeName,
      assigneeTeam: opts.assigneeTeam,
      workOrderId: opts.workOrderId,
      estimatedCostEur: opts.estimatedCostEur,
      actualCostEur: opts.actualCostEur,
      slaResponseMinutes: sla.slaResponseMinutes,
      slaResolutionHours: sla.slaResolutionHours,
      slaResponseDueAt: sla.slaResponseDueAt,
      slaResolutionDueAt: sla.slaResolutionDueAt,
      respondedAt,
      resolvedAt,
      closedAt,
      escalated: Boolean(opts.escalated),
      rootCause: opts.rootCause ?? '',
      resolutionNotes: opts.resolutionNotes ?? '',
      csatRating: opts.csatRating ?? null,
      aiTriage: null,
      history,
      createdAt,
      updatedAt: resolvedAt ?? createdAt,
    };
  };

  return [
    makeItem(1, {
      reference: 'SR-2026-0418',
      title: 'Critical thermal drift in server room L+04 (29.8°C)',
      description:
        'BMS sensor alarm on chilled water loop of AHU-04. Temperature steadily rising in North IT Room despite backup failover.',
      category: 'HVAC & Climate Control',
      impact: 'critical',
      urgency: 'immediate',
      status: 'IN_PROGRESS',
      siteName: 'Paris-La Défense Campus',
      building: 'Horizon Tower A',
      floor: 'L+04',
      zone: 'North IT Room · Racks A1-A6',
      assetTag: 'AST-HVAC-CTA-04',
      assetName: 'Air Handling Unit AHU-04',
      requesterName: 'Amélie Laurent',
      requesterEmail: 'a.laurent@entreprise.fr',
      assigneeName: 'Karim Mansouri',
      assigneeTeam: 'HVAC & Thermal Team',
      workOrderId: 'WO-2026-8841',
      estimatedCostEur: 1450,
      actualCostEur: 0,
      ageHours: 1.2,
      escalated: true,
      rootCause: 'Seized 3-way valve on chilled water supply #2',
    }),
    makeItem(2, {
      reference: 'SR-2026-0419',
      title: 'Insulation fault on distribution panel TD-GF-02',
      description:
        'Repeated RCD tripping on main lobby lighting circuit and reception badge turnstiles.',
      category: 'Electrical & Main Switchgear',
      impact: 'high',
      urgency: 'urgent',
      status: 'ASSIGNED',
      siteName: 'Paris-La Défense Campus',
      building: 'Atrium Building B',
      floor: 'GF',
      zone: 'Main Lobby & Access Control',
      assetTag: 'AST-ELEC-TDR02',
      assetName: 'Distribution Panel TD-GF-02',
      requesterName: 'Marc Dubois',
      requesterEmail: 'm.dubois@entreprise.fr',
      assigneeName: 'Claire Delacroix',
      assigneeTeam: 'HV/LV & Switchgear Cell',
      workOrderId: 'WO-2026-8844',
      estimatedCostEur: 890,
      actualCostEur: 0,
      ageHours: 3.5,
    }),
    makeItem(3, {
      reference: 'SR-2026-0420',
      title: 'Domestic hot water manifold leak — Locker Rooms L+01',
      description:
        'Active seepage at DN50 flange connection above staff locker room false ceiling. Sector valve isolated preventively.',
      category: 'Plumbing & Piping',
      impact: 'medium',
      urgency: 'urgent',
      status: 'ON_HOLD',
      siteName: 'Lyon-Gerland Industrial Site',
      building: 'Production Hall C1',
      floor: 'L+01',
      zone: 'East Sanitary Block',
      assetTag: 'AST-PLB-COL-12',
      assetName: 'DHW Manifold DN50 East Zone',
      requesterName: 'Sophie Renaud',
      requesterEmail: 's.renaud@entreprise.fr',
      assigneeName: 'Lucas Bernard',
      assigneeTeam: 'Multi-Technical Maintenance',
      workOrderId: 'WO-2026-8839',
      estimatedCostEur: 620,
      actualCostEur: 0,
      ageHours: 18,
      rootCause: 'Cracked EPDM flange gasket — spare part ordered from supplier',
    }),
    makeItem(4, {
      reference: 'SR-2026-0421',
      title: 'Elevator Bank B2 stalled at landing L+05',
      description:
        'Cabin B2 immobilized with doors closed (no occupants). Door safety fault indicator displayed on FAS synoptic.',
      category: 'Elevators & Access',
      impact: 'high',
      urgency: 'immediate',
      status: 'NEW',
      siteName: 'Paris-La Défense Campus',
      building: 'Horizon Tower A',
      floor: 'L+05',
      zone: 'Central Core Bank B',
      assetTag: 'AST-ASC-OTIS-B2',
      assetName: 'High-Rise Elevator B2',
      requesterName: 'Security Desk PC1',
      requesterEmail: 'security.desk@entreprise.fr',
      assigneeName: null,
      assigneeTeam: null,
      workOrderId: null,
      estimatedCostEur: 0,
      actualCostEur: 0,
      ageHours: 0.4,
    }),
    makeItem(5, {
      reference: 'SR-2026-0412',
      title: 'Emergency exit lighting unit replacement South corridor',
      description:
        'Monthly SATI self-test reported battery failure on 3 emergency exit blocks in South evacuation corridor.',
      category: 'Fire Safety / FAS',
      impact: 'medium',
      urgency: 'normal',
      status: 'RESOLVED',
      siteName: 'Marseille-Euromed Tertiary Hub',
      building: 'Mediterranean Building',
      floor: 'L+02',
      zone: 'South Emergency Exit',
      assetTag: 'AST-SSI-BAES-24',
      assetName: 'Addressable Emergency Lighting Line South',
      requesterName: 'Julien Martin',
      requesterEmail: 'j.martin@entreprise.fr',
      assigneeName: 'Sofia Benali',
      assigneeTeam: 'Fire Safety & FAS',
      workOrderId: 'WO-2026-8820',
      estimatedCostEur: 420,
      actualCostEur: 395,
      ageHours: 26,
      resolvedAgoHours: 8,
      rootCause: 'NiMH cells reached end of 4-year service life',
      resolutionNotes: '3 units replaced, 1-hour autonomy test passed on fire panel.',
      csatRating: 5,
    }),
    makeItem(6, {
      reference: 'SR-2026-0409',
      title: 'CO2 sensor & VAV damper calibration Boardroom',
      description:
        'Reading frozen at 410 ppm despite 18 occupants during executive committee meeting.',
      category: 'IT & BMS / IoT',
      impact: 'low',
      urgency: 'planned',
      status: 'CLOSED',
      siteName: 'Paris-La Défense Campus',
      building: 'Horizon Tower A',
      floor: 'L+12',
      zone: 'Executive Suite · Boardroom',
      assetTag: 'AST-GTB-CO2-121',
      assetName: 'Modbus Room Sensor CO2-121',
      requesterName: 'Élodie Gauthier',
      requesterEmail: 'e.gauthier@entreprise.fr',
      assigneeName: 'Nadia Cherif',
      assigneeTeam: 'BMS / IoT Supervision',
      workOrderId: 'WO-2026-8811',
      estimatedCostEur: 280,
      actualCostEur: 240,
      ageHours: 54,
      resolvedAgoHours: 14,
      rootCause: 'BACnet address conflict after controller reboot',
      resolutionNotes: 'BACnet re-addressed and VAV control loop recalibrated.',
      csatRating: 5,
    }),
  ];
}
