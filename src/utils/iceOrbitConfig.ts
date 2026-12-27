export type IceThemeName = 'Frost' | 'Neon' | 'Pastel' | 'Midnight';

export interface IceThemePalette {
  name: IceThemeName;
  ice: string;
  glow: string;
  deep: string;
  particle: string;
  accent: string;
  swatchClass: string;
}

export const ICE_THEMES: Record<IceThemeName, IceThemePalette> = {
  Frost: {
    name: 'Frost',
    ice: '#a8eaff',
    glow: '#62c8f5',
    deep: '#163d57',
    particle: '#dff8ff',
    accent: '#a5e8ff',
    swatchClass: 'bg-[#a8eaff]',
  },
  Neon: {
    name: 'Neon',
    ice: '#7cf7ff',
    glow: '#31d9ff',
    deep: '#102c4b',
    particle: '#b6ffff',
    accent: '#72f4ff',
    swatchClass: 'bg-[#31d9ff]',
  },
  Pastel: {
    name: 'Pastel',
    ice: '#d8efff',
    glow: '#a9d8f4',
    deep: '#344e6c',
    particle: '#fffaff',
    accent: '#d6eaff',
    swatchClass: 'bg-[#d8efff]',
  },
  Midnight: {
    name: 'Midnight',
    ice: '#8aa7df',
    glow: '#597bd0',
    deep: '#111b38',
    particle: '#c9d8ff',
    accent: '#9fb9ff',
    swatchClass: 'bg-[#597bd0]',
  },
};

export const ICE_THEME_NAMES = Object.keys(ICE_THEMES) as IceThemeName[];

export interface IceOrbitSettings {
  theme: IceThemeName;
  characters: number;
  speed: number;
  particles: number;
  glass: number;
  reflections: boolean;
  trails: boolean;
  kites: boolean;
  cracks: boolean;
  reducedMotion: boolean;
}

export const DEFAULT_ICE_SETTINGS: IceOrbitSettings = {
  theme: 'Frost',
  characters: 6,
  speed: 1,
  particles: 55,
  glass: 72,
  reflections: true,
  trails: true,
  kites: true,
  cracks: true,
  reducedMotion: false,
};

export const ICE_SETTINGS_STORAGE_KEY = 'sensorium_ice_orbit_settings_v1';

export function clampIceNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizeIceSettings(raw: unknown): IceOrbitSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ICE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const themeCandidate = typeof obj.theme === 'string' ? obj.theme : '';
  const theme: IceThemeName =
    themeCandidate in ICE_THEMES ? (themeCandidate as IceThemeName) : DEFAULT_ICE_SETTINGS.theme;

  return {
    theme,
    characters: Math.round(
      clampIceNumber(Number(obj.characters), 2, 14, DEFAULT_ICE_SETTINGS.characters)
    ),
    speed:
      Math.round(clampIceNumber(Number(obj.speed), 0.3, 2.5, DEFAULT_ICE_SETTINGS.speed) * 10) / 10,
    particles: Math.round(
      clampIceNumber(Number(obj.particles), 0, 100, DEFAULT_ICE_SETTINGS.particles)
    ),
    glass: Math.round(clampIceNumber(Number(obj.glass), 25, 95, DEFAULT_ICE_SETTINGS.glass)),
    reflections:
      typeof obj.reflections === 'boolean' ? obj.reflections : DEFAULT_ICE_SETTINGS.reflections,
    trails: typeof obj.trails === 'boolean' ? obj.trails : DEFAULT_ICE_SETTINGS.trails,
    kites: typeof obj.kites === 'boolean' ? obj.kites : DEFAULT_ICE_SETTINGS.kites,
    cracks: typeof obj.cracks === 'boolean' ? obj.cracks : DEFAULT_ICE_SETTINGS.cracks,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : DEFAULT_ICE_SETTINGS.reducedMotion,
  };
}

export function loadIceSettings(): IceOrbitSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_ICE_SETTINGS };
  try {
    const saved = window.localStorage.getItem(ICE_SETTINGS_STORAGE_KEY);
    if (!saved) return { ...DEFAULT_ICE_SETTINGS };
    return normalizeIceSettings(JSON.parse(saved));
  } catch {
    return { ...DEFAULT_ICE_SETTINGS };
  }
}

export function saveIceSettings(settings: IceOrbitSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ICE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function computeSkaterPosition(
  index: number,
  count: number,
  frame: number,
  speed: number,
  width: number,
  height: number
): { x: number; y: number } {
  const safeCount = Math.max(1, count);
  const safeWidth = Math.max(96, width);
  const safeHeight = Math.max(60, height);
  const phase = index * 1.91;
  const individualSpeed = speed * (0.22 + (index % 4) * 0.035);
  const rawProgress = (frame * individualSpeed * 0.002 + index / safeCount) % 1;
  const progress = rawProgress < 0 ? rawProgress + 1 : rawProgress;
  const x = 24 + progress * (safeWidth - 48);
  const y = safeHeight * (0.65 + Math.sin(frame * 0.014 + phase) * 0.095) + (index % 3) * 2;
  return { x, y };
}
