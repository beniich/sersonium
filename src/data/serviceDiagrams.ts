import { SENSORIUM_RUBRIQUES, SENSORIUM_TOTAL_SERVICES } from './sensoriumCatalog';
import {
  resolvePlacardViewKey,
  type ResolveServicePlacardInput,
  type ServicePlacardViewKey,
} from './servicePlacards';
import type { SensoriumRubrique } from '../types/agent';

export type DiagramMotif =
  | 'orchestration'
  | 'workflow'
  | 'telemetry'
  | 'twin3d'
  | 'inventory'
  | 'claims'
  | 'analytics'
  | 'security'
  | 'access';

export type DiagramGlyph =
  | 'input-doc'
  | 'input-qr'
  | 'input-sensor'
  | 'input-ticket'
  | 'input-prompt'
  | 'input-sliders'
  | 'input-user'
  | 'process-ai'
  | 'process-flow'
  | 'process-twin'
  | 'process-audit'
  | 'process-calc'
  | 'process-shield'
  | 'output-report'
  | 'output-stock'
  | 'output-sla'
  | 'output-kpi'
  | 'output-team'
  | 'output-unlock';

export interface DiagramStageNode {
  code: '01' | '02' | '03';
  roleLabel: 'Input' | 'Processing' | 'Result';
  shortTitle: string;
  fullTitle: string;
  detail: string;
  glyph: DiagramGlyph;
}

export interface ServiceDiagramSpec {
  id: string;
  viewKey: ServicePlacardViewKey;
  title: string;
  categoryLabel: string;
  caption: string;
  motif: DiagramMotif;
  metaNote?: string;
  input: DiagramStageNode;
  process: DiagramStageNode;
  output: DiagramStageNode;
}

