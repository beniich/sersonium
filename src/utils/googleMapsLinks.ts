export interface GeoPoint {
  lat: number;
  lng: number;
}

export function isValidGeoPoint(point: GeoPoint | null | undefined): point is GeoPoint {
  if (!point) return false;
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

function formatCoord(value: number): string {
  return value.toFixed(6);
}

/**
 * Returns the configured Google Maps JavaScript API key from Vite env vars,
 * or an empty string when not configured (e.g. local tests or unprovisioned setup).
 */
export function getGoogleMapsApiKey(): string {
  try {
    const raw = (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_GOOGLE_MAPS_API_KEY;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

/**
 * Returns the optional Cloud-styled Google Maps Map ID, defaulting to DEMO_MAP_ID
 * (required by AdvancedMarker when no custom Map ID is configured).
 */
export function getGoogleMapsMapId(): string {
  try {
    const raw = (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_GOOGLE_MAPS_MAP_ID;
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    return trimmed || 'DEMO_MAP_ID';
  } catch {
    return 'DEMO_MAP_ID';
  }
}

export function hasGoogleMapsApiKey(): boolean {
  return getGoogleMapsApiKey().length > 0;
}

/**
 * Official Google Maps URLs API: open a coordinate pin in Google Maps.
 * Works across desktop web, Android, and iOS with no API key required.
 */
export function buildGoogleMapsPlaceUrl(lat: number, lng: number): string {
  if (!isValidGeoPoint({ lat, lng })) return 'https://www.google.com/maps';
  const query = encodeURIComponent(`${formatCoord(lat)},${formatCoord(lng)}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/**
 * Official Google Maps URLs API: launch turn-by-turn driving directions
 * to a destination coordinate, optionally starting from an origin and waypoints.
 */
export function buildGoogleMapsDirectionsUrl(
  destination: GeoPoint,
  origin?: GeoPoint | null,
  waypoints?: GeoPoint[]
): string {
  if (!isValidGeoPoint(destination)) return 'https://www.google.com/maps';
  const params = new URLSearchParams({
    api: '1',
    destination: `${formatCoord(destination.lat)},${formatCoord(destination.lng)}`,
    travelmode: 'driving',
  });
  if (isValidGeoPoint(origin)) {
    params.set('origin', `${formatCoord(origin.lat)},${formatCoord(origin.lng)}`);
  }
  const validWaypoints = (waypoints ?? []).filter(isValidGeoPoint);
  if (validWaypoints.length > 0) {
    // Limit to 8 intermediate waypoints to stay within cross-platform URL limits
    const sampled = sampleWaypoints(validWaypoints, 8);
    params.set(
      'waypoints',
      sampled.map((pt) => `${formatCoord(pt.lat)},${formatCoord(pt.lng)}`).join('|')
    );
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Official Google Maps URLs API: open Street View panorama centered on a coordinate.
 */
export function buildGoogleMapsStreetViewUrl(
  lat: number,
  lng: number,
  headingDeg?: number
): string {
  if (!isValidGeoPoint({ lat, lng })) return 'https://www.google.com/maps';
  const params = new URLSearchParams({
    api: '1',
    map_action: 'pano',
    viewpoint: `${formatCoord(lat)},${formatCoord(lng)}`,
  });
  if (typeof headingDeg === 'number' && Number.isFinite(headingDeg)) {
    const normalized = ((Math.round(headingDeg) % 360) + 360) % 360;
    params.set('heading', String(normalized));
  }
  return `https://www.google.com/maps/@?${params.toString()}`;
}

/**
 * Build a Google Maps Directions URL for a recorded trip polyline (origin -> sampled waypoints -> destination).
 */
export function buildGoogleMapsRouteFromPoints(points: GeoPoint[]): string {
  const valid = points.filter(isValidGeoPoint);
  if (valid.length === 0) return 'https://www.google.com/maps';
  if (valid.length === 1) return buildGoogleMapsPlaceUrl(valid[0].lat, valid[0].lng);
  const origin = valid[0];
  const destination = valid[valid.length - 1];
  const intermediates = valid.slice(1, -1);
  return buildGoogleMapsDirectionsUrl(destination, origin, intermediates);
}

function sampleWaypoints(points: GeoPoint[], maxCount: number): GeoPoint[] {
  if (points.length <= maxCount) return points;
  const result: GeoPoint[] = [];
  const step = (points.length - 1) / Math.max(1, maxCount - 1);
  for (let i = 0; i < maxCount; i += 1) {
    result.push(points[Math.round(i * step)]);
  }
  return result;
}
