import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_ORGANIZATIONS } from '../data/organizations';
import {
  createOrganization,
  deriveOrgInitials,
  filterOrganizations,
  formatOrgMetaSubtitle,
  formatQuotaCompact,
} from './organizations';

test('INITIAL_ORGANIZATIONS contains 4 workspaces starting with Enterprise M', () => {
  assert.equal(INITIAL_ORGANIZATIONS.length, 4);
  assert.equal(INITIAL_ORGANIZATIONS[0].name, 'Enterprise M');
  assert.equal(INITIAL_ORGANIZATIONS[0].plan, 'Enterprise');
  assert.equal(INITIAL_ORGANIZATIONS[0].membersCount, 42);
});

test('filterOrganizations filters by name, plan, or initials case-insensitively', () => {
  assert.equal(filterOrganizations(INITIAL_ORGANIZATIONS, '').length, 4);
  const nova = filterOrganizations(INITIAL_ORGANIZATIONS, 'nova');
  assert.equal(nova.length, 1);
  assert.equal(nova[0].id, 'org-studio-nova');

  const staging = filterOrganizations(INITIAL_ORGANIZATIONS, 'staging');
  assert.equal(staging.length, 1);
  assert.equal(staging[0].name, 'Acme Corp Dev');
});

test('deriveOrgInitials produces expected 1-2 character codes', () => {
  assert.equal(deriveOrgInitials('Enterprise M'), 'EM');
  assert.equal(deriveOrgInitials('Studio Nova'), 'SN');
  assert.equal(deriveOrgInitials('Sensorium'), 'SE');
  assert.equal(deriveOrgInitials('   '), 'OR');
});

test('createOrganization rejects empty names and creates valid workspace', () => {
  const invalid = createOrganization(INITIAL_ORGANIZATIONS, { name: '   ' });
  assert.equal(invalid.created, null);
  assert.equal(invalid.organizations.length, 4);

  const valid = createOrganization(INITIAL_ORGANIZATIONS, {
    name: 'Sensorium Labs',
    plan: 'Enterprise',
  });
  assert.ok(valid.created);
  assert.equal(valid.organizations.length, 5);
  assert.equal(valid.created.initials, 'SL');
  assert.equal(valid.created.plan, 'Enterprise');
  assert.equal(valid.created.quotaLimit, 100000);
});

test('formatQuotaCompact and formatOrgMetaSubtitle format labels cleanly', () => {
  assert.equal(formatQuotaCompact(2000), '2k');
  assert.equal(formatQuotaCompact(10000), '10k');
  assert.equal(formatQuotaCompact(750), '750');
  assert.equal(
    formatOrgMetaSubtitle(INITIAL_ORGANIZATIONS[0]),
    'Enterprise Plan • 42 members'
  );
  assert.equal(formatOrgMetaSubtitle(INITIAL_ORGANIZATIONS[3]), 'Free Plan');
});
