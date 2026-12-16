import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AgentExecution, FleetAgent } from './client';
import { buildCards, canRecover, recoveryChecklist, recoverySummary, recoveryTimeline, chainFromExecution, chainFromLastCycle, chainFromNames, chainSummary, moduleStatus } from './orchestrator-view';

const exec = (o: Partial<AgentExecution> = {}): AgentExecution => ({
  reported: true, active_cycle: false, running: false, run_id: null, stages: [], total: 0, completed: 0, current_stage: null, next_agent: null,
  interrupted: false, idle_seconds: null, last_stage_at: null, can_resume: false, ...o,
});
const st = (step: number, name: string, status: AgentExecution['stages'][number]['status'], extra: Record<string, unknown> = {}) =>
  ({ step, name, status, duration_ms: null, finished_at: null, ...extra }) as AgentExecution['stages'][number];
const agent = (o: Partial<FleetAgent> & { agent_key: string; module: string }): FleetAgent =>
  ({ name: o.agent_key, product: 'k12', source: 'module_pipeline', depends_on: [], health: 'idle', ...o }) as FleetAgent;
const label = (k: string) => k.toUpperCase();

test('the chain is the automation\'s own stages in its own order, with real done / current / waiting states', () => {
  const x = exec({
    active_cycle: true, running: true, current_stage: 2, total: 3, completed: 1,
    stages: [st(1, 'Reader', 'completed', { duration_ms: 12 }), st(2, 'Drafter', 'running'), st(3, 'Publisher', 'waiting')],
  });
  const c = chainFromExecution(x)!;
  assert.deepEqual(c.map((i) => i.name), ['Reader', 'Drafter', 'Publisher']);
  assert.deepEqual(c.map((i) => i.state), ['done', 'current', 'waiting']);
  assert.equal(c[0].durationMs, 12);
  const s = chainSummary(c)!;
  assert.equal(s.current?.name, 'Drafter');
  assert.equal(s.next?.name, 'Publisher');
  assert.equal(s.lastDone?.name, 'Reader');
  assert.equal(s.done, 1);
});

test('between two stages the next waiting agent is "next", not "running"', () => {
  const c = chainFromExecution(exec({ active_cycle: true, stages: [st(1, 'A', 'completed'), st(2, 'B', 'waiting'), st(3, 'C', 'waiting')] }))!;
  assert.deepEqual(c.map((i) => i.state), ['done', 'next', 'waiting']);
});

test('a cut-off or failed stage is shown failed with a reason, and nothing after it is claimed running', () => {
  const c = chainFromExecution(exec({ active_cycle: true, interrupted: true, stages: [st(1, 'A', 'completed'), st(2, 'B', 'interrupted'), st(3, 'C', 'waiting')] }))!;
  assert.deepEqual(c.map((i) => i.state), ['done', 'failed', 'waiting']);
  assert.match(c[1].note ?? '', /cut off/);
});

test('a stage waiting for approval or for an answer is paused, not running', () => {
  const approval = chainFromExecution(exec({ active_cycle: true, pending_approval: { stage: 2, agent: 'B' }, stages: [st(1, 'A', 'completed'), st(2, 'B', 'running')] }))!;
  assert.equal(approval[1].state, 'paused');
  assert.match(approval[1].note ?? '', /approv/i);
  const input = chainFromExecution(exec({ active_cycle: false, pending_input: { field: 'academic_year', question: 'Which year?', why: 'w' }, stages: [st(1, 'A', 'waiting'), st(2, 'B', 'waiting')] }))!;
  assert.equal(input[0].state, 'paused');
  assert.equal(input[0].note, 'Which year?');
});

test('no reported stages means no chain: nothing is made up', () => {
  assert.equal(chainFromExecution(null), null);
  assert.equal(chainFromExecution(exec()), null);
  assert.equal(chainFromExecution({ ...exec({ stages: [st(1, 'A', 'waiting')] }), reported: false }), null);
  const named = chainFromNames(['A', 'B'])!;
  assert.deepEqual(named.map((i) => i.state), ['unknown', 'unknown']);
  assert.equal(chainFromNames([]), null);
});

test('an idle whole-cycle automation shows what its last cycle returned, and no more', () => {
  const c = chainFromLastCycle(exec({ opaque: true, last_cycle: { status: 'completed', finished_at: 't', completed: 2, total: 3, error: null, stages: [{ name: 'A', status: 'completed' }, { name: 'B', status: 'completed' }, { name: 'C', status: 'failed' }] } }))!;
  assert.deepEqual(c.map((i) => i.state), ['done', 'done', 'failed']);
  assert.equal(chainFromLastCycle(exec()), null);
});

