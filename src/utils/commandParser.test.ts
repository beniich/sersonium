import test from 'node:test';
import assert from 'node:assert/strict';
import { initialGroups } from '../data/initialGroups';
import { initialWorkflows } from '../data/fieldnoteSeed';
import {
  buildStatusSummary,
  parseOrbitOrder,
  resolveLiveOrderTarget,
} from './commandParser';

test('parseOrbitOrder handles built-in utility orders (help, status, reset all, preview, navigate)', () => {
  assert.equal(parseOrbitOrder('   ', initialGroups, initialWorkflows).type, 'empty');
  assert.equal(parseOrbitOrder('help', initialGroups, initialWorkflows).type, 'help');
  assert.equal(parseOrbitOrder('aide', initialGroups, initialWorkflows).type, 'help');
  assert.equal(parseOrbitOrder('status', initialGroups, initialWorkflows).type, 'status');
  assert.equal(parseOrbitOrder('reset all', initialGroups, initialWorkflows).type, 'reset_all');
  assert.equal(parseOrbitOrder('preview', initialGroups, initialWorkflows).type, 'open_preview');

  const nav = parseOrbitOrder('open workflows', initialGroups, initialWorkflows);
  assert.equal(nav.type, 'navigate');
  if (nav.type === 'navigate') {
    assert.equal(nav.view, 'workflows');
  }
});

test('parseOrbitOrder links directly to all 36 agents by name, ID, and @mention', () => {
  const allAgents = initialGroups.flatMap((g) => g.agents);
  assert.equal(allAgents.length, 36);

  for (const agent of allAgents) {
    const byRun = parseOrbitOrder(`run ${agent.name}: test brief`, initialGroups, initialWorkflows);
    assert.equal(byRun.type, 'run_agent', `Failed run <name> for ${agent.name}`);
    if (byRun.type === 'run_agent') {
      assert.equal(byRun.agent.id, agent.id);
      assert.equal(byRun.prompt, 'test brief');
    }

    const byMention = parseOrbitOrder(`@${agent.name}: mention brief`, initialGroups, initialWorkflows);
    assert.equal(byMention.type, 'run_agent', `Failed @mention for ${agent.name}`);
    if (byMention.type === 'run_agent') {
      assert.equal(byMention.agent.id, agent.id);
      assert.equal(byMention.prompt, 'mention brief');
    }

    const byId = parseOrbitOrder(`run ${agent.id}`, initialGroups, initialWorkflows);
    assert.equal(byId.type, 'run_agent', `Failed run <id> for ${agent.id}`);
    if (byId.type === 'run_agent') {
      assert.equal(byId.agent.id, agent.id);
    }
  }
});

test('parseOrbitOrder routes topic keywords across newly covered agents (Call Tracker, Loop Feeder, Shorts Poster, Escalation)', () => {
  const callTracker = parseOrbitOrder('archive zoom transcript', initialGroups, initialWorkflows);
  assert.equal(callTracker.type, 'run_agent');
  if (callTracker.type === 'run_agent') assert.equal(callTracker.agent.id, 'l3');

  const loopFeeder = parseOrbitOrder('trigger feedback loop winning angle', initialGroups, initialWorkflows);
  assert.equal(loopFeeder.type, 'run_agent');
  if (loopFeeder.type === 'run_agent') assert.equal(loopFeeder.agent.id, 'l6');

  const shortsPoster = parseOrbitOrder('upload youtube shorts clip', initialGroups, initialWorkflows);
  assert.equal(shortsPoster.type, 'run_agent');
  if (shortsPoster.type === 'run_agent') assert.equal(shortsPoster.agent.id, 'p4');

  const escalation = parseOrbitOrder('escalate urgent support ticket', initialGroups, initialWorkflows);
  assert.equal(escalation.type, 'run_agent');
  if (escalation.type === 'run_agent') assert.equal(escalation.agent.id, 'cm6');
});

test('parseOrbitOrder handles workflow, 6-agent pillar group, multi-agent, and run_all (36 agents) orders', () => {
  const wfOrder = parseOrbitOrder('run workflow Viral Content', initialGroups, initialWorkflows);
  assert.equal(wfOrder.type, 'run_workflow');
  if (wfOrder.type === 'run_workflow') {
    assert.equal(wfOrder.workflow.id, initialWorkflows[0].id);
  }

  const grpOrder = parseOrbitOrder(
    'lance pôle Content: audit Q4 thumbnails',
    initialGroups,
    initialWorkflows
  );
  assert.equal(grpOrder.type, 'run_group');
  if (grpOrder.type === 'run_group') {
    assert.equal(grpOrder.group.id, 'content');
    assert.equal(grpOrder.priorityAgent.id, 'c1');
    assert.equal(grpOrder.agents.length, 6);
    assert.equal(grpOrder.prompt, 'audit Q4 thumbnails');
  }

  const multiOrder = parseOrbitOrder(
    'run Trend Scout + Post Writer: build Q4 SaaS hook',
    initialGroups,
    initialWorkflows
  );
  assert.equal(multiOrder.type, 'run_multi');
  if (multiOrder.type === 'run_multi') {
    assert.deepEqual(
      multiOrder.targets.map((t) => t.agent.id),
      ['r1', 'r5']
    );
    assert.equal(multiOrder.prompt, 'build Q4 SaaS hook');
  }

  const allOrder = parseOrbitOrder('run all: Q4 launch sync', initialGroups, initialWorkflows);
  assert.equal(allOrder.type, 'run_all');
  if (allOrder.type === 'run_all') {
    assert.equal(allOrder.agents.length, 36);
    assert.equal(allOrder.prompt, 'Q4 launch sync');
  }
});

test('resolveLiveOrderTarget resolves live visual targets for pinned agent, group, multi, and all 36', () => {
  const pinnedTarget = resolveLiveOrderTarget(
    'scan SaaS retention',
    initialGroups,
    initialWorkflows,
    's2'
  );
  assert.equal(pinnedTarget.kind, 'agent');
  assert.deepEqual(pinnedTarget.agentIds, ['s2']);
  assert.equal(pinnedTarget.label, 'Call Booker');

  const groupTarget = resolveLiveOrderTarget(
    'run group Content',
    initialGroups,
    initialWorkflows
  );
  assert.equal(groupTarget.kind, 'group');
  assert.equal(groupTarget.agentIds.length, 6);

  const allTarget = resolveLiveOrderTarget('run all', initialGroups, initialWorkflows);
  assert.equal(allTarget.kind, 'all');
  assert.equal(allTarget.agentIds.length, 36);
});

test('buildStatusSummary summarizes agent states accurately', () => {
  const summary = buildStatusSummary(initialGroups);
  assert.ok(summary.includes('36 total'));
});
