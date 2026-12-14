import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultCafmDefaults,
  buildDefaultCafmSettings,
  buildSeedClaims,
  computeClaimsKpis,
  computePriorityFromMatrix,
  computeSlaDeadlines,
  formatSlaRemaining,
  isClaimSlaBreached,
  normalizeCafmSettings,
} from './cafmClaims';

test('computePriorityFromMatrix derives IBM CAFM P1-P4 priority accurately', () => {
  assert.equal(computePriorityFromMatrix('critical', 'immediate'), 'P1');
  assert.equal(computePriorityFromMatrix('critical', 'urgent'), 'P1');
  assert.equal(computePriorityFromMatrix('high', 'immediate'), 'P1');
  assert.equal(computePriorityFromMatrix('high', 'urgent'), 'P2');
  assert.equal(computePriorityFromMatrix('medium', 'normal'), 'P3');
  assert.equal(computePriorityFromMatrix('low', 'planned'), 'P4');
});

test('computeSlaDeadlines and isClaimSlaBreached evaluate SLA timers properly', () => {
  const createdMs = Date.UTC(2026, 11, 1, 10, 0, 0);
  const p1Sla = computeSlaDeadlines('P1', createdMs);
  assert.equal(p1Sla.slaResponseMinutes, 15);
  assert.equal(p1Sla.slaResolutionHours, 2);

  const customSla = computeSlaDeadlines('P3', createdMs, undefined, 6);
  assert.equal(customSla.slaResolutionHours, 6);

  const claims = buildSeedClaims('org-test', createdMs);
  assert.equal(claims.length, 6);

  const openP1 = claims.find((c) => c.priority === 'P1');
  assert.ok(openP1);
  assert.equal(isClaimSlaBreached(openP1, Date.parse(openP1.slaResolutionDueAt) + 60_000), true);
  assert.equal(isClaimSlaBreached(openP1, Date.parse(openP1.slaResolutionDueAt) - 60_000), false);

  const overdueLabel = formatSlaRemaining(
    openP1,
    Date.parse(openP1.slaResolutionDueAt) + 120_000
  );
  assert.equal(overdueLabel.state, 'breached');
});

test('computeClaimsKpis summarizes open, P1, WO, and financial totals', () => {
  const nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  const claims = buildSeedClaims('org-test', nowMs);
  const kpis = computeClaimsKpis(claims, nowMs);

  assert.equal(kpis.totalCount, 6);
  assert.equal(kpis.openCount, 4);
  assert.ok(kpis.p1OpenCount >= 1);
  assert.equal(kpis.workOrdersCount, 5);
  assert.ok(kpis.totalEstimatedCostEur > 0);
});

test('normalizeCafmSettings preserves custom defaults and normalizes legacy configs', () => {
  const legacyNormalized = normalizeCafmSettings({
    approvalThresholdEur: 2000,
  });
  assert.equal(legacyNormalized.approvalThresholdEur, 2000);
  assert.equal(legacyNormalized.defaults.defaultSite, 'Paris-La Défense Campus');
  assert.equal(legacyNormalized.defaults.defaultPriority, 'P3');

  const base = buildDefaultCafmSettings();
  const customDefaults = buildDefaultCafmDefaults();
  customDefaults.defaultCategory = 'Custom Energy Grid';
  customDefaults.defaultSite = 'Bordeaux Hub';
  customDefaults.defaultTeam = 'HV/LV & Switchgear Cell';
  customDefaults.defaultSlaHours = 12;

  const customNormalized = normalizeCafmSettings({
    ...base,
    defaults: customDefaults,
  });
  assert.equal(customNormalized.defaults.defaultCategory, 'Custom Energy Grid');
  assert.equal(customNormalized.defaults.defaultSite, 'Bordeaux Hub');
  assert.equal(customNormalized.defaults.defaultTeam, 'HV/LV & Switchgear Cell');
  assert.equal(customNormalized.defaults.defaultSlaHours, 12);
});
