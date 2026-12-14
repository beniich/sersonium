import type { SensoriumRubrique } from '../types/agent';

export type VitrineCategory = 'all' | 'cafm' | 'security' | 'compliance' | 'cloud' | 'analytics';

export interface VitrineVisualAsset {
  id: string;
  src: string;
  title: string;
  subtitle: string;
  category: Exclude<VitrineCategory, 'all'>;
  categoryLabel: string;
  targetPillar: SensoriumRubrique['pillar'];
}

export interface DemoRequestInput {
  fullName: string;
  email: string;
  company: string;
  moduleFocus?: string;
  phone?: string;
  message?: string;
}

export const VITRINE_HERO_ASSETS = {
  logo: '/assets/aistudio/sersonium_logo_af344a89.png',
  campus: '/assets/aistudio/Campus_intelligent_futuriste_connect__82b73080.png',
  dashboard: '/assets/aistudio/Tableau_de_bord_futuriste_Sensorium_CAFM_Pro__1__31ff217c.png',
};

export const VITRINE_CATEGORY_TABS: { id: VitrineCategory; label: string }[] = [
  { id: 'all', label: 'All Solutions' },
  { id: 'cafm', label: 'CAFM & CMMS' },
  { id: 'security', label: 'Security & Access' },
  { id: 'compliance', label: 'DORA Compliance' },
  { id: 'cloud', label: 'Cloud & Network' },
  { id: 'analytics', label: 'Analytics & BI' },
];

