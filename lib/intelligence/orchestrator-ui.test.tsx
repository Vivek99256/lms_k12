import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { CardsSection } from '../../app/ai/system/_components/LiveExecution';
import { JourneyBar } from '../../app/ai/_components/JourneyBar';
import { WorkflowChain } from '../../app/ai/system/_components/WorkflowChain';
import { JOURNEY, MORE_STEPS } from './ai-journey';
import type { AgentExecution, AgentRecovery, FleetAgent } from './client';
import { buildCards, chainFromExecution } from './orchestrator-view';

const noop = () => undefined;
const exec = (o: Partial<AgentExecution> = {}): AgentExecution => ({
  reported: true, active_cycle: false, running: false, run_id: null, stages: [], total: 0, completed: 0, current_stage: null, next_agent: null,
  interrupted: false, idle_seconds: null, last_stage_at: null, can_resume: false, ...o,
});
const st = (step: number, name: string, status: AgentExecution['stages'][number]['status']) => ({ step, name, status, duration_ms: null, finished_at: null }) as AgentExecution['stages'][number];
const agent = (o: Partial<FleetAgent> & { agent_key: string; module: string }): FleetAgent =>
  ({ name: o.agent_key, product: 'k12', source: 'module_pipeline', depends_on: [], health: 'idle', ...o }) as FleetAgent;
const html = (cards: ReturnType<typeof buildCards>, o: { loaded?: boolean; showAll?: boolean } = {}) =>
  renderToStaticMarkup(createElement(CardsSection, { loaded: o.loaded ?? true, cards, showAll: o.showAll ?? false, onToggleAll: noop, open: null, onOpen: noop, refresh: noop }));

// ---- main layout and the More menu

test('the Orchestrator is the main tab, and the other six are in a compact More menu with their routes unchanged', () => {
  const out = renderToStaticMarkup(createElement(JourneyBar, { current: 'live' }));
  assert.match(out, /Orchestrator/);
  assert.match(out, /aria-current="page"[^>]*>Orchestrator/);
  assert.match(out, /More\s*<svg/);
  assert.equal(MORE_STEPS.length, 6);
  for (const s of MORE_STEPS) {
    assert.ok(out.includes(`href="${s.href}"`), `${s.label} is reachable at ${s.href}`);
    assert.ok(out.includes(s.label.replace('&', '&amp;')), `${s.label} is in the menu`);
  }
  assert.ok(!out.includes('Back to Orchestrator'), 'no back link on the main view');
  assert.ok(!out.includes('Next:'), 'the old step-by-step Back/Next strip is gone');
  // nothing was deleted: all seven destinations still exist, with their original routes
  assert.deepEqual(JOURNEY.map((s) => s.href), ['/ai/system', '/ai/system?tab=agents', '/ai/system?tab=live', '/ai/system?tab=modules', '/ai/system?tab=queue', '/ai/system?tab=tools', '/ai/system?tab=dev']);
});

test('on a More screen the menu shows where you are and offers the way back', () => {
  const out = renderToStaticMarkup(createElement(JourneyBar, { current: 'queue' }));
  assert.match(out, /More: Queue &amp; runs/);
  assert.match(out, /Back to Orchestrator/);
  assert.match(out, /href="\/ai\/system\?tab=live"/);
});

// ---- workflow cards

const teachLearn = [
  agent({
    agent_key: 'pipeline:teach-learn', name: 'Teach/Learn Pipeline', module: 'teach_learn', health: 'running', source: 'state_pipeline',
    execution: exec({ opaque: true, stage_reporting: true, active_cycle: true, running: true, current_stage: 2, total: 3, completed: 1,
      stages: [st(1, 'Course catalogue reader', 'completed'), st(2, 'Activity timeline reader', 'running'), st(3, 'Content model coverage agent', 'waiting')] }),
  }),
  agent({ agent_key: 'content', name: 'Content Agent', module: 'teach_learn', health: 'idle', source: 'ai_agents', execution: null }),
];

