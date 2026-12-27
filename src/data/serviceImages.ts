import { SENSORIUM_RUBRIQUES } from './sensoriumCatalog';
import {
  resolvePlacardViewKey,
  type ResolveServicePlacardInput,
  type ServicePlacardViewKey,
} from './servicePlacards';
import type { ServiceDiagramSpec } from './serviceDiagrams';
import type { SensoriumRubrique } from '../types/agent';

export interface ServiceVisualAsset {
  id: string;
  src: string;
  title: string;
  alt: string;
}

export const SERVICE_VISUAL_ASSETS = {
  cloudPlatform: {
    id: 'cloud-platform',
    src: '/assets/vitrine/vitrine-saas-01-cloud-platform.png',
    title: 'Sovereign Cloud & Infrastructure',
    alt: 'Sovereign cloud infrastructure and redundant SENSORIUM servers',
  },
  securityShield: {
    id: 'security-shield',
    src: '/assets/vitrine/vitrine-saas-02-security-shield.png',
    title: 'Zero-Trust & WAF Shield',
    alt: 'Zero-Trust protection with security shield and padlock',
  },
  datacenterRacks: {
    id: 'datacenter-racks',
    src: '/assets/vitrine/vitrine-saas-03-datacenter-racks.png',
    title: 'Datacenters & ERP Connectors',
    alt: 'High-availability server rack aisle in a datacenter',
  },
  glassBuilding: {
    id: 'glass-building',
    src: '/assets/vitrine/vitrine-saas-04-glass-building.png',
    title: '360° Real Estate Portfolio',
    alt: 'Connected commercial building for 360° asset management',
  },
  analyticsUi: {
    id: 'analytics-ui',
    src: '/assets/vitrine/vitrine-saas-05-analytics-ui.png',
    title: 'Cockpit & BI Analytics',
    alt: 'Transparent analytics interface with real-time KPI charts',
  },
  automationGear: {
    id: 'automation-gear',
    src: '/assets/vitrine/vitrine-saas-06-automation-gear.png',
    title: 'Automation & Workflow Engine',
    alt: 'Illuminated metallic gear symbolizing workflow orchestration',
  },
  nodeMesh: {
    id: 'node-mesh',
    src: '/assets/vitrine/vitrine-saas-07-node-mesh.png',
    title: '36 Agent Orbit Constellation',
    alt: 'Distributed mesh of interconnected nodes and cubes for Agent Orbit',
  },
  edgeGlobe: {
    id: 'edge-globe',
    src: '/assets/vitrine/vitrine-saas-08-edge-globe.png',
    title: 'Global & Multi-Site Network',
    alt: 'Connected globe for multi-site operations and global ERP',
  },
  laptopSync: {
    id: 'laptop-sync',
    src: '/assets/vitrine/vitrine-saas-09-laptop-sync.png',
    title: 'Field Mobility & Stock Sync',
    alt: 'Laptop with bidirectional cloud sync for field operations and inventory',
  },
  cctvCamera: {
    id: 'cctv-camera',
    src: '/assets/vitrine/vitrine-saas-10-cctv-camera.png',
    title: 'Video Surveillance & Perimeter Security',
    alt: 'Smart connected camera for physical site security',
  },
  mobileIdentity: {
    id: 'mobile-identity',
    src: '/assets/vitrine/vitrine-saas-11-mobile-identity.png',
    title: 'Mobile Identity & Operator Profile',
    alt: 'Transparent smartphone showing operator identity badge and profile',
  },
  complianceDoc: {
    id: 'compliance-doc',
    src: '/assets/vitrine/vitrine-saas-12-compliance-doc.png',
    title: 'DORA Compliance & Approvals',
    alt: 'Auditable validated document with regulatory compliance seal',
  },
  controlRoom: {
    id: 'control-room',
    src: '/assets/vitrine/vitrine-saas-13-control-room.png',
    title: '24/7 Hypervision Room',
    alt: 'Wall of telemetry monitoring and global supervision screens',
  },
  supportHeadset: {
    id: 'support-headset',
    src: '/assets/vitrine/vitrine-saas-14-support-headset.png',
    title: 'Claims & Support Center',
    alt: 'Connected support headset for claims and occupant request management',
  },
  kpiBars: {
    id: 'kpi-bars',
    src: '/assets/vitrine/vitrine-saas-15-kpi-bars.png',
    title: 'OPEX & Budget Performance',
    alt: 'Financial growth bar chart and budget indicators',
  },
  partnershipSla: {
    id: 'partnership-sla',
    src: '/assets/vitrine/vitrine-saas-16-partnership.png',
    title: 'SLA & Vendor Governance',
    alt: 'Digital handshake symbolizing SLA commitments and contracts',
  },
  smartBuilding: {
    id: 'smart-building',
    src: '/assets/vitrine/vitrine-tech-01-smart-building.png',
    title: 'SENSORIUM Connected Campus',
    alt: 'Smart real estate complex surrounded by connected luminous arcs',
  },
  iotCampus: {
    id: 'iot-campus',
    src: '/assets/vitrine/vitrine-tech-02-iot-campus.png',
    title: 'IoT & BMS Building Supervision',
    alt: 'Building model with HVAC, lighting, temperature, and security sensors',
  },
  cloudServers: {
    id: 'cloud-servers',
    src: '/assets/vitrine/vitrine-tech-03-cloud-servers.png',
    title: '128 Microservices Architecture',
    alt: 'High-density server corridor with unified cloud infrastructure',
  },
  zeroTrustShield: {
    id: 'zero-trust-shield',
    src: '/assets/vitrine/vitrine-tech-04-security-shield.png',
    title: 'Zero-Trust Access Control',
    alt: 'Secure ZTNA shield with high-protection padlock',
  },
  digitalTwin: {
    id: 'digital-twin',
    src: '/assets/vitrine/vitrine-tech-05-digital-twin.png',
    title: '3D BIM Digital Twin',
    alt: 'Control workstation displaying a 3D BIM model and its sensors',
  },
  maintenanceGmao: {
    id: 'maintenance-gmao',
    src: '/assets/vitrine/vitrine-tech-06-maintenance-gmao.png',
    title: 'CAFM & CMMS Maintenance',
    alt: 'Safety helmet and industrial gear for CMMS maintenance',
  },
  biometricAccess: {
    id: 'biometric-access',
    src: '/assets/vitrine/vitrine-tech-07-biometric-access.png',
    title: 'Biometric Control & RBAC',
    alt: 'Biometric fingerprint access terminal for permissions management',
  },
  globalNetwork: {
    id: 'global-network',
    src: '/assets/vitrine/vitrine-tech-08-global-network.png',
    title: 'Real-Time Streams & AI Studio',
    alt: 'Planetary network connecting databases, cloud, and endpoints in real time',
  },
  analyticsGrowth: {
    id: 'analytics-growth',
    src: '/assets/vitrine/vitrine-tech-09-analytics-growth.png',
    title: 'AI Forecasts & Quotas',
    alt: 'Upward performance curve for predictive analytics and quotas',
  },
  teamCollab: {
    id: 'team-collab',
    src: '/assets/vitrine/vitrine-tech-10-team-collab.png',
    title: 'Multi-User Collaboration',
    alt: 'Operator team collaborating on a multi-tenant platform',
  },
  databaseShield: {
    id: 'database-shield',
    src: '/assets/vitrine/vitrine-tech-11-database-shield.png',
    title: 'Audit Log & Encrypted Data',
    alt: 'Database protected by a verification and audit shield',
  },
  smartCity: {
    id: 'smart-city',
    src: '/assets/vitrine/vitrine-tech-12-smart-city.png',
    title: 'Energy Efficiency & Sites',
    alt: 'Connected urban skyline illustrating multi-site energy management',
  },
} as const satisfies Record<string, ServiceVisualAsset>;

