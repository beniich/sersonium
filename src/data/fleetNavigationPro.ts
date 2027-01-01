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
    label: 'Offline Navigation & GPX',
    description: 'Turn-by-turn voice guidance, traffic warnings, lane guidance, and planned GPX tracks.',
  },
  {
    id: 'sync',
    label: 'Cross-Platform & Cloud',
    description: 'Cross-platform license, free sync, OsmAnd Cloud backup, and Garmin Connect™.',
  },
  {
    id: 'pro',
    label: 'Pro Features',
    description: 'Advanced route coloring, elevation profile, 3D track view, and 7-day offline weather.',
  },
  {
    id: 'maps',
    label: 'Maps & Updates',
    description: 'Live hourly/daily/weekly updates, monthly updates, and unlimited regional downloads.',
  },
  {
    id: 'topography',
    label: 'Topography & 3D Relief',
    description: 'Realistic 3D terrain relief, 100 m / 20 ft contour lines, and avalanche risk analysis.',
  },
  {
    id: 'vehicle',
    label: 'Vehicle & Sensors',
    description: 'Android Auto, Apple CarPlay, OBD-II vehicle metrics, and external sport/bike sensors.',
  },
  {
    id: 'travel',
    label: 'Wikipedia & Guides',
    description: 'Ranked Wikimedia photos, offline Wikipedia, and offline Wikivoyage travel guides.',
  },
  {
    id: 'nautical',
    label: 'Nautical',
    description: 'Nautical charts, waterways, canals, nearby ports, anchorages, and underwater depth.',
  },
  {
    id: 'astronomy',
    label: 'Astronomy',
    description: 'Observation planning, interactive AR sky mode, and massive offline star map.',
  },
];

