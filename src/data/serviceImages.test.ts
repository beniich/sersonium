import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SENSORIUM_RUBRIQUES, SENSORIUM_TOTAL_SERVICES } from './sensoriumCatalog';
import { resolveServiceDiagramSpec } from './serviceDiagrams';
import {
  ALL_SERVICE_IMAGE_PATHS,
  resolveRubriqueImage,
  resolveServiceImage,
  resolveServiceImageForScope,
  resolveServiceImageFromDiagramSpec,
  resolveServiceItemImage,
} from './serviceImages';
import type { WorkspaceView } from '../types/agent';

const ALL_VIEWS: WorkspaceView[] = [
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

test('every registered service image asset exists on disk under public/', () => {
  assert.equal(ALL_SERVICE_IMAGE_PATHS.length, 28);
  for (const relPath of ALL_SERVICE_IMAGE_PATHS) {
    const diskPath = path.join(process.cwd(), 'public', relPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Missing image asset on disk: ${diskPath}`);
    const stats = fs.statSync(diskPath);
    assert.ok(stats.size > 10000, `Unexpectedly small PNG asset: ${diskPath}`);
  }
});

test('every workspace view, locked state, and services mode resolves to a valid image asset', () => {
  for (const view of ALL_VIEWS) {
    const img = resolveServiceImage({
      activeView: view,
      isWorkspaceUnlocked: true,
    });
    assert.ok(img.src.startsWith('/assets/vitrine/'), `Invalid image path for ${view}`);
    assert.ok(img.alt.length > 5, `Missing alt text for ${view}`);

    const diagramSpec = resolveServiceDiagramSpec({
      activeView: view,
      isWorkspaceUnlocked: true,
    });
    assert.equal(resolveServiceImageFromDiagramSpec(diagramSpec).src, img.src);
  }

  assert.equal(
    resolveServiceImage({ activeView: 'overview', isWorkspaceUnlocked: false }).id,
    'zero-trust-shield'
  );
  assert.equal(
    resolveServiceImage({
      activeView: 'orbit',
      isWorkspaceUnlocked: true,
      orbitMode: 'studio',
    }).id,
    'global-network'
  );
  assert.equal(
    resolveServiceImage({
      activeView: 'services',
      isWorkspaceUnlocked: true,
      servicesCatalogMode: 'twin',
    }).id,
    'digital-twin'
  );
  assert.equal(
    resolveServiceImage({
      activeView: 'services',
      isWorkspaceUnlocked: true,
      servicesCatalogMode: 'directory',
    }).id,
    'control-room'
  );
});

test('all 20 rubriques and all 128 services resolve to existing distinct visual assets', () => {
  const rubriqueIds = new Set<string>();
  let totalServicesChecked = 0;

  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const rubImg = resolveRubriqueImage(rubrique.id);
    assert.ok(ALL_SERVICE_IMAGE_PATHS.includes(rubImg.src));
    rubriqueIds.add(rubImg.src);

    const drawerRubImg = resolveServiceImageForScope('rubrique', rubrique.id, rubrique.title);
    assert.equal(drawerRubImg.src, rubImg.src);

    for (const svc of rubrique.services) {
      const svcImg = resolveServiceItemImage(rubrique.id, svc.id, svc.name);
      assert.ok(ALL_SERVICE_IMAGE_PATHS.includes(svcImg.src));

      const placardSvcImg = resolveServiceImage({
        activeView: 'services',
        isWorkspaceUnlocked: true,
        selectedRubriqueId: rubrique.id,
        selectedServiceId: svc.id,
      });
      assert.equal(placardSvcImg.src, svcImg.src);

      const drawerSvcImg = resolveServiceImageForScope('service', svc.id, svc.name);
      assert.equal(drawerSvcImg.src, svcImg.src);
      totalServicesChecked += 1;
    }
  }

  assert.equal(totalServicesChecked, SENSORIUM_TOTAL_SERVICES);
  assert.equal(rubriqueIds.size, 20, 'Each of the 20 rubriques should map to a unique signature visual');
});
