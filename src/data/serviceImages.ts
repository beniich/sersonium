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
    title: 'Cloud Souverain & Infrastructure',
    alt: 'Infrastructure cloud souveraine et serveurs redondants SENSORIUM',
  },
  securityShield: {
    id: 'security-shield',
    src: '/assets/vitrine/vitrine-saas-02-security-shield.png',
    title: 'Bouclier Zero-Trust & WAF',
    alt: 'Protection Zero-Trust avec bouclier et cadenas de sécurité',
  },
  datacenterRacks: {
    id: 'datacenter-racks',
    src: '/assets/vitrine/vitrine-saas-03-datacenter-racks.png',
    title: 'Datacenters & Connecteurs ERP',
    alt: 'Allée de baies serveurs haute disponibilité en datacenter',
  },
  glassBuilding: {
    id: 'glass-building',
    src: '/assets/vitrine/vitrine-saas-04-glass-building.png',
    title: 'Patrimoine Immobilier 360°',
    alt: 'Bâtiment tertiaire connecté pour la gestion d’actifs 360°',
  },
  analyticsUi: {
    id: 'analytics-ui',
    src: '/assets/vitrine/vitrine-saas-05-analytics-ui.png',
    title: 'Cockpit & Analytique BI',
    alt: 'Interface analytique transparente avec graphiques KPI temps réel',
  },
  automationGear: {
    id: 'automation-gear',
    src: '/assets/vitrine/vitrine-saas-06-automation-gear.png',
    title: 'Moteur d’Automatisation & Workflows',
    alt: 'Engrenage métallique lumineux symbolisant l’orchestration des workflows',
  },
  nodeMesh: {
    id: 'node-mesh',
    src: '/assets/vitrine/vitrine-saas-07-node-mesh.png',
    title: 'Constellation 36 Agents Orbit',
    alt: 'Réseau distribué de nœuds et cubes interconnectés Agent Orbit',
  },
  edgeGlobe: {
    id: 'edge-globe',
    src: '/assets/vitrine/vitrine-saas-08-edge-globe.png',
    title: 'Réseau Global & Multi-Sites',
    alt: 'Globe connecté pour les opérations multi-sites et ERP global',
  },
  laptopSync: {
    id: 'laptop-sync',
    src: '/assets/vitrine/vitrine-saas-09-laptop-sync.png',
    title: 'Mobilité Terrain & Synchronisation Stock',
    alt: 'Poste portable avec synchronisation cloud bidirectionnelle pour le terrain et le stock',
  },
  cctvCamera: {
    id: 'cctv-camera',
    src: '/assets/vitrine/vitrine-saas-10-cctv-camera.png',
    title: 'Vidéosurveillance & Sécurité Périmètre',
    alt: 'Caméra intelligente connectée pour la sécurité physique des sites',
  },
  mobileIdentity: {
    id: 'mobile-identity',
    src: '/assets/vitrine/vitrine-saas-11-mobile-identity.png',
    title: 'Identité Mobile & Profil Opérateur',
    alt: 'Smartphone transparent avec badge d’identité opérateur et profil',
  },
  complianceDoc: {
    id: 'compliance-doc',
    src: '/assets/vitrine/vitrine-saas-12-compliance-doc.png',
    title: 'Conformité DORA & Approbations',
    alt: 'Document auditable validé avec sceau de conformité réglementaire',
  },
  controlRoom: {
    id: 'control-room',
    src: '/assets/vitrine/vitrine-saas-13-control-room.png',
    title: 'Salle d’Hypervision 24/7',
    alt: 'Mur d’écrans de supervision télémétrique et monitoring global',
  },
  supportHeadset: {
    id: 'support-headset',
    src: '/assets/vitrine/vitrine-saas-14-support-headset.png',
    title: 'Centre de Réclamations & Support',
    alt: 'Casque support connecté pour la gestion des réclamations et demandes occupants',
  },
  kpiBars: {
    id: 'kpi-bars',
    src: '/assets/vitrine/vitrine-saas-15-kpi-bars.png',
    title: 'Performance OPEX & Budget',
    alt: 'Histogramme de croissance financière et indicateurs budgétaires',
  },
  partnershipSla: {
    id: 'partnership-sla',
    src: '/assets/vitrine/vitrine-saas-16-partnership.png',
    title: 'Gouvernance SLA & Prestataires',
    alt: 'Poignée de main numérique symbolisant les engagements SLA et contrats',
  },
  smartBuilding: {
    id: 'smart-building',
    src: '/assets/vitrine/vitrine-tech-01-smart-building.png',
    title: 'Campus Connecté SENSORIUM',
    alt: 'Complexe immobilier intelligent entouré d’arcs lumineux connectés',
  },
  iotCampus: {
    id: 'iot-campus',
    src: '/assets/vitrine/vitrine-tech-02-iot-campus.png',
    title: 'Supervision IoT & GTB Bâtiment',
    alt: 'Maquette de bâtiment avec capteurs CVC, éclairage, température et sécurité',
  },
  cloudServers: {
    id: 'cloud-servers',
    src: '/assets/vitrine/vitrine-tech-03-cloud-servers.png',
    title: 'Architecture 128 Microservices',
    alt: 'Couloir serveur haute densité avec infrastructure cloud unifiée',
  },
  zeroTrustShield: {
    id: 'zero-trust-shield',
    src: '/assets/vitrine/vitrine-tech-04-security-shield.png',
    title: 'Contrôle d’Accès Zero-Trust',
    alt: 'Bouclier sécurisé ZTNA avec cadenas haute protection',
  },
  digitalTwin: {
    id: 'digital-twin',
    src: '/assets/vitrine/vitrine-tech-05-digital-twin.png',
    title: 'Jumeau Numérique BIM 3D',
    alt: 'Écran poste de pilotage affichant une maquette BIM 3D et ses capteurs',
  },
  maintenanceGmao: {
    id: 'maintenance-gmao',
    src: '/assets/vitrine/vitrine-tech-06-maintenance-gmao.png',
    title: 'Maintenance CAFM & GMAO',
    alt: 'Casque de chantier et engrenage industriel pour la maintenance GMAO',
  },
  biometricAccess: {
    id: 'biometric-access',
    src: '/assets/vitrine/vitrine-tech-07-biometric-access.png',
    title: 'Contrôle Biométrique & RBAC',
    alt: 'Terminal d’accès biométrique à empreinte pour la gestion des habilitations',
  },
  globalNetwork: {
    id: 'global-network',
    src: '/assets/vitrine/vitrine-tech-08-global-network.png',
    title: 'Flux Temps Réel & IA Studio',
    alt: 'Réseau planétaire reliant bases de données, cloud et terminaux en temps réel',
  },
  analyticsGrowth: {
    id: 'analytics-growth',
    src: '/assets/vitrine/vitrine-tech-09-analytics-growth.png',
    title: 'Prévisions IA & Quotas',
    alt: 'Courbe de performance ascendante pour l’analyse prédictive et les quotas',
  },
  teamCollab: {
    id: 'team-collab',
    src: '/assets/vitrine/vitrine-tech-10-team-collab.png',
    title: 'Collaboration Multi-Utilisateurs',
    alt: 'Équipe d’opérateurs réunie sur une plateforme multi-tenant collaborative',
  },
  databaseShield: {
    id: 'database-shield',
    src: '/assets/vitrine/vitrine-tech-11-database-shield.png',
    title: 'Journal & Données Chiffrées',
    alt: 'Base de données protégée par un bouclier de vérification et d’audit',
  },
  smartCity: {
    id: 'smart-city',
    src: '/assets/vitrine/vitrine-tech-12-smart-city.png',
    title: 'Efficacité Énergétique & Territoires',
    alt: 'Horizon urbain connecté illustrant la gestion énergétique multi-sites',
  },
} as const satisfies Record<string, ServiceVisualAsset>;

export const ALL_SERVICE_IMAGE_PATHS: string[] = Array.from(
  new Set(Object.values(SERVICE_VISUAL_ASSETS).map((asset) => asset.src))
);

export const BASE_VIEW_IMAGES: Record<ServicePlacardViewKey, ServiceVisualAsset> = {
  overview: SERVICE_VISUAL_ASSETS.analyticsUi,
  orbit: SERVICE_VISUAL_ASSETS.nodeMesh,
  studio: SERVICE_VISUAL_ASSETS.nodeMesh,
  services: SERVICE_VISUAL_ASSETS.cloudServers,
  claims: SERVICE_VISUAL_ASSETS.supportHeadset,
  'cafm-settings': SERVICE_VISUAL_ASSETS.maintenanceGmao,
  inventory: SERVICE_VISUAL_ASSETS.laptopSync,
  'inventory-settings': SERVICE_VISUAL_ASSETS.automationGear,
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

  if (key === 'orbit' && input.orbitMode === 'studio') {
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