export const NAV_PRO_FEATURES: NavProFeatureItem[] = [
  {
    id: 'offline-turn-by-turn',
    category: 'navigation',
    title: 'Offline Navigation',
    subtitle: 'Turn-by-turn voice guidance',
    description: 'Turn-by-turn voice guidance, traffic warnings, and lane guidance, all available offline.',
    badge: 'Offline',
    defaultEnabled: true,
  },
  {
    id: 'gpx-planned-routes',
    category: 'navigation',
    title: 'Planned Track Navigation',
    subtitle: 'GPX tracks & road routing',
    description: 'Follow your GPX tracks with turn-by-turn guidance, or follow roads for detailed navigation and road info.',
    badge: 'GPX',
    defaultEnabled: true,
  },
  {
    id: 'multiplatform-license',
    category: 'sync',
    title: 'Cross-Platform',
    subtitle: 'Web, Android, iOS & In-Vehicle',
    description: 'Purchase on one platform, use everywhere across your field devices and supervision consoles.',
    badge: 'Cross-Platform',
    defaultEnabled: true,
  },
  {
    id: 'free-settings-sync',
    category: 'sync',
    title: 'Settings & Favorites Sync',
    subtitle: 'Free multi-device synchronization',
    description: 'Sync your favorites and settings for free across all your devices.',
    badge: 'Free',
    defaultEnabled: true,
  },
  {
    id: 'osmand-cloud-backup',
    category: 'sync',
    title: 'OsmAnd Cloud Backup',
    subtitle: 'Full cross-device backup',
    description: 'Back up all your data to OsmAnd Cloud with seamless cross-device synchronization.',
    badge: 'Cloud',
    defaultEnabled: true,
  },
  {
    id: 'external-integrations',
    category: 'sync',
    title: 'External Integrations',
    subtitle: 'Garmin Connect™ & third-party services',
    description: 'Automatically sync your activities from Garmin Connect™ and other services.',
    badge: 'Garmin™',
    defaultEnabled: true,
  },
  {
    id: 'advanced-route-coloring',
    category: 'pro',
    title: 'Advanced Route Coloring',
    subtitle: 'Slope, road type, surface, smoothness, firmness',
    description: 'Color routes by slope, road type, surface, smoothness, and firmness.',
    badge: 'Pro',
    defaultEnabled: true,
  },
  {
    id: 'elevation-profile',
    category: 'pro',
    title: 'Elevation Profile',
    subtitle: 'Detailed climbs & gradients',
    description: 'Widgets displaying detailed route elevation, climbs, and slope gradients.',
    badge: 'Pro',
    defaultEnabled: true,
  },
  {
    id: 'trace-3d-view',
    category: 'pro',
    title: '3D Track View',
    subtitle: 'Altitude, speed & sensor data',
    description: '3D visualization of tracks by altitude, speed, fixed height, and sensor data (heart rate, bike cadence, power, temperature, speed).',
    badge: '3D',
    defaultEnabled: true,
  },
  {
    id: 'offline-weather-7d',
    category: 'pro',
    title: 'Weather Forecast',
    subtitle: '7-day offline & animated overlays',
    description: '7-day offline weather forecasts with animated map overlays and widgets.',
    badge: '7 Days',
    defaultEnabled: true,
  },
  {
    id: 'live-map-updates',
    category: 'maps',
    title: 'Live Map Updates',
    subtitle: 'Hourly, daily, or weekly',
    description: 'Choose between hourly, daily, or weekly updates for your offline maps.',
    badge: 'Live',
    defaultEnabled: true,
  },
  {
    id: 'monthly-map-updates',
    category: 'maps',
    title: 'Monthly Map Updates',
    subtitle: 'Independent of app version',
    description: 'Access regular monthly map updates regardless of the application version.',
    badge: 'Monthly',
    defaultEnabled: true,
  },
  {
    id: 'unlimited-map-downloads',
    category: 'maps',
    title: 'Unlimited Map Downloads',
    subtitle: 'All continents and regions',
    description: 'Download maps for all continents and regions for offline use.',
    badge: 'Unlimited',
    defaultEnabled: true,
  },
  {
    id: 'topo-3d-relief',
    category: 'topography',
    title: '3D Relief',
    subtitle: 'Digital terrain model',
    description: 'Realistic 3D representation of terrain.',
    badge: 'Topo 3D',
    defaultEnabled: true,
  },
  {
    id: 'topo-contour-lines',
    category: 'topography',
    title: 'Contour Lines',
    subtitle: 'Customizable 100 m / 20 ft',
    description: 'Detailed 100 m / 20 ft contour lines with customizable appearance.',
    badge: '100m / 20ft',
    defaultEnabled: true,
  },
  {
    id: 'topo-terrain-viz',
    category: 'topography',
    title: 'Terrain Visualization',
    subtitle: 'Hillshade, slope & avalanche risk',
    description: 'Visualize terrain with hillshade, slope, and elevation data for landscape analysis, avalanche risk assessment, and custom palettes.',
    badge: 'Avalanche',
    defaultEnabled: true,
  },
  {
    id: 'car-auto-carplay',
    category: 'vehicle',
    title: 'Android Auto & Apple CarPlay',
    subtitle: 'Vehicle display & lane guidance',
    description: 'Offline navigation on your vehicle display, including lane guidance and speedometer.',
    badge: 'Cockpit',
    defaultEnabled: true,
  },
  {
    id: 'vehicle-obd2',
    category: 'vehicle',
    title: 'Vehicle Metrics (OBD-II)',
    subtitle: 'Speed, RPM & fuel consumption',
    description: 'Track vital vehicle data via OBD-II, monitoring key metrics like speed, engine RPM, and fuel consumption.',
    badge: 'OBD-II',
    defaultEnabled: true,
  },
  {
    id: 'external-sensors',
    category: 'vehicle',
    title: 'External Sensors',
    subtitle: 'BLE / ANT+ cycling & biometrics',
    description: 'Display and record external sensor data (e.g., bike speed, power, cadence, heart rate).',
    badge: 'BLE / ANT+',
    defaultEnabled: true,
  },
  {
    id: 'wikimedia-photos',
    category: 'travel',
    title: 'Wikimedia Photos',
    subtitle: 'Popular places sorted by rank',
    description: 'View Wikimedia photos of popular places, sorted by ranking.',
    badge: 'Media',
    defaultEnabled: true,
  },
  {
    id: 'offline-wikipedia',
    category: 'travel',
    title: 'Offline Wikipedia',
    subtitle: 'By country/region, all languages',
    description: 'Explore Wikipedia articles offline, organized by country/region and available in all languages.',
    badge: 'Wiki',
    defaultEnabled: true,
  },
  {
    id: 'offline-wikivoyage',
    category: 'travel',
    title: 'Offline Wikivoyage',
    subtitle: 'Community travel guides',
    description: 'Access community travel guides offline.',
    badge: 'Guides',
    defaultEnabled: true,
  },
  {
    id: 'nautical-chart-view',
    category: 'nautical',
    title: 'Nautical Chart View',
    subtitle: 'Routes, hazards, ports & anchorages',
    description: 'View popular routes, hazards, nearby ports, anchorages, and other key nautical landmarks.',
    badge: 'Nautical',
    defaultEnabled: true,
  },
  {
    id: 'nautical-navigation',
    category: 'nautical',
    title: 'Nautical Navigation',
    subtitle: 'Waterways, canals & open waters',
    description: 'Navigation support for waterways, canals, and open waters.',
    badge: 'Marine',
    defaultEnabled: true,
  },
  {
    id: 'nautical-depth',
    category: 'nautical',
    title: 'Nautical Depth',
    subtitle: 'Depth contours & numbered soundings',
    description: 'Visualize underwater relief with depth contour lines and numbered depth soundings indicating shallowest areas.',
    badge: 'Bathymetry',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-planning',
    category: 'astronomy',
    title: 'Observation Planning',
    subtitle: 'Visibility charts & celestial calendars',
    description: 'Plan your stargazing with smart visibility charts and daily celestial calendars.',
    badge: 'Sky',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-ar-mode',
    category: 'astronomy',
    title: 'Interactive AR Mode',
    subtitle: 'Real-time celestial tracking',
    description: 'Point your device at the sky to identify celestial objects and track them in real time.',
    badge: 'AR Live',
    defaultEnabled: true,
  },
  {
    id: 'astronomy-offline-sky',
    category: 'astronomy',
    title: 'Offline Sky Map',
    subtitle: 'Massive star database without internet',
    description: 'Explore the cosmos anywhere with a massive star database that requires no internet connection.',
    badge: 'Catalog',
    defaultEnabled: true,
  },
];

