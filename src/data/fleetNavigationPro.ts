export type NavProCategoryId =
  | 'navigation'
  | 'sync'
  | 'pro'
  | 'maps'
  | 'topography'
  | 'vehicle'
  | 'travel'
  | 'nautical'
  | 'astronomy';

export type RouteColoringMode = 'pente' | 'type_route' | 'surface' | 'douceur' | 'fermete';
export type Trace3dMetric =
  | 'altitude'
  | 'vitesse'
  | 'hauteur_fixe'
  | 'frequence_cardiaque'
  | 'cadence'
  | 'puissance'
  | 'temperature';
export type MapUpdateCadence = 'horaire' | 'quotidienne' | 'hebdomadaire' | 'mensuelle';
export type ContourInterval = '100m' | '20ft';
export type TerrainPalette = 'classique' | 'avalanche' | 'pente_vive' | 'hypsometrique';

export interface NavProFeatureItem {
  id: string;
  category: NavProCategoryId;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  defaultEnabled: boolean;
}

export interface NavProCategoryMeta {
  id: NavProCategoryId;
  label: string;
  description: string;
}

export interface OfflineMapRegion {
  id: string;
  continent: string;
  region: string;
  sizeMb: number;
  downloaded: boolean;
  lastUpdated: string;
}

export interface WeatherForecastDay {
  day: string;
  condition: string;
  tempMin: number;
  tempMax: number;
  windKmh: number;
  precipMm: number;
}

export interface NavProConfigState {
  enabledFeatures: Record<string, boolean>;
  routeColoring: RouteColoringMode;
  trace3dMetric: Trace3dMetric;
  mapUpdateCadence: MapUpdateCadence;
  contourInterval: ContourInterval;
  terrainPalette: TerrainPalette;
  terrainHillshade: boolean;
  terrainAvalancheRisk: boolean;
  carDisplayMode: 'android_auto' | 'carplay';
  wikiLang: 'fr' | 'en' | 'es' | 'de' | 'ar';
  cloudLastSync: string;
  garminConnected: boolean;
  regions: OfflineMapRegion[];
}

export const NAV_PRO_CATEGORIES: NavProCategoryMeta[] = [
  {
    id: 'navigation',
    label: 'Navigation hors ligne & GPX',
    description: 'Guidage vocal virage par virage, trafic, guidage de voie et traces GPX planifiées.',
  },
  {
    id: 'sync',
    label: 'Multiplateforme & Cloud',
    description: 'Licence multiplateforme, synchronisation gratuite, OsmAnd Cloud et Garmin Connect™.',
  },
  {
    id: 'pro',
    label: 'Fonctionnalités Pro',
    description: 'Coloration avancée, profil d’élévation, vue 3D de trace et météo 7 jours hors ligne.',
  },
  {
    id: 'maps',
    label: 'Cartes & Mises à jour',
    description: 'Mises à jour en direct, mensuelles et téléchargements illimités multi-continents.',
  },
  {
    id: 'topography',
    label: 'Topographie & Relief 3D',
    description: 'Relief 3D réaliste, courbes de niveau 100 m / 20 pieds et analyse avalanche.',
  },
  {
    id: 'vehicle',
    label: 'Véhicule & Capteurs',
    description: 'Android Auto, Apple CarPlay, métriques OBD-II et capteurs externes sport/vélo.',
  },
  {
    id: 'travel',
    label: 'Wikipédia & Guides',
    description: 'Photos Wikimedia classées, Wikipédia hors ligne et guides Wikivoyage.',
  },
  {
    id: 'nautical',
    label: 'Nautique',
    description: 'Cartes nautiques, voies navigables, ports, mouillages et profondeur sous-marine.',
  },
  {
    id: 'astronomy',
    label: 'Astronomie',
    description: 'Planification d’observation, mode RA interactif et carte du ciel hors ligne.',
  },
];

