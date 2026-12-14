import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ModuleDetailView } from '../../app/ai/system/_components/simple/ModuleDetail';
import { OverviewGrid } from '../../app/ai/system/_components/simple/OverviewGrid';
import type { FleetAgent } from './client';
import { buildCards } from './orchestrator-view';
import { sortSummaries, summariseModule } from './simple-system';

const noop = () => undefined;
const st = (step: number, name: string, status: string) => ({ step, name, status, duration_ms: null, finished_at: null });
const ex = (stages: ReturnType<typeof st>[], o: Record<string, unknown> = {}) => ({ reported: true, active_cycle: true, running: true, run_id: 'r', stages, total: stages.length, completed: 0, current_stage: null, next_agent: null, interrupted: false, idle_seconds: null, last_stage_at: null, can_resume: false, ...o }) as never;
const ag = (o: Partial<FleetAgent> & { agent_key: string; module: string }): FleetAgent => ({ name: o.agent_key, product: 'k12', source: 'module_pipeline', depends_on: [], health: 'idle', ...o }) as FleetAgent;
const cardsOf = (a: FleetAgent[]) => buildCards(a, { showAll: true, label: (k) => k });
const detail = (a: FleetAgent[], key: string) => {
  const cards = cardsOf(a);
  return renderToStaticMarkup(createElement(ModuleDetailView, { card: cards.find((c) => c.key === key)!, summary: cards.map(summariseModule).find((s) => s.key === key)!, workflow: null, onBack: noop, refresh: noop }));
};

test('the overview shows one card per module with the real counts, a View Details action and only the seven status words', () => {
  const list = sortSummaries(cardsOf([
    ag({ agent_key: 'f', module: 'fees', health: 'active', execution: ex([st(1, 'Reader', 'completed'), st(2, 'Analyst', 'running')]) }),
    ag({ agent_key: 'h', module: 'hostel' }),
  ]).map(summariseModule));
  const out = renderToStaticMarkup(createElement(OverviewGrid, { modules: list, loaded: true, onOpen: noop }));
  assert.match(out, /View Details of fees|aria-label="View details of fees"/);
  assert.match(out, /<\/svg> Running<\/span>/);
  assert.match(out, /<\/svg> Not Started<\/span>/);
  assert.match(out, /Running now:<\/b> Analyst/);
  assert.match(out, /50%/);
  assert.match(out, /Not reported/, 'a module that reports no stages shows no invented progress');
});

test('an empty system says so and points to Create Automation instead of showing fake cards', () => {
  const out = renderToStaticMarkup(createElement(OverviewGrid, { modules: [], loaded: true, onOpen: noop }));
  assert.match(out, /Create Automation/);
  assert.doesNotMatch(out, /View Details/);
});

test('a failed module explains why, what is left, and offers no resume when none is safe', () => {
  const out = detail([ag({ agent_key: 'p', module: 'pal', health: 'failing', detail: 'Timed out after 188 s', recovery: { status: 'required', in_progress: false, cause: 'timeout', cause_label: 'x', reason: 'Timed out after 188 s', safe: false, last_completed_stage: null, failed_stage: 'Coherence analysis', action: null, history: [] } as never })], 'pal');
  assert.match(out, /This automation stopped/);
  assert.match(out, /Timed out after 188 s/);
  assert.match(out, /Coherence analysis/);
  assert.match(out, /Not possible right now/);
  assert.doesNotMatch(out, /Continue from last finished stage|Resume/);
});

test('a paused module shows the question and an input box inside its own detail view', () => {
  const out = detail([ag({ agent_key: 'e', module: 'engagement', health: 'active', execution: ex([st(1, 'Reader', 'waiting'), st(2, 'Builder', 'waiting')], { running: false, pending_input: { field: 'academic_year', question: 'Which academic year should this run use?', why: 'none' } }) })], 'engagement');
  assert.match(out, /Your input is needed/);
  assert.match(out, /Which academic year should this run use\?/);
  assert.match(out, /<input[^>]*aria-label="Which academic year/);
  assert.match(out, /Hand-off to Builder: not yet/);
});

test('the timeline lists agents in order with state, and the checkpoint is the last finished one', () => {
  const out = detail([ag({ agent_key: 'f', module: 'fees', health: 'active', execution: ex([st(1, 'Reader', 'completed'), st(2, 'Analyst', 'running'), st(3, 'Drafter', 'waiting')]) })], 'fees');
  assert.match(out, /1\. Reader/);
  assert.match(out, /Hand-off to Analyst: passed on/);
  assert.match(out, /Last successful checkpoint:<\/b> Reader/);
  assert.doesNotMatch(out, /This automation stopped/);
});

test('a failed agent shows the orchestrator repair story and the later restart', () => {
  const out = detail([ag({ agent_key: 'p', module: 'pal', health: 'failing', detail: 'Required input is missing', recovery: { status: 'in_progress', in_progress: true, cause: 'missing_input', cause_label: 'x', reason: 'Required input is missing', safe: true, last_completed_stage: 'Reader', failed_stage: 'Summary', action: 'resume', history: [{ at: '2026-12-11T10:00:00Z', action: 'resume', status: 'started', stages_run: [] }] } as never })], 'pal');
  assert.match(out, /What the orchestrator did/);
  assert.match(out, /Agent was running/);
  assert.match(out, /Agent running again/);
  assert.match(out, /resume: <b[^>]*>started/);
});
