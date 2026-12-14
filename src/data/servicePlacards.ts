import { SENSORIUM_RUBRIQUES, SENSORIUM_TOTAL_SERVICES } from './sensoriumCatalog';
import type { SensoriumRubrique, WorkspaceView } from '../types/agent';

export type ServicePlacardViewKey = WorkspaceView | 'access-gate';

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
    title: 'Vue d’ensemble',
    summary: 'Pilotez les workflows actifs, validations en attente et l’activité globale de l’espace.',
    keyPoints: [
      'Suivez les exécutions récentes et la santé globale sur 24h, 7j ou 30j.',
      'Déclenchez vos automatisations prioritaires ou traitez les approbations en attente.',
      'Accédez en un clic aux modules Stock, Réclamations CAFM, Agents et Services.',
    ],
    subServices: [
      {
        label: 'Agent Orbit (36)',
        detail: 'Constellation d’agents spécialisés et studio documentaire.',
        targetView: 'orbit',
      },
      {
        label: `Catalogue Services (${SENSORIUM_TOTAL_SERVICES})`,
        detail: 'Supervision des 20 rubriques métiers et diagnostics SLA.',
        targetView: 'services',
      },
      {
        label: 'Stock & Inventaire',
        detail: 'Pièces détachées, scan QR/code-barres et valorisation.',
        targetView: 'inventory',
      },
      {
        label: 'Réclamations CAFM',
        detail: 'Tickets techniques, assignation et suivi d’intervention.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'Nouveau workflow', actionId: 'new-workflow' },
  },
  orbit: {
    id: 'orbit',
    title: 'Agent Orbit · 36 Agents',
    summary: 'Orchestrez 36 agents spécialisés en constellation interactive ou en studio documentaire.',
    keyPoints: [
      'Cliquez sur n’importe quel agent de la constellation pour inspecter ou lancer une tâche.',
      'Utilisez la barre de commande en bas pour cibler des pôles ou agents par ordre direct.',
      'Basculez vers le mode Studio pour générer des livrables PDF, DOCX et analyses multi-pièces.',
    ],
    subServices: [
      {
        label: 'Mode Studio Documentaire',
        detail: 'Workspace conversationnel avec génération de livrables structurés.',
        actionId: 'open-orbit-studio',
      },
      {
        label: 'Catalogue des 128 Services',
        detail: 'Voir les endpoints et rubriques reliés à chaque agent.',
        targetView: 'services',
      },
      {
        label: 'Historique des exécutions',
        detail: 'Consulter les journaux, latences et résultats passés.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'Ouvrir Studio', actionId: 'open-orbit-studio' },
  },
  studio: {
    id: 'studio',
    title: 'Agent Orbit · Studio Documentaire',
    summary: 'Dialoguez avec l’agent sélectionné, joignez des PDF/DOCX/CSV et exportez des rapports structurés.',
    keyPoints: [
      'Sélectionnez un agent à gauche puis envoyez votre instruction avec ou sans pièces jointes.',
      'Suivez les étapes de raisonnement et prévisualisez chaque livrable multi-onglets.',
      'Exportez vos livrables au format PDF ou DOCX et revenez à la Constellation en un clic.',
    ],
    subServices: [
      {
        label: 'Vue Constellation (36)',
        detail: 'Retourner au graphe global des 6 pôles et 36 agents.',
        targetView: 'orbit',
      },
      {
        label: `Catalogue Services (${SENSORIUM_TOTAL_SERVICES})`,
        detail: 'Voir les endpoints et rubriques reliés à chaque agent.',
        targetView: 'services',
      },
    ],
    quickAction: { label: 'Vue Constellation', actionId: 'open-orbit' },
  },
  services: {
    id: 'services',
    title: `Catalogue · ${SENSORIUM_TOTAL_SERVICES} Services`,
    summary: 'Explorez les 20 rubriques techniques, la télémétrie en direct, le jumeau 3D et les plans d’action.',
    keyPoints: [
      'Filtrez les 128 services par nom, statut SLA ou pilier métier depuis la barre de recherche.',
      'Ouvrez le Jumeau Numérique BIM 3D ou le répertoire des rôles pour inspecter chaque nœud.',
      'Lancez un diagnostic opérationnel ou envoyez un ordre direct vers Agent Orbit.',
    ],
    subServices: [
      ...SENSORIUM_RUBRIQUES.slice(0, 4).map((rubrique) => ({
        label: rubrique.title,
        detail: `${rubrique.count} services · ${rubrique.cluster}`,
        targetView: 'services' as WorkspaceView,
        rubriqueId: rubrique.id,
      })),
      {
        label: `Répertoire (${SENSORIUM_TOTAL_SERVICES} rôles)`,
        detail: 'Tableau complet filtrable par nom, agent et latence SLA.',
        actionId: 'open-services-directory',
      },
      {
        label: 'Jumeau Numérique BIM 3D',
        detail: 'Topologie 3D interactive des nœuds et capteurs du bâtiment.',
        actionId: 'open-services-twin',
      },
    ],
    quickAction: { label: 'Ouvrir Agent Orbit', actionId: 'open-orbit' },
  },
  claims: {
    id: 'claims',
    title: 'Réclamations CAFM',
    summary: 'Centralisez les incidents bâtiments, priorités SLA, ordres de travail et pièces associées.',
    keyPoints: [
      'Créez et qualifiez les tickets incidents avec sévérité, bâtiment, zone et demandeur.',
      'Suivez le cycle complet : Nouveau, En cours, En attente pièces et Clôturé.',
      'Reliez les interventions aux pièces détachées du stock ou aux règles SLA Superadmin.',
    ],
    subServices: [
      {
        label: 'Paramètres CAFM',
        detail: 'Catégories, délais SLA, escalades et règles d’approbation.',
        targetView: 'cafm-settings',
      },
      {
        label: 'Stock & Pièces détachées',
        detail: 'Sorties de stock rattachées aux ordres de travail (WO).',
        targetView: 'inventory',
      },
      {
        label: 'File d’approbations',
        detail: 'Valider les interventions ou commandes soumises.',
        targetView: 'approvals',
      },
    ],
    quickAction: { label: 'Paramètres CAFM', actionId: 'open-cafm-settings' },
  },
  'cafm-settings': {
    id: 'cafm-settings',
    title: 'Paramètres CAFM',
    summary: 'Configurez les catégories de maintenance, seuils SLA, sites et règles d’escalade.',
    keyPoints: [
      'Personnalisez les catégories d’incidents et les délais cibles de prise en charge.',
      'Définissez les sites, bâtiments et équipes assignées par défaut.',
      'Activez l’approbation automatique ou manuelle des tickets critiques.',
    ],
    subServices: [
      {
        label: 'Registre Réclamations',
        detail: 'Retourner à la liste active des tickets et interventions.',
        targetView: 'claims',
      },
      {
        label: 'Paramètres Stock & QR',
        detail: 'Synchroniser les entrepôts et règles de sortie sur WO.',
        targetView: 'inventory-settings',
      },
    ],
    quickAction: { label: 'Voir les réclamations', actionId: 'open-claims' },
  },
  inventory: {
    id: 'inventory',
    title: 'Stock & Inventaire',
    summary: 'Gérez les pièces détachées, scans QR/code-barres, mouvements IN/OUT et rapports de valorisation.',
    keyPoints: [
      'Scannez un code QR ou un lecteur code-barres USB/HID pour ajuster les quantités en 1 clic.',
      'Générez des planches A4 d’étiquettes QR (PNG/SVG/PDF) pour vos rayons et équipements.',
      'Exportez les rapports Valorisation & Rotation des stocks en CSV ou PDF paysage.',
    ],
    subServices: [
      {
        label: 'Scanner QR & Code-barres',
        detail: 'Caméra, pistolet code-barres 1D (Code-128/EAN) et saisie manuelle.',
        actionId: 'open-inventory-scanner',
      },
      {
        label: 'Paramètres Stock & QR',
        detail: 'Catégories, entrepôts, seuils min, préfixes SKU et format QR.',
        targetView: 'inventory-settings',
      },
      {
        label: 'Réclamations CAFM',
        detail: 'Associer les sorties OUT aux ordres de travail actifs.',
        targetView: 'claims',
      },
    ],
    quickAction: { label: 'Scanner QR / Code-barres', actionId: 'open-inventory-scanner' },
  },
  'inventory-settings': {
    id: 'inventory-settings',
    title: 'Paramètres Stock & QR',
    summary: 'Paramétrez les catégories, entrepôts, seuils d’alerte, préfixes SKU et étiquettes QR.',
    keyPoints: [
      'Gérez vos catégories avec seuils min par défaut et vos entrepôts/emplacements.',
      'Configurez la numérotation automatique des SKU (préfixe, séparateur, longueur).',
      'Choisissez le format QR (URI, JSON ou SKU), la correction d’erreur et la prévisualisation.',
    ],
    subServices: [
      {
        label: 'Registre des stocks',
        detail: 'Consulter les articles, alertes et journal des mouvements.',
        targetView: 'inventory',
      },
      {
        label: 'Scanner un article',
        detail: 'Tester immédiatement la lecture QR ou code-barres.',
        actionId: 'open-inventory-scanner',
      },
    ],
    quickAction: { label: 'Ouvrir le Stock', actionId: 'open-inventory' },
  },
  workflows: {
    id: 'workflows',
    title: 'Workflows Automatisés',
    summary: 'Créez, activez et exécutez vos chaînes d’automatisation reliées aux agents et services.',
    keyPoints: [
      'Classez vos workflows par domaine (Finance, People ops, IT & access).',
      'Lancez une exécution manuelle ou mettez en pause un flux en un clic.',
      'Reliez chaque automatisation à un agent dédié et suivez son historique.',
    ],
    subServices: [
      {
        label: 'File d’approbations',
        detail: 'Valider les étapes humaines requises par vos workflows.',
        targetView: 'approvals',
      },
      {
        label: 'Historique d’exécution',
        detail: 'Analyser les durées, statuts et journaux détaillés.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'Nouveau workflow', actionId: 'new-workflow' },
  },
  approvals: {
    id: 'approvals',
    title: 'Approbations Humaines',
    summary: 'Validez ou refusez les demandes critiques déclenchées par les workflows et tickets CAFM.',
    keyPoints: [
      'Examinez chaque demande avec son contexte, son origine et son niveau d’urgence.',
      'Approuvez ou refusez individuellement ou par lot pour débloquer les workflows.',
      'Chaque décision est journalisée pour la traçabilité multi-utilisateur.',
    ],
    subServices: [
      {
        label: 'Workflows actifs',
        detail: 'Voir les flux automatisés qui génèrent ces validations.',
        targetView: 'workflows',
      },
      {
        label: 'Historique',
        detail: 'Consulter l’audit complet des exécutions validées.',
        targetView: 'history',
      },
    ],
    quickAction: { label: 'Voir les workflows', actionId: 'new-workflow' },
  },
  history: {
    id: 'history',
    title: 'Historique des Exécutions',
    summary: 'Auditez chaque exécution d’agent et de workflow avec logs, latence et livrables.',
    keyPoints: [
      'Filtrez les exécutions réussies ou en erreur pour diagnostiquer rapidement.',
      'Ouvrez le détail d’un run pour relire le prompt, les journaux et les livrables.',
      'Relancez un agent directement dans le Studio en cas d’ajustement nécessaire.',
    ],
    subServices: [
      {
        label: 'Agent Orbit',
        detail: 'Relancer un agent ou inspecter son panneau de configuration.',
        targetView: 'orbit',
      },
      {
        label: 'Calculateur de quotas',
        detail: 'Estimer la consommation de runs et tokens selon votre charge.',
        targetView: 'calculator',
      },
    ],
    quickAction: { label: 'Ouvrir Agent Orbit', actionId: 'open-orbit' },
  },
  users: {
    id: 'users',
    title: 'Gestion Multi-Utilisateurs',
    summary: 'Administrez les membres, rôles d’accès, invitations et paramètres de l’organisation.',
    keyPoints: [
      'Invitez des collaborateurs par jeton d’accès et attribuez les rôles (Owner, Admin, Opérateur).',
      'Basculer d’une organisation à une autre isole strictement les données par tenant.',
      'Surveillez les sièges utilisés par rapport au forfait actif.',
    ],
    subServices: [
      {
        label: 'Calculateur de quotas',
        detail: 'Dimensionner vos besoins en sièges et volumes mensuels.',
        targetView: 'calculator',
      },
      {
        label: 'Paramètres CAFM',
        detail: 'Gérer les droits Superadmin sur les réclamations.',
        targetView: 'cafm-settings',
      },
    ],
    quickAction: { label: 'Calculer les quotas', actionId: 'open-calculator' },
  },
  profile: {
    id: 'profile',
    title: 'Profil Opérateur',
    summary: 'Mettez à jour votre identité, rôle métier, avatar et préférences de session.',
    keyPoints: [
      'Modifiez votre nom affiché, intitulé de poste et photo de profil.',
      'Vérifiez votre organisation active et votre niveau d’autorisation.',
      'Personnalisez votre mode clair/sombre et les préférences d’affichage.',
    ],
    subServices: [
      {
        label: 'Vue d’ensemble',
        detail: 'Revenir au tableau de bord principal de l’espace.',
        targetView: 'overview',
      },
      {
        label: 'Multi-utilisateurs',
        detail: 'Gérer les collègues et rôles du même tenant.',
        targetView: 'users',
      },
    ],
    quickAction: { label: 'Tableau de bord', actionId: 'open-orbit' },
  },
  vitrine: {
    id: 'vitrine',
    title: 'Vitrine SENSORIUM CAFM',
    summary: 'Découvrez les 6 piliers applicatifs, les capacités BIM/IoT et les cas d’usage métiers.',
    keyPoints: [
      'Parcourez les solutions GMAO, jumeau numérique 3D, IA copilote et ERP multi-sites.',
      'Comparez les bénéfices opérationnels avant d’activer un espace de démonstration.',
      'Accédez au calculateur de quotas ou démarrez directement l’essai découverte.',
    ],
    subServices: [
      {
        label: 'Calculateur de Quotas',
        detail: 'Estimer les coûts tokens, runs agents et sièges.',
        targetView: 'calculator',
      },
      {
        label: 'Catalogue 128 Services',
        detail: 'Explorer les microservices disponibles dans la plateforme.',
        targetView: 'services',
      },
    ],
    quickAction: { label: 'Calculateur de quotas', actionId: 'open-calculator' },
  },
  calculator: {
    id: 'calculator',
    title: 'Calculateur de Quotas',
    summary: 'Simulez vos besoins mensuels en runs IA, utilisateurs et coûts selon votre volume d’activité.',
    keyPoints: [
      'Ajustez le nombre de sites, tickets CAFM, articles en stock et fréquence des agents.',
      'Identifiez immédiatement le forfait le plus adapté sans surdimensionnement.',
      'Comparez les options mensuelles et annuelles en toute transparence.',
    ],
    subServices: [
      {
        label: 'Vitrine Produit',
        detail: 'Consulter la présentation complète des modules SENSORIUM.',
        targetView: 'vitrine',
      },
      {
        label: 'Multi-utilisateurs',
        detail: 'Vérifier les sièges actuellement utilisés dans votre espace.',
        targetView: 'users',
      },
    ],
    quickAction: { label: 'Voir la Vitrine', actionId: 'open-vitrine' },
  },
  'access-gate': {
    id: 'access-gate',
    title: 'Accès Espace Multi-Tenant',
    summary: 'Créez un compte ou connectez-vous puis activez un pass pour débloquer tous les modules.',
    keyPoints: [
      'Étape 1 : Inscrivez votre organisation ou connectez-vous avec votre compte Google/email.',
      'Étape 2 : Activez le Pass Découverte 10 jours ou le forfait adapté à votre équipe.',
      'Accédez librement à la Vitrine et au Calculateur de quotas même avant activation.',
    ],
    subServices: [
      {
        label: 'Vitrine SENSORIUM',
        detail: 'Explorer les fonctionnalités CAFM, IA et Stock avant inscription.',
        targetView: 'vitrine',
      },
      {
        label: 'Calculateur de Quotas',
        detail: 'Estimer votre consommation mensuelle et vos besoins en sièges.',
        targetView: 'calculator',
      },
    ],
    quickAction: { label: 'Ouvrir le Calculateur', actionId: 'open-calculator' },
  },
};

export interface ResolveServicePlacardInput {
  activeView: WorkspaceView;
  isWorkspaceUnlocked: boolean;
  orbitMode?: 'constellation' | 'studio';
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
      quickAction: { label: 'Activer un accès', actionId: 'open-signup' },
    };
  }

  if (key === 'orbit' && input.orbitMode === 'studio') {
    return {
      id: 'orbit-studio',
      title: 'Agent Orbit · Studio Documentaire',
      summary: 'Dialoguez avec l’agent sélectionné, joignez des PDF/DOCX/CSV et exportez des rapports structurés.',
      keyPoints: [
        'Sélectionnez un agent à gauche puis envoyez votre instruction avec ou sans pièces jointes.',
        'Suivez les étapes de raisonnement et prévisualisez chaque livrable multi-onglets.',
        'Revenez à la vue Constellation pour piloter l’ensemble des 36 agents en parallèle.',
      ],
      subServices: [
        {
          label: 'Vue Constellation (36)',
          detail: 'Retourner au graphe global des 6 pôles et 36 agents.',
          actionId: 'open-orbit-constellation',
        },
        {
          label: 'Historique des runs',
          detail: 'Revoir les conversations et exports déjà générés.',
          targetView: 'history',
        },
      ],
      quickAction: { label: 'Vue Constellation', actionId: 'open-orbit-constellation' },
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
            `Rubrique : ${rubrique.title} (${rubrique.pillar}) · Domaine : ${rubrique.cluster}.`,
            `Latence nominale ${svc.latencyMs} ms · Agent Orbit rattaché (${svc.linkedAgentId}).`,
            'Consultez la fiche de réflexion ci-contre pour exécuter l’audit IA ou relancer l’agent.',
          ],
          subServices: rubrique.services.map((sibling) => ({
            label: sibling.name,
            detail:
              sibling.id === svc.id
                ? `Service actif · ${sibling.latencyMs} ms`
                : sibling.summary,
            targetView: 'services' as WorkspaceView,
            rubriqueId: rubrique.id,
            serviceId: sibling.id,
          })),
          quickAction: {
            label: 'Retour à la rubrique',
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
          `Pilier : ${rubrique.pillar} · Domaine : ${rubrique.cluster}.`,
          `Inspectez la latence et l'agent lié pour chacun des ${rubrique.count} sous-services.`,
          'Cliquez sur un sous-service ci-contre ou dans le catalogue pour ouvrir sa fiche complète.',
        ],
        subServices: rubrique.services.map((svc) => ({
          label: svc.name,
          detail: svc.summary,
          targetView: 'services' as WorkspaceView,
          rubriqueId: rubrique.id,
          serviceId: svc.id,
        })),
        quickAction: {
          label: `Tous les services (${SENSORIUM_TOTAL_SERVICES})`,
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
        title: `Pilier · ${input.selectedPillar}`,
        summary: `Regroupe ${matchingRubriques.length} rubriques et ${totalCount} services spécialisés sur ce domaine.`,
        keyPoints: [
          'Chaque rubrique ci-dessous regroupe des endpoints dédiés avec suivi SLA en temps réel.',
          'Sélectionnez une rubrique pour afficher ses sous-services et agents associés.',
          'Réinitialisez le filtre à tout moment pour retrouver les 128 services.',
        ],
        subServices: matchingRubriques.slice(0, 6).map((rub) => ({
          label: rub.title,
          detail: `${rub.count} services · ${rub.description}`,
          targetView: 'services' as WorkspaceView,
          rubriqueId: rub.id,
        })),
        quickAction: {
          label: 'Réinitialiser le filtre',
          actionId: 'clear-rubrique-filter',
        },
      };
    }
  }

  if (key === 'services' && input.servicesCatalogMode === 'twin') {
    return {
      id: 'services-twin',
      title: 'Catalogue · Jumeau Numérique BIM 3D',
      summary: 'Visualisez en 3D les nœuds techniques, capteurs IoT et services critiques du bâtiment.',
      keyPoints: [
        'Faites pivoter ou zoomez sur la scène 3D pour explorer les clusters opérationnels.',
        'Cliquez sur un nœud du jumeau pour afficher immédiatement le rôle et l’audit du service.',
        'Revenez à la vue Catégories pour piloter les plans de remédiation par rubrique.',
      ],
      subServices: [
        {
          label: 'Vue par 20 Rubriques',
          detail: 'Cartes SLA, plan d’action et diagnostic détaillé par domaine.',
          actionId: 'open-services-categories',
        },
        {
          label: `Répertoire (${SENSORIUM_TOTAL_SERVICES} rôles)`,
          detail: 'Liste tabulaire filtrable de l’ensemble des endpoints.',
          actionId: 'open-services-directory',
        },
      ],
      quickAction: { label: 'Vue Catégories', actionId: 'open-services-categories' },
    };
  }

  if (key === 'services' && input.servicesCatalogMode === 'directory') {
    return {
      id: 'services-directory',
      title: `Répertoire · ${SENSORIUM_TOTAL_SERVICES} Services`,
      summary: 'Parcourez en tableau tous les services, agents rattachés, SLA et latences p95.',
      keyPoints: [
        'Filtrez instantanément les 128 services par mot-clé, rubrique ou état opérationnel.',
        'Ouvrez directement la fiche de réflexion d’un service ou son agent Orbit associé.',
        'Exportez un rapport complet PDF ou Word DOCX pour vos comités techniques.',
      ],
      subServices: [
        {
          label: 'Vue par 20 Rubriques',
          detail: 'Regroupement par pôles métiers et plan d’action IA.',
          actionId: 'open-services-categories',
        },
        {
          label: 'Jumeau Numérique BIM 3D',
          detail: 'Basculer vers la topologie spatiale interactive.',
          actionId: 'open-services-twin',
        },
      ],
      quickAction: { label: 'Vue Catégories', actionId: 'open-services-categories' },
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
