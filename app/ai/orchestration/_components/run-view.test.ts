import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OrchestrationQueueItem } from '@/lib/intelligence/client';
import { modulesOf, progressOf, purposeOf, queueResult, runResult, tasksOf } from './run-view';

const q = (over: Partial<OrchestrationQueueItem>): OrchestrationQueueItem => ({
  ticket: 'QUEUE-A', request: 'compare attendance with fees arrears', status: 'queued', attempts: 0, run_reference: 'QUEUE-A', error: null,
  submitted_at: '2026-12-07T16:43:14Z', started_at: null, finished_at: null, ...over,
});

const run = {
  run_reference: 'ORCH-1', status: 'failed', request: 'compare attendance with fees arrears', summary: null, error_message: null,
  tasks: [
    { agent_key: 'k12_attendance', agent_name: 'Attendance Agent', module: 'attendance', status: 'completed', summary: '40 students', error: null },
    { agent_key: 'fees_next_best_action', agent_name: 'Fees Next Action Agent', module: 'fees', status: 'failed', summary: null, error: 'Agent is unavailable in CentralAgentRegistry.' },
  ],
};

test('tasks give readable agent and module names and a progress line', () => {
  const t = tasksOf(run);
  assert.deepEqual(modulesOf(t), ['Attendance', 'Fees']);
  assert.equal(progressOf(t), '1 of 2 tasks done · 1 failed');
  assert.equal(progressOf([]), 'No plan yet');
});

test('a failed run says why, using the failing task\'s own error', () => {
  assert.deepEqual(runResult(run), { tone: 'bad', text: 'Failed. Agent is unavailable in CentralAgentRegistry.' });
  assert.equal(runResult({ run_reference: 'x', status: 'completed', summary: 'All agreed.' }).text, 'All agreed.');
  assert.equal(runResult({ run_reference: 'x', status: 'pending' }).text, 'No plan yet; nothing has run.');
});

test('an empty queue-ticket run takes its purpose from the queue entry', () => {
  assert.equal(purposeOf({ run_reference: 'QUEUE-A', request: '' }, [q({})]), 'compare attendance with fees arrears');
  assert.equal(purposeOf({ run_reference: 'QUEUE-Z' }, []), 'Queued request (no plan was made for it)');
  assert.equal(purposeOf(run, []), 'compare attendance with fees arrears');
});

test('queue results explain each state in words', () => {
  assert.match(queueResult(q({}), undefined).text, /Waiting for the scheduler/);
  assert.equal(queueResult(q({ status: 'failed', attempts: 3, error: 'cycle' })).text, 'Failed after 3 attempts. Reason: The plan contained a circular dependency (steps waiting on each other), so it was stopped.');
  assert.equal(queueResult(q({ status: 'failed', attempts: 1 })).text, 'Failed after 1 attempt.');
  assert.equal(queueResult(q({ status: 'cancelled' })).tone, 'wait');
});

import { friendlyReason, looksLikeTestEntry, planHint, requestTitle, runningFor } from './run-view';

test('a one-letter request is labelled as a test entry and a real one is kept as written', () => {
  assert.equal(looksLikeTestEntry('q'), true);
  assert.equal(looksLikeTestEntry('compare attendance with exam results'), false);
  assert.match(requestTitle('z').title, /Test entry “z”/);
  assert.ok(requestTitle('z').note);
  assert.deepEqual(requestTitle('compare attendance with exam results'), { title: 'compare attendance with exam results', note: null });
  assert.match(requestTitle('  ').title, /Empty/);
});

test('a missing plan is explained per state', () => {
  assert.match(planHint('queued', false, false), /when this request starts/);
  assert.match(planHint('completed', false, true), /too short/);
  assert.match(planHint('cancelled', false, true), /Cancelled/);
  assert.equal(planHint('queued', true, false), '');
});

test('the backend word “cycle” is explained and other reasons are left as they came', () => {
  assert.match(friendlyReason('cycle'), /circular dependency/);
  assert.equal(friendlyReason('Quota exceeded'), 'Quota exceeded');
  assert.equal(friendlyReason(null), '');
});

test('a long-running request is flagged as probably stuck', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  assert.deepEqual(runningFor('2026-12-09T11:50:00Z', now), { text: '10 min', stuck: false });
  assert.deepEqual(runningFor('2026-12-07T11:00:00Z', now), { text: '2 d 1 h', stuck: true });
  assert.equal(runningFor(null, now), null);
});