export const ALL_SERVICE_IMAGE_PATHS: string[] = Array.from(
  new Set(Object.values(SERVICE_VISUAL_ASSETS).map((asset) => asset.src))
);

export const BASE_VIEW_IMAGES: Record<ServicePlacardViewKey, ServiceVisualAsset> = {
  overview: SERVICE_VISUAL_ASSETS.analyticsUi,
  orbit: SERVICE_VISUAL_ASSETS.nodeMesh,
  services: SERVICE_VISUAL_ASSETS.cloudServers,
  claims: SERVICE_VISUAL_ASSETS.supportHeadset,
  'cafm-settings': SERVICE_VISUAL_ASSETS.maintenanceGmao,
  inventory: SERVICE_VISUAL_ASSETS.laptopSync,
  'inventory-settings': SERVICE_VISUAL_ASSETS.automationGear,
  ingest: SERVICE_VISUAL_ASSETS.databaseShield,
  field: SERVICE_VISUAL_ASSETS.mobileIdentity,
  fleet: SERVICE_VISUAL_ASSETS.globalNetwork,
  workflows: SERVICE_VISUAL_ASSETS.automationGear,
  approvals: SERVICE_VISUAL_ASSETS.complianceDoc,
  history: SERVICE_VISUAL_ASSETS.databaseShield,
  users: SERVICE_VISUAL_ASSETS.teamCollab,
  profile: SERVICE_VISUAL_ASSETS.mobileIdentity,
  vitrine: SERVICE_VISUAL_ASSETS.smartBuilding,
  calculator: SERVICE_VISUAL_ASSETS.analyticsGrowth,
  'access-gate': SERVICE_VISUAL_ASSETS.zeroTrustShield,
};