export const DEFAULT_OFFLINE_REGIONS: OfflineMapRegion[] = [
  { id: 'eu-fr', continent: 'Europe', region: 'France & Corsica (Routing + 3D Topo)', sizeMb: 2840, downloaded: true, lastUpdated: 'Today · Live' },
  { id: 'af-ma', continent: 'Africa', region: 'Morocco (Atlas, Roads & Wikivoyage)', sizeMb: 920, downloaded: true, lastUpdated: 'Today · Live' },
  { id: 'eu-es', continent: 'Europe', region: 'Spain & Strait of Gibraltar (Nautical)', sizeMb: 1960, downloaded: false, lastUpdated: 'Available' },
  { id: 'na-ca', continent: 'North America', region: 'Quebec & Eastern Canada', sizeMb: 1480, downloaded: false, lastUpdated: 'Available' },
  { id: 'as-jp', continent: 'Asia', region: 'Japan (Topo 100 m / 20 ft)', sizeMb: 2310, downloaded: false, lastUpdated: 'Available' },
  { id: 'oc-au', continent: 'Oceania', region: 'Australia (Coasts & Open Waters)', sizeMb: 1750, downloaded: false, lastUpdated: 'Available' },
];

export const OFFLINE_WEATHER_7_DAYS: WeatherForecastDay[] = [
  { day: 'D+1', condition: 'Clear', tempMin: 12, tempMax: 23, windKmh: 14, precipMm: 0 },
  { day: 'D+2', condition: 'Partly Cloudy', tempMin: 13, tempMax: 21, windKmh: 18, precipMm: 0.4 },
  { day: 'D+3', condition: 'Showers', tempMin: 10, tempMax: 17, windKmh: 28, precipMm: 6.2 },
  { day: 'D+4', condition: 'Sunny Intervals', tempMin: 11, tempMax: 19, windKmh: 16, precipMm: 0.8 },
  { day: 'D+5', condition: 'Sunny', tempMin: 14, tempMax: 25, windKmh: 11, precipMm: 0 },
  { day: 'D+6', condition: 'Clear Sky', tempMin: 15, tempMax: 26, windKmh: 9, precipMm: 0 },
  { day: 'D+7', condition: 'Coastal Breeze', tempMin: 14, tempMax: 22, windKmh: 22, precipMm: 0 },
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
    wikiLang: 'en',
    cloudLastSync: new Date().toISOString(),
    garminConnected: true,
    regions: DEFAULT_OFFLINE_REGIONS,
  };
}
