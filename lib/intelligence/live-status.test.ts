import assert from 'node:assert/strict';
import { test } from 'node:test';

import { REQUIREMENTS, isWorkingNow, STATE_LABEL, automationState, doingNow, planText, stageLine, type AutomationState, type LiveAgent } from './live-status';

test('every health word gets a sentence, and an unknown one is not invented', () => {
  for (const h of ['running', 'active', 'idle', 'stopped', 'stalled', 'failing', 'unavailable']) assert.ok(doingNow({ health: h }).length > 10, h);
  assert.equal(doingNow({ health: 'weird' }), 'State not reported.');
  assert.match(doingNow({ health: 'idle', control: 'governed_agent' }), /asked/);
  assert.match(doingNow({ health: 'idle', control: 'module_automation' }), /Nothing has run/);
});

test('a plan is described as a plan when Autonomous mode is off, and as an action when it is on', () => {
  assert.match(planText('would_repair', false), /^Autonomous mode is off, so this is what it would do/);
  assert.doesNotMatch(planText('would_repair', true), /Autonomous mode is off/);
  assert.match(planText('escalate', true), /person/);
  assert.match(planText(null, true), /on request/);
});

test('the seven requirements are all present, numbered once, and none claims more than is true', () => {
  assert.deepEqual(REQUIREMENTS.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7]);
  for (const r of REQUIREMENTS) {
    assert.ok(r.built.length > 20, String(r.n));
    if (r.state !== 'done') assert.ok(r.missing.length > 20, `requirement ${r.n} is not done, so it must say what is missing`);
  }
});

test('a cycle reports its real stage; a cut-off one says so and what would not be repeated; no report stays "not reported"', () => {
  const base = { reported: true, active_cycle: true, running: true, current_stage: 3, total: 5, completed: 2, next_agent: 'Fee Reminder Drafter', interrupted: false, idle_seconds: 20 };
  assert.equal(stageLine(base), 'Stage 3 of 5: Fee Reminder Drafter is working. 2 stage(s) finished.');
  assert.match(doingNow({ health: 'running', execution: base }), /Stage 3 of 5/);
  const cut = { ...base, running: false, interrupted: true, idle_seconds: 1500 };
  assert.match(stageLine(cut) ?? '', /Cut off before stage 3 of 5.*25 min.*not be repeated/);
  assert.match(doingNow({ health: 'stalled', execution: cut }), /Cut off/);
  assert.equal(stageLine(null), null);
  assert.equal(doingNow({ health: 'running' }), 'A cycle is in progress now.');
  assert.equal(stageLine({ ...base, active_cycle: false, running: false }), null);
});

const ex = (o: Record<string, unknown> = {}) => ({
  reported: true, active_cycle: false, running: false, current_stage: null, total: 5, completed: 0, next_agent: null,
  interrupted: false, idle_seconds: null, can_resume: false, ...o,
});

test('every automation state is one of the distinguishable states, decided only from what it reports', () => {
  const cases: Array<[AutomationState, LiveAgent]> = [
    ['running', { health: 'running', execution: ex({ active_cycle: true, running: true, current_stage: 2 }) }],
    ['scheduled', { health: 'active', execution: ex(), automation: { active: true } }],
    ['awaiting_input', { health: 'failing', execution: ex({ pending_input: { field: 'academic_year', question: 'q', why: 'w' } }) }],
    ['awaiting_approval', { health: 'running', execution: ex({ active_cycle: true, pending_approval: { stage: 4, agent: 'Delivery' } }) }],
    ['stalled_recoverable', { health: 'stalled', execution: ex({ active_cycle: true, interrupted: true, can_resume: true, idle_seconds: 900 }) }],
    ['recovering', { health: 'running', recovery: { in_progress: true }, execution: ex({ active_cycle: true, running: true }) }],
    ['failed', { health: 'stalled', execution: ex({ active_cycle: true, interrupted: true, can_resume: false }) }],
    ['worker_stopped', { health: 'stalled', recovery: { cause: 'worker_stopped', status: 'eligible' }, execution: ex() }],
    ['stalled', { health: 'stalled', execution: ex({ opaque: true, interrupted: true }) }],
    ['stopped', { health: 'stopped', execution: ex() }],
    ['no_telemetry', { health: 'active', execution: null }],
  ];
  for (const [want, a] of cases) assert.equal(automationState(a), want, want);
  assert.equal(new Set(cases.map(([w]) => w)).size, 11);
  for (const [w] of cases) assert.ok(STATE_LABEL[w].length > 3);
});