export const NAV_PRO_FEATURES: NavProFeatureItem[] = [
  {
    id: 'offline-turn-by-turn',
    category: 'navigation',
    title: 'Navigation hors ligne',
    subtitle: 'Guidage vocal virage par virage',
    description: 'Guidage vocal virage par virage, avertissements de trafic et guidage de voie, le tout disponible hors ligne.',
    badge: 'Hors ligne',
    defaultEnabled: true,
  },
  {
    id: 'gpx-planned-routes',
    category: 'navigation',
    title: 'Navigation par traces planifiées',
    subtitle: 'Traces GPX & suivi routier',
    description: 'Suivez vos traces GPX avec un guidage virage par virage, ou suivez les routes pour une navigation détaillée et des informations routières.',
    badge: 'GPX',
    defaultEnabled: true,
  },
  {
    id: 'multiplatform-license',
    category: 'sync',
    title: 'Multiplateforme',
    subtitle: 'Web, Android, iOS & Embarqué',
    description: 'Achetez sur une plateforme, utilisez partout sur vos terminaux terrain et postes de supervision.',
    badge: 'Cross-Platform',
    defaultEnabled: true,
  },
  {
    id: 'free-settings-sync',
    category: 'sync',
    title: 'Synchronisation des paramètres et des favoris',
    subtitle: 'Synchronisation gratuite multi-appareils',
    description: 'Synchronisez gratuitement vos favoris et paramètres sur tous vos appareils.',
    badge: 'Gratuit',
    defaultEnabled: true,
  },
  {
    id: 'osmand-cloud-backup',
    category: 'sync',
    title: 'Sauvegarde OsmAnd Cloud',
    subtitle: 'Sauvegarde complète inter-appareils',
    description: 'Sauvegardez toutes vos données sur OsmAnd Cloud avec synchronisation inter-appareils.',
    badge: 'Cloud',
    defaultEnabled: true,
  },
  {
    id: 'external-integrations',
    category: 'sync',
    title: 'Intégrations externes',
    subtitle: 'Garmin Connect™ & services tiers',
    description: 'Synchronisez automatiquement vos activités depuis Garmin Connect™ et d’autres services.',
    badge: 'Garmin™',
    defaultEnabled: true,
  },
  {
    id: 'advanced-route-coloring',
    category: 'pro',
    title: 'Coloration avancée des itinéraires',
    subtitle: 'Pente, route, surface, douceur, fermeté',
    description: 'Colorez les itinéraires par pente, type de route, surface, douceur et fermeté.',
    badge: 'Pro',
    defaultEnabled: true,
  },
  {
    id: 'elevation-profile',
    category: 'pro',
    title: 'Profil d’élévation',
    subtitle: 'Ascensions & pentes détaillées',
    description: 'Widgets affichant l’élévation détaillée de l’itinéraire, les ascensions et les pentes.',
    badge: 'Pro',
    defaultEnabled: true,
  },
  {
    id: 'trace-3d-view',
    category: 'pro',
    title: 'Vue de trace 3D',
    subtitle: 'Altitude, vitesse & capteurs',
    description: 'Visualisation 3D des traces par altitude, vitesse, hauteur fixe et données de capteurs (fréquence cardiaque, cadence de vélo, puissance, température, vitesse).',
    badge: '3D',
    defaultEnabled: true,
  },
  {
    id: 'offline-weather-7d',
    category: 'pro',
    title: 'Prévisions météo',
    subtitle: '7 jours hors ligne & cartes animées',
    description: 'Prévisions météo hors ligne sur 7 jours avec superpositions de cartes animées et widgets.',
    badge: '7 jours',
    defaultEnabled: true,
  },
  {
    id: 'live-map-updates',
    category: 'maps',
    title: 'Mises à jour en direct',
    subtitle: 'Horaires, quotidiennes ou hebdomadaires',
    description: 'Choisissez entre des mises à jour horaires, quotidiennes ou hebdomadaires pour vos cartes hors ligne.',
    badge: 'Live',
    defaultEnabled: true,
  },
  {
    id: 'monthly-map-updates',
    category: 'maps',
    title: 'Mises à jour mensuelles des cartes',
    subtitle: 'Indépendantes de la version',
    description: 'Accédez à des mises à jour mensuelles régulières des cartes, indépendamment de la version de l’application.',
    badge: 'Mensuel',
    defaultEnabled: true,
  },
  {
    id: 'unlimited-map-downloads',
    category: 'maps',
    title: 'Téléchargements de cartes illimités',
    subtitle: 'Tous continents et régions',
    description: 'Téléchargez des cartes pour tous les continents et régions pour une utilisation hors ligne.',
    badge: 'Illimité',
    defaultEnabled: true,
  },
  {
    id: 'topo-3d-relief',
    category: 'topography',
    title: 'Relief 3D',
    subtitle: 'Modèle numérique de terrain',
    description: 'Représentation 3D réaliste du terrain.',
    badge: 'Topo 3D',
    defaultEnabled: true,
  },
  {
    id: 'topo-contour-lines',
    category: 'topography',
    title: 'Courbes de niveau',
    subtitle: '100 m / 20 pieds personnalisables',
    description: 'Courbes de niveau détaillées de 100 m / 20 pieds avec apparence personnalisable.',
    badge: '100m / 20ft',
    defaultEnabled: true,
  },
  {
    id: 'topo-terrain-viz',
    category: 'topography',
    title: 'Visualisation du terrain',
    subtitle: 'Ombrage, pente & risque d’avalanche',
    description: 'Visualisez le terrain avec l’ombrage, la pente et les données d’altitude pour une meilleure analyse du paysage, une évaluation des risques d’avalanche et des vues personnalisées via des palettes personnalisées.',
    badge: 'Avalanche',
    defaultEnabled: true,
  },
  {
    id: 'car-auto-carplay',
    category: 'vehicle',
    title: 'Android Auto et Apple CarPlay',
    subtitle: 'Écran véhicule & guidage de voie',
    description: 'Navigation hors ligne sur l’écran de votre véhicule, y compris le guidage de voie et le compteur de vitesse.',
    badge: 'Cockpit',
    defaultEnabled: true,
  },
  {
    id: 'vehicle-obd2',
    category: 'vehicle',
    title: 'Métriques du véhicule (OBD-II)',
    subtitle: 'Vitesse, régime moteur & carburant',
    description: 'Suivez les données vitales du véhicule via OBD-II, en surveillant les métriques clés comme la vitesse, le régime moteur et la consommation de carburant.',
    badge: 'OBD-II',
    defaultEnabled: true,
  },
  {
    id: 'external-sensors',
    category: 'vehicle',
    title: 'Capteurs externes',
    subtitle: 'BLE / ANT+ vélo & biométrie',
    description: 'Afficher et enregistrer les données des capteurs externes (par exemple, vitesse du vélo, puissance, cadence, fréquence cardiaque).',
    badge: 'BLE / ANT+',
    defaultEnabled: true,
  },
  {
    id: 'wikimedia-photos',
    category: 'travel',
    title: 'Photos Wikimedia',
    subtitle: 'Lieux populaires triés par classement',
    description: 'Affichez les photos Wikimedia des lieux populaires, triées par classement.',
    badge: 'Média',
    defaultEnabled: true,
  },
  {
    id: 'offline-wikipedia',
    category: 'travel',
    title: 'Wikipédia hors ligne',
    subtitle: 'Par pays/région, toutes langues',
    description: 'Explorez les articles Wikipédia hors ligne, organisés par pays/région et disponibles dans toutes les langues.',
    badge: 'Wiki',
    defaultEnabled: true,
  },
  {
    id: 'offline-wikivoyage',
    category: 'travel',
    title: 'Wikivoyage hors ligne',
    subtitle: 'Guides de voyage communautaires',
    description: 'Accédez hors ligne aux guides de voyage communautaires.',
    badge: 'Guides',
    defaultEnabled: true,
  },
  {
    id: 'nautical-chart-view',
    category: 'nautical',
    title: 'Vue carte nautique',
    subtitle: 'Routes, obstacles, ports & mouillages',
    description: 'Affichez les routes populaires, les obstacles, les ports à proximité, les mouillages et autres points de repère nautiques clés.',
    badge: 'Nautique',
    defaultEnabled: true,
  },
  {
    id: 'nautical-navigation',
    category: 'nautical',
    title: 'Navigation nautique',
    subtitle: 'Voies navigables, canaux & eaux libres',
    description: 'Support de navigation pour les voies navigables, les canaux et les eaux libres.',
    badge: 'Marin',
    defaultEnabled: true,
  },
  {
    id: 'nautical-depth',
    category: 'nautical',
    title: 'Profondeur nautique',
    subtitle: 'Courbes & points de profondeur numérotés',
    description: 'Visualisez le relief sous-marin avec des courbes de niveau de profondeur et des points de profondeur numérotés indiquant les zones les moins profondes.',
    badge: 'Bathymétrie',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-planning',
    category: 'astronomy',
    title: 'Planification d’observation',
    subtitle: 'Visibilité & calendriers célestes',
    description: 'Planifiez votre observation des étoiles avec des graphiques de visibilité intelligents et des calendriers célestes quotidiens.',
    badge: 'Ciel',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-ar-mode',
    category: 'astronomy',
    title: 'Mode RA interactif',
    subtitle: 'Suivi céleste en temps réel',
    description: 'Pointez votre appareil vers le ciel pour identifier les objets et les suivre en temps réel.',
    badge: 'RA Live',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-offline-sky',
    category: 'astronomy',
    title: 'Carte du ciel hors ligne',
    subtitle: 'Base massive d’étoiles sans internet',
    description: 'Explorez le cosmos partout avec une base de données massive d’étoiles qui ne nécessite pas d’internet.',
    badge: 'Catalogue',
    defaultEnabled: true,
  },
];

