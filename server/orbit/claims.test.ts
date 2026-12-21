import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createAppServer } from '../server';
import { flushStore, resetMemoryCacheForTests } from './store';
import { closeKvStore } from './services/redisStore';

const STORE_FILE = path.resolve(process.cwd(), 'data/orchestrator-store.json');

test('CAFM Claims API: lifecycle, Work Orders, SLA matrix, tenant isolation & disk persistence', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated request is rejected
    const unauth = await fetch(`${baseUrl}/api/v1/claims`);
    assert.equal(unauth.status, 401);

    // 2. Register Tenant A Owner
    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Karim Directeur',
        email: 'karim@cafm-a.test',
        password: 'Password!123',
        organizationName: 'Campus Alpha',
      }),
    });
    assert.equal(regA.status, 201);
    const authA = (await regA.json()) as {
      accessToken: string;
      csrfToken: string;
    };

    const headersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authA.accessToken}`,
      'x-csrf-token': authA.csrfToken,
    };

    // 3. Initial /api/state includes seeded CAFM claims
    const stateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(stateRes.status, 200);
    const stateBody = (await stateRes.json()) as { claims: Array<{ reference: string }> };
    assert.ok(Array.isArray(stateBody.claims) && stateBody.claims.length >= 6);

    // 4. Create new P1 claim via Impact x Urgency matrix
    const createRes = await fetch(`${baseUrl}/api/v1/claims`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'Data center chilled water loop outage',
        description: 'Critical alarm primary pump P-01 stopped',
        category: 'HVAC & Climate Control',
        impact: 'critical',
        urgency: 'immediate',
        siteName: 'Paris-La Défense Campus',
        building: 'Horizon Tower A',
        floor: 'B1',
        zone: 'Chilled Water Pump Room',
        assetTag: 'AST-HVAC-P01',
        assetName: 'Chilled Water Pump P-01',
        estimatedCostEur: 2100,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as {
      claim: { id: string; reference: string; priority: string; status: string };
      kpis: { openCount: number };
    };
    assert.equal(createdBody.claim.priority, 'P1');
    assert.equal(createdBody.claim.status, 'NEW');
    assert.ok(createdBody.claim.reference.startsWith('SR-'));

    const claimId = createdBody.claim.id;

    // 5. Generate Work Order (WO) -> assigns claim and creates approval for P1 / >= 1500 EUR
    const woRes = await fetch(`${baseUrl}/api/v1/claims/${claimId}/work-order`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        assigneeTeam: 'HVAC & Thermal Team',
        assigneeName: 'Karim Mansouri',
        estimatedCostEur: 2100,
      }),
    });
    assert.equal(woRes.status, 200);
    const woBody = (await woRes.json()) as {
      workOrderId: string;
      claim: { status: string; workOrderId: string };
      approvals: Array<{ title: string }>;
    };
    assert.ok(woBody.workOrderId.startsWith('WO-'));
    assert.equal(woBody.claim.status, 'ASSIGNED');
    assert.ok(woBody.approvals.some((a) => a.title.includes(woBody.workOrderId)));

    // 6. Add comment & transition through IN_PROGRESS -> RESOLVED
    const commentRes = await fetch(`${baseUrl}/api/v1/claims/${claimId}/comments`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ message: 'Technician on site with replacement VFD.' }),
    });
    assert.equal(commentRes.status, 200);

    const resolveRes = await fetch(`${baseUrl}/api/v1/claims/${claimId}/transition`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        status: 'RESOLVED',
        rootCause: 'Thermal relay tripped following voltage surge',
        resolutionNotes: 'Restart verified via BMS.',
        actualCostEur: 1850,
      }),
    });
    assert.equal(resolveRes.status, 200);
    const resolvedBody = (await resolveRes.json()) as {
      claim: { status: string; actualCostEur: number; resolvedAt: string | null };
    };
    assert.equal(resolvedBody.claim.status, 'RESOLVED');
    assert.equal(resolvedBody.claim.actualCostEur, 1850);
    assert.ok(resolvedBody.claim.resolvedAt);

    // 7. Tenant B isolation check
    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Autre Locataire',
        email: 'user@cafm-b.test',
        password: 'Password!123',
        organizationName: 'Campus Beta',
      }),
    });
    assert.equal(regB.status, 201);
    const authB = (await regB.json()) as { accessToken: string; csrfToken: string };
    const crossGet = await fetch(`${baseUrl}/api/v1/claims`, {
      headers: { Authorization: `Bearer ${authB.accessToken}` },
    });
    assert.equal(crossGet.status, 200);
    const crossBody = (await crossGet.json()) as { claims: Array<{ id: string }> };
    assert.equal(crossBody.claims.some((c) => c.id === claimId), false);

    // 8. Cold reload persistence check
    await flushStore();
    resetMemoryCacheForTests();
    const reloadRes = await fetch(`${baseUrl}/api/v1/claims`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(reloadRes.status, 200);
    const reloadBody = (await reloadRes.json()) as {
      claims: Array<{ id: string; workOrderId: string | null; status: string }>;
    };
    const persisted = reloadBody.claims.find((c) => c.id === claimId);
    assert.ok(persisted);
    assert.equal(persisted.workOrderId, woBody.workOrderId);
    assert.equal(persisted.status, 'RESOLVED');

    // 9. Delete claim cleanly
    const delRes = await fetch(`${baseUrl}/api/v1/claims/${claimId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${authA.accessToken}`,
        'x-csrf-token': authA.csrfToken,
      },
    });
    assert.equal(delRes.status, 200);
  } finally {
    await flushStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    resetMemoryCacheForTests();
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
  }
});

test('CAFM Settings & Rubriques API: Superadmin-only writes (Owner), Admin 403 enforcement, rename propagation & persistence', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Register Owner (Superadmin)
    const regOwner = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Nadia Superadmin',
        email: 'owner@cafm-settings.test',
        password: 'Password!123',
        organizationName: 'Groupe Immobilier Horizon',
      }),
    });
    assert.equal(regOwner.status, 201);
    const ownerAuth = (await regOwner.json()) as {
      accessToken: string;
      csrfToken: string;
    };
    const ownerHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerAuth.accessToken}`,
      'x-csrf-token': ownerAuth.csrfToken,
    };

    // 2. Owner reads CAFM settings -> isSuperadmin true
    const getSettingsRes = await fetch(`${baseUrl}/api/v1/claims/settings`, {
      headers: { Authorization: `Bearer ${ownerAuth.accessToken}` },
    });
    assert.equal(getSettingsRes.status, 200);
    const initialBody = (await getSettingsRes.json()) as {
      isSuperadmin: boolean;
      role: string;
      settings: {
        rubriques: Array<{
          id: string;
          code: string;
          name: string;
          description: string;
          defaultTeam: string | null;
          defaultPriority: 'P1' | 'P2' | 'P3' | 'P4';
          slaOverrideHours: number | null;
          active: boolean;
          order: number;
        }>;
        sites: Array<Record<string, unknown>>;
        teams: Array<Record<string, unknown>>;
        slaRules: Record<string, { label: string; responseMinutes: number; resolutionHours: number }>;
        defaults: {
          defaultCategory: string;
          defaultSite: string;
          defaultTeam: string | null;
          defaultPriority: 'P1' | 'P2' | 'P3' | 'P4';
          defaultImpact: 'critical' | 'high' | 'medium' | 'low';
          defaultUrgency: 'immediate' | 'urgent' | 'normal' | 'planned';
          defaultSlaHours: number | null;
        };
        approvalThresholdEur: number;
        autoEscalateP1: boolean;
        allowManualPriorityOverride: boolean;
      };
    };
    assert.equal(initialBody.isSuperadmin, true);
    assert.equal(initialBody.role, 'Owner');
    assert.ok(initialBody.settings.rubriques.length >= 8);
    assert.equal(initialBody.settings.defaults.defaultPriority, 'P3');

    // 3. Owner updates rubriques: rename "HVAC & Climate Control" -> "HVAC & Industrial Cooling" + add "Solar PV & Renewables"
    const updatedRubriques = initialBody.settings.rubriques.map((r) =>
      r.name === 'HVAC & Climate Control' ? { ...r, name: 'HVAC & Industrial Cooling', code: 'HVAC+' } : r
    );
    updatedRubriques.push({
      id: 'rub-pv-custom',
      code: 'PV',
      name: 'Solar PV & Renewables',
      description: 'Solar canopies, inverters, and EV charging stations.',
      defaultTeam: 'HV/LV & Switchgear Cell',
      defaultPriority: 'P2',
      slaOverrideHours: 6,
      active: true,
      order: updatedRubriques.length + 1,
    });

    const putRes = await fetch(`${baseUrl}/api/v1/claims/settings`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({
        ...initialBody.settings,
        rubriques: updatedRubriques,
        defaults: {
          defaultCategory: 'Solar PV & Renewables',
          defaultSite: 'Lyon-Gerland Industrial Site',
          defaultTeam: 'HV/LV & Switchgear Cell',
          defaultPriority: 'P2',
          defaultImpact: 'critical',
          defaultUrgency: 'immediate',
          defaultSlaHours: 10,
        },
        approvalThresholdEur: 2500,
        allowManualPriorityOverride: false,
        renames: [{ from: 'HVAC & Climate Control', to: 'HVAC & Industrial Cooling' }],
      }),
    });
    assert.equal(putRes.status, 200);
    const putBody = (await putRes.json()) as {
      settings: {
        approvalThresholdEur: number;
        allowManualPriorityOverride: boolean;
        defaults: {
          defaultCategory: string;
          defaultSite: string;
          defaultTeam: string | null;
          defaultPriority: string;
          defaultImpact: string;
          defaultUrgency: string;
          defaultSlaHours: number | null;
        };
        rubriques: Array<{ name: string }>;
      };
      claims: Array<{ category: string }>;
    };
    assert.equal(putBody.settings.approvalThresholdEur, 2500);
    assert.equal(putBody.settings.allowManualPriorityOverride, false);
    assert.equal(putBody.settings.defaults.defaultCategory, 'Solar PV & Renewables');
    assert.equal(putBody.settings.defaults.defaultSite, 'Lyon-Gerland Industrial Site');
    assert.equal(putBody.settings.defaults.defaultTeam, 'HV/LV & Switchgear Cell');
    assert.equal(putBody.settings.defaults.defaultSlaHours, 10);
    assert.ok(putBody.settings.rubriques.some((r) => r.name === 'Solar PV & Renewables'));
    assert.ok(putBody.claims.some((c) => c.category === 'HVAC & Industrial Cooling'));
    assert.equal(
      putBody.claims.some((c) => c.category === 'HVAC & Climate Control'),
      false
    );

    // 4. Creating a claim using custom rubrique inherits custom SLA override (6h) & default team
    const customClaimRes = await fetch(`${baseUrl}/api/v1/claims`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'East sector solar canopy inverter insulation fault',
        category: 'Solar PV & Renewables',
        impact: 'high',
        urgency: 'urgent',
      }),
    });
    assert.equal(customClaimRes.status, 201);
    const customClaimBody = (await customClaimRes.json()) as {
      claim: { category: string; slaResolutionHours: number; assigneeTeam: string | null };
    };
    assert.equal(customClaimBody.claim.category, 'Solar PV & Renewables');
    assert.equal(customClaimBody.claim.slaResolutionHours, 6);
    assert.equal(customClaimBody.claim.assigneeTeam, 'HV/LV & Switchgear Cell');

    // 4b. Creating a minimal claim omitting category/site/impact/urgency inherits Superadmin default parameters
    const fallbackClaimRes = await fetch(`${baseUrl}/api/v1/claims`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        title: 'Generic incident inheriting default parameters',
      }),
    });
    assert.equal(fallbackClaimRes.status, 201);
    const fallbackClaimBody = (await fallbackClaimRes.json()) as {
      claim: {
        category: string;
        siteName: string;
        impact: string;
        urgency: string;
        priority: string;
        assigneeTeam: string | null;
      };
    };
    assert.equal(fallbackClaimBody.claim.category, 'Solar PV & Renewables');
    assert.equal(fallbackClaimBody.claim.siteName, 'Lyon-Gerland Industrial Site');
    assert.equal(fallbackClaimBody.claim.impact, 'critical');
    assert.equal(fallbackClaimBody.claim.urgency, 'immediate');
    assert.equal(fallbackClaimBody.claim.priority, 'P1');
    assert.equal(fallbackClaimBody.claim.assigneeTeam, 'HV/LV & Switchgear Cell');

    // 5. Invite & register an Admin (non-Owner) -> can read settings, MUST receive 403 on PUT & POST /reset
    const invRes = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        name: 'Marc Admin',
        email: 'admin@cafm-settings.test',
        role: 'Admin',
      }),
    });
    assert.equal(invRes.status, 201);
    const invBody = (await invRes.json()) as { invitationToken: string };

    const regAdmin = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Marc Admin',
        email: 'admin@cafm-settings.test',
        password: 'Password!123',
        organizationName: 'Ignored',
        invitationToken: invBody.invitationToken,
      }),
    });
    assert.equal(regAdmin.status, 201);
    const adminAuth = (await regAdmin.json()) as {
      accessToken: string;
      csrfToken: string;
      user: { role: string };
    };
    assert.equal(adminAuth.user.role, 'Admin');

    const adminGet = await fetch(`${baseUrl}/api/v1/claims/settings`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
    });
    assert.equal(adminGet.status, 200);
    const adminGetBody = (await adminGet.json()) as { isSuperadmin: boolean; role: string };
    assert.equal(adminGetBody.isSuperadmin, false);
    assert.equal(adminGetBody.role, 'Admin');

    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminAuth.accessToken}`,
      'x-csrf-token': adminAuth.csrfToken,
    };

    const adminPut = await fetch(`${baseUrl}/api/v1/claims/settings`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify(initialBody.settings),
    });
    assert.equal(adminPut.status, 403);

    const adminReset = await fetch(`${baseUrl}/api/v1/claims/settings/reset`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(adminReset.status, 403);

    // 6. Cold reload verifies Owner settings persisted on disk
    await flushStore();
    resetMemoryCacheForTests();
    const reloadSettings = await fetch(`${baseUrl}/api/v1/claims/settings`, {
      headers: { Authorization: `Bearer ${ownerAuth.accessToken}` },
    });
    assert.equal(reloadSettings.status, 200);
    const reloadBody = (await reloadSettings.json()) as {
      settings: {
        approvalThresholdEur: number;
        defaults: { defaultSite: string; defaultSlaHours: number | null };
        rubriques: Array<{ name: string }>;
      };
    };
    assert.equal(reloadBody.settings.approvalThresholdEur, 2500);
    assert.equal(reloadBody.settings.defaults.defaultSite, 'Lyon-Gerland Industrial Site');
    assert.equal(reloadBody.settings.defaults.defaultSlaHours, 10);
    assert.ok(reloadBody.settings.rubriques.some((r) => r.name === 'Solar PV & Renewables'));

    // 7. Owner resets CAFM settings to standard defaults
    const resetRes = await fetch(`${baseUrl}/api/v1/claims/settings/reset`, {
      method: 'POST',
      headers: ownerHeaders,
    });
    assert.equal(resetRes.status, 200);
    const resetBody = (await resetRes.json()) as {
      settings: {
        approvalThresholdEur: number;
        defaults: { defaultSite: string; defaultPriority: string; defaultSlaHours: number | null };
        rubriques: Array<{ name: string }>;
      };
    };
    assert.equal(resetBody.settings.approvalThresholdEur, 1500);
    assert.equal(resetBody.settings.defaults.defaultSite, 'Paris-La Défense Campus');
    assert.equal(resetBody.settings.defaults.defaultPriority, 'P3');
    assert.equal(resetBody.settings.defaults.defaultSlaHours, null);
    assert.equal(
      resetBody.settings.rubriques.some((r) => r.name === 'Solar PV & Renewables'),
      false
    );
  } finally {
    await flushStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    resetMemoryCacheForTests();
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
  }
});
