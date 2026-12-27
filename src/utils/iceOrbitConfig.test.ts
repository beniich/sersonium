import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ICE_SETTINGS,
  ICE_THEME_NAMES,
  ICE_THEMES,
  clampIceNumber,
  computeSkaterPosition,
  normalizeIceSettings,
} from './iceOrbitConfig';

test('ICE_THEMES defines all 4 requested palettes with valid hex colors', () => {
  assert.deepEqual(ICE_THEME_NAMES, ['Frost', 'Neon', 'Pastel', 'Midnight']);
  for (const name of ICE_THEME_NAMES) {
    const p = ICE_THEMES[name];
    assert.match(p.ice, /^#[0-9a-f]{6}$/i);
    assert.match(p.glow, /^#[0-9a-f]{6}$/i);
    assert.match(p.deep, /^#[0-9a-f]{6}$/i);
  }
});

test('clampIceNumber handles NaN and out-of-range values', () => {
  assert.equal(clampIceNumber(NaN, 2, 14, 6), 6);
  assert.equal(clampIceNumber(1, 2, 14, 6), 2);
  assert.equal(clampIceNumber(99, 2, 14, 6), 14);
  assert.equal(clampIceNumber(8, 2, 14, 6), 8);
});

test('normalizeIceSettings clamps ranges and ignores unknown themes', () => {
  const normalized = normalizeIceSettings({
    theme: 'Lava',
    characters: 50,
    speed: 9.9,
    particles: -10,
    glass: 120,
    reflections: false,
    trails: 'yes',
    kites: false,
    cracks: true,
    reducedMotion: true,
  });

  assert.equal(normalized.theme, DEFAULT_ICE_SETTINGS.theme);
  assert.equal(normalized.characters, 14);
  assert.equal(normalized.speed, 2.5);
  assert.equal(normalized.particles, 0);
  assert.equal(normalized.glass, 95);
  assert.equal(normalized.reflections, false);
  assert.equal(normalized.trails, DEFAULT_ICE_SETTINGS.trails);
  assert.equal(normalized.kites, false);
  assert.equal(normalized.cracks, true);
  assert.equal(normalized.reducedMotion, true);
});

test('computeSkaterPosition keeps characters bounded within canvas dimensions', () => {
  for (let i = 0; i < 14; i += 1) {
    for (const frame of [0, 120, 9999]) {
      const pos = computeSkaterPosition(i, 14, frame, 1.4, 640, 150);
      assert.ok(pos.x >= 24 && pos.x <= 616, `x out of bounds: ${pos.x}`);
      assert.ok(pos.y > 0 && pos.y < 150, `y out of bounds: ${pos.y}`);
    }
  }
});