test('module status is the most urgent honest state of its agents', () => {
  assert.equal(moduleStatus(['running', 'failed']), 'failed');
  assert.equal(moduleStatus(['running', 'recovering']), 'recovering');
  assert.equal(moduleStatus(['running', 'awaiting_input']), 'paused');
  assert.equal(moduleStatus(['scheduled', 'worker_stopped']), 'stopped');
  assert.equal(moduleStatus(['running', 'scheduled']), 'running');
  assert.equal(moduleStatus(['scheduled', 'no_telemetry']), 'waiting');
});

test('by default only modules with live work or a genuine issue are listed; idle, scheduled, switched-off and on-request agents are not', () => {
  const fleet: FleetAgent[] = [
    agent({ agent_key: 'a1', module: 'teach_learn', health: 'running', execution: exec({ active_cycle: true, running: true, stages: [st(1, 'R', 'running'), st(2, 'D', 'waiting')] }) }),
    agent({ agent_key: 'a2', module: 'teach_learn', health: 'idle', source: 'ai_agents', execution: null }),
    agent({ agent_key: 'b1', module: 'fees', health: 'active', execution: exec() }),
    agent({ agent_key: 'b2', module: 'fees', health: 'stopped', execution: exec() }),
    agent({ agent_key: 'c1', module: 'exam', health: 'stalled', recovery: { cause: 'worker_stopped', status: 'eligible' } as FleetAgent['recovery'], execution: exec() }),
    agent({ agent_key: 'd1', module: 'pal', health: 'unavailable', source: 'ai_agents', execution: null }),
  ];
  const cards = buildCards(fleet, { label });
  assert.deepEqual(cards.map((c) => c.key).sort(), ['exam', 'teach_learn']);
  const t = cards.find((c) => c.key === 'teach_learn')!;
  assert.equal(t.agents.length, 1);
  assert.equal(t.hidden, 1, 'the on-request agent is counted, not listed');
  assert.equal(t.status, 'running');
  assert.match(t.headline, /R is working/);
  const e = cards.find((c) => c.key === 'exam')!;
  assert.equal(e.status, 'stopped');
  assert.equal(e.agents[0].stateLabel, 'Stopped — pipeline worker unavailable');

  const all = buildCards(fleet, { label, showAll: true });
  assert.equal(all.length, 4);
  assert.equal(all.find((c) => c.key === 'fees')!.status, 'waiting');
});

test('with nothing working or failing the list is empty (the page then says so)', () => {
  const idle = [agent({ agent_key: 'x', module: 'fees', health: 'active', execution: exec() }), agent({ agent_key: 'y', module: 'fees', health: 'idle', execution: null })];
  assert.deepEqual(buildCards(idle, { label }), []);
});

test('cards are ordered most urgent first, and tenant data is not mixed: a card only holds its own module\'s agents', () => {
  const fleet: FleetAgent[] = [
    agent({ agent_key: 'r', module: 'zz', health: 'running', execution: exec({ active_cycle: true, running: true, stages: [st(1, 'A', 'running')] }) }),
    agent({ agent_key: 'f', module: 'aa', health: 'failing', execution: exec({ last_outcome: { status: 'failed', at: null, error: 'x', diagnosis: null } }) }),
  ];
  const cards = buildCards(fleet, { label });
  assert.deepEqual(cards.map((c) => c.key), ['aa', 'zz']);
  assert.equal(cards[0].agents.every((a) => a.agent.module === 'aa'), true);
});

test('the cause shown is the backend\'s own reason, never invented', () => {
  const a = agent({ agent_key: 'k', module: 'm', health: 'failing', detail: 'raw detail', recovery: { reason: 'Because X', status: 'required' } as FleetAgent['recovery'], execution: exec() });
  const c = buildCards([a], { label })[0].agents[0];
  assert.equal(c.cause, 'Because X');
  const none = buildCards([agent({ agent_key: 'k2', module: 'm', health: 'failing', execution: exec() })], { label })[0].agents[0];
  assert.equal(none.cause, null);
});

test('the module\'s own agent names give an idle automation a chain whose progress is explicitly not reported', () => {
  const a = agent({ agent_key: 'p', module: 'm', health: 'stalled', execution: exec({ opaque: true, stale_lease: true }) });
  const c = buildCards([a], { label, names: { p: ['One', 'Two', 'Three'] } })[0].agents[0];
  assert.equal(c.chainKind, 'names');
  assert.deepEqual(c.chain!.map((i) => i.name), ['One', 'Two', 'Three']);
  assert.ok(c.chain!.every((i) => i.state === 'unknown'));
});

