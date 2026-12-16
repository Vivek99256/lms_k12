import assert from 'node:assert/strict';
import { test } from 'node:test';

import { JOURNEY, TAB_OF, neighbours, stepForTab } from './ai-journey';
import { LEDGER, nextAction, problemCount, queueExplanation, type SystemInputs } from './system-status';

const healthy: SystemInputs = {
  fleet: { total: 10, counts: { active: 6, idle: 4 }, workerAlive: true },
  queue: { counts: {} },
  runs: { total: 3, failed: 0 },
  autonomous: { active: true, schedulerEnabled: true },
  orchestrator: { reachable: true, toolsAvailable: 6 },
};

test('no fleet answer is reported as a failure, never as healthy', () => {
  const a = nextAction({ ...healthy, fleet: null });
  assert.equal(a.tone, 'bad');
  assert.match(a.title, /did not answer/);
});

test('failing, stalled and unavailable agents are counted and come first', () => {
  const counts = { active: 3, failing: 1, stalled: 2, unavailable: 1 };
  assert.equal(problemCount(counts), 4);
  const a = nextAction({ ...healthy, fleet: { total: 7, counts, workerAlive: true }, runs: { total: 1, failed: 1 } });
  assert.equal(a.tone, 'bad');
  assert.match(a.title, /4 agents need attention/);
  assert.equal(a.href, '/ai/system?tab=agents');
});

test('singular wording for one agent', () => {
  assert.match(nextAction({ ...healthy, fleet: { total: 3, counts: { failing: 1 }, workerAlive: true } }).title, /1 agent needs attention/);
});

test('a failed run points at Queue & runs', () => {
  const a = nextAction({ ...healthy, runs: { total: 2, failed: 1 } });
  assert.equal(a.tone, 'warn');
  assert.equal(a.href, '/ai/system?tab=queue');
});

test('nothing running is information, not an error', () => {
  assert.equal(nextAction({ ...healthy, fleet: { total: 4, counts: { idle: 4 }, workerAlive: false } }).tone, 'info');
});

test('self-recovery off is offered but not alarmed', () => {
  const a = nextAction({ ...healthy, autonomous: { active: false, schedulerEnabled: false } });
  assert.equal(a.tone, 'info');
  assert.match(a.text, /not repaired/);
});

test('fully healthy says so', () => {
  assert.equal(nextAction(healthy).tone, 'good');
});

test('an unreachable orchestrator service is a warning once agents are fine', () => {
  assert.equal(nextAction({ ...healthy, orchestrator: { reachable: false, toolsAvailable: null } }).tone, 'warn');
});

test('the empty queue is explained, and a waiting queue with the timer off says how to start it', () => {
  assert.match(queueExplanation({}, false), /nobody has submitted/);
  assert.match(queueExplanation({ queued: 2 }, false), /Run now/);
  assert.match(queueExplanation({ queued: 2 }, true), /within about a minute/);
  assert.match(queueExplanation({ completed: 3 }, true), /Nothing is waiting/);
});

test('the guide order is fixed and every step links somewhere', () => {
  assert.deepEqual(JOURNEY.map((s) => s.key), ['system', 'orchestration', 'live', 'modules', 'queue', 'mcp-tools', 'autonomous-dev']);
  assert.ok(JOURNEY.every((s) => s.href.startsWith('/ai/system') && s.question && s.expect));
  assert.deepEqual(JOURNEY.map((s) => TAB_OF[s.key]), ['guide', 'agents', 'live', 'modules', 'queue', 'tools', 'dev']);
  assert.equal(stepForTab('queue'), 'queue');
  assert.equal(stepForTab(null), 'system');
  assert.equal(stepForTab('nonsense'), 'system');
  assert.equal(neighbours('system').previous, null);
  assert.equal(neighbours('autonomous-dev').next, null);
  assert.equal(neighbours('queue').next?.key, 'mcp-tools');
  assert.equal(neighbours('orchestration').next?.key, 'live');
});

test('the ledger never claims live verification for things that were only tested', () => {
  assert.ok(LEDGER.verifiedLive.length > 0 && LEDGER.pending.length > 0);
  assert.ok(!LEDGER.verifiedLive.some((t) => /GitHub write|idempotent replay/i.test(t) && !/denied/i.test(t)));
});