test('"enabled" or "active" alone is never shown as running, and a slow healthy stage is not called stalled', () => {
  assert.equal(automationState({ health: 'active', execution: ex(), automation: { active: true } }), 'scheduled');
  assert.equal(automationState({ health: 'active', execution: ex() }), 'on_demand', 'no schedule recorded is not "scheduled"');
  assert.equal(automationState({ health: 'active', execution: null }), 'no_telemetry');
  // a long-running stage with a live lease: idle but not interrupted -> still running
  assert.equal(automationState({ health: 'running', execution: ex({ active_cycle: true, running: true, idle_seconds: 600 }) }), 'running');
  // asking for input outranks failing: the run is paused for an answer, not broken
  assert.equal(automationState({ health: 'failing', execution: ex({ pending_input: { field: 'academic_year', question: 'q', why: 'w' } }) }), 'awaiting_input');
  // a recovery flag without a live lease is not "recovering"
  assert.equal(automationState({ health: 'stalled', recovery: { in_progress: true }, execution: ex({ interrupted: true, can_resume: true }) }), 'stalled_recoverable');
});

test('only agents with live work count as working: scheduled, idle, stopped, silent and failed ones do not', () => {
  const yes: LiveAgent[] = [
    { health: 'running', execution: null },
    { health: 'running', execution: ex({ active_cycle: true, running: true }) },
    { health: 'failing', execution: ex({ pending_input: { field: 'academic_year', question: 'q', why: 'w' } }) },
    { health: 'running', execution: ex({ active_cycle: true, pending_approval: { stage: 4, agent: 'D' } }) },
    { health: 'stalled', execution: ex({ active_cycle: true, interrupted: true, can_resume: true }) },
  ];
  const no: LiveAgent[] = [
    { health: 'active', execution: ex() },
    { health: 'idle', execution: null },
    { health: 'stopped', execution: ex() },
    { health: 'active', execution: null },
    { health: 'failing', execution: ex({ last_outcome: { status: 'failed', error: 'x' } }) },
  ];
  yes.forEach((a, i) => assert.equal(isWorkingNow(a), true, `yes ${i}`));
  no.forEach((a, i) => assert.equal(isWorkingNow(a), false, `no ${i}`));
});

test('a stalled pipeline whose cause is the stopped worker is a recoverable stop, never "Failed — needs a person"', () => {
  const a: LiveAgent = { health: 'stalled', recovery: { cause: 'worker_stopped', status: 'eligible' }, execution: ex({ interrupted: false }) };
  assert.equal(automationState(a), 'worker_stopped');
  assert.equal(STATE_LABEL.worker_stopped, 'Stopped — pipeline worker unavailable');
  assert.match(doingNow(a), /worker is not running/);
  assert.notEqual(automationState(a), 'failed');
});

test('a held lease with no recorded stage is never shown as running, and says why', () => {
  const stale: LiveAgent = { health: 'stalled', execution: ex({ running: false, stale_lease: true, idle_seconds: 600 }) };
  assert.equal(automationState(stale), 'stalled');
  assert.match(doingNow(stale), /10 min/);
  // a "running" health word from an old lease cannot make it count as working
  assert.equal(isWorkingNow({ health: 'running', execution: ex({ stale_lease: true, running: false }) }), false);
  // a fresh lease that is starting a cycle is running
  assert.equal(automationState({ health: 'running', execution: ex({ running: true, starting: true }) }), 'running');
  // running but no stage and not starting: contradiction is not displayed as running
  assert.equal(automationState({ health: 'active', execution: ex({ running: true }), automation: { active: true } }), 'scheduled');
});

test('a "running" health word with a finished cycle and no working agent is not described as in progress', () => {
  const a: LiveAgent = { health: 'running', execution: ex({ running: false, active_cycle: false }) };
  assert.doesNotMatch(doingNow(a), /in progress/);
  assert.match(doingNow(a), /no agent is working/);
});