const BASE_DIAGRAMS: Record<ServicePlacardViewKey, ServiceDiagramSpec> = {
  overview: {
    id: 'overview',
    viewKey: 'overview',
    title: 'Overview',
    categoryLabel: 'Operations Cockpit',
    caption: 'Real-time consolidation of agents, active workflows, and approval queues.',
    motif: 'analytics',
    metaNote: '36 agents · 24h / 7d / 30d',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Signals & runs',
      fullTitle: 'Agent & workflow activity',
      detail: 'Continuous collection of executions, stock alerts, CAFM tickets, and pending requests.',
      glyph: 'input-sensor',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'KPI correlation',
      fullTitle: 'Aggregation & prioritization',
      detail: 'Computes success rates, average latencies, and priority queues over the selected window.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Direct decision',
      fullTitle: 'Steering & immediate actions',
      detail: 'Trigger workflows, validate approvals, and jump straight to any module.',
      glyph: 'output-kpi',
    },
  },
  orbit: {
    id: 'orbit',
    viewKey: 'orbit',
    title: 'Agent Orbit · 36 Agents',
    categoryLabel: 'AI Orchestration',
    caption: 'Routes natural-language orders to 6 specialized hubs in an interactive constellation.',
    motif: 'orchestration',
    metaNote: '6 hubs · 36 agents',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Order / agent',
      fullTitle: 'Instruction or targeted selection',
      detail: 'Order entered in the command bar or direct selection of a constellation node.',
      glyph: 'input-prompt',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Orbit routing',
      fullTitle: 'Multi-agent orchestration',
      detail: 'Specialized execution with timestamped logs, progress tracking, and SLA checks.',
      glyph: 'process-ai',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Structured deliverable',
      fullTitle: 'Report & action plan',
      detail: 'Actionable summary, full execution log, and seamless handoff to Studio mode.',
      glyph: 'output-report',
    },
  },
  services: {
    id: 'services',
    viewKey: 'services',
    title: `Catalog · ${SENSORIUM_TOTAL_SERVICES} Services`,
    categoryLabel: 'Platform Architecture',
    caption: 'Supervision of the 20 business domains, SLA telemetry, and 3D BIM digital twin.',
    motif: 'telemetry',
    metaNote: `20 domains · ${SENSORIUM_TOTAL_SERVICES} nodes`,
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Filters & probes',
      fullTitle: 'Search & SLA signals',
      detail: 'Filter by pillar, domain, or keyword combined with endpoint latency probes.',
      glyph: 'input-sensor',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Audit & topology',
      fullTitle: 'Inspection & AI remediation',
      detail: 'Links each microservice with its assigned Orbit agent and health level.',
      glyph: 'process-audit',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Verified SLA',
      fullTitle: 'Service sheet & PDF/DOCX plan',
      detail: 'Targeted per-service diagnostic, guided remediation, and executive export.',
      glyph: 'output-sla',
    },
  },
  claims: {
    id: 'claims',
    viewKey: 'claims',
    title: 'CAFM Claims',
    categoryLabel: 'Maintenance & Facilities',
    caption: 'End-to-end handling of incident tickets, work orders, and linked spare parts.',
    motif: 'claims',
    metaNote: 'Work Center · SLA',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Incident ticket',
      fullTitle: 'Reporting & qualification',
      detail: 'Claim entry with building, zone, severity, equipment, and requester.',
      glyph: 'input-ticket',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'WO assignment',
      fullTitle: 'Intervention & parts cycle',
      detail: 'Routing to the technical team, SLA monitoring, stock reservation, and approvals.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Tracked closure',
      fullTitle: 'SLA-compliant resolution',
      detail: 'Closed ticket with full history, parts consumption, and auditable report.',
      glyph: 'output-sla',
    },
  },
  'cafm-settings': {
    id: 'cafm-settings',
    viewKey: 'cafm-settings',
    title: 'CAFM Settings',
    categoryLabel: 'Superadmin Governance',
    caption: 'Defines incident categories, target SLA deadlines, and escalation chains.',
    motif: 'security',
    metaNote: 'Rules · Escalations',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Business rules',
      fullTitle: 'Categories, sites & thresholds',
      detail: 'Configure technical families, target response times, and default teams.',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'SLA engine',
      fullTitle: 'Validation & propagation',
      detail: 'Controls automatic or manual approval policies for critical incidents.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Active registry',
      fullTitle: 'Standardized tickets per site',
      detail: 'Immediate application of escalation and assignment rules across all claims.',
      glyph: 'output-sla',
    },
  },
  inventory: {
    id: 'inventory',
    viewKey: 'inventory',
    title: 'Inventory & Stock',
    categoryLabel: 'Logistics & Spare Parts',
    caption: 'Full flow from QR/barcode scan to IN/OUT adjustments and valuation reports.',
    motif: 'inventory',
    metaNote: 'QR · Barcode · CSV/PDF',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'QR / 1D scan',
      fullTitle: 'Camera, USB, or SKU lookup',
      detail: 'Instant item identification via QR code, HID barcode scanner, or manual entry.',
      glyph: 'input-qr',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'IN/OUT movement',
      fullTitle: 'Adjustment & threshold checks',
      detail: 'Atomic quantity updates, low-stock detection, and work order traceability.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Stock & exports',
      fullTitle: 'QR sheets & valuation',
      detail: 'Updated inventory, printable label sheets, and CSV & PDF turnover/valuation reports.',
      glyph: 'output-stock',
    },
  },
  'inventory-settings': {
    id: 'inventory-settings',
    viewKey: 'inventory-settings',
    title: 'Stock & QR Settings',
    categoryLabel: 'Logistics Configuration',
    caption: 'Standardizes SKU prefixes, warehouses, min thresholds, and QR label encoding.',
    motif: 'inventory',
    metaNote: 'SKU · Warehouses · QR',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'SKU/QR template',
      fullTitle: 'Prefixes, warehouses & QR format',
      detail: 'Configure categories, min thresholds, SKU separators, and QR payload (URI/JSON/SKU).',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Generator',
      fullTitle: 'Normalization & live preview',
      detail: 'Validates error-correction level and renders compliant label previews.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Labels ready',
      fullTitle: 'Storeroom standardization',
      detail: 'Reliable field scans and uniform numbering for all future stock items.',
      glyph: 'output-stock',
    },
  },
  ingest: {
    id: 'ingest',
    viewKey: 'ingest',
    title: 'Import & Data',
    categoryLabel: 'Ingestion Pipeline',
    caption: 'Guided CSV/Excel/JSON import, AI document extraction, and secure webhooks for all 128 services.',
    motif: 'telemetry',
    metaNote: 'CSV · AI · Webhooks',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Multi-channel sources',
      fullTitle: 'Files, documents & API streams',
      detail: 'CSV/Excel spreadsheets, JSON, work order photos or PDFs, and authenticated IoT/BMS events.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Validation & schemas',
      fullTitle: 'Mapping, dry-run & deduplication',
      detail: 'Strict validation against 6 native modules and 128 service schemas before write.',
      glyph: 'process-audit',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Tracked data',
      fullTitle: 'Updated modules & batch log',
      detail: 'Atomic inserts, CSV export of rejected rows, and full traceability by channel and author.',
      glyph: 'output-kpi',
    },
  },
  field: {
    id: 'field',
    viewKey: 'field',
    title: 'Field Mode',
    categoryLabel: 'Technician Mobility',
    caption: 'Mobile QR, photo, and reading capture with local offline queue and automatic sync.',
    motif: 'claims',
    metaNote: 'QR · Offline · Sync',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Mobile entry',
      fullTitle: 'QR scan, form, photos & GPS',
      detail: 'Quick equipment or part lookup, photo compression, and optional geolocation.',
      glyph: 'input-qr',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Local queue & sync',
      fullTitle: 'IndexedDB storage & idempotency',
      detail: 'Queues offline entries and auto-retries with backoff and duplicate protection.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Synced stream',
      fullTitle: 'CAFM, stock & service records',
      detail: 'SLA tickets, stock movements, and readings instantly visible to operations.',
      glyph: 'output-sla',
    },
  },
  fleet: {
    id: 'fleet',
    viewKey: 'fleet',
    title: 'GeoFleet',
    categoryLabel: 'Fleet & Geolocation',
    caption: 'Global real-time GPS tracking, iButton driver ID, exception alerts, and contractual SLA reports.',
    motif: 'telemetry',
    metaNote: 'GPS · iButton · SLA',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: '4G & iButton frames',
      fullTitle: 'GNSS positions, speed & driver tags',
      detail: 'Multi-vehicle updates every 4–5 s with ignition, CANBUS fuel, and iButton key.',
      glyph: 'input-sensor',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'RBAC & detection',
      fullTitle: 'Entity isolation & alert rules',
      detail: 'Strict role filtering, geofencing, speed checks, and 0 km/h restart inhibit.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Reports & SLA',
      fullTitle: 'PDF/Excel exports & ≥ 99% uptime',
      detail: 'Eco-driving dashboards, tickets with indicative EUR penalties, and full audit log.',
      glyph: 'output-report',
    },
  },
  workflows: {
    id: 'workflows',
    viewKey: 'workflows',
    title: 'Automated Workflows',
    categoryLabel: 'Automation',
    caption: 'Chains integrations and orchestrated agents organized by business folder.',
    motif: 'workflow',
    metaNote: 'Finance · People · IT',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Trigger',
      fullTitle: 'Business flow & folder',
      detail: 'Manual or scheduled launch of a categorized flow (Finance, People ops, or IT & access).',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Step chain',
      fullTitle: 'Execution via dedicated agent',
      detail: 'Sequential connector execution with optional routing through human approvals.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Archived run',
      fullTitle: 'Delivered & logged output',
      detail: 'Incremented run counter, previewable deliverable, and full audit history.',
      glyph: 'output-report',
    },
  },
  approvals: {
    id: 'approvals',
    viewKey: 'approvals',
    title: 'Human Approvals',
    categoryLabel: 'Control & Validation',
    caption: 'Human checkpoint before executing sensitive or budget-impacting actions.',
    motif: 'security',
    metaNote: 'Validation · Audit',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Queued request',
      fullTitle: 'Action awaiting validation',
      detail: 'Request raised by a critical workflow or a CAFM intervention requiring sign-off.',
      glyph: 'input-ticket',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Reviewer decision',
      fullTitle: 'Single or batch sign-off',
      detail: 'Context review and tracked approval or rejection with timestamp and operator ID.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Flow unblocked',
      fullTitle: 'Continuation & audit trail',
      detail: 'Immediate resumption of the approved workflow and compliant multi-user logging.',
      glyph: 'output-sla',
    },
  },
  history: {
    id: 'history',
    viewKey: 'history',
    title: 'Execution History',
    categoryLabel: 'Traceability & Audit',
    caption: 'Full journal of agent and workflow runs with latencies and deliverables.',
    motif: 'analytics',
    metaNote: 'Logs · Latencies · Deliverables',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Run trace',
      fullTitle: 'Prompts, logs & durations',
      detail: 'Structured recording of every agent call, duration in ms, and final status.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Audit analysis',
      fullTitle: 'Filtering & detailed inspection',
      detail: 'Sort between successes and errors, read line-by-line logs, and compare runs.',
      glyph: 'process-audit',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Targeted rerun',
      fullTitle: 'Export or reopen in Studio',
      detail: 'Reopen any run directly in Studio to refine analysis or export the report.',
      glyph: 'output-report',
    },
  },
  users: {
    id: 'users',
    viewKey: 'users',
    title: 'Multi-User Management',
    categoryLabel: 'Tenant Administration',
    caption: 'Organization isolation, role assignments, and invitation management.',
    motif: 'security',
    metaNote: 'RBAC · Multi-Tenant',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Invite & role',
      fullTitle: 'Members & access tokens',
      detail: 'Create named invitations and assign roles (Owner, Admin, Operator).',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Tenant isolation',
      fullTitle: 'Partitioning & seat checks',
      detail: 'Enforces RBAC permissions and monitors license seat usage in real time.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Secure team',
      fullTitle: 'Isolated collaboration',
      detail: 'Every organization operates safely on its own data, agents, and inventory.',
      glyph: 'output-team',
    },
  },
  profile: {
    id: 'profile',
    viewKey: 'profile',
    title: 'Operator Profile',
    categoryLabel: 'Session Preferences',
    caption: 'Customize operator identity, displayed role, and visual theme.',
    motif: 'access',
    metaNote: 'Identity · Theme',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Profile data',
      fullTitle: 'Name, title, avatar & theme',
      detail: 'Update personal details, avatar, and light/dark display preference.',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Sync',
      fullTitle: 'Session & tenant save',
      detail: 'Consistent updates across the active workspace, approval logs, and sidebar.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Tailored session',
      fullTitle: 'Ready-to-use workspace',
      detail: 'Verified identity on every action and visual comfort saved across sessions.',
      glyph: 'output-team',
    },
  },
  vitrine: {
    id: 'vitrine',
    viewKey: 'vitrine',
    title: 'SENSORIUM CAFM Showcase',
    categoryLabel: 'Product Overview',
    caption: 'Explore the 6 SENSORIUM pillars, 3D BIM digital twin, and operational use cases.',
    motif: 'twin3d',
    metaNote: '6 pillars · 128 services',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Business need',
      fullTitle: 'Real estate, CMMS & AI goals',
      detail: 'Explore maintenance, energy, 3D twin, and multi-site automation themes.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Architecture',
      fullTitle: '6-pillar mapping',
      detail: 'Maps SENSORIUM modules directly to your operational use cases.',
      glyph: 'process-twin',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Guided start',
      fullTitle: 'Calculator or 10-day trial',
      detail: 'Direct access to quota sizing or launching a demo workspace.',
      glyph: 'output-unlock',
    },
  },
  calculator: {
    id: 'calculator',
    viewKey: 'calculator',
    title: 'Quota Calculator',
    categoryLabel: 'Sizing',
    caption: 'Transparent simulation of monthly workload, AI tokens, and seat licenses.',
    motif: 'analytics',
    metaNote: 'Monthly / Annual',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Target volumes',
      fullTitle: 'Sites, tickets, stock & agents',
      detail: 'Interactive sliders for buildings, claims, stock items, and monthly AI runs.',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Quota engine',
      fullTitle: 'Consumption & cost estimate',
      detail: 'Estimates consumed tokens, required capacity, and optimal pricing tier.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Right-sized plan',
      fullTitle: 'Quantified recommendation',
      detail: 'Clear monthly vs. annual comparison to activate only what you need.',
      glyph: 'output-kpi',
    },
  },
  'access-gate': {
    id: 'access-gate',
    viewKey: 'access-gate',
    title: 'Multi-Tenant Workspace Access',
    categoryLabel: 'Authentication & Pass',
    caption: 'Organization signup, secure login, and Discovery Pass activation.',
    motif: 'access',
    metaNote: 'Account · 10-day Pass',
    input: {
      code: '01',
      roleLabel: 'Input',
      shortTitle: 'Account / Google',
      fullTitle: 'Sign up or sign in',
      detail: 'Email or Google authentication and organization name setup.',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Processing',
      shortTitle: 'Pass activation',
      fullTitle: 'Isolated tenant provisioning',
      detail: 'Provisions the multi-tenant workspace and activates the Discovery Pass or plan.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Result',
      shortTitle: 'Workspace unlocked',
      fullTitle: 'Full module access',
      detail: 'Immediate access to 36 Orbit agents, QR Stock, CAFM, and all 128 services.',
      glyph: 'output-unlock',
    },
  },
};