export const DEFAULT_OFFLINE_REGIONS: OfflineMapRegion[] = [
  { id: 'eu-fr', continent: 'Europe', region: 'France & Corse (Routage + Topo 3D)', sizeMb: 2840, downloaded: true, lastUpdated: 'Aujourd’hui · Live' },
  { id: 'af-ma', continent: 'Afrique', region: 'Maroc (Atlas, Routes & Wikivoyage)', sizeMb: 920, downloaded: true, lastUpdated: 'Aujourd’hui · Live' },
  { id: 'eu-es', continent: 'Europe', region: 'Espagne & Détroit de Gibraltar (Nautique)', sizeMb: 1960, downloaded: false, lastUpdated: 'Disponible' },
  { id: 'na-ca', continent: 'Amérique du Nord', region: 'Québec & Est Canadien', sizeMb: 1480, downloaded: false, lastUpdated: 'Disponible' },
  { id: 'as-jp', continent: 'Asie', region: 'Japon (Topo 100 m / 20 ft)', sizeMb: 2310, downloaded: false, lastUpdated: 'Disponible' },
  { id: 'oc-au', continent: 'Océanie', region: 'Australie (Côtes & Eaux libres)', sizeMb: 1750, downloaded: false, lastUpdated: 'Disponible' },
];

