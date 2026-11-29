import type { SensoriumRubrique } from '../types/agent';

export const SENSORIUM_TOTAL_SERVICES = 128;

export interface SensoriumModePill {
  id: string;
  label: string;
  targetView: 'services' | 'orbit';
  pillarFilter?: SensoriumRubrique['pillar'];
}

export const SENSORIUM_MODE_PILLS: SensoriumModePill[] = [
  {
    id: 'pill-showcase',
    label: 'Showcase & Solutions',
    targetView: 'services',
    pillarFilter: 'Showcase & Solutions',
  },
  {
    id: 'pill-erp',
    label: 'Global ERP View',
    targetView: 'services',
    pillarFilter: 'Global ERP View',
  },
  {
    id: 'pill-vision',
    label: 'Vision Dashboard',
    targetView: 'services',
    pillarFilter: 'Vision Dashboard',
  },
  {
    id: 'pill-asset',
    label: '360° Asset Profile',
    targetView: 'services',
    pillarFilter: '360° Asset Profile',
  },
  {
    id: 'pill-twin',
    label: '3D Digital Twin',
    targetView: 'services',
    pillarFilter: '3D Digital Twin',
  },
  {
    id: 'pill-copilot',
    label: 'AI Copilot',
    targetView: 'services',
    pillarFilter: 'AI Copilot',
  },
  {
    id: 'pill-orbit',
    label: 'Agent Orbit',
    targetView: 'orbit',
  },
];

export const SENSORIUM_RUBRIQUES: SensoriumRubrique[] = [
  {
    id: 'rub-1',
    title: 'Public Showcase & Documentation',
    count: 12,
    icon: 'globe',
    pillar: 'Showcase & Solutions',
    cluster: 'Platform Core',
    description: 'Public documentation, interactive showcases, and developer guides.',
    services: [
      {
        id: 'svc-1',
        name: 'Showcase Engine',
        endpoint: '/api/showcase',
        status: 'online',
        latencyMs: 24,
        linkedAgentId: 'r1',
        summary: 'Renders interactive UI previews',
      },
      {
        id: 'svc-2',
        name: 'Docs API',
        endpoint: '/api/docs',
        status: 'online',
        latencyMs: 18,
        linkedAgentId: 'r2',
        summary: 'Serves markdown knowledge base',
      },
    ],
  },
  {
    id: 'rub-2',
    title: 'Overview & ERP',
    count: 10,
    icon: 'server',
    pillar: 'Global ERP View',
    cluster: 'Enterprise',
    description: 'Core ERP connectors and executive overview telemetry.',
    services: [
      {
        id: 'svc-3',
        name: 'ERP Sync Core',
        endpoint: '/api/erp/sync',
        status: 'online',
        latencyMs: 45,
        linkedAgentId: 'l2',
        summary: 'Bridges financial ledgers',
      },
    ],
  },
];
