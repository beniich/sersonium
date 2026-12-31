import { SENSORIUM_RUBRIQUES, SENSORIUM_TOTAL_SERVICES } from './sensoriumCatalog';
import type { SensoriumRubrique, WorkspaceView } from '../types/agent';

export type ServicePlacardViewKey = Exclude<WorkspaceView, 'erp'> | 'access-gate';

export type ServicePlacardActionId =
  | 'new-workflow'
  | 'new-agent'
  | 'open-orbit'
  | 'open-orbit-studio'
  | 'open-orbit-constellation'
  | 'open-services'
  | 'open-services-categories'
  | 'open-services-directory'
  | 'open-services-twin'
  | 'open-inventory-scanner'
  | 'open-inventory'
  | 'open-inventory-settings'
  | 'open-ingest'
  | 'open-field'
  | 'open-fleet'
  | 'open-claims'
  | 'open-cafm-settings'
  | 'open-approvals'
  | 'open-history'
  | 'open-users'
  | 'open-calculator'
  | 'open-vitrine'
  | 'open-signup'
  | 'clear-rubrique-filter'
  | 'clear-service-selection';

export interface ServicePlacardSubService {
  label: string;
  detail: string;
  targetView?: WorkspaceView;
  rubriqueId?: string;
  serviceId?: string;
  actionId?: ServicePlacardActionId;
}

export interface ServicePlacardGuide {
  id: string;
  title: string;
  summary: string;
  keyPoints: [string, string, string];
  subServices: ServicePlacardSubService[];
  quickAction: {
    label: string;
    actionId: ServicePlacardActionId;
  };
}

export interface ServicePlacardPrefs {
  hiddenByKey: Record<string, boolean>;
  expandedByKey: Record<string, boolean>;
}

export const PLACARD_PREFS_STORAGE_KEY = 'sensorium_service_placard_prefs_v1';