export const PILLAR_SERVICE_IMAGES: Record<SensoriumRubrique['pillar'], ServiceVisualAsset> = {
  'Showcase & Solutions': SERVICE_VISUAL_ASSETS.smartBuilding,
  'Global ERP View': SERVICE_VISUAL_ASSETS.edgeGlobe,
  'Vision Dashboard': SERVICE_VISUAL_ASSETS.controlRoom,
  '360° Asset Profile': SERVICE_VISUAL_ASSETS.glassBuilding,
  '3D Digital Twin': SERVICE_VISUAL_ASSETS.digitalTwin,
  'AI Copilot': SERVICE_VISUAL_ASSETS.nodeMesh,
};

export const RUBRIQUE_SERVICE_IMAGES: Record<string, ServiceVisualAsset> = {
  'patrimoine-cafm-gmao': SERVICE_VISUAL_ASSETS.maintenanceGmao,
  'jumeau-numerique-bim': SERVICE_VISUAL_ASSETS.digitalTwin,
  'supervision-iot-gtb': SERVICE_VISUAL_ASSETS.iotCampus,
  'efficacite-energetique': SERVICE_VISUAL_ASSETS.smartCity,
  'flux-temps-reel-kafka': SERVICE_VISUAL_ASSETS.globalNetwork,
  'zero-trust-ztna': SERVICE_VISUAL_ASSETS.zeroTrustShield,
  'conformite-dora-iso': SERVICE_VISUAL_ASSETS.complianceDoc,
  'gestion-identites-rbac': SERVICE_VISUAL_ASSETS.biometricAccess,
  'cloud-souverain-ha': SERVICE_VISUAL_ASSETS.cloudPlatform,
  'analytics-bi-predictif': SERVICE_VISUAL_ASSETS.analyticsUi,
  'erp-financier-budget': SERVICE_VISUAL_ASSETS.kpiBars,
  'fiche-actif-360': SERVICE_VISUAL_ASSETS.glassBuilding,
  'maintenance-predictive-ia': SERVICE_VISUAL_ASSETS.analyticsGrowth,
  'copilot-ia-agents': SERVICE_VISUAL_ASSETS.nodeMesh,
  'portail-occupants-services': SERVICE_VISUAL_ASSETS.supportHeadset,
  'mobilite-terrain-offline': SERVICE_VISUAL_ASSETS.laptopSync,
  'securite-physique-controle': SERVICE_VISUAL_ASSETS.cctvCamera,
  'orchestration-workflows-api': SERVICE_VISUAL_ASSETS.automationGear,
  'connecteurs-erp-it': SERVICE_VISUAL_ASSETS.datacenterRacks,
  'gouvernance-sla-qualite': SERVICE_VISUAL_ASSETS.partnershipSla,
};

