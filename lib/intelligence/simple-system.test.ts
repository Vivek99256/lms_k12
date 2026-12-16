import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { FleetAgent } from './client';
import { buildCards } from './orchestrator-view';
import { sortSummaries, summariseModule } from './simple-system';

const stage = (step: number, name: string, status: string) => ({ step, name, status, duration_ms: null, finished_at: null });
const ag = (o: Partial<FleetAgent> & { agent_key: string; module: string }): FleetAgent => ({ name: o.agent_key, product: 'k12', source: 'module_pipeline', depends_on: [], health: 'idle', ...o }) as FleetAgent;
const exec = (stages: ReturnType<typeof stage>[], o: Record<string, unknown> = {}) => ({ reported: true, active_cycle: true, running: true, run_id: 'r', stages, total: stages.length, completed: 0, current_stage: null, next_agent: null, interrupted: false, idle_seconds: null, last_stage_at: null, can_resume: false, ...o }) as never;
const summary = (agents: FleetAgent[]) => summariseModule(buildCards(agents, { showAll: true, label: (k) => k })[0]);

test('counts come from the stages the automation reports and progress follows them', () => {
  const s = summary([ag({ agent_key: 'a', module: 'fees', health: 'active', execution: exec([stage(1, 'Reader', 'completed'), stage(2, 'Analyst', 'running'), stage(3, 'Drafter', 'waiting'), stage(4, 'Sender', 'waiting')]) })]);
  assert.equal(s.totalAgents, 4);
  assert.equal(s.completedAgents, 1);
  assert.equal(s.runningAgent, 'Analyst');
  assert.equal(s.pendingAgents, 2);
  assert.equal(s.progressPct, 25);
  assert.equal(s.status, 'running');
});

test('an automation that reports no stages has no progress figure, not an invented one', () => {
  const s = summary([ag({ agent_key: 'a', module: 'exam', health: 'active', automation: { active: true, last_cycle_at: '2026-12-01T10:00:00Z' } })]);
  assert.equal(s.progressPct, null);
  assert.equal(s.completedAgents, 0);
  assert.equal(s.totalAgents, 1);
  assert.equal(s.lastExecution, '2026-12-01T10:00:00Z');
});

test('a module that never ran is Not Started, and a failing agent makes the module Failed with its reason', () => {
  assert.equal(summary([ag({ agent_key: 'a', module: 'hostel' })]).status, 'not_started');
  const f = summary([ag({ agent_key: 'a', module: 'pal', health: 'failing', detail: 'Timed out after 188 s' })]);
  assert.equal(f.status, 'failed');
  assert.match(f.issue ?? '', /Timed out/);
});

test('a question or approval the automation is waiting on is Needs Input', () => {
  const s = summary([ag({ agent_key: 'a', module: 'fees', health: 'active', execution: exec([stage(1, 'Reader', 'waiting')], { pending_input: { field: 'academic_year', question: 'Which year?', why: 'none' } }) })]);
  assert.equal(s.status, 'needs_input');
  assert.equal(s.needsInput, true);
});

test('failed and input-needing modules are listed first', () => {
  const mk = (key: string, h: FleetAgent['health']) => summary([ag({ agent_key: key, module: key, health: h, automation: h === 'idle' ? undefined : { last_cycle_at: '2026-12-01T00:00:00Z' } })]);
  const list = sortSummaries([mk('b', 'active'), mk('a', 'failing'), mk('c', 'idle')]);
  assert.deepEqual(list.map((x) => x.status), ['failed', 'waiting', 'not_started']);
});

test('every sidebar module appears; those without agents are Not Started and new menu entries join by themselves', async () => {
  const { menuModulesOf, menuOnlySummaries, sameModule } = await import('./simple-system');
  const card = { key: 'fees', label: 'Fees', agents: [] } as never;
  const menu = menuModulesOf([
    { label: 'Institute ERP', submenus: [{ label: 'Fees' }, { label: 'Hostel' }, { label: 'Front Desk' }] },
    { label: 'LMS + PAL', submenus: [{ label: 'Exam & Assessment' }] },
  ]);
  const out = menuOnlySummaries(menu, [card]);
  assert.deepEqual(out.map((m) => m.label), ['Hostel', 'Front Desk', 'Exam & Assessment']);
  assert.ok(out.every((m) => m.status === 'not_started' && m.hasAgents === false && m.totalAgents === 0));
  assert.equal(out[0].group, 'Institute ERP');
  // A module added to the menu later shows up on the next read.
  assert.equal(menuOnlySummaries([...menu, { label: 'Canteen', group: 'Institute ERP' }], [card]).at(-1)?.label, 'Canteen');
  // Once it has an agent it is no longer listed twice.
  assert.equal(sameModule('Exam & Assessment', 'exam_assessment'), true);
  assert.equal(sameModule('Hostel', 'fees'), false);
});