const BASE_PLACARDS: Record<ServicePlacardViewKey, ServicePlacardGuide> = {
  overview: {
    id: 'overview',
    title: 'Overview',
    summary: 'Monitor active workflows, pending approvals, and overall workspace activity.',
    keyPoints: [
      'Track recent executions and overall health over 24h, 7d, or 30d.',
      'Trigger priority automations or clear pending approvals.',
      'Jump in one click to Inventory, CAFM Claims, Agents, and Services.',
    ],
    subServices: [
      {
        label: 'Agent Orbit (36)',
        detail: 'Specialized agent constellation and document studio.',
        targetView: 'orbit',
      },
      {
        label: `Service Catalog (${SENSORIUM_TOTAL_SERVICES})`,
        detail: 'Supervision of 20 business domains and SLA diagnostics.',
        targetView: 'services',
      },
      {
        label: 'Inventory & Stock',
        detail: 'Spare parts, QR/barcode scanning, and valuation.',
        targetView: 'inventory',
      },
      {
        label: 'CAFM Claims',
        detail: 'Technical tickets, assignment, and intervention tracking.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'New workflow', actionId: 'new-workflow' },
  },
  orbit: {
    id: 'orbit',
    title: 'Agent Orbit · 36 Agents',
    summary: 'Orchestrate 36 specialized agents in an interactive constellation or document studio.',
    keyPoints: [
      'Click any agent in the constellation to inspect it or start a task.',
      'Use the bottom command bar to target hubs or agents with a direct prompt.',
      'Switch to Studio mode to generate PDF, DOCX, and multi-file analyses.',
    ],
    subServices: [
      {
        label: 'Document Studio Mode',
        detail: 'Conversational workspace with structured deliverable generation.',
        actionId: 'open-orbit-studio',
      },
      {
        label: '128 Services Catalog',
        detail: 'View endpoints and domains linked to each agent.',
        targetView: 'services',
      },
      {
        label: 'Execution History',
        detail: 'Inspect logs, latencies, and past outputs.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'Open Studio', actionId: 'open-orbit-studio' },
  },
  services: {
    id: 'services',
    title: `Catalog · ${SENSORIUM_TOTAL_SERVICES} Services`,
    summary: 'Explore 20 technical domains, live telemetry, the 3D twin, and action plans.',
    keyPoints: [
      'Filter the 128 services by name, SLA status, or business pillar from the search bar.',
      'Open the 3D BIM Digital Twin or role directory to inspect any node.',
      'Run an operational diagnostic or send a direct order to Agent Orbit.',
    ],
    subServices: [
      ...SENSORIUM_RUBRIQUES.slice(0, 4).map((rubrique) => ({
        label: rubrique.title,
        detail: `${rubrique.count} services · ${rubrique.cluster}`,
        targetView: 'services' as WorkspaceView,
        rubriqueId: rubrique.id,
      })),
      {
        label: `Directory (${SENSORIUM_TOTAL_SERVICES} roles)`,
        detail: 'Complete table filterable by name, agent, and SLA latency.',
        actionId: 'open-services-directory',
      },
      {
        label: '3D BIM Digital Twin',
        detail: 'Interactive 3D topology of building nodes and sensors.',
        actionId: 'open-services-twin',
      },
    ],
    quickAction: { label: 'Open Agent Orbit', actionId: 'open-orbit' },
  },
  claims: {
    id: 'claims',
    title: 'CAFM Claims',
    summary: 'Centralize building incidents, SLA priorities, work orders, and linked spare parts.',
    keyPoints: [
      'Create and qualify incident tickets with severity, building, zone, and requester.',
      'Track the full lifecycle: New, In Progress, Awaiting Parts, and Closed.',
      'Link interventions to inventory spare parts or Superadmin SLA rules.',
    ],
    subServices: [
      {
        label: 'CAFM Settings',
        detail: 'Categories, SLA deadlines, escalations, and approval rules.',
        targetView: 'cafm-settings',
      },
      {
        label: 'Inventory & Spare Parts',
        detail: 'Stock withdrawals tied to work orders (WO).',
        targetView: 'inventory',
      },
      {
        label: 'Approvals Queue',
        detail: 'Approve submitted interventions or orders.',
        targetView: 'approvals',
      },
    ],
    quickAction: { label: 'CAFM Settings', actionId: 'open-cafm-settings' },
  },
  'cafm-settings': {
    id: 'cafm-settings',
    title: 'CAFM Settings',
    summary: 'Configure maintenance categories, SLA thresholds, sites, and escalation rules.',
    keyPoints: [
      'Customize incident categories and target response times.',
      'Set default sites, buildings, and assigned teams.',
      'Toggle automatic or manual approval for critical tickets.',
    ],
    subServices: [
      {
        label: 'Claims Registry',
        detail: 'Return to the active list of tickets and interventions.',
        targetView: 'claims',
      },
      {
        label: 'Stock & QR Settings',
        detail: 'Sync warehouses and WO withdrawal rules.',
        targetView: 'inventory-settings',
      },
    ],
    quickAction: { label: 'View claims', actionId: 'open-claims' },
  },
  inventory: {
    id: 'inventory',
    title: 'Inventory & Stock',
    summary: 'Manage spare parts, QR/barcode scans, IN/OUT movements, and valuation reports.',
    keyPoints: [
      'Scan a QR code or use a USB/HID barcode reader to adjust quantities in one click.',
      'Generate printable A4 QR label sheets (PNG/SVG/PDF) for shelves and assets.',
      'Export Inventory Valuation & Turnover reports as CSV or landscape PDF.',
    ],
    subServices: [
      {
        label: 'QR & Barcode Scanner',
        detail: 'Camera, 1D barcode gun (Code-128/EAN), and manual entry.',
        actionId: 'open-inventory-scanner',
      },
      {
        label: 'Stock & QR Settings',
        detail: 'Categories, warehouses, min thresholds, SKU prefixes, and QR format.',
        targetView: 'inventory-settings',
      },
      {
        label: 'CAFM Claims',
        detail: 'Tie OUT withdrawals to active work orders.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'Scan QR / Barcode', actionId: 'open-inventory-scanner' },
  },
  'inventory-settings': {
    id: 'inventory-settings',
    title: 'Stock & QR Settings',
    summary: 'Configure categories, warehouses, alert thresholds, SKU prefixes, and QR labels.',
    keyPoints: [
      'Manage categories with default min thresholds and warehouses/locations.',
      'Configure automatic SKU numbering (prefix, separator, padding length).',
      'Choose QR format (URI, JSON, or SKU), error correction, and live preview.',
    ],
    subServices: [
      {
        label: 'Inventory Registry',
        detail: 'View items, alerts, and movement log.',
        targetView: 'inventory',
      },
      {
        label: 'Scan an item',
        detail: 'Immediately test QR or barcode scanning.',
        actionId: 'open-inventory-scanner',
      },
    ],
    quickAction: { label: 'Open Inventory', actionId: 'open-inventory' },
  },
  ingest: {
    id: 'ingest',
    title: 'Import & Data',
    summary: 'Import CSV, Excel, and JSON files, extract work orders with AI, and connect webhooks.',
    keyPoints: [
      '4-step wizard: template download, auto-mapping, dry-run validation, and import.',
      'AI extraction from photos or PDFs with human field-by-field review before saving.',
      'Scoped API keys and live webhook tester for IoT sensors, BMS, and ERP feeds.',
    ],
    subServices: [
      {
        label: 'Field Mode',
        detail: 'Fast mobile capture with QR, photos, GPS, and offline queue.',
        targetView: 'field',
      },
      {
        label: '128 Services Catalog',
        detail: 'Inspect ingested data directly inside each service record.',
        targetView: 'services',
      },
    ],
    quickAction: { label: 'Open Field Mode', actionId: 'open-field' },
  },
  field: {
    id: 'field',
    title: 'Field Mode',
    summary: 'Fast mobile capture for technicians: QR, compressed photos, GPS, and auto-sync offline queue.',
    keyPoints: [
      '6 quick actions (CAFM incident, stock, reading, intervention, asset) plus 128 services.',
      'Local IndexedDB offline storage with automatic background sync when online.',
      'Built-in duplicate protection and direct access to AI paper work order scanning.',
    ],
    subServices: [
      {
        label: 'Import & Data',
        detail: 'Bulk CSV/Excel imports, AI extraction, and API connectors.',
        targetView: 'ingest',
      },
      {
        label: 'CAFM Claims',
        detail: 'Track reported incidents and their SLA deadlines.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'Open Import & Data', actionId: 'open-ingest' },
  },
  fleet: {
    id: 'fleet',
    title: 'GeoFleet',
    summary: 'Global real-time geolocation platform, iButton driver identification, and fleet SLA tracking.',
    keyPoints: [
      'Track vehicles live (speed, heading, engine status) with entity-scoped RBAC filtering.',
      'Identify each driver via iButton key, alert on exceptions, and enforce 0 km/h restart inhibit.',
      'Export PDF/Excel reports and manage reservations, missions, SLA tickets, and unlimited accounts.',
    ],
    subServices: [
      {
        label: 'Field Mode',
        detail: 'Offline mobile capture with QR and compressed photos.',
        targetView: 'field',
      },
      {
        label: 'CAFM Claims',
        detail: 'Correlate field interventions and mission orders.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'Open Field Mode', actionId: 'open-field' },
  },
  workflows: {
    id: 'workflows',
    title: 'Automated Workflows',
    summary: 'Create, enable, and run automation chains connected to agents and services.',
    keyPoints: [
      'Organize workflows by domain (Finance, People ops, IT & access).',
      'Trigger a manual run or pause a flow in one click.',
      'Link each automation to a dedicated agent and track its execution history.',
    ],
    subServices: [
      {
        label: 'Approvals Queue',
        detail: 'Validate human checkpoints required by your workflows.',
        targetView: 'approvals',
      },
      {
        label: 'Execution History',
        detail: 'Analyze durations, statuses, and detailed logs.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'New workflow', actionId: 'new-workflow' },
  },
  approvals: {
    id: 'approvals',
    title: 'Human Approvals',
    summary: 'Approve or reject critical requests triggered by workflows and CAFM tickets.',
    keyPoints: [
      'Review each request with its context, origin, and urgency level.',
      'Approve or reject individually or in batches to unblock workflows.',
      'Every decision is logged for multi-user traceability.',
    ],
    subServices: [
      {
        label: 'Active Workflows',
        detail: 'See automated flows generating these validations.',
        targetView: 'workflows',
      },
      {
        label: 'History',
        detail: 'Review the complete audit of validated executions.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'View workflows', actionId: 'new-workflow' },
  },
  history: {
    id: 'history',
    title: 'Execution History',
    summary: 'Audit every agent and workflow execution with logs, latency, and deliverables.',
    keyPoints: [
      'Filter succeeded or failed runs to diagnose issues quickly.',
      'Open any run detail to read the prompt, logs, and deliverables.',
      'Re-run an agent directly in Studio whenever adjustments are needed.',
    ],
    subServices: [
      {
        label: 'Agent Orbit',
        detail: 'Rerun an agent or inspect its configuration panel.',
        targetView: 'orbit',
      },
      {
        label: 'Quota Calculator',
        detail: 'Estimate run and token usage for your workload.',
        targetView: 'calculator',
      },
    ],
    quickAction: { label: 'Open Agent Orbit', actionId: 'open-orbit' },
  },
  users: {
    id: 'users',
    title: 'Multi-User Management',
    summary: 'Administer members, access roles, invitations, and organization settings.',
    keyPoints: [
      'Invite collaborators via access token and assign roles (Owner, Admin, Operator).',
      'Switching organizations strictly isolates data per tenant.',
      'Track seats used against your active plan.',
    ],
    subServices: [
      {
        label: 'Quota Calculator',
        detail: 'Size your seat and monthly volume requirements.',
        targetView: 'calculator',
      },
      {
        label: 'CAFM Settings',
        detail: 'Manage Superadmin permissions on claims.',
        targetView: 'cafm-settings',
      },
    ],
    quickAction: { label: 'Calculate quotas', actionId: 'open-calculator' },
  },
  profile: {
    id: 'profile',
    title: 'Operator Profile',
    summary: 'Update your identity, business role, avatar, and session preferences.',
    keyPoints: [
      'Edit your display name, job title, and profile photo.',
      'Check your active organization and permission level.',
      'Customize light/dark mode and display preferences.',
    ],
    subServices: [
      {
        label: 'Overview',
        detail: 'Return to the main workspace dashboard.',
        targetView: 'overview',
      },
      {
        label: 'Multi-User',
        detail: 'Manage colleagues and roles within the same tenant.',
        targetView: 'users',
      },
    ],
    quickAction: { label: 'Dashboard', actionId: 'open-orbit' },
  },
  vitrine: {
    id: 'vitrine',
    title: 'SENSORIUM CAFM Showcase',
    summary: 'Discover the 6 application pillars, BIM/IoT capabilities, and business use cases.',
    keyPoints: [
      'Browse CMMS, 3D digital twin, AI copilot, and multi-site ERP solutions.',
      'Compare operational benefits before activating a demo workspace.',
      'Open the quota calculator or start a discovery trial directly.',
    ],
    subServices: [
      {
        label: 'Quota Calculator',
        detail: 'Estimate token costs, agent runs, and seats.',
        targetView: 'calculator',
      },
      {
        label: '128 Services Catalog',
        detail: 'Explore available microservices in the platform.',
        targetView: 'services',
      },
    ],
    quickAction: { label: 'Quota calculator', actionId: 'open-calculator' },
  },
  calculator: {
    id: 'calculator',
    title: 'Quota Calculator',
    summary: 'Simulate monthly AI run, user, and cost needs based on your activity volume.',
    keyPoints: [
      'Adjust sites, CAFM tickets, stock items, and agent run frequency.',
      'Identify the right-sized plan immediately without overprovisioning.',
      'Compare monthly and annual options transparently.',
    ],
    subServices: [
      {
        label: 'Product Showcase',
        detail: 'View the complete overview of SENSORIUM modules.',
        targetView: 'vitrine',
      },
      {
        label: 'Multi-User',
        detail: 'Verify seats currently used in your workspace.',
        targetView: 'users',
      },
    ],
    quickAction: { label: 'View Showcase', actionId: 'open-vitrine' },
  },
  'access-gate': {
    id: 'access-gate',
    title: 'Multi-Tenant Workspace Access',
    summary: 'Create an account or sign in, then activate a pass to unlock all modules.',
    keyPoints: [
      'Step 1: Register your organization or sign in with Google/email.',
      'Step 2: Activate the 10-day Discovery Pass or the plan suited to your team.',
      'Browse the Showcase and Quota Calculator freely even before activation.',
    ],
    subServices: [
      {
        label: 'SENSORIUM Showcase',
        detail: 'Explore CAFM, AI, and Inventory features before signing up.',
        targetView: 'vitrine',
      },
      {
        label: 'Quota Calculator',
        detail: 'Estimate your monthly usage and seat requirements.',
        targetView: 'calculator',
      },
    ],
    quickAction: { label: 'Open Calculator', actionId: 'open-calculator' },
  },
};

export interface ResolveServicePlacardInput {
  activeView: WorkspaceView;
  isWorkspaceUnlocked: boolean;
  orbitMode?: 'constellation' | 'studio' | 'ice';
  servicesCatalogMode?: 'categories' | 'directory' | 'twin';
  selectedRubriqueId?: string | null;
  selectedPillar?: SensoriumRubrique['pillar'] | null;
  selectedServiceId?: string | null;
}

export function resolvePlacardViewKey(
  activeView: WorkspaceView,
  isWorkspaceUnlocked: boolean
): ServicePlacardViewKey {
  if (!isWorkspaceUnlocked) {
    if (activeView === 'vitrine' || activeView === 'calculator') {
      return activeView;
    }
    return 'access-gate';
  }
  if (activeView === 'erp') {
    return 'overview';
  }
  return activeView;
}

export function resolveServicePlacardGuide(
  input: ResolveServicePlacardInput
): ServicePlacardGuide {
  const key = resolvePlacardViewKey(input.activeView, input.isWorkspaceUnlocked);

  if (key === 'access-gate') {
    return BASE_PLACARDS['access-gate'];
  }

  if (!input.isWorkspaceUnlocked && (key === 'vitrine' || key === 'calculator')) {
    const base = BASE_PLACARDS[key];
    return {
      ...base,
      quickAction: { label: 'Activate access', actionId: 'open-signup' },
    };
  }

  if (key === 'orbit' && input.orbitMode === 'studio') {
    return {
      id: 'orbit-studio',
      title: 'Agent Orbit · Document Studio',
      summary: 'Chat with the selected agent, attach PDF/DOCX/CSV files, and export structured reports.',
      keyPoints: [
        'Pick an agent on the left and send your prompt with or without attachments.',
        'Follow reasoning steps and preview every multi-tab deliverable.',
        'Switch back to Constellation view to steer all 36 agents in parallel.',
      ],
      subServices: [
        {
          label: 'Constellation View (36)',
          detail: 'Return to the global graph of 6 hubs and 36 agents.',
          actionId: 'open-orbit-constellation',
        },
        {
          label: 'Run History',
          detail: 'Review conversations and previously generated exports.',
          targetView: 'history',
        },
      ],
      quickAction: { label: 'Constellation View', actionId: 'open-orbit-constellation' },
    };
  }

  if (key === 'orbit' && input.orbitMode === 'ice') {
    return {
      id: 'orbit-ice',
      title: 'Agent Orbit · Ice Orbit',
      summary: 'Frosted-glass conversational bar with animated Canvas 2D skaters connected to 36 AI agents.',
      keyPoints: [
        'Choose an expert agent and send your prompt directly from the frosted bar.',
        'Switch themes (Frost, Neon, Pastel, Midnight) and tune skaters, speed, snow, and opacity.',
        'Switch to Studio anytime to attach files or export deliverables.',
      ],
      subServices: [
        {
          label: 'Constellation View (36)',
          detail: 'Return to the global graph of 6 hubs and 36 agents.',
          actionId: 'open-orbit-constellation',
        },
        {
          label: 'Run History',
          detail: 'View conversations and generated reports.',
          targetView: 'history',
        },
      ],
      quickAction: { label: 'Constellation View', actionId: 'open-orbit-constellation' },
    };
  }

  if (key === 'services' && input.selectedServiceId) {
    for (const rubrique of SENSORIUM_RUBRIQUES) {
      const svc = rubrique.services.find((s) => s.id === input.selectedServiceId);
      if (svc) {
        return {
          id: `services:service:${svc.id}`,
          title: svc.name,
          summary: svc.summary,
          keyPoints: [
            `Domain: ${rubrique.title} (${rubrique.pillar}) · Cluster: ${rubrique.cluster}.`,
            `Nominal latency ${svc.latencyMs} ms · Linked Orbit agent (${svc.linkedAgentId}).`,
            'Open the reflection sheet alongside to run an AI audit or trigger the agent.',
          ],
          subServices: rubrique.services.map((sibling) => ({
            label: sibling.name,
            detail:
              sibling.id === svc.id
                ? `Active service · ${sibling.latencyMs} ms`
                : sibling.summary,
            targetView: 'services' as WorkspaceView,
            rubriqueId: rubrique.id,
            serviceId: sibling.id,
          })),
          quickAction: {
            label: 'Back to domain',
            actionId: 'clear-service-selection',
          },
        };
      }
    }
  }

  if (key === 'services' && input.selectedRubriqueId) {
    const rubrique = SENSORIUM_RUBRIQUES.find((r) => r.id === input.selectedRubriqueId);
    if (rubrique) {
      return {
        id: `services:${rubrique.id}`,
        title: `${rubrique.title} (${rubrique.count} services)`,
        summary: rubrique.description,
        keyPoints: [
          `Pillar: ${rubrique.pillar} · Cluster: ${rubrique.cluster}.`,
          `Inspect latency and linked agent for each of the ${rubrique.count} sub-services.`,
          'Click a sub-service here or in the catalog to open its complete sheet.',
        ],
        subServices: rubrique.services.map((svc) => ({
          label: svc.name,
          detail: svc.summary,
          targetView: 'services' as WorkspaceView,
          rubriqueId: rubrique.id,
          serviceId: svc.id,
        })),
        quickAction: {
          label: `All services (${SENSORIUM_TOTAL_SERVICES})`,
          actionId: 'clear-rubrique-filter',
        },
      };
    }
  }

  if (key === 'services' && input.selectedPillar) {
    const matchingRubriques = SENSORIUM_RUBRIQUES.filter((r) => r.pillar === input.selectedPillar);
    const totalCount = matchingRubriques.reduce((sum, r) => sum + r.count, 0);
    if (matchingRubriques.length > 0) {
      return {
        id: `services-pillar:${input.selectedPillar}`,
        title: `Pillar · ${input.selectedPillar}`,
        summary: `Groups ${matchingRubriques.length} domains and ${totalCount} specialized services in this area.`,
        keyPoints: [
          'Each domain below groups dedicated endpoints with real-time SLA tracking.',
          'Select a domain to view its sub-services and associated agents.',
          'Reset the filter anytime to return to all 128 services.',
        ],
        subServices: matchingRubriques.slice(0, 6).map((rub) => ({
          label: rub.title,
          detail: `${rub.count} services · ${rub.description}`,
          targetView: 'services' as WorkspaceView,
          rubriqueId: rub.id,
        })),
        quickAction: {
          label: 'Reset filter',
          actionId: 'clear-rubrique-filter',
        },
      };
    }
  }

  if (key === 'services' && input.servicesCatalogMode === 'twin') {
    return {
      id: 'services-twin',
      title: 'Catalog · 3D BIM Digital Twin',
      summary: 'Visualize technical nodes, IoT sensors, and critical building services in 3D.',
      keyPoints: [
        'Rotate or zoom the 3D scene to explore operational clusters.',
        'Click any twin node to immediately view its role and service audit.',
        'Switch back to Categories view to manage remediation plans by domain.',
      ],
      subServices: [
        {
          label: '20 Domains View',
          detail: 'SLA cards, action plan, and detailed diagnostics per domain.',
          actionId: 'open-services-categories',
        },
        {
          label: `Directory (${SENSORIUM_TOTAL_SERVICES} roles)`,
          detail: 'Filterable tabular list of all endpoints.',
          actionId: 'open-services-directory',
        },
      ],
      quickAction: { label: 'Categories View', actionId: 'open-services-categories' },
    };
  }

  if (key === 'services' && input.servicesCatalogMode === 'directory') {
    return {
      id: 'services-directory',
      title: `Directory · ${SENSORIUM_TOTAL_SERVICES} Services`,
      summary: 'Browse all services, linked agents, SLAs, and p95 latencies in a table.',
      keyPoints: [
        'Instantly filter the 128 services by keyword, domain, or operational status.',
        'Open a service reflection sheet or its linked Orbit agent directly.',
        'Export a complete PDF or Word DOCX report for technical committees.',
      ],
      subServices: [
        {
          label: '20 Domains View',
          detail: 'Grouped by business hubs with AI action plans.',
          actionId: 'open-services-categories',
        },
        {
          label: '3D BIM Digital Twin',
          detail: 'Switch to the interactive spatial topology.',
          actionId: 'open-services-twin',
        },
      ],
      quickAction: { label: 'Categories View', actionId: 'open-services-categories' },
    };
  }

  return BASE_PLACARDS[key] ?? BASE_PLACARDS.overview;
}

export function createDefaultPlacardPrefs(): ServicePlacardPrefs {
  return { hiddenByKey: {}, expandedByKey: {} };
}

export function loadPlacardPrefs(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): ServicePlacardPrefs {
  if (!storage) return createDefaultPlacardPrefs();
  try {
    const raw = storage.getItem(PLACARD_PREFS_STORAGE_KEY);
    if (!raw) return createDefaultPlacardPrefs();
    const parsed = JSON.parse(raw) as Partial<ServicePlacardPrefs>;
    const hiddenByKey: Record<string, boolean> = {};
    const expandedByKey: Record<string, boolean> = {};
    if (parsed.hiddenByKey && typeof parsed.hiddenByKey === 'object') {
      for (const [k, v] of Object.entries(parsed.hiddenByKey)) {
        if (typeof v === 'boolean') hiddenByKey[k] = v;
      }
    }
    if (parsed.expandedByKey && typeof parsed.expandedByKey === 'object') {
      for (const [k, v] of Object.entries(parsed.expandedByKey)) {
        if (typeof v === 'boolean') expandedByKey[k] = v;
      }
    }
    return { hiddenByKey, expandedByKey };
  } catch {
    return createDefaultPlacardPrefs();
  }
}

export function savePlacardPrefs(
  prefs: ServicePlacardPrefs,
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(PLACARD_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or private mode storage restrictions
  }
}

export function setPlacardHiddenForKey(
  prefs: ServicePlacardPrefs,
  viewKey: ServicePlacardViewKey,
  hidden: boolean
): ServicePlacardPrefs {
  return {
    ...prefs,
    hiddenByKey: {
      ...prefs.hiddenByKey,
      [viewKey]: hidden,
    },
  };
}

export function setPlacardExpandedForKey(
  prefs: ServicePlacardPrefs,
  viewKey: ServicePlacardViewKey,
  expanded: boolean
): ServicePlacardPrefs {
  return {
    ...prefs,
    expandedByKey: {
      ...prefs.expandedByKey,
      [viewKey]: expanded,
    },
  };
}