test('the module headline is spoken by its most urgent agent, and a failed agent shows its last run error', () => {
  const fleet: FleetAgent[] = [
    agent({ agent_key: 'quiet', module: 'pal', health: 'running', source: 'ai_agents', execution: null }),
    agent({ agent_key: 'bad', name: 'Coherence Risk Agent', module: 'pal', health: 'failing', source: 'ai_agents', execution: null, last_run: { error_message: 'model quota' } }),
  ];
  const card = buildCards(fleet, { label })[0];
  assert.match(card.headline, /^Coherence Risk Agent:/);
  assert.equal(card.agents.find((a) => a.agent.agent_key === 'bad')!.cause, 'model quota');
});

test('Recover is offered only where a safe step exists: a cut-off resumable cycle or a stopped worker', () => {
  const mk = (state: string) => ({ state, agent: agent({ agent_key: 'x', module: 'm' }) }) as Parameters<typeof canRecover>[0];
  assert.equal(canRecover(mk('worker_stopped')), true);
  assert.equal(canRecover(mk('stalled_recoverable')), true);
  for (const s of ['failed', 'stalled', 'running', 'scheduled', 'awaiting_input', 'awaiting_approval', 'no_telemetry', 'stopped']) assert.equal(canRecover(mk(s)), false, s);
});

test('a finished cycle\'s chain is labelled as the last cycle, never "this cycle"', () => {
  const done = agent({ agent_key: 'e', module: 'm', health: 'running', execution: exec({ active_cycle: false, stages: [st(1, 'A', 'completed'), st(2, 'B', 'completed')] }) });
  assert.equal(buildCards([done], { label, showAll: true })[0].agents[0].chainKind, 'last_cycle');
  const live = agent({ agent_key: 'l', module: 'm', health: 'running', execution: exec({ active_cycle: true, running: true, stages: [st(1, 'A', 'running')] }) });
  assert.equal(buildCards([live], { label })[0].agents[0].chainKind, 'live');
});

test('no second Recover press is offered while a recovery is verifying or running, and the backend-proposed action decides otherwise', () => {
  const withRec = (state: string, recovery: Partial<NonNullable<FleetAgent['recovery']>>) =>
    ({ state, agent: agent({ agent_key: 'x', module: 'm', recovery: { status: 'eligible', in_progress: false, cause: null, cause_label: null, reason: null, safe: true, last_completed_stage: null, action: null, history: [], ...recovery } }) }) as Parameters<typeof canRecover>[0];
  assert.equal(canRecover(withRec('worker_stopped', { status: 'verifying' })), false);
  assert.equal(canRecover(withRec('stalled_recoverable', { status: 'in_progress' })), false);
  assert.equal(canRecover(withRec('stalled', { proposed: { kind: 'clear_lease', label: 'l', impact: 'i', environment: null } })), true);
  assert.equal(canRecover(withRec('failed', { proposed: { kind: 'provide_input', label: 'p', impact: 'i', environment: null } })), false, 'input is answered in its own box, not by Recover');
});

test('recovery timeline: each of the nine steps is done only on evidence, never assumed', () => {
  const base = { status: 'eligible', in_progress: false, cause: 'worker_stopped', cause_label: 'Pipeline worker not running', reason: 'r', safe: true, last_completed_stage: 'Reader', action: null, history: [] } as NonNullable<FleetAgent['recovery']>;
  const a = (r: Partial<typeof base>, x: Partial<AgentExecution> = {}) => agent({ agent_key: 'k', module: 'm', execution: exec(x), recovery: { ...base, ...r } });
  const state = (t: ReturnType<typeof recoveryTimeline>, k: string) => t!.find((s) => s.key === k)!.state;

  assert.equal(recoveryTimeline(agent({ agent_key: 'k', module: 'm' })), null, 'no recovery story, no timeline');

  const detected = recoveryTimeline(a({}))!;
  assert.equal(detected.length, 9);
  assert.deepEqual(['was_running', 'stopped', 'detected', 'reason'].map((k) => state(detected, k)), ['done', 'done', 'done', 'done']);
  assert.deepEqual(['resolving', 'resolved', 'resumed', 'running_again', 'finished'].map((k) => state(detected, k)), ['pending', 'pending', 'pending', 'pending', 'pending']);

  const verifying = recoveryTimeline(a({ status: 'verifying', verification: { state: 'verifying', reason: 'w', checks: [] }, history: [{ at: 't', by: 'admin', action: 'manual_start_worker', status: 'verifying', from_stage: null, stages_run: [], error: null }] }))!;
  assert.equal(state(verifying, 'resolving'), 'done');
  assert.equal(state(verifying, 'resolved'), 'current', 'accepted is not resolved');
  assert.equal(state(verifying, 'running_again'), 'pending');

  const done = recoveryTimeline(a({ status: 'succeeded', verification: { state: 'verified', reason: 'ok', checks: [] }, history: [{ at: 't', action: 'resume_cycle', status: 'done', from_stage: 3, stages_run: [3, 4], finished: true, error: null }] }, { running: true, active_cycle: true }))!;
  assert.deepEqual(['resolving', 'resolved', 'resumed', 'running_again', 'finished'].map((k) => state(done, k)), ['done', 'done', 'done', 'done', 'done']);

  const noReason = recoveryTimeline(a({ cause: 'unknown', cause_label: 'Not reported' }))!;
  assert.equal(state(noReason, 'reason'), 'current', 'no usable reason is not claimed as identified');
  const never = recoveryTimeline(a({ last_completed_stage: null }, { completed: 0 }))!;
  assert.equal(state(never, 'was_running'), 'unknown', 'no record that it ever ran');
});