function inferPillarMotif(pillar: SensoriumRubrique['pillar']): DiagramMotif {
  switch (pillar) {
    case '3D Digital Twin':
      return 'twin3d';
    case 'AI Copilot':
      return 'orchestration';
    case 'Global ERP View':
      return 'workflow';
    case 'Vision Dashboard':
      return 'analytics';
    case '360° Asset Profile':
      return 'inventory';
    case 'Showcase & Solutions':
    default:
      return 'claims';
  }
}

function truncateShort(value: string, max = 22): string {
  const clean = value.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function resolveServiceDiagramSpec(
  input: ResolveServicePlacardInput
): ServiceDiagramSpec {
  const viewKey = resolvePlacardViewKey(input.activeView, input.isWorkspaceUnlocked);

  if (viewKey === 'access-gate') {
    return BASE_DIAGRAMS['access-gate'];
  }

  if (!input.isWorkspaceUnlocked && (viewKey === 'vitrine' || viewKey === 'calculator')) {
    return BASE_DIAGRAMS[viewKey];
  }

  if (viewKey === 'orbit' && input.orbitMode === 'studio') {
    return {
      id: 'orbit-studio',
      viewKey: 'orbit',
      title: 'Agent Orbit · Document Studio',
      categoryLabel: 'Conversational Studio',
      caption: 'Multi-attachment analysis (PDF, DOCX, CSV) and structured deliverable generation.',
      motif: 'orchestration',
      metaNote: 'PDF · DOCX · CSV',
      input: {
        code: '01',
        roleLabel: 'Input',
        shortTitle: 'Prompt & files',
        fullTitle: 'Instruction & attachments',
        detail: 'Choose an expert agent and drop PDF, DOCX, TXT, or CSV documents to analyze.',
        glyph: 'input-doc',
      },
      process: {
        code: '02',
        roleLabel: 'Processing',
        shortTitle: 'AI reasoning',
        fullTitle: 'Multi-step structured synthesis',
        detail: 'Extracts key data, logs reasoning steps, and drafts standardized sections.',
        glyph: 'process-ai',
      },
      output: {
        code: '03',
        roleLabel: 'Result',
        shortTitle: 'Exportable deliverable',
        fullTitle: 'Multi-tab exportable report',
        detail: 'Structured document ready to review, refine via follow-ups, and export as PDF or DOCX.',
        glyph: 'output-report',
      },
    };
  }

  if (viewKey === 'orbit' && input.orbitMode === 'ice') {
    return {
      id: 'orbit-ice',
      viewKey: 'orbit',
      title: 'Agent Orbit · Ice Orbit',
      categoryLabel: 'Conversational Bar',
      caption: 'Customizable frosted Canvas 2D interface connected live to the 36-agent orchestrator.',
      motif: 'orchestration',
      metaNote: '4 themes · Canvas 2D',
      input: {
        code: '01',
        roleLabel: 'Input',
        shortTitle: 'Frosted prompt',
        fullTitle: 'Agent selection & message',
        detail: 'Pick an expert agent and send a quick prompt from the Ice Orbit bar.',
        glyph: 'input-doc',
      },
      process: {
        code: '02',
        roleLabel: 'Processing',
        shortTitle: 'AI orchestration',
        fullTitle: 'Live Sensorium AI call',
        detail: 'Securely calls /api/agents/:id/studio-chat and streams the conversation back.',
        glyph: 'process-ai',
      },
      output: {
        code: '03',
        roleLabel: 'Result',
        shortTitle: 'Reply & Studio',
        fullTitle: 'Live thread & Studio handoff',
        detail: 'Instant reply display with one-click expansion into the full Document Studio.',
        glyph: 'output-report',
      },
    };
  }

  if (viewKey === 'services' && input.selectedServiceId) {
    for (const rubrique of SENSORIUM_RUBRIQUES) {
      const svc = rubrique.services.find((s) => s.id === input.selectedServiceId);
      if (svc) {
        return {
          id: `services:service:${svc.id}`,
          viewKey: 'services',
          title: svc.name,
          categoryLabel: `${rubrique.title} · ${rubrique.pillar}`,
          caption: svc.summary,
          motif: inferPillarMotif(rubrique.pillar),
          metaNote: `${svc.latencyMs} ms · Agent ${svc.linkedAgentId}`,
          input: {
            code: '01',
            roleLabel: 'Input',
            shortTitle: truncateShort(rubrique.cluster, 28),
            fullTitle: `${rubrique.cluster} stream`,
            detail: `Receives signals and business requests on ${svc.endpoint} (${rubrique.title}).`,
            glyph: 'input-sensor',
          },
          process: {
            code: '02',
            roleLabel: 'Processing',
            shortTitle: `Agent ${svc.linkedAgentId}`,
            fullTitle: truncateShort(svc.name, 42),
            detail: `${svc.summary} Supervised processing with ${svc.latencyMs} ms nominal latency.`,
            glyph: 'process-ai',
          },
          output: {
            code: '03',
            roleLabel: 'Result',
            shortTitle: 'Audit & SLA OK',
            fullTitle: 'Decision & service report',
            detail: `Validated operational status, reflection sheet available, and direct Orbit rerun.`,
            glyph: 'output-sla',
          },
        };
      }
    }
  }

  if (viewKey === 'services' && input.selectedRubriqueId) {
    const rubrique = SENSORIUM_RUBRIQUES.find((r) => r.id === input.selectedRubriqueId);
    if (rubrique) {
      return {
        id: `services:${rubrique.id}`,
        viewKey: 'services',
        title: `${rubrique.title} (${rubrique.count} services)`,
        categoryLabel: `${rubrique.pillar} · ${rubrique.cluster}`,
        caption: rubrique.description,
        motif: inferPillarMotif(rubrique.pillar),
        metaNote: `${rubrique.count} microservices`,
        input: {
          code: '01',
          roleLabel: 'Input',
          shortTitle: truncateShort(rubrique.cluster, 28),
          fullTitle: `${rubrique.cluster} signals`,
          detail: `Collects events and technical data powering the ${rubrique.count} services in this domain.`,
          glyph: 'input-sensor',
        },
        process: {
          code: '02',
          roleLabel: 'Processing',
          shortTitle: `${rubrique.count} endpoints`,
          fullTitle: `${rubrique.title} orchestration`,
          detail: `${rubrique.description} Every node links to a dedicated Orbit agent.`,
          glyph: 'process-audit',
        },
        output: {
          code: '03',
          roleLabel: 'Result',
          shortTitle: 'Plan & diagnostic',
          fullTitle: 'SLA supervision & service sheets',
          detail: 'Per-service inspection, guided remediation, and technical export.',
          glyph: 'output-sla',
        },
      };
    }
  }

  if (viewKey === 'services' && input.selectedPillar) {
    const matching = SENSORIUM_RUBRIQUES.filter((r) => r.pillar === input.selectedPillar);
    const totalCount = matching.reduce((acc, r) => acc + r.count, 0);
    if (matching.length > 0) {
      return {
        id: `services-pillar:${input.selectedPillar}`,
        viewKey: 'services',
        title: `Pillar · ${input.selectedPillar}`,
        categoryLabel: `${matching.length} domains · ${totalCount} services`,
        caption: `Consolidated architecture of the ${totalCount} services under the ${input.selectedPillar} pillar.`,
        motif: inferPillarMotif(input.selectedPillar),
        metaNote: `${matching.length} domains · ${totalCount} nodes`,
        input: {
          code: '01',
          roleLabel: 'Input',
          shortTitle: `${matching.length} domains`,
          fullTitle: `${input.selectedPillar} domains`,
          detail: `Groups ${matching.length} specialized business domains under one pillar.`,
          glyph: 'input-doc',
        },
        process: {
          code: '02',
          roleLabel: 'Processing',
          shortTitle: `${totalCount} services`,
          fullTitle: 'Cross-domain correlation',
          detail: 'Live aggregation of latencies, degradation alerts, and linked Orbit agents.',
          glyph: 'process-audit',
        },
        output: {
          code: '03',
          roleLabel: 'Result',
          shortTitle: 'Pillar overview',
          fullTitle: 'Targeted navigation & remediation',
          detail: 'Drill down to each domain or individual service with unified SLA status.',
          glyph: 'output-kpi',
        },
      };
    }
  }

  if (viewKey === 'services' && input.servicesCatalogMode === 'twin') {
    return {
      id: 'services-twin',
      viewKey: 'services',
      title: '3D BIM Digital Twin',
      categoryLabel: '3D Spatial Topology',
      caption: '3D visualization of equipment, IoT sensors, and critical building nodes.',
      motif: 'twin3d',
      metaNote: 'WebGL 3D · Real-time',
      input: {
        code: '01',
        roleLabel: 'Input',
        shortTitle: 'Model & IoT',
        fullTitle: 'BIM model & telemetry',
        detail: 'Spatial placement of technical assets with live health status feeds.',
        glyph: 'input-sensor',
      },
      process: {
        code: '02',
        roleLabel: 'Processing',
        shortTitle: 'WebGL 3D scene',
        fullTitle: 'Exploration & spatial selection',
        detail: 'Orbit, zoom, and click any technical node to open its diagnostic.',
        glyph: 'process-twin',
      },
      output: {
        code: '03',
        roleLabel: 'Result',
        shortTitle: 'Located audit',
        fullTitle: 'Service identified on model',
        detail: 'Immediate access to the reflection sheet and responsible agent.',
        glyph: 'output-sla',
      },
    };
  }

  if (viewKey === 'services' && input.servicesCatalogMode === 'directory') {
    return {
      id: 'services-directory',
      viewKey: 'services',
      title: `Directory · ${SENSORIUM_TOTAL_SERVICES} Services`,
      categoryLabel: 'Tabular Registry',
      caption: 'Filterable table of all 128 services, API endpoints, linked agents, and latencies.',
      motif: 'telemetry',
      metaNote: `${SENSORIUM_TOTAL_SERVICES} rows · PDF / DOCX`,
      input: {
        code: '01',
        roleLabel: 'Input',
        shortTitle: 'SLA search',
        fullTitle: 'Filter by name & status',
        detail: 'Instant filtering by keyword, API endpoint, domain, or linked Orbit agent.',
        glyph: 'input-sliders',
      },
      process: {
        code: '02',
        roleLabel: 'Processing',
        shortTitle: '128-role index',
        fullTitle: 'Sorting & tabular inspection',
        detail: 'Direct p95 latency comparison and quick reflection drawer access.',
        glyph: 'process-audit',
      },
      output: {
        code: '03',
        roleLabel: 'Result',
        shortTitle: 'Executive report',
        fullTitle: 'Full PDF / DOCX export',
        detail: 'Instant generation of a complete service report for operations reviews.',
        glyph: 'output-report',
      },
    };
  }

  return BASE_DIAGRAMS[viewKey] ?? BASE_DIAGRAMS.overview;
}

export interface ServiceIdentityMeta {
  codeLabel: string;
  accentLight: string;
  accentDark: string;
  softLight: string;
  softDark: string;
}

const MOTIF_COLORS: Record<
  DiagramMotif,
  Pick<ServiceIdentityMeta, 'accentLight' | 'accentDark' | 'softLight' | 'softDark'>
> = {
  analytics: {
    accentLight: '#EA580C',
    accentDark: '#FB923C',
    softLight: '#FFF3EC',
    softDark: 'rgba(234,88,12,0.18)',
  },
  orchestration: {
    accentLight: '#D97706',
    accentDark: '#FBBF24',
    softLight: '#FEF6E7',
    softDark: 'rgba(217,119,6,0.18)',
  },
  workflow: {
    accentLight: '#0284C7',
    accentDark: '#38BDF8',
    softLight: '#EFF8FF',
    softDark: 'rgba(2,132,199,0.18)',
  },
  telemetry: {
    accentLight: '#059669',
    accentDark: '#34D399',
    softLight: '#ECFDF5',
    softDark: 'rgba(5,150,105,0.18)',
  },
  twin3d: {
    accentLight: '#4F46E5',
    accentDark: '#818CF8',
    softLight: '#EEF2FF',
    softDark: 'rgba(79,70,229,0.20)',
  },
  claims: {
    accentLight: '#C2410C',
    accentDark: '#F97316',
    softLight: '#FFF4EE',
    softDark: 'rgba(194,65,12,0.18)',
  },
  inventory: {
    accentLight: '#0D9488',
    accentDark: '#2DD4BF',
    softLight: '#F0FDFA',
    softDark: 'rgba(13,148,136,0.18)',
  },
  security: {
    accentLight: '#334155',
    accentDark: '#94A3B8',
    softLight: '#F1F5F9',
    softDark: 'rgba(148,163,184,0.16)',
  },
  access: {
    accentLight: '#EA580C',
    accentDark: '#FB923C',
    softLight: '#FFF3EC',
    softDark: 'rgba(234,88,12,0.18)',
  },
};

const EXACT_CODE_LABELS: Record<string, string> = {
  overview: 'OVERVIEW',
  orbit: 'ORBIT 36',
  'orbit-studio': 'AI STUDIO',
  services: '128 SVC',
  'services-twin': 'BIM 3D',
  'services-directory': 'INDEX 128',
  claims: 'CAFM',
  'cafm-settings': 'CAFM CFG',
  workflows: 'WORKFLOW',
  approvals: 'APPROVAL',
  history: 'LOGS',
  users: 'IAM',
  profile: 'PROFILE',
  vitrine: 'SHOWCASE',
  calculator: 'QUOTA',
  inventory: 'STOCK',
  'inventory-settings': 'QR CFG',
  ingest: 'INGEST',
  field: 'FIELD',
  fleet: 'FLEET',
  'access-gate': 'ACCESS',
};

function deriveCompactCode(text: string, maxLen = 10): string {
  const cleaned = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return 'SERVICE';
  const words = cleaned.split(/\s+/).filter((w) => w.length > 1 || /^\d+$/.test(w));
  const primary = (words[0] ?? cleaned).toUpperCase();
  if (primary.length <= maxLen && words.length === 1) return primary;
  if (words.length >= 2) {
    const two = `${words[0].slice(0, 5)} ${words[1].slice(0, 4)}`.toUpperCase().trim();
    if (two.length <= maxLen) return two;
  }
  return primary.slice(0, maxLen);
}

export function getServiceIdentityMeta(spec: ServiceDiagramSpec): ServiceIdentityMeta {
  const palette = MOTIF_COLORS[spec.motif] ?? MOTIF_COLORS.analytics;

  const exact = EXACT_CODE_LABELS[spec.id];
  if (exact) {
    return { codeLabel: exact, ...palette };
  }

  if (spec.id.startsWith('services-pillar:')) {
    const pillar = spec.id.slice('services-pillar:'.length);
    return {
      codeLabel: deriveCompactCode(pillar, 10),
      ...palette,
    };
  }

  if (spec.id.startsWith('services:service:')) {
    const serviceId = spec.id.slice('services:service:'.length);
    const numMatch = serviceId.match(/-(\d+)$/);
    const prefix = deriveCompactCode(spec.title, numMatch ? 7 : 10);
    return {
      codeLabel: numMatch ? `${prefix.slice(0, 6)}·${numMatch[1]}` : prefix,
      ...palette,
    };
  }

  if (spec.id.startsWith('services:')) {
    const baseTitle = spec.title.replace(/\s*\(\d+\s*services\)\s*/i, '');
    return {
      codeLabel: deriveCompactCode(baseTitle, 10),
      ...palette,
    };
  }

  return {
    codeLabel: deriveCompactCode(spec.title, 10),
    ...palette,
  };
}
