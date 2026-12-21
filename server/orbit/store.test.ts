import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  clearRunHistoryInStore,
  createAgentInStore,
  createWorkflowInStore,
  decideApprovalInStore,
  deleteAgentInStore,
  flushStore,
  loadStore,
  resetMemoryCacheForTests,
  setAgentStatusInStore,
  updateAgentInStore,
  updateWorkflowStatusInStore,
} from './store';

const STORE_FILE = path.resolve(process.cwd(), 'data/orchestrator-store.json');

test('server store loads 6 groups, 36+ agents, workflows, and approvals by default', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  try {
    const state = await loadStore();
    assert.equal(state.groups.length, 6);
    const count = state.groups.reduce((sum, g) => sum + g.agents.length, 0);
    assert.ok(count >= 36);
    assert.ok(state.workflows.length >= 8);
    assert.ok(state.approvals.length >= 3);
  } finally {
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});

test('server store creates, updates, resets, and deletes a custom agent cleanly', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  try {
    const created = await createAgentInStore({
      groupId: 'research',
      name: 'Test Production Agent',
      description: 'Verifies production store round-trip',
      icon: 'spark',
      highlighted: false,
      platform: 'API',
    });
    assert.ok(created.agent);
    const agentId = created.agent.id;

    const updated = await updateAgentInStore(agentId, {
      name: 'Updated Production Agent',
      highlighted: true,
    });
    assert.equal(updated.agent?.name, 'Updated Production Agent');
    assert.equal(updated.agent?.highlighted, true);

    const resetState = await setAgentStatusInStore(agentId, 'idle');
    const foundAfterReset = resetState.groups
      .find((g) => g.id === 'research')
      ?.agents.find((a) => a.id === agentId);
    assert.equal(foundAfterReset?.status, 'idle');

    const deleted = await deleteAgentInStore(agentId);
    assert.equal(deleted.deleted, true);

    await clearRunHistoryInStore();
  } finally {
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});

test('server store creates workflows, toggles status, and records approval decisions', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);

  try {
    const created = await createWorkflowInStore({
      name: 'Store Test Workflow',
      integrations: 'Stripe · Slack',
      folder: 'Finance',
      subfolder: 'Vendors',
      status: 'active',
      linkedAgentId: 'r2',
    });
    assert.ok(created.workflow);
    const wfId = created.workflow.id;

    const paused = await updateWorkflowStatusInStore(wfId, 'paused');
    assert.equal(paused.workflow?.status, 'paused');
    assert.equal(paused.workflow?.isLive, false);

    const decided = await decideApprovalInStore('AP-204', 'approved');
    assert.equal(decided.approval?.status, 'approved');
    assert.ok(decided.approval?.decidedAt);
  } finally {
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});

