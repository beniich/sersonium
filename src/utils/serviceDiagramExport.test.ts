import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveServiceDiagramSpec } from '../data/serviceDiagrams';
import {
  buildStandaloneServiceDiagramSvg,
  DIAGRAM_GLYPH_PATHS,
  escapeXml,
  sanitizeDiagramFilename,
} from './serviceDiagramExport';

test('escapeXml escapes special XML characters cleanly', () => {
  assert.equal(escapeXml('A & B <C> "D" \'E\''), 'A &amp; B &lt;C&gt; &quot;D&quot; &#39;E&#39;');
});

test('sanitizeDiagramFilename normalizes arbitrary diagram ids safely', () => {
  assert.equal(sanitizeDiagramFilename('services:service:patrimoine-1'), 'services-service-patrimoine-1');
  assert.equal(sanitizeDiagramFilename('services-pillar:3D Digital Twin'), 'services-pillar-3d-digital-twin');
  assert.equal(sanitizeDiagramFilename('///'), 'service-schema');
});

test('buildStandaloneServiceDiagramSvg outputs valid light and dark 16:9 SVGs with all flow stages', () => {
  const spec = resolveServiceDiagramSpec({
    activeView: 'inventory',
    isWorkspaceUnlocked: true,
  });

  const lightSvg = buildStandaloneServiceDiagramSvg(spec, 'light');
  assert.ok(lightSvg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(lightSvg.includes('viewBox="0 0 960 540"'));
  assert.ok(lightSvg.includes('01 · ENTRÉE'));
  assert.ok(lightSvg.includes('02 · TRAITEMENT'));
  assert.ok(lightSvg.includes('03 · RÉSULTAT'));
  assert.ok(lightSvg.includes('Stock &amp; Inventaire'));
  assert.ok(lightSvg.includes('#F8FAFC'));

  const darkSvg = buildStandaloneServiceDiagramSvg(spec, 'dark');
  assert.ok(darkSvg.includes('#111317'));
  assert.ok(darkSvg.includes('#EA580C'));
});

test('every service glyph referenced by resolver has registered vector paths', () => {
  const spec = resolveServiceDiagramSpec({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    selectedRubriqueId: 'jumeau-numerique-bim',
    selectedServiceId: 'jumeau-numerique-bim-svc-1',
  });
  assert.ok(DIAGRAM_GLYPH_PATHS[spec.input.glyph].length > 0);
  assert.ok(DIAGRAM_GLYPH_PATHS[spec.process.glyph].length > 0);
  assert.ok(DIAGRAM_GLYPH_PATHS[spec.output.glyph].length > 0);
});
