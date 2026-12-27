import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsRouteFromPoints,
  buildGoogleMapsStreetViewUrl,
  isValidGeoPoint,
} from './googleMapsLinks';

test('isValidGeoPoint validates latitude and longitude bounds accurately', () => {
  assert.equal(isValidGeoPoint({ lat: 48.8566, lng: 2.3522 }), true);
  assert.equal(isValidGeoPoint({ lat: -90, lng: -180 }), true);
  assert.equal(isValidGeoPoint({ lat: 91, lng: 2.3 }), false);
  assert.equal(isValidGeoPoint({ lat: 48, lng: 181 }), false);
  assert.equal(isValidGeoPoint({ lat: Number.NaN, lng: 2 }), false);
  assert.equal(isValidGeoPoint(null), false);
});

test('buildGoogleMapsPlaceUrl builds official Google Maps search link', () => {
  const url = buildGoogleMapsPlaceUrl(48.8566, 2.3522);
  assert.equal(url, 'https://www.google.com/maps/search/?api=1&query=48.856600%2C2.352200');
  assert.equal(buildGoogleMapsPlaceUrl(999, 0), 'https://www.google.com/maps');
});

test('buildGoogleMapsDirectionsUrl builds driving directions with origin and capped waypoints', () => {
  const url = buildGoogleMapsDirectionsUrl(
    { lat: 45.764, lng: 4.8357 },
    { lat: 48.8566, lng: 2.3522 },
    [
      { lat: 47.0, lng: 3.1 },
      { lat: 46.5, lng: 4.0 },
    ]
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://www.google.com');
  assert.equal(parsed.pathname, '/maps/dir/');
  assert.equal(parsed.searchParams.get('api'), '1');
  assert.equal(parsed.searchParams.get('travelmode'), 'driving');
  assert.equal(parsed.searchParams.get('origin'), '48.856600,2.352200');
  assert.equal(parsed.searchParams.get('destination'), '45.764000,4.835700');
  assert.equal(parsed.searchParams.get('waypoints'), '47.000000,3.100000|46.500000,4.000000');
});

test('buildGoogleMapsStreetViewUrl normalizes heading angle', () => {
  const url = buildGoogleMapsStreetViewUrl(48.8566, 2.3522, -45);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('api'), '1');
  assert.equal(parsed.searchParams.get('map_action'), 'pano');
  assert.equal(parsed.searchParams.get('viewpoint'), '48.856600,2.352200');
  assert.equal(parsed.searchParams.get('heading'), '315');
});

test('buildGoogleMapsRouteFromPoints handles empty, single, and long routes', () => {
  assert.equal(buildGoogleMapsRouteFromPoints([]), 'https://www.google.com/maps');
  assert.equal(
    buildGoogleMapsRouteFromPoints([{ lat: 48.8566, lng: 2.3522 }]),
    'https://www.google.com/maps/search/?api=1&query=48.856600%2C2.352200'
  );

  const manyPoints = Array.from({ length: 20 }, (_, i) => ({
    lat: 48 + i * 0.1,
    lng: 2 + i * 0.1,
  }));
  const parsed = new URL(buildGoogleMapsRouteFromPoints(manyPoints));
  const wp = (parsed.searchParams.get('waypoints') ?? '').split('|').filter(Boolean);
  assert.equal(wp.length, 8);
});