export const OFFLINE_WEATHER_7_DAYS: WeatherForecastDay[] = [
  { day: 'J+1', condition: 'Dégagé', tempMin: 12, tempMax: 23, windKmh: 14, precipMm: 0 },
  { day: 'J+2', condition: 'Voilé', tempMin: 13, tempMax: 21, windKmh: 18, precipMm: 0.4 },
  { day: 'J+3', condition: 'Averses', tempMin: 10, tempMax: 17, windKmh: 28, precipMm: 6.2 },
  { day: 'J+4', condition: 'Éclaircies', tempMin: 11, tempMax: 19, windKmh: 16, precipMm: 0.8 },
  { day: 'J+5', condition: 'Ensoleillé', tempMin: 14, tempMax: 25, windKmh: 11, precipMm: 0 },
  { day: 'J+6', condition: 'Ciel clair', tempMin: 15, tempMax: 26, windKmh: 9, precipMm: 0 },
  { day: 'J+7', condition: 'Brise côtière', tempMin: 14, tempMax: 22, windKmh: 22, precipMm: 0 },
];

export const ELEVATION_PROFILE_POINTS = [
  { km: 0, alt: 120, slope: 1.2 },
  { km: 4, alt: 245, slope: 4.8 },
  { km: 8, alt: 490, slope: 8.1 },
  { km: 12, alt: 810, slope: 11.4 },
  { km: 16, alt: 1180, slope: 9.6 },
  { km: 20, alt: 1050, slope: -3.4 },
  { km: 24, alt: 1420, slope: 10.2 },
  { km: 28, alt: 980, slope: -7.5 },
  { km: 32, alt: 610, slope: -6.2 },
  { km: 36, alt: 390, slope: -2.9 },
];

export function createDefaultNavProConfig(): NavProConfigState {
  const enabledFeatures: Record<string, boolean> = {};
  for (const item of NAV_PRO_FEATURES) {
    enabledFeatures[item.id] = item.defaultEnabled;
  }
  return {
    enabledFeatures,
    routeColoring: 'pente',
    trace3dMetric: 'altitude',
    mapUpdateCadence: 'horaire',
    contourInterval: '100m',
    terrainPalette: 'classique',
    terrainHillshade: true,
    terrainAvalancheRisk: true,
    carDisplayMode: 'android_auto',
    wikiLang: 'fr',
    cloudLastSync: new Date().toISOString(),
    garminConnected: true,
    regions: DEFAULT_OFFLINE_REGIONS,
  };
}
