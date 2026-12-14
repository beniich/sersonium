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
  roleLabel: 'Entrée' | 'Traitement' | 'Résultat';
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
  studio: {
    id: 'studio',
    viewKey: 'studio',
    title: 'Agent Orbit · Studio Documentaire',
    categoryLabel: 'Studio Conversationnel',
    caption: 'Analyse multi-pièces jointes (PDF, DOCX, CSV) et génération de livrables structurés.',
    motif: 'orchestration',
    metaNote: 'PDF · DOCX · CSV',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Prompt & fichiers',
      fullTitle: 'Instruction & pièces jointes',
      detail: 'Sélection de l’agent expert et dépôt de documents PDF, DOCX, TXT ou CSV à analyser.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Raisonnement IA',
      fullTitle: 'Synthèse structurée multi-étapes',
      detail: 'Extraction des données clés, raisonnement tracé et rédaction par sections normalisées.',
      glyph: 'process-ai',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Livrable export',
      fullTitle: 'Rapport multi-onglets exportable',
      detail: 'Document structuré prêt à relire, affiner par relance et exporter en PDF ou DOCX.',
      glyph: 'output-report',
    },
  },
  overview: {
    id: 'overview',
    viewKey: 'overview',
    title: 'Vue d’ensemble',
    categoryLabel: 'Cockpit Opérationnel',
    caption: 'Consolidation temps réel des agents, workflows actifs et files d’approbation.',
    motif: 'analytics',
    metaNote: '36 agents · 24h / 7j / 30j',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Signaux & runs',
      fullTitle: 'Activité des agents & workflows',
      detail: 'Collecte en continu des exécutions, alertes stock, tickets CAFM et demandes en attente.',
      glyph: 'input-sensor',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Corrélation KPI',
      fullTitle: 'Agrégation & priorisation',
      detail: 'Calcul des taux de succès, latences moyennes et files prioritaires selon la fenêtre choisie.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Décision directe',
      fullTitle: 'Pilotage & actions immédiates',
      detail: 'Déclenchement de workflows, validation des approbations et accès direct à chaque module.',
      glyph: 'output-kpi',
    },
  },
  orbit: {
    id: 'orbit',
    viewKey: 'orbit',
    title: 'Agent Orbit · 36 Agents',
    categoryLabel: 'Orchestration IA',
    caption: 'Répartition d’ordres naturels vers 6 pôles spécialisés en constellation interactive.',
    motif: 'orchestration',
    metaNote: '6 pôles · 36 agents',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Ordre / agent',
      fullTitle: 'Instruction ou sélection ciblée',
      detail: 'Ordre saisi dans la barre de commande ou sélection directe d’un nœud de la constellation.',
      glyph: 'input-prompt',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Routage Orbit',
      fullTitle: 'Orchestration multi-agents',
      detail: 'Exécution spécialisée avec journaux horodatés, suivi de progression et contrôle SLA.',
      glyph: 'process-ai',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Livrable structuré',
      fullTitle: 'Rapport & plan d’action',
      detail: 'Synthèse exploitable, journal d’exécution complet et passage fluide vers le mode Studio.',
      glyph: 'output-report',
    },
  },
  services: {
    id: 'services',
    viewKey: 'services',
    title: `Catalogue · ${SENSORIUM_TOTAL_SERVICES} Services`,
    categoryLabel: 'Architecture Plateforme',
    caption: 'Supervision des 20 rubriques métiers, de la télémétrie SLA et du jumeau BIM.',
    motif: 'telemetry',
    metaNote: `20 rubriques · ${SENSORIUM_TOTAL_SERVICES} nœuds`,
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Filtre & sondes',
      fullTitle: 'Recherche & signaux SLA',
      detail: 'Filtrage par pilier, rubrique ou mot-clé combiné aux sondes de latence des endpoints.',
      glyph: 'input-sensor',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Audit & topologie',
      fullTitle: 'Inspection & remédiation IA',
      detail: 'Corrélation de chaque microservice avec son agent Orbit rattaché et son niveau de santé.',
      glyph: 'process-audit',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'SLA vérifié',
      fullTitle: 'Fiche service & plan PDF/DOCX',
      detail: 'Diagnostic ciblé par service, remédiation guidée et export exécutif pour les équipes.',
      glyph: 'output-sla',
    },
  },
  claims: {
    id: 'claims',
    viewKey: 'claims',
    title: 'Réclamations CAFM',
    categoryLabel: 'Maintenance & Bâtiments',
    caption: 'Traitement bout-en-bout des tickets incidents, ordres de travail et pièces associées.',
    motif: 'claims',
    metaNote: 'Work Center · SLA',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Ticket incident',
      fullTitle: 'Déclaration & qualification',
      detail: 'Saisie de la réclamation avec bâtiment, zone, sévérité, équipement et demandeur.',
      glyph: 'input-ticket',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Assignation WO',
      fullTitle: 'Cycle d’intervention & pièces',
      detail: 'Routage vers l’équipe technique, contrôle SLA, réservation stock et validations requises.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Clôture tracée',
      fullTitle: 'Résolution conforme au SLA',
      detail: 'Ticket clôturé avec historique complet, consommation pièces et compte-rendu auditable.',
      glyph: 'output-sla',
    },
  },
  'cafm-settings': {
    id: 'cafm-settings',
    viewKey: 'cafm-settings',
    title: 'Paramètres CAFM',
    categoryLabel: 'Gouvernance Superadmin',
    caption: 'Définition des rubriques d’incidents, délais cibles SLA et chaînes d’escalade.',
    motif: 'security',
    metaNote: 'Règles · Escalades',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Règles métier',
      fullTitle: 'Catégories, sites & seuils',
      detail: 'Paramétrage des familles techniques, délais d’intervention cibles et équipes par défaut.',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Moteur SLA',
      fullTitle: 'Validation & propagation',
      detail: 'Contrôle des politiques d’approbation automatique ou manuelle sur les incidents critiques.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Référentiel actif',
      fullTitle: 'Tickets normalisés par site',
      detail: 'Application immédiate des règles d’escalade et d’affectation sur toutes les réclamations.',
      glyph: 'output-sla',
    },
  },
  inventory: {
    id: 'inventory',
    viewKey: 'inventory',
    title: 'Stock & Inventaire',
    categoryLabel: 'Logistique & Pièces',
    caption: 'Flux complet du scan QR/code-barres à l’ajustement IN/OUT et aux rapports.',
    motif: 'inventory',
    metaNote: 'QR · Code-barres · CSV/PDF',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Scan QR / 1D',
      fullTitle: 'Lecture caméra, USB ou SKU',
      detail: 'Identification instantanée de l’article par QR code, lecteur code-barres HID ou saisie.',
      glyph: 'input-qr',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Mouvement IN/OUT',
      fullTitle: 'Ajustement & contrôle seuils',
      detail: 'Mise à jour atomique des quantités, détection de stock bas et traçabilité par ordre de travail.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Stock & exports',
      fullTitle: 'Planches QR & valorisation',
      detail: 'Stock à jour, planches d’étiquettes imprimables et rapports rotation/valorisation CSV & PDF.',
      glyph: 'output-stock',
    },
  },
  'inventory-settings': {
    id: 'inventory-settings',
    viewKey: 'inventory-settings',
    title: 'Paramètres Stock & QR',
    categoryLabel: 'Configuration Logistique',
    caption: 'Normalisation des préfixes SKU, entrepôts, seuils min et encodage des étiquettes QR.',
    motif: 'inventory',
    metaNote: 'SKU · Entrepôts · QR',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Modèle SKU/QR',
      fullTitle: 'Préfixes, entrepôts & format QR',
      detail: 'Définition des catégories, seuils minimaux, séparateurs SKU et charge utile QR (URI/JSON/SKU).',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Générateur',
      fullTitle: 'Normalisation & aperçu temps réel',
      detail: 'Vérification du niveau de correction d’erreur et génération d’aperçu d’étiquette conforme.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Étiquettes prêtes',
      fullTitle: 'Standardisation du magasin',
      detail: 'Scans fiables sur le terrain et génération homogène de toutes les futures références stock.',
      glyph: 'output-stock',
    },
  },
  workflows: {
    id: 'workflows',
    viewKey: 'workflows',
    title: 'Workflows Automatisés',
    categoryLabel: 'Automatisation',
    caption: 'Enchaînement d’intégrations et d’agents orchestrés par dossiers métiers.',
    motif: 'workflow',
    metaNote: 'Finance · People · IT',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Déclencheur',
      fullTitle: 'Flux métier & dossier',
      detail: 'Lancement manuel ou planifié d’un scénario classé (Finance, People ops ou IT & access).',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Chaîne d’étapes',
      fullTitle: 'Exécution via agent dédié',
      detail: 'Traitement séquentiel des connecteurs avec passage éventuel par la file d’approbation.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Run archivé',
      fullTitle: 'Sortie livrée & journalisée',
      detail: 'Compteur d’exécution incrémenté, livrable prévisualisable et audit disponible dans l’historique.',
      glyph: 'output-report',
    },
  },
  approvals: {
    id: 'approvals',
    viewKey: 'approvals',
    title: 'Approbations Humaines',
    categoryLabel: 'Contrôle & Validation',
    caption: 'Point de contrôle humain avant exécution des actions sensibles ou budgétaires.',
    motif: 'security',
    metaNote: 'Validation · Audit',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Demande en file',
      fullTitle: 'Action soumise à validation',
      detail: 'Requête issue d’un workflow critique ou d’une intervention CAFM nécessitant accord.',
      glyph: 'input-ticket',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Revue décideur',
      fullTitle: 'Décision unitaire ou par lot',
      detail: 'Examen du contexte et validation ou refus tracé avec horodatage et identité opérateur.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Flux débloqué',
      fullTitle: 'Poursuite & piste d’audit',
      detail: 'Reprise immédiate du workflow validé et archivage conforme de la décision multi-utilisateur.',
      glyph: 'output-sla',
    },
  },
  history: {
    id: 'history',
    viewKey: 'history',
    title: 'Historique des Exécutions',
    categoryLabel: 'Traçabilité & Audit',
    caption: 'Journal complet des exécutions agents et workflows avec latences et livrables.',
    motif: 'analytics',
    metaNote: 'Logs · Latences · Livrables',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Trace de run',
      fullTitle: 'Prompts, logs & durées',
      detail: 'Enregistrement structuré de chaque appel d’agent, durée en millisecondes et statut final.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Analyse d’audit',
      fullTitle: 'Filtrage & inspection détaillée',
      detail: 'Tri entre succès et erreurs, lecture des journaux ligne par ligne et comparaison des runs.',
      glyph: 'process-audit',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Relance ciblée',
      fullTitle: 'Export ou reprise en Studio',
      detail: 'Réouverture directe d’un run dans le Studio pour affiner l’analyse ou exporter le rapport.',
      glyph: 'output-report',
    },
  },
  users: {
    id: 'users',
    viewKey: 'users',
    title: 'Gestion Multi-Utilisateurs',
    categoryLabel: 'Administration Tenant',
    caption: 'Isolation par organisation, attribution des rôles et gestion des invitations.',
    motif: 'security',
    metaNote: 'RBAC · Multi-Tenant',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Invitation & rôle',
      fullTitle: 'Membres & jetons d’accès',
      detail: 'Création d’invitations nominatives et affectation des rôles (Owner, Admin, Opérateur).',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Isolation tenant',
      fullTitle: 'Cloisonnement & contrôle sièges',
      detail: 'Vérification des droits RBAC et suivi en temps réel de l’occupation des licences.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Équipe sécurisée',
      fullTitle: 'Collaboration cloisonnée',
      detail: 'Chaque organisation opère sur ses propres données, agents et stocks en toute sécurité.',
      glyph: 'output-team',
    },
  },
  profile: {
    id: 'profile',
    viewKey: 'profile',
    title: 'Profil Opérateur',
    categoryLabel: 'Préférences Session',
    caption: 'Personnalisation de l’identité opérateur, du rôle affiché et du thème visuel.',
    motif: 'access',
    metaNote: 'Identité · Thème',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Données profil',
      fullTitle: 'Nom, poste, avatar & thème',
      detail: 'Mise à jour des informations personnelles, de l’avatar et du mode d’affichage clair/sombre.',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Synchronisation',
      fullTitle: 'Sauvegarde session & tenant',
      detail: 'Application cohérente sur l’espace actif, les journaux d’approbation et la barre latérale.',
      glyph: 'process-flow',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Session adaptée',
      fullTitle: 'Interface prête à l’usage',
      detail: 'Identité vérifiée sur vos actions et confort visuel mémorisé entre vos sessions.',
      glyph: 'output-team',
    },
  },
  vitrine: {
    id: 'vitrine',
    viewKey: 'vitrine',
    title: 'Vitrine SENSORIUM CAFM',
    categoryLabel: 'Présentation Produit',
    caption: 'Découverte des 6 piliers SENSORIUM, du jumeau BIM 3D et des cas d’usage.',
    motif: 'twin3d',
    metaNote: '6 piliers · 128 services',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Besoin métier',
      fullTitle: 'Enjeux immobilier, GMAO & IA',
      detail: 'Exploration des thématiques maintenance, énergie, jumeau 3D et automatisation multi-sites.',
      glyph: 'input-doc',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Architecture',
      fullTitle: 'Cartographie des 6 piliers',
      detail: 'Mise en correspondance des modules SENSORIUM avec vos cas d’usage opérationnels.',
      glyph: 'process-twin',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Démarrage guidé',
      fullTitle: 'Calculateur ou essai 10 jours',
      detail: 'Accès direct à l’estimation des quotas ou à l’ouverture d’un espace de démonstration.',
      glyph: 'output-unlock',
    },
  },
  calculator: {
    id: 'calculator',
    viewKey: 'calculator',
    title: 'Calculateur de Quotas',
    categoryLabel: 'Dimensionnement',
    caption: 'Simulation transparente de la charge mensuelle, des tokens IA et des licences.',
    motif: 'analytics',
    metaNote: 'Mensuel / Annuel',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Volumes cibles',
      fullTitle: 'Sites, tickets, stock & agents',
      detail: 'Réglage interactif du nombre de bâtiments, réclamations, articles et runs IA mensuels.',
      glyph: 'input-sliders',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Moteur quota',
      fullTitle: 'Calcul de consommation & coût',
      detail: 'Estimation des tokens consommés, de la capacité requise et du palier tarifaire optimal.',
      glyph: 'process-calc',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Forfait adapté',
      fullTitle: 'Recommandation chiffrée',
      detail: 'Comparatif clair mensuel vs annuel pour activer exactement les ressources nécessaires.',
      glyph: 'output-kpi',
    },
  },
  'access-gate': {
    id: 'access-gate',
    viewKey: 'access-gate',
    title: 'Accès Espace Multi-Tenant',
    categoryLabel: 'Authentification & Pass',
    caption: 'Création d’organisation, connexion sécurisée et activation du Pass Découverte.',
    motif: 'access',
    metaNote: 'Compte · Pass 10 jours',
    input: {
      code: '01',
      roleLabel: 'Entrée',
      shortTitle: 'Compte / Google',
      fullTitle: 'Inscription ou connexion',
      detail: 'Authentification email ou Google et déclaration du nom de votre organisation.',
      glyph: 'input-user',
    },
    process: {
      code: '02',
      roleLabel: 'Traitement',
      shortTitle: 'Activation Pass',
      fullTitle: 'Initialisation du tenant isolé',
      detail: 'Provisionnement de l’espace multi-tenant et activation du Pass Découverte ou forfait.',
      glyph: 'process-shield',
    },
    output: {
      code: '03',
      roleLabel: 'Résultat',
      shortTitle: 'Espace débloqué',
      fullTitle: 'Accès complet aux modules',
      detail: 'Ouverture immédiate des 36 agents Orbit, du Stock QR, du CAFM et des 128 services.',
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
      title: 'Agent Orbit · Studio Documentaire',
      categoryLabel: 'Studio Conversationnel',
      caption: 'Analyse multi-pièces jointes (PDF, DOCX, CSV) et génération de livrables structurés.',
      motif: 'orchestration',
      metaNote: 'PDF · DOCX · CSV',
      input: {
        code: '01',
        roleLabel: 'Entrée',
        shortTitle: 'Prompt & fichiers',
        fullTitle: 'Instruction & pièces jointes',
        detail: 'Sélection de l’agent expert et dépôt de documents PDF, DOCX, TXT ou CSV à analyser.',
        glyph: 'input-doc',
      },
      process: {
        code: '02',
        roleLabel: 'Traitement',
        shortTitle: 'Raisonnement IA',
        fullTitle: 'Synthèse structurée multi-étapes',
        detail: 'Extraction des données clés, raisonnement tracé et rédaction par sections normalisées.',
        glyph: 'process-ai',
      },
      output: {
        code: '03',
        roleLabel: 'Résultat',
        shortTitle: 'Livrable export',
        fullTitle: 'Rapport multi-onglets exportable',
        detail: 'Document structuré prêt à relire, affiner par relance et exporter en PDF ou DOCX.',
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
            roleLabel: 'Entrée',
            shortTitle: truncateShort(rubrique.cluster, 28),
            fullTitle: `Flux ${rubrique.cluster}`,
            detail: `Réception des signaux et requêtes métier sur ${svc.endpoint} (${rubrique.title}).`,
            glyph: 'input-sensor',
          },
          process: {
            code: '02',
            roleLabel: 'Traitement',
            shortTitle: `Agent ${svc.linkedAgentId}`,
            fullTitle: truncateShort(svc.name, 42),
            detail: `${svc.summary} Traitement supervisé avec latence nominale de ${svc.latencyMs} ms.`,
            glyph: 'process-ai',
          },
          output: {
            code: '03',
            roleLabel: 'Résultat',
            shortTitle: 'Audit & SLA OK',
            fullTitle: 'Décision & rapport de service',
            detail: `État opérationnel validé, fiche de réflexion disponible et ordre relançable vers Agent Orbit.`,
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
          roleLabel: 'Entrée',
          shortTitle: truncateShort(rubrique.cluster, 28),
          fullTitle: `Signaux ${rubrique.cluster}`,
          detail: `Collecte des événements et données techniques alimentant les ${rubrique.count} services de la rubrique.`,
          glyph: 'input-sensor',
        },
        process: {
          code: '02',
          roleLabel: 'Traitement',
          shortTitle: `${rubrique.count} endpoints`,
          fullTitle: `Orchestration ${rubrique.title}`,
          detail: `${rubrique.description} Chaque nœud est relié à un agent Orbit dédié.`,
          glyph: 'process-audit',
        },
        output: {
          code: '03',
          roleLabel: 'Résultat',
          shortTitle: 'Plan & diagnostic',
          fullTitle: 'Supervision SLA & fiches services',
          detail: 'Inspection unitaire de chaque microservice, remédiation guidée et export technique.',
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
        title: `Pilier · ${input.selectedPillar}`,
        categoryLabel: `${matching.length} rubriques · ${totalCount} services`,
        caption: `Architecture consolidée des ${totalCount} services rattachés au pilier ${input.selectedPillar}.`,
        motif: inferPillarMotif(input.selectedPillar),
        metaNote: `${matching.length} rubriques · ${totalCount} nœuds`,
        input: {
          code: '01',
          roleLabel: 'Entrée',
          shortTitle: `${matching.length} rubriques`,
          fullTitle: `Domaines de ${input.selectedPillar}`,
          detail: `Regroupement de ${matching.length} rubriques métiers spécialisées sous un même pilier.`,
          glyph: 'input-doc',
        },
        process: {
          code: '02',
          roleLabel: 'Traitement',
          shortTitle: `${totalCount} services`,
          fullTitle: 'Corrélation multi-rubriques',
          detail: 'Agrégation en direct des latences, alertes de dégradation et agents Orbit associés.',
          glyph: 'process-audit',
        },
        output: {
          code: '03',
          roleLabel: 'Résultat',
          shortTitle: 'Pilier maîtrisé',
          fullTitle: 'Navigation ciblée & remédiation',
          detail: 'Descente directe vers chaque rubrique ou service individuel avec état SLA unifié.',
          glyph: 'output-kpi',
        },
      };
    }
  }

  if (viewKey === 'services' && input.servicesCatalogMode === 'twin') {
    return {
      id: 'services-twin',
      viewKey: 'services',
      title: 'Jumeau Numérique BIM 3D',
      categoryLabel: 'Topologie Spatiale 3D',
      caption: 'Visualisation 3D des équipements, capteurs IoT et nœuds critiques du bâtiment.',
      motif: 'twin3d',
      metaNote: 'WebGL 3D · Temps réel',
      input: {
        code: '01',
        roleLabel: 'Entrée',
        shortTitle: 'Maquette & IoT',
        fullTitle: 'Modèle BIM & télémétrie',
        detail: 'Positionnement spatial des équipements techniques et remontée d’état en direct.',
        glyph: 'input-sensor',
      },
      process: {
        code: '02',
        roleLabel: 'Traitement',
        shortTitle: 'Scène 3D WebGL',
        fullTitle: 'Exploration & sélection spatiale',
        detail: 'Rotation, zoom et clic direct sur chaque nœud technique pour ouvrir son diagnostic.',
        glyph: 'process-twin',
      },
      output: {
        code: '03',
        roleLabel: 'Résultat',
        shortTitle: 'Audit localisé',
        fullTitle: 'Service identifié sur maquette',
        detail: 'Accès immédiat à la fiche de réflexion et à l’agent responsable de l’équipement ciblé.',
        glyph: 'output-sla',
      },
    };
  }

  if (viewKey === 'services' && input.servicesCatalogMode === 'directory') {
    return {
      id: 'services-directory',
      viewKey: 'services',
      title: `Répertoire · ${SENSORIUM_TOTAL_SERVICES} Services`,
      categoryLabel: 'Registre Tabulaire',
      caption: 'Consultation filtrable des 128 services, endpoints API, agents liés et latences.',
      motif: 'telemetry',
      metaNote: `${SENSORIUM_TOTAL_SERVICES} lignes · PDF / DOCX`,
      input: {
        code: '01',
        roleLabel: 'Entrée',
        shortTitle: 'Recherche SLA',
        fullTitle: 'Filtres par nom & statut',
        detail: 'Saisie instantanée par mot-clé, endpoint API, rubrique ou agent Orbit rattaché.',
        glyph: 'input-sliders',
      },
      process: {
        code: '02',
        roleLabel: 'Traitement',
        shortTitle: 'Index 128 rôles',
        fullTitle: 'Tri & inspection tabulaire',
        detail: 'Comparaison directe des latences p95 et ouverture rapide de la fiche de réflexion.',
        glyph: 'process-audit',
      },
      output: {
        code: '03',
        roleLabel: 'Résultat',
        shortTitle: 'Rapport comité',
        fullTitle: 'Export PDF / DOCX complet',
        detail: 'Génération immédiate d’un état complet des services pour vos revues d’exploitation.',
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
  'orbit-studio': 'STUDIO IA',
  services: '128 SVC',
  'services-twin': 'BIM 3D',
  'services-directory': 'INDEX 128',
  claims: 'CAFM',
  'cafm-settings': 'CAFM CFG',
  workflows: 'WORKFLOW',
  approvals: 'VALID',
  history: 'LOGS',
  users: 'IAM',
  profile: 'PROFIL',
  vitrine: 'VITRINE',
  calculator: 'QUOTA',
  inventory: 'STOCK',
  'inventory-settings': 'QR CFG',
  'access-gate': 'ACCÈS',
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