export const VITRINE_CROPPED_ASSETS: VitrineVisualAsset[] = [
  {
    id: 'tech-01',
    src: '/assets/vitrine/vitrine-tech-01-smart-building.png',
    title: 'Multi-Site Portfolio & Campuses',
    subtitle: 'Consolidated supervision of commercial buildings, industrial plants, and connected campuses.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'tech-02',
    src: '/assets/vitrine/vitrine-tech-02-iot-campus.png',
    title: 'IoT & Sensor Supervision',
    subtitle: 'Real-time collection of HVAC telemetry, indoor air quality, and multi-utility meters.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: '3D Digital Twin',
  },
  {
    id: 'tech-03',
    src: '/assets/vitrine/vitrine-tech-03-cloud-servers.png',
    title: 'Sovereign Cloud Clusters',
    subtitle: 'High-availability infrastructure hosted in Europe with automatic multi-zone failover.',
    category: 'cloud',
    categoryLabel: 'Cloud & Network',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'tech-04',
    src: '/assets/vitrine/vitrine-tech-04-security-shield.png',
    title: 'Zero-Trust ZTNA Shield',
    subtitle: 'Continuous mTLS access verification and advanced perimeter threat protection.',
    category: 'security',
    categoryLabel: 'Security & Access',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'tech-05',
    src: '/assets/vitrine/vitrine-tech-05-digital-twin.png',
    title: '3D BIM Digital Twin',
    subtitle: 'Interactive 3D models linked directly to technical asset lifecycles.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: '3D Digital Twin',
  },
  {
    id: 'tech-06',
    src: '/assets/vitrine/vitrine-tech-06-maintenance-gmao.png',
    title: 'Preventive Maintenance & CMMS',
    subtitle: 'Automated preventive schedules and mobile field technician work orders.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: '360° Asset Profile',
  },
  {
    id: 'tech-07',
    src: '/assets/vitrine/vitrine-tech-07-biometric-access.png',
    title: 'Access Control & Identities',
    subtitle: 'SSO federation, MFA, and dynamic multi-organization RBAC permission matrices.',
    category: 'security',
    categoryLabel: 'Security & Access',
    targetPillar: 'Global ERP View',
  },
  {
    id: 'tech-08',
    src: '/assets/vitrine/vitrine-tech-08-global-network.png',
    title: 'Edge Network & 24/7 Hypervision',
    subtitle: 'Ultra-fast distributed nodes powering 36 autonomous AI agents.',
    category: 'cloud',
    categoryLabel: 'Cloud & Network',
    targetPillar: 'Vision Dashboard',
  },
  {
    id: 'tech-09',
    src: '/assets/vitrine/vitrine-tech-09-analytics-growth.png',
    title: 'KPI Tracking & Predictive OPEX',
    subtitle: 'Budget consolidation and early detection of maintenance cost overruns.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'Vision Dashboard',
  },
  {
    id: 'tech-10',
    src: '/assets/vitrine/vitrine-tech-10-team-collab.png',
    title: 'Multi-Site Team Collaboration',
    subtitle: 'Real-time approval workflows and contractor coordination across sites.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: 'Global ERP View',
  },
  {
    id: 'tech-11',
    src: '/assets/vitrine/vitrine-tech-11-database-shield.png',
    title: 'Data Sovereignty & Encryption',
    subtitle: 'AES-256 encrypted storage and strict per-tenant isolation.',
    category: 'compliance',
    categoryLabel: 'DORA Compliance',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'tech-12',
    src: '/assets/vitrine/vitrine-tech-12-smart-city.png',
    title: 'Territory & Campus Supervision',
    subtitle: 'Global energy steering and automated Tertiary Decree compliance.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: '3D Digital Twin',
  },
  {
    id: 'saas-01',
    src: '/assets/vitrine/vitrine-saas-01-cloud-platform.png',
    title: 'Hybrid Multi-Cloud Orchestration',
    subtitle: 'Sovereign deployment across AWS, Azure, GCP, or dedicated European cloud.',
    category: 'cloud',
    categoryLabel: 'Cloud & Network',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'saas-02',
    src: '/assets/vitrine/vitrine-saas-02-security-shield.png',
    title: 'WAF Protection & Continuous Audit',
    subtitle: 'Active API monitoring and automated threat blocking.',
    category: 'security',
    categoryLabel: 'Security & Access',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'saas-03',
    src: '/assets/vitrine/vitrine-saas-03-datacenter-racks.png',
    title: 'Tier IV Redundant Datacenters',
    subtitle: 'Cross-site synchronous replication guaranteeing 99.99% availability.',
    category: 'cloud',
    categoryLabel: 'Cloud & Network',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'saas-04',
    src: '/assets/vitrine/vitrine-saas-04-glass-building.png',
    title: 'Commercial Real Estate Management',
    subtitle: 'Real-time tracking of leases, floor areas, and cost per square meter.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: 'Global ERP View',
  },
  {
    id: 'saas-05',
    src: '/assets/vitrine/vitrine-saas-05-analytics-ui.png',
    title: 'Executive Dashboards',
    subtitle: 'Consolidated real-time metrics for real estate and IT leadership.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'Vision Dashboard',
  },
  {
    id: 'saas-06',
    src: '/assets/vitrine/vitrine-saas-06-automation-gear.png',
    title: 'Automation & Workflow Engine',
    subtitle: 'Intelligent escalation routing and automated work order generation.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'AI Copilot',
  },
  {
    id: 'saas-07',
    src: '/assets/vitrine/vitrine-saas-07-node-mesh.png',
    title: '36 AI Agents Orbit Topology',
    subtitle: 'Visual real-time orchestration across 6 operational pillars.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'AI Copilot',
  },
  {
    id: 'saas-08',
    src: '/assets/vitrine/vitrine-saas-08-edge-globe.png',
    title: 'Global Network & Multi-Currency',
    subtitle: 'International subsidiary operations with EUR/USD consolidation.',
    category: 'cloud',
    categoryLabel: 'Cloud & Network',
    targetPillar: 'Global ERP View',
  },
  {
    id: 'saas-09',
    src: '/assets/vitrine/vitrine-saas-09-laptop-sync.png',
    title: 'Field Technician & Offline Mode',
    subtitle: 'Instant synchronization between field interventions and the central ERP.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: '360° Asset Profile',
  },
  {
    id: 'saas-10',
    src: '/assets/vitrine/vitrine-saas-10-cctv-camera.png',
    title: 'Connected Perimeter Security',
    subtitle: 'Live correlation of video feeds and intrusion alerts on site maps.',
    category: 'security',
    categoryLabel: 'Security & Access',
    targetPillar: '3D Digital Twin',
  },
  {
    id: 'saas-11',
    src: '/assets/vitrine/vitrine-saas-11-mobile-identity.png',
    title: 'Mobile Identity & Badges',
    subtitle: 'Biometric authentication and secure temporary access passes.',
    category: 'security',
    categoryLabel: 'Security & Access',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'saas-12',
    src: '/assets/vitrine/vitrine-saas-12-compliance-doc.png',
    title: 'DORA Art. 24 Regulatory Register',
    subtitle: 'Timestamped audit evidence and ICT operational resilience reports.',
    category: 'compliance',
    categoryLabel: 'DORA Compliance',
    targetPillar: 'Showcase & Solutions',
  },
  {
    id: 'saas-13',
    src: '/assets/vitrine/vitrine-saas-13-control-room.png',
    title: 'Hypervision Command Room',
    subtitle: 'Unified 24/7 supervision of critical incidents and SLA commitments.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'Vision Dashboard',
  },
  {
    id: 'saas-14',
    src: '/assets/vitrine/vitrine-saas-14-support-headset.png',
    title: 'Service Desk & Helpdesk',
    subtitle: 'Automated occupant request triage powered by AI Copilot.',
    category: 'cafm',
    categoryLabel: 'CAFM & CMMS',
    targetPillar: 'AI Copilot',
  },
  {
    id: 'saas-15',
    src: '/assets/vitrine/vitrine-saas-15-kpi-bars.png',
    title: 'Cost & SLA Performance Analytics',
    subtitle: 'Granular measurement of maintenance ROI and vendor SLA adherence.',
    category: 'analytics',
    categoryLabel: 'Analytics & BI',
    targetPillar: 'Vision Dashboard',
  },
  {
    id: 'saas-16',
    src: '/assets/vitrine/vitrine-saas-16-partnership.png',
    title: 'Vendor & Contract Governance',
    subtitle: 'Shared tracking of contract milestones, penalties, and quality audits.',
    category: 'compliance',
    categoryLabel: 'DORA Compliance',
    targetPillar: 'Global ERP View',
  },
];

export function filterVitrineAssets(
  assets: VitrineVisualAsset[],
  category: VitrineCategory,
  query = ''
): VitrineVisualAsset[] {
  const q = query.trim().toLowerCase();
  return assets.filter((asset) => {
    if (category !== 'all' && asset.category !== category) return false;
    if (!q) return true;
    return (
      asset.title.toLowerCase().includes(q) ||
      asset.subtitle.toLowerCase().includes(q) ||
      asset.categoryLabel.toLowerCase().includes(q) ||
      asset.targetPillar.toLowerCase().includes(q)
    );
  });
}

export function validateDemoRequest(input: DemoRequestInput): {
  valid: boolean;
  errors: Partial<Record<keyof DemoRequestInput, string>>;
} {
  const errors: Partial<Record<keyof DemoRequestInput, string>> = {};
  if (!input.fullName.trim()) {
    errors.fullName = 'Please enter your full name.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = 'Please enter a valid work email address.';
  }
  if (!input.company.trim()) {
    errors.company = 'Please enter your company or organization name.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