test('the create wizard offers the sidebar modules, not raw route names', async () => {
  const { wizardModules } = await import('./simple-system');
  const backend = [
    { module: 'fees', label: 'Fees', has_agents: true, agents: [{ agent_key: 'a', name: 'A', generated: false }] },
    { module: 'ajax-sendmail', label: 'Ajax Sendmail', has_agents: false, agents: [] },
    { module: 'bar-chart', label: 'Bar Chart', has_agents: false, agents: [] },
  ];
  const out = wizardModules([{ label: 'Fees', group: 'Institute ERP' }, { label: 'Account/Settings', group: 'Enterprise Brain' }], backend);
  assert.deepEqual(out.map((m) => [m.module, m.has_agents]), [['fees', true], ['account-settings', false]]);
  assert.ok(!out.some((m) => /ajax|bar/i.test(m.label)));
});

test('a menu module whose agents exist in the fleet is offered with those agents, not as "no agents yet"', async () => {
  const { wizardModules } = await import('./simple-system');
  const card = { key: 'fees', label: 'Fees', agents: [{ agent: { agent_key: 'fees.a', name: 'Fees Collector' } }, { agent: { agent_key: 'fees.b', name: 'Arrears Checker' } }] } as never;
  const out = wizardModules([{ label: 'Fees', group: 'Institute ERP' }, { label: 'Hostel', group: 'Institute ERP' }], [], [card]);
  assert.deepEqual(out.map((m) => [m.label, m.has_agents, m.agents.length]), [['Fees', true, 2], ['Hostel', false, 0]]);
});

test('orchestrator facts and per-agent plan come only from the reported state', async () => {
  const { orchestratorFacts, agentOrchestration, REPAIR_BUDGET } = await import('./simple-system');
  const state = { active: true, interval_seconds: 300, started_at: null, started_by: null, stopped_at: null, next_run_at: '2026-12-11T10:05:00Z', last_cycle_at: '2026-12-11T10:00:00Z', cycles: 4,
    history: [{ at: '2026-12-11T10:00:00Z', observed: {}, actions: [{ agent_key: 'a1', name: 'A', health: 'failing', action: 'resume', status: 'started' }], escalations: [{ agent_key: 'a2', name: 'B', health: 'failing', reason: 'budget used' }] }] } as never;
  const preview = { generated_at: 'x', worker: { alive: true, pid: 1, automations_active: 1 }, counts: { ok: 0, would_run: 0, would_repair: 1, wait: 0, escalate: 1 },
    watching: [{ agent_key: 'a1', name: 'A', module: 'm', source: 's', health: 'failing', plan: 'would_repair', note: 'lease stale', last_cycle_at: null, next_run_at: '2026-12-11T10:05:00Z' }] } as never;
  const f = orchestratorFacts(state, preview);
  assert.deepEqual([f.active, f.intervalMinutes, f.cycles, f.workerAlive], [true, 5, 4, true]);
  assert.equal(orchestratorFacts(null, null).active, null);
  const o = agentOrchestration({ agent_key: 'a1', recovery: { history: [] } } as never, state, preview);
  assert.equal(o.plan, 'Will be repaired on the next check');
  assert.equal(o.attemptsLeft, REPAIR_BUDGET);
  assert.match(o.actions[0].text, /resume → started/);
  const e = agentOrchestration({ agent_key: 'a2', recovery: null } as never, state, preview);
  assert.equal(e.plan, null);
  assert.match(e.actions[0].text, /handed to a person: budget used/);
});

test('on-request agents whose last run finished well make the module Completed, not Waiting', () => {
  const done = summary([ag({ agent_key: 'a', module: 'fees', health: 'idle', last_run: { status: 'completed', finished_at: '2026-12-04T16:46:16Z' } }), ag({ agent_key: 'b', module: 'fees', health: 'idle', last_run: { status: 'completed', finished_at: '2026-12-04T16:40:00Z' } })]);
  assert.equal(done.status, 'completed');
  assert.deepEqual([done.completedAgents, done.pendingAgents, done.progressPct], [2, 0, 100]);
  const partly = summary([ag({ agent_key: 'a', module: 'fees', health: 'idle', last_run: { status: 'completed', finished_at: '2026-12-04T16:46:16Z' } }), ag({ agent_key: 'b', module: 'fees', health: 'idle' })]);
  assert.equal(partly.status, 'completed');
  assert.deepEqual([partly.completedAgents, partly.pendingAgents], [1, 1]);
});