test('a module card shows its agents in order with the real current agent, completed agents and the next one', () => {
  const out = html(buildCards(teachLearn, { label: () => 'Teach Learn' }));
  const chain = out.slice(out.indexOf('aria-label="Agents in execution order"'));
  const a = chain.indexOf('Course catalogue reader');
  const b = chain.indexOf('Activity timeline reader');
  const c = chain.indexOf('Content model coverage agent');
  assert.ok(a > 0 && a < b && b < c, 'execution order is preserved left to right');
  assert.match(out, /Teach Learn/);
  assert.match(out, />Running</);
  assert.match(out, /Working now:<\/b> Activity timeline reader/);
  assert.match(out, /Next agent:<\/b> Content model coverage agent/);
  assert.match(out, /Last successful stage:<\/b> Course catalogue reader/);
  assert.match(out, /1 of 3 agents done/);
  assert.match(out, /Working now/);
  assert.ok(!out.includes('Content Agent'), 'an idle on-request agent is not listed');
  assert.match(out, /1 other agent\(s\)/);
});

test('a scheduled agent is never rendered as running', () => {
  const fleet = [agent({ agent_key: 'x', name: 'Scheduled Pipeline', module: 'fees', health: 'active', execution: exec(), automation: { active: true, next_run_at: '2026-12-10T10:00:00+05:30' } })];
  assert.equal(html(buildCards(fleet, { label: () => 'Fees' })).includes('Scheduled Pipeline'), false, 'hidden by default');
  const all = html(buildCards(fleet, { label: () => 'Fees', showAll: true }), { showAll: true });
  assert.match(all, /Waiting for next scheduled cycle/);
  assert.ok(!/>Running</.test(all));
  assert.match(all, /Show only working/);
});

// ---- worker unavailable, contradictory running, recovery

const rec = (o: Partial<AgentRecovery>): AgentRecovery => ({
  status: 'eligible', in_progress: false, cause: null, cause_label: null, reason: null, safe: true, last_completed_stage: null, action: null, history: [], ...o,
});

