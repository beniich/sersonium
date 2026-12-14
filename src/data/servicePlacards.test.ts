import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultPlacardPrefs,
  loadPlacardPrefs,
  PLACARD_PREFS_STORAGE_KEY,
  resolvePlacardViewKey,
  resolveServicePlacardGuide,
  savePlacardPrefs,
  setPlacardExpandedForKey,
  setPlacardHiddenForKey,
} from './servicePlacards';
import { SENSORIUM_RUBRIQUES } from './sensoriumCatalog';
import type { WorkspaceView } from '../types/agent';

const ALL_WORKSPACE_VIEWS: WorkspaceView[] = [
  'overview',
  'orbit',
  'claims',
  'cafm-settings',
  'workflows',
  'approvals',
  'history',
  'services',
  'users',
  'profile',
  'vitrine',
  'calculator',
  'inventory',
  'inventory-settings',
];

test('resolveServicePlacardGuide provides a complete guide for every workspace page', () => {
  for (const view of ALL_WORKSPACE_VIEWS) {
    const guide = resolveServicePlacardGuide({
      activeView: view,
      isWorkspaceUnlocked: true,
    });
    assert.ok(guide.title.length > 2, `Missing title for ${view}`);
    assert.ok(guide.summary.length > 10, `Missing summary for ${view}`);
    assert.equal(guide.keyPoints.length, 3, `Expected 3 keyPoints for ${view}`);
    assert.ok(guide.subServices.length >= 2, `Expected subServices for ${view}`);
    assert.ok(guide.quickAction.label.length > 2, `Missing quickAction for ${view}`);
  }
});

test('resolveServicePlacardGuide adapts dynamically to Orbit Studio, Rubrique sub-services, and locked gate', () => {
  const studioGuide = resolveServicePlacardGuide({
    activeView: 'orbit',
    isWorkspaceUnlocked: true,
    orbitMode: 'studio',
  });
  assert.equal(studioGuide.id, 'orbit-studio');
  assert.equal(studioGuide.quickAction.actionId, 'open-orbit-constellation');

  const firstRubrique = SENSORIUM_RUBRIQUES[0];
  const rubriqueGuide = resolveServicePlacardGuide({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    selectedRubriqueId: firstRubrique.id,
  });
  assert.equal(rubriqueGuide.id, `services:${firstRubrique.id}`);
  assert.ok(rubriqueGuide.subServices.length >= 2);
  assert.equal(rubriqueGuide.quickAction.actionId, 'clear-rubrique-filter');

  const pillarGuide = resolveServicePlacardGuide({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    selectedPillar: '3D Digital Twin',
  });
  assert.ok(pillarGuide.id.startsWith('services-pillar:'));

  assert.equal(resolvePlacardViewKey('overview', false), 'access-gate');
  assert.equal(resolvePlacardViewKey('vitrine', false), 'vitrine');
  assert.equal(resolvePlacardViewKey('calculator', false), 'calculator');

  const lockedVitrine = resolveServicePlacardGuide({
    activeView: 'vitrine',
    isWorkspaceUnlocked: false,
  });
  assert.equal(lockedVitrine.quickAction.actionId, 'open-signup');

  const twinGuide = resolveServicePlacardGuide({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    servicesCatalogMode: 'twin',
  });
  assert.equal(twinGuide.id, 'services-twin');
  assert.equal(twinGuide.quickAction.actionId, 'open-services-categories');

  const directoryGuide = resolveServicePlacardGuide({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    servicesCatalogMode: 'directory',
  });
  assert.equal(directoryGuide.id, 'services-directory');
  assert.equal(directoryGuide.quickAction.actionId, 'open-services-categories');
});

test('resolveServicePlacardGuide explains every single one of the 128 services individually', async () => {
  const { SENSORIUM_RUBRIQUES } = await import('./sensoriumCatalog');
  let checkedCount = 0;
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const rubriqueGuide = resolveServicePlacardGuide({
      activeView: 'services',
      isWorkspaceUnlocked: true,
      selectedRubriqueId: rubrique.id,
    });
    assert.equal(rubriqueGuide.subServices.length, rubrique.services.length);
    for (const svc of rubrique.services) {
      assert.ok(
        rubriqueGuide.subServices.some((s) => s.serviceId === svc.id),
        `Missing serviceId ${svc.id} in rubrique ${rubrique.id}`
      );
      const svcGuide = resolveServicePlacardGuide({
        activeView: 'services',
        isWorkspaceUnlocked: true,
        selectedRubriqueId: rubrique.id,
        selectedServiceId: svc.id,
      });
      assert.equal(svcGuide.id, `services:service:${svc.id}`);
      assert.equal(svcGuide.title, svc.name);
      assert.equal(svcGuide.summary, svc.summary);
      assert.equal(svcGuide.quickAction.actionId, 'clear-service-selection');
      checkedCount += 1;
    }
  }
  assert.equal(checkedCount, 128);
});

test('per-page hidden and expanded placard preferences round-trip cleanly via storage helpers', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  let prefs = createDefaultPlacardPrefs();
  prefs = setPlacardHiddenForKey(prefs, 'inventory', true);
  prefs = setPlacardExpandedForKey(prefs, 'services', true);
  savePlacardPrefs(prefs, mockStorage);

  const loaded = loadPlacardPrefs(mockStorage);
  assert.equal(loaded.hiddenByKey.inventory, true);
  assert.equal(loaded.hiddenByKey.claims, undefined);
  assert.equal(loaded.expandedByKey.services, true);

  // Corrupted storage falls back safely
  mem.set(PLACARD_PREFS_STORAGE_KEY, '{invalid-json');
  assert.deepEqual(loadPlacardPrefs(mockStorage), createDefaultPlacardPrefs());
});