test('the four-line checklist and the one-sentence summary come from the full timeline and never claim more than it shows', () => {
  const base = { status: 'eligible', in_progress: false, cause: 'worker_stopped', cause_label: 'Pipeline worker not running', reason: 'r', safe: true, last_completed_stage: 'Reader', action: null, history: [] } as NonNullable<FleetAgent['recovery']>;
  const a = (r: Partial<typeof base>, x: Partial<AgentExecution> = {}) => agent({ agent_key: 'k', module: 'm', execution: exec(x), recovery: { ...base, ...r } });
  const labels = (f: FleetAgent) => recoveryChecklist(f)!.map((i) => `${i.state}:${i.label}`);

  assert.equal(recoveryChecklist(agent({ agent_key: 'k', module: 'm' })), null);
  assert.equal(recoverySummary(agent({ agent_key: 'k', module: 'm' })), null);

  assert.deepEqual(labels(a({})), ['done:Problem detected', 'done:Root cause identified', 'pending:Recovery not started', 'pending:Workflow resumed']);
  assert.equal(recoverySummary(a({})), 'Agent stopped → Orchestrator found the cause → recovery not started → waiting to resume');

  const verifying = a({ status: 'verifying', verification: { state: 'verifying', reason: 'w', checks: [] }, history: [{ at: 't', by: 'admin', action: 'manual_start_worker', status: 'verifying', from_stage: null, stages_run: [], error: null }] });
  assert.deepEqual(labels(verifying), ['done:Problem detected', 'done:Root cause identified', 'current:Recovery verification in progress', 'pending:Workflow resumed']);
  assert.equal(recoverySummary(verifying), 'Agent stopped → Orchestrator found the cause → recovery in progress → waiting to resume');

  const done = a({ status: 'succeeded', verification: { state: 'verified', reason: 'ok', checks: [] }, history: [{ at: 't', action: 'resume_cycle', status: 'done', from_stage: 3, stages_run: [3, 4], error: null }] }, { running: true, active_cycle: true });
  assert.deepEqual(labels(done).slice(2), ['done:Recovery verified', 'done:Workflow resumed']);
  assert.equal(recoverySummary(done), 'Agent stopped → Orchestrator found the cause → recovery verified → agent running again');

  assert.equal(labels(a({ status: 'awaiting_admin', cause: 'missing_input', cause_label: 'Missing input' }))[2], 'current:Waiting for Admin');
  assert.equal(labels(a({ status: 'failed', verification: { state: 'failed', reason: 'no heartbeat', checks: [] } }))[2], 'current:Recovery failed');
});

test('a running agent never gets a Recover button, even if a proposal is attached', () => {
  const withProposal = (state: string) => ({ state, agent: agent({ agent_key: 'x', module: 'm', recovery: { status: 'none', in_progress: false, cause: null, cause_label: null, reason: null, safe: false, last_completed_stage: null, action: null, history: [], proposed: { kind: 'start_worker', label: 'Start the pipeline worker', impact: 'i', environment: null } } }) }) as Parameters<typeof canRecover>[0];
  for (const s of ['running', 'scheduled', 'on_demand']) assert.equal(canRecover(withProposal(s)), false, s);
  assert.equal(canRecover(withProposal('worker_stopped')), true);
});