test('a pipeline stopped only because the worker is down says so, and is not "Failed — needs a person"', () => {
  const fleet = [agent({
    agent_key: 'pipeline:attendance', name: 'Attendance Pipeline', module: 'attendance', health: 'stalled', execution: exec(),
    recovery: rec({ cause: 'worker_stopped', cause_label: 'Pipeline worker not running', reason: 'The pipeline worker is not running, so this automation is not being ticked.', action: 'Start the pipeline worker; the automation then continues on its own schedule.' }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Attendance' }));
  assert.match(out, /Stopped — pipeline worker unavailable/);
  assert.match(out, /Recovery eligible/);
  assert.match(out, /Pipeline worker not running/);
  assert.match(out, /Start the pipeline worker/);
  assert.ok(!out.includes('Failed — needs a person'));
  assert.match(out, />Stopped</, 'module-level word');
});

test('a lease with no stage is not shown as running (the Exam Assessment contradiction)', () => {
  const fleet = [agent({
    agent_key: 'pipeline:exam-assessment', name: 'Exam Assessment Flow Pipeline', module: 'exam_assessment', health: 'stalled',
    execution: exec({ running: false, active_cycle: false, stale_lease: true, idle_seconds: 600 }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Exam & Assessment' }));
  assert.ok(!/>Running</.test(out));
  assert.ok(!out.includes('A cycle is starting'));
  assert.match(out, /no stage for 10 min/);
  assert.match(out, /Stalled — no progress/);
});

test('recovery shows only what the backend confirms: cause, last good stage, the route and the real actions with their outcome', () => {
  const fleet = [agent({
    agent_key: 'p', name: 'Admission Flow Pipeline', module: 'admission', health: 'stalled',
    execution: exec({ active_cycle: true, interrupted: true, can_resume: true, current_stage: 3, total: 5, next_agent: 'Third', stages: [st(1, 'First', 'completed'), st(2, 'Second', 'completed'), st(3, 'Third', 'interrupted'), st(4, 'Fourth', 'waiting'), st(5, 'Fifth', 'waiting')] }),
    recovery: rec({ cause: 'no_progress', cause_label: 'Cycle cut off', reason: 'Cut off before stage 3 of 5 (Third); 2 stage(s) finished.', last_completed_stage: 'Second', action: 'Continue from the last finished stage; finished stages are not repeated.',
      history: [{ at: '2026-12-10T10:00:00+00:00', action: 'resume_cycle', status: 'failed', from_stage: 3, stages_run: [], error: 'model down' }] }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Admission' }));
  assert.match(out, /Stalled — safe to recover/);
  assert.match(out, /Last completed stage:<\/b> Second/);
  assert.match(out, /finished stages are not repeated/);
  assert.match(out, /Continued the cycle from its last finished stage: <b[^>]*>failed<\/b>/);
  assert.match(out, /model down/);
  assert.ok(!out.includes('Recovery succeeded'), 'failure is reported as failure');
  assert.ok(!/Recovery in progress/.test(out), 'not in progress unless the automation says so');
});

test('recovery in progress and recovery succeeded appear only on the backend\'s own confirmation', () => {
  const running = [agent({ agent_key: 'p', name: 'Pipe', module: 'm', health: 'running', execution: exec({ active_cycle: true, running: true, recovery_in_progress: true, stages: [st(1, 'A', 'running')] }), recovery: rec({ status: 'in_progress', in_progress: true }) })];
  assert.match(html(buildCards(running, { label: () => 'M' })), /Recovery in progress/);

  const done = [agent({ agent_key: 'p', name: 'Pipe', module: 'm', health: 'active', execution: exec(), recovery: rec({ status: 'succeeded', history: [{ at: 't', action: 'restart_worker', status: 'done', from_stage: null, stages_run: [], error: null }] }) })];
  const out = html(buildCards(done, { label: () => 'M', showAll: true }), { showAll: true });
  assert.match(out, /Recovery succeeded/);
  assert.match(out, /Restarted the pipeline worker: <b[^>]*>done<\/b>/);
});

test('missing input shows the exact question and an answer box; approval shows that nothing is sent until a person approves', () => {
  const input = [agent({ agent_key: 'p', name: 'Pipe', module: 'm', health: 'failing', execution: exec({ pending_input: { field: 'academic_year', question: 'Which academic year should this automation use?', why: 'no records' }, stages: [st(1, 'A', 'waiting')] }) })];
  const a = html(buildCards(input, { label: () => 'M' }));
  assert.match(a, /Admin Input Required/);
  assert.match(a, /Save answer/);
  assert.match(a, /Paused — waiting for Admin input/);

  const approval = [agent({ agent_key: 'f', name: 'Fees Five-Agent Stack', module: 'fees', health: 'running', execution: exec({ active_cycle: true, running: true, pending_approval: { stage: 4, agent: 'Reminder Delivery Agent' }, stages: [st(1, 'A', 'completed'), st(4, 'Reminder Delivery Agent', 'running')] }) })];
  const b = html(buildCards(approval, { label: () => 'Fees' }));
  assert.match(b, /Approval required at stage 4: Reminder Delivery Agent/);
  assert.match(b, /Nothing is sent until a person approves/);
  assert.ok(!/Approve and send/i.test(b), 'this view never offers to approve');
});

test('whole-cycle automations show their last cycle and say they report no per-stage progress; nothing is invented', () => {
  const fleet = [agent({
    agent_key: 'pal', name: 'PAL Pipeline', module: 'pal', health: 'failing',
    execution: exec({ opaque: true, last_cycle: { status: 'failed', finished_at: 't', completed: 1, total: 2, error: 'x', stages: [{ name: 'Reader', status: 'completed' }, { name: 'Drafter', status: 'failed' }] }, last_outcome: { status: 'failed', at: 't', error: 'x', diagnosis: null } }),
  })];
  const out = html(buildCards(fleet, { label: () => 'PAL' }));
  assert.match(out, /Last finished cycle: what each agent returned/);
  assert.ok(out.indexOf('Reader') < out.indexOf('Drafter'));
  assert.match(out, /Failed — needs a person/);
});

// ---- empty and loading states, chain order

test('with nothing working the page says so plainly, and offers Show all', () => {
  const out = html([]);
  assert.match(out, /No agent is working right now/);
  assert.match(out, /Show all/);
  assert.ok(!out.includes('Reading the agents'));
  assert.match(html([], { loaded: false }), /Reading the agents/);
  assert.ok(!html([], { loaded: false }).includes('No agent is working right now'), 'not claimed before the data has loaded');
});

test('the chain renders every agent once, numbered, in the automation\'s order', () => {
  const chain = chainFromExecution(exec({ active_cycle: true, stages: [st(1, 'A', 'completed'), st(2, 'B', 'running'), st(3, 'C', 'waiting')] }))!;
  const out = renderToStaticMarkup(createElement(WorkflowChain, { chain, kind: 'live' }));
  assert.deepEqual([...out.matchAll(/(\d)\. ([ABC])</g)].map((m) => `${m[1]}${m[2]}`), ['1A', '2B', '3C']);
  assert.match(out, /Working now/);
  assert.match(out, /Done/);
});

test('a stopped worker offers one Recover button that says it asks first; a failed agent does not', () => {
  const stopped = [agent({ agent_key: 'pipeline:t', name: 'Transport Flow Pipeline', module: 'transport', health: 'stalled', execution: exec(), recovery: rec({ cause: 'worker_stopped' }) })];
  const out = html(buildCards(stopped, { label: () => 'Transportation' }));
  assert.match(out, /Start the pipeline worker/);
  assert.match(out, /Asks for your confirmation first/);
  const failed = [agent({ agent_key: 'pipeline:f', name: 'F', module: 'transport', health: 'failing', execution: exec({ last_outcome: { status: 'failed', at: null, error: 'x', diagnosis: null } }) })];
  assert.ok(!/Start the pipeline worker|Continue from last finished stage/.test(html(buildCards(failed, { label: () => 'T' }))));
});

test('the recovery panel shows the failed stage, last progress, what is being checked, the proposed action with impact and environment, and verification', () => {
  const fleet = [agent({
    agent_key: 'pipeline:attendance', name: 'Attendance Pipeline', module: 'attendance', health: 'stalled', execution: exec(),
    recovery: rec({
      failed_stage: 'Collector', last_completed_stage: 'Reader', last_progress_at: '2026-12-10T10:00:00+05:30',
      checking: 'Waiting for an Admin to approve: Start the pipeline worker.',
      proposed: { kind: 'start_worker', label: 'Start the pipeline worker', impact: 'Starts one background process for all institutes.', environment: { os: 'Windows', where: 'the server that runs this API' } },
      verification: { state: 'verifying', reason: 'Waiting for the worker heartbeat.', checks: [{ name: 'Worker heartbeat is alive', ok: false }] },
    }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Attendance' }));
  assert.match(out, /Stopped at stage:<\/b> Collector/);
  assert.match(out, /Last completed stage:<\/b> Reader/);
  assert.match(out, /Orchestrator is:<\/b> Waiting for an Admin to approve/);
  assert.match(out, /Starts one background process for all institutes\./);
  assert.match(out, /Windows, the server that runs this API/);
  assert.match(out, /✗ Worker heartbeat is alive/);
  assert.match(out, /Waiting for the worker heartbeat\./);
});

test('while a recovery is being verified no action button is shown, and the status says it is not yet confirmed', () => {
  const fleet = [agent({
    agent_key: 'pipeline:attendance', name: 'Attendance Pipeline', module: 'attendance', health: 'stalled', execution: exec(),
    recovery: rec({ status: 'verifying', cause: 'worker_stopped', cause_label: 'Pipeline worker not running', history: [{ at: '2026-12-10T10:00:00+05:30', by: 'admin', action: 'manual_start_worker', status: 'verifying', from_stage: null, stages_run: [], error: null }] }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Attendance' }));
  assert.match(out, /verifying \(not yet confirmed\)/);
  assert.match(out, /Admin started the pipeline worker/);
  assert.ok(!/<button[^>]*>Start the pipeline worker/.test(out));
});

test('a stalled automation makes the module "Needs attention", not "Stopped"; Stopped is only for a stopped worker', () => {
  const stalled = [agent({
    agent_key: 'pipeline:course-catalogue', name: 'Course Catalogue Pipeline', module: 'teach_learn', health: 'stalled', execution: exec({ opaque: true, reported: true }),
    recovery: rec({ status: 'required', safe: false, cause: 'no_cycle', cause_label: 'Switched on, but not cycling', reason: 'Its last cycle was 2026-12-05 16:44:22 (unchanged) and no newer cycle is recorded.' }),
  })];
  const out = html(buildCards(stalled, { label: () => 'Teach/Learn' }));
  assert.match(out, />Needs attention</);
  assert.ok(!/>Stopped</.test(out));
  assert.match(out, /Switched on, but not cycling/);
  assert.ok(!out.includes('reported no reason'));
});

test('the module card lists the nine recovery steps from real facts', () => {
  const fleet = [agent({
    agent_key: 'pipeline:attendance', name: 'Attendance Pipeline', module: 'attendance', health: 'stalled', execution: exec(),
    recovery: rec({ cause: 'worker_stopped', cause_label: 'Pipeline worker not running', last_completed_stage: 'Reader' }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Attendance' }));
  assert.match(out, /aria-label="Recovery steps"/);
  for (const t of ['Agent was running', 'Agent failed or stopped', 'Orchestrator detected the problem', 'Orchestrator identified the reason', 'Orchestrator started resolving it', 'Problem resolved', 'Workflow resumed', 'Agent running again', 'Entire cycle finished']) assert.ok(out.includes(t), t);
});

test('the recovery card leads with one sentence and four checks, with the detail folded away', () => {
  const fleet = [agent({
    agent_key: 'pipeline:attendance', name: 'Attendance Pipeline', module: 'attendance', health: 'stalled', execution: exec(),
    recovery: rec({ status: 'verifying', cause: 'worker_stopped', cause_label: 'Pipeline worker not running', last_completed_stage: 'Reader',
      verification: { state: 'verifying', reason: 'Waiting for the worker heartbeat.', checks: [{ name: 'Worker heartbeat is alive', ok: false }] },
      history: [{ at: '2026-12-10T10:00:00+05:30', by: 'admin', action: 'manual_start_worker', status: 'verifying', from_stage: null, stages_run: [], error: null }] }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Attendance' }));
  assert.match(out, /Agent stopped → Orchestrator found the cause → recovery in progress → waiting to resume/);
  assert.match(out, /aria-label="Recovery checklist"/);
  for (const l of ['Problem detected', 'Root cause identified', 'Recovery verification in progress', 'Workflow resumed']) assert.ok(out.includes(l), l);
  assert.ok(out.indexOf('Recovery checklist') < out.indexOf('Details and full recovery timeline'), 'the checklist comes before the folded detail');
  assert.match(out, /<details/);
});

test('the Admin input box is titled and says what is missing and what happens next', () => {
  const fleet = [agent({
    agent_key: 'pipeline:fees', name: 'Fees Pipeline', module: 'fees', health: 'stalled',
    execution: exec({ pending_input: { field: 'academic_year', question: 'Please select the required academic year.', why: 'The cycle cannot pick a year by itself.' } as never }),
  })];
  const out = html(buildCards(fleet, { label: () => 'Fees' }));
  assert.match(out, /Admin Input Required/);
  assert.match(out, /Please select the required academic year\./);
  assert.match(out, /Missing: academic year\./);
  assert.match(out, /continues from where it stopped/);
});