const RUBRIQUE_SERVICE_VARIATIONS: Record<string, ServiceVisualAsset[]> = {
  'patrimoine-cafm-gmao': [
    SERVICE_VISUAL_ASSETS.glassBuilding,
    SERVICE_VISUAL_ASSETS.maintenanceGmao,
    SERVICE_VISUAL_ASSETS.laptopSync,
    SERVICE_VISUAL_ASSETS.partnershipSla,
    SERVICE_VISUAL_ASSETS.complianceDoc,
    SERVICE_VISUAL_ASSETS.databaseShield,
    SERVICE_VISUAL_ASSETS.automationGear,
    SERVICE_VISUAL_ASSETS.supportHeadset,
  ],
  'jumeau-numerique-bim': [
    SERVICE_VISUAL_ASSETS.digitalTwin,
    SERVICE_VISUAL_ASSETS.iotCampus,
    SERVICE_VISUAL_ASSETS.smartBuilding,
    SERVICE_VISUAL_ASSETS.glassBuilding,
    SERVICE_VISUAL_ASSETS.teamCollab,
    SERVICE_VISUAL_ASSETS.cctvCamera,
    SERVICE_VISUAL_ASSETS.complianceDoc,
  ],
  'supervision-iot-gtb': [
    SERVICE_VISUAL_ASSETS.iotCampus,
    SERVICE_VISUAL_ASSETS.globalNetwork,
    SERVICE_VISUAL_ASSETS.controlRoom,
    SERVICE_VISUAL_ASSETS.securityShield,
    SERVICE_VISUAL_ASSETS.automationGear,
    SERVICE_VISUAL_ASSETS.analyticsUi,
    SERVICE_VISUAL_ASSETS.databaseShield,
  ],
  'efficacite-energetique': [
    SERVICE_VISUAL_ASSETS.smartCity,
    SERVICE_VISUAL_ASSETS.analyticsGrowth,
    SERVICE_VISUAL_ASSETS.iotCampus,
    SERVICE_VISUAL_ASSETS.complianceDoc,
    SERVICE_VISUAL_ASSETS.kpiBars,
    SERVICE_VISUAL_ASSETS.smartBuilding,
  ],
  'flux-temps-reel-kafka': [
    SERVICE_VISUAL_ASSETS.globalNetwork,
    SERVICE_VISUAL_ASSETS.nodeMesh,
    SERVICE_VISUAL_ASSETS.databaseShield,
    SERVICE_VISUAL_ASSETS.complianceDoc,
    SERVICE_VISUAL_ASSETS.controlRoom,
    SERVICE_VISUAL_ASSETS.cloudServers,
  ],
};

function getServiceIndexFromId(serviceId: string): number {
  const match = serviceId.match(/-(\d+)$/);
  if (!match) return 0;
  return Math.max(0, Number.parseInt(match[1], 10) - 1);
}

export function resolveRubriqueImage(rubriqueId: string): ServiceVisualAsset {
  const direct = RUBRIQUE_SERVICE_IMAGES[rubriqueId];
  if (direct) return direct;
  const rub = SENSORIUM_RUBRIQUES.find((r) => r.id === rubriqueId);
  if (rub) {
    return PILLAR_SERVICE_IMAGES[rub.pillar] ?? SERVICE_VISUAL_ASSETS.cloudServers;
  }
  return SERVICE_VISUAL_ASSETS.cloudServers;
}

export function resolveServiceItemImage(
  rubriqueId: string,
  serviceId: string,
  serviceTitle?: string
): ServiceVisualAsset {
  const variations = RUBRIQUE_SERVICE_VARIATIONS[rubriqueId];
  if (variations && variations.length > 0) {
    const idx = getServiceIndexFromId(serviceId);
    const chosen = variations[idx % variations.length];
    return {
      ...chosen,
      title: serviceTitle || chosen.title,
      alt: serviceTitle ? `${serviceTitle} — ${chosen.title}` : chosen.alt,
    };
  }

  const base = resolveRubriqueImage(rubriqueId);
  return {
    ...base,
    title: serviceTitle || base.title,
    alt: serviceTitle ? `${serviceTitle} — ${base.title}` : base.alt,
  };
}

