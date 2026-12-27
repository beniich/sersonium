import test from 'node:test';
import assert from 'node:assert/strict';
import { getServiceIdentityMeta, resolveServiceDiagramSpec } from './serviceDiagrams';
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
  'ingest',
  'field',
  'fleet',
];

test('resolveServiceDiagramSpec covers every unlocked page and locked access states', () => {
  for (const view of ALL_WORKSPACE_VIEWS) {
    const spec = resolveServiceDiagramSpec({
      activeView: view,
      isWorkspaceUnlocked: true,
    });
    assert.ok(spec.id.length > 0, `Missing id for ${view}`);
    assert.ok(spec.title.length > 2, `Missing title for ${view}`);
    assert.ok(spec.caption.length > 10, `Missing caption for ${view}`);
    assert.equal(spec.input.code, '01');
    assert.equal(spec.process.code, '02');
    assert.equal(spec.output.code, '03');
    assert.ok(spec.input.shortTitle.length > 2);
    assert.ok(spec.process.shortTitle.length > 2);
    assert.ok(spec.output.shortTitle.length > 2);

    const identity = getServiceIdentityMeta(spec);
    assert.ok(identity.codeLabel.length >= 2 && identity.codeLabel.length <= 11);
    assert.ok(identity.accentLight.startsWith('#'));
    assert.ok(identity.accentDark.startsWith('#'));
  }

  const gateSpec = resolveServiceDiagramSpec({
    activeView: 'overview',
    isWorkspaceUnlocked: false,
  });
  assert.equal(gateSpec.id, 'access-gate');
  assert.equal(getServiceIdentityMeta(gateSpec).codeLabel, 'ACCESS');

  const lockedVitrine = resolveServiceDiagramSpec({
    activeView: 'vitrine',
    isWorkspaceUnlocked: false,
  });
  assert.equal(lockedVitrine.id, 'vitrine');

  const lockedCalculator = resolveServiceDiagramSpec({
    activeView: 'calculator',
    isWorkspaceUnlocked: false,
  });
  assert.equal(lockedCalculator.id, 'calculator');
});

test('resolveServiceDiagramSpec adapts dynamically to sub-modes, pillars, 20 rubriques, and all 128 services', () => {
  const studio = resolveServiceDiagramSpec({
    activeView: 'orbit',
    isWorkspaceUnlocked: true,
    orbitMode: 'studio',
  });
  assert.equal(studio.id, 'orbit-studio');
  assert.equal(getServiceIdentityMeta(studio).codeLabel, 'AI STUDIO');

  const twin = resolveServiceDiagramSpec({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    servicesCatalogMode: 'twin',
  });
  assert.equal(twin.id, 'services-twin');
  assert.equal(getServiceIdentityMeta(twin).codeLabel, 'BIM 3D');

  const directory = resolveServiceDiagramSpec({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    servicesCatalogMode: 'directory',
  });
  assert.equal(directory.id, 'services-directory');
  assert.equal(getServiceIdentityMeta(directory).codeLabel, 'INDEX 128');

  const pillar = resolveServiceDiagramSpec({
    activeView: 'services',
    isWorkspaceUnlocked: true,
    selectedPillar: '3D Digital Twin',
  });
  assert.equal(pillar.id, 'services-pillar:3D Digital Twin');
  assert.ok(getServiceIdentityMeta(pillar).codeLabel.length > 0);

  let checkedServices = 0;
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const rubSpec = resolveServiceDiagramSpec({
      activeView: 'services',
      isWorkspaceUnlocked: true,
      selectedRubriqueId: rubrique.id,
    });
    assert.equal(rubSpec.id, `services:${rubrique.id}`);
    assert.ok(getServiceIdentityMeta(rubSpec).codeLabel.length > 0);

    for (const svc of rubrique.services) {
      const svcSpec = resolveServiceDiagramSpec({
        activeView: 'services',
        isWorkspaceUnlocked: true,
        selectedRubriqueId: rubrique.id,
        selectedServiceId: svc.id,
      });
      assert.equal(svcSpec.id, `services:service:${svc.id}`);
      assert.equal(svcSpec.title, svc.name);
      assert.ok(svcSpec.metaNote?.includes(svc.linkedAgentId));
      assert.ok(getServiceIdentityMeta(svcSpec).codeLabel.length > 0);
      checkedServices += 1;
    }
  }
  assert.equal(checkedServices, 128);
});