export function resolveServiceImage(input: ResolveServicePlacardInput): ServiceVisualAsset {
  const key = resolvePlacardViewKey(input.activeView, input.isWorkspaceUnlocked);

  if (key === 'access-gate') {
    return BASE_VIEW_IMAGES['access-gate'];
  }

  if (!input.isWorkspaceUnlocked && (key === 'vitrine' || key === 'calculator')) {
    return BASE_VIEW_IMAGES[key];
  }

  if (key === 'orbit' && (input.orbitMode === 'studio' || input.orbitMode === 'ice')) {
    return SERVICE_VISUAL_ASSETS.globalNetwork;
  }

  if (key === 'services' && input.selectedServiceId) {
    for (const rubrique of SENSORIUM_RUBRIQUES) {
      const svc = rubrique.services.find((s) => s.id === input.selectedServiceId);
      if (svc) {
        return resolveServiceItemImage(rubrique.id, svc.id, svc.name);
      }
    }
  }

  if (key === 'services' && input.selectedRubriqueId) {
    return resolveRubriqueImage(input.selectedRubriqueId);
  }

  if (key === 'services' && input.selectedPillar) {
    return PILLAR_SERVICE_IMAGES[input.selectedPillar] ?? BASE_VIEW_IMAGES.services;
  }

  if (key === 'services' && input.servicesCatalogMode === 'twin') {
    return SERVICE_VISUAL_ASSETS.digitalTwin;
  }

  if (key === 'services' && input.servicesCatalogMode === 'directory') {
    return SERVICE_VISUAL_ASSETS.controlRoom;
  }

  return BASE_VIEW_IMAGES[key] ?? BASE_VIEW_IMAGES.overview;
}

export function resolveServiceImageFromDiagramSpec(spec: ServiceDiagramSpec): ServiceVisualAsset {
  if (spec.id === 'orbit-studio') {
    return SERVICE_VISUAL_ASSETS.globalNetwork;
  }
  if (spec.id === 'services-twin') {
    return SERVICE_VISUAL_ASSETS.digitalTwin;
  }
  if (spec.id === 'services-directory') {
    return SERVICE_VISUAL_ASSETS.controlRoom;
  }
  if (spec.id.startsWith('services-pillar:')) {
    const pillar = spec.id.slice('services-pillar:'.length) as SensoriumRubrique['pillar'];
    return PILLAR_SERVICE_IMAGES[pillar] ?? BASE_VIEW_IMAGES.services;
  }
  if (spec.id.startsWith('services:service:')) {
    const serviceId = spec.id.slice('services:service:'.length);
    for (const rubrique of SENSORIUM_RUBRIQUES) {
      const svc = rubrique.services.find((s) => s.id === serviceId);
      if (svc) {
        return resolveServiceItemImage(rubrique.id, svc.id, svc.name);
      }
    }
  }
  if (spec.id.startsWith('services:')) {
    const rubriqueId = spec.id.slice('services:'.length);
    return resolveRubriqueImage(rubriqueId);
  }
  return BASE_VIEW_IMAGES[spec.viewKey] ?? BASE_VIEW_IMAGES.overview;
}

export function resolveServiceImageForScope(
  scope: 'service' | 'rubrique' | 'cluster',
  targetId: string,
  targetName?: string
): ServiceVisualAsset {
  if (scope === 'rubrique') {
    const base = resolveRubriqueImage(targetId);
    return targetName ? { ...base, title: targetName, alt: `${targetName} — ${base.title}` } : base;
  }
  if (scope === 'service') {
    for (const rubrique of SENSORIUM_RUBRIQUES) {
      const svc = rubrique.services.find((s) => s.id === targetId);
      if (svc) {
        return resolveServiceItemImage(rubrique.id, svc.id, targetName || svc.name);
      }
    }
  }
  return {
    ...SERVICE_VISUAL_ASSETS.controlRoom,
    title: targetName || SERVICE_VISUAL_ASSETS.controlRoom.title,
  };
}
