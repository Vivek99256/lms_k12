import assert from 'node:assert/strict';
import { test } from 'node:test';

import { needsAttention, workflowCards } from './workflow-board';

const stage = (step: number, name: string, status: string, extra: Record<string, unknown> = {}) => ({ step, agent_name: name, status, ...extra });

const staged = (status: string, stages: unknown[], extra: Record<string, unknown> = {}) => ({
  run_reference: 'RUN-1',
  status: 'partial',
  tasks: [{ task_id: 'fees', agent_key: 'pipeline:fees-stack', agent_name: 'Fees Five-Agent Stack', module: 'fees', status, stages, stage_count: 5, ...extra }],
});

test('a stage the run has not reached is waiting and the next agent is the first unfinished stage', () => {
  const [c] = workflowCards([
    staged('failed', [stage(1, 'Reader', 'completed'), stage(2, 'Analyst', 'completed'), stage(3, 'Drafter', 'failed', { error: 'boom' }), stage(4, 'Delivery', 'waiting'), stage(5, 'Summary', 'waiting')]),
  ]);
  assert.equal(c.completed, 2);
  assert.equal(c.total, 5);
  assert.equal(c.nextAgent, 'Drafter');
  assert.equal(c.state, 'failed');
  assert.equal(c.canResume, true);
  assert.equal(c.stages[2].error, 'boom');
});

test('an approval or a question makes the card need a person, answers first', () => {
  const cards = workflowCards([
    staged('awaiting_approval', [stage(4, 'Delivery', 'awaiting_approval')], { approval: { stage: 4, agent: 'Delivery', needs_approval_for: 'Real reminders via sms for 3 recipient(s)', why: 'not approved', after_approval: 'sent once', approve_via: 'fees_delivery', pipeline_run_id: 'r1', payload_fingerprint: 'f'.repeat(64) } }),
    { ...staged('awaiting_input', [stage(1, 'Reader', 'awaiting_input')], { input_request: { field: 'academic_year', question: 'Which year?', stage: 1, agent: 'Reader', why: 'none' } }), run_reference: 'RUN-2' },
  ]);
  const need = needsAttention(cards);
  assert.deepEqual(need.map((c) => c.state), ['awaiting_input', 'awaiting_approval']);
  assert.equal(need[0].input?.field, 'academic_year');
  assert.equal(need[1].approval?.approveVia, 'fees_delivery');
  assert.equal(need[1].approval?.payloadFingerprint?.length, 64);
});

test('a plain finished single-step agent is not a workflow, and a plain failure still is, with its named cause', () => {
  const cards = workflowCards([
    { run_reference: 'RUN-3', tasks: [{ task_id: 'a', agent_key: 'x', status: 'completed', summary: 'ok' }] },
    { run_reference: 'RUN-4', tasks: [{ task_id: 'b', agent_key: 'y', status: 'failed', error: '429', diagnosis: { cause: 'model_quota', label: 'quota', reason: '429', auto: 'retry', action: 'wait', recoverable: true } }] },
  ]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].diagnosis?.cause, 'model_quota');
  assert.equal(cards[0].stages.length, 0, 'no stages are invented');
});

test('a completed staged run shows no next agent', () => {
  const [c] = workflowCards([staged('completed', [1, 2, 3, 4, 5].map((n) => stage(n, `A${n}`, 'completed')))]);
  assert.equal(c.state, 'completed');
  assert.equal(c.nextAgent, null);
  assert.equal(c.canResume, false);
});

test('a generated automation waiting for approval carries the exact draft the approver will see', () => {
  const [c] = workflowCards([
    { run_reference: 'RUN-9', tasks: [{ task_id: 'auto', agent_key: 'generated:hostel', agent_name: 'Hostel Automation (generated)', module: 'hostel', status: 'awaiting_approval', stages: [stage(4, 'Hostel Draft Approval', 'awaiting_approval')], stage_count: 5, approval: { stage: 4, agent: 'Hostel Draft Approval', needs_approval_for: 'Storing the draft report via hostel_reports for 1 recipient(s)', why: 'needs approval', after_approval: 'stored once', approve_via: 'module_automation', payload_fingerprint: 'a'.repeat(40), preview: { title: 'Hostel automation report', summary: 'hostel_rooms: 5 record(s)' } } }] },
  ]);
  assert.equal(c.state, 'awaiting_approval');
  assert.equal(c.approval?.approveVia, 'module_automation');
  assert.equal(c.approval?.preview?.summary, 'hostel_rooms: 5 record(s)');
  assert.equal(c.module, 'hostel');
});

test('an approval with no preview has none (nothing is invented)', () => {
  const [c] = workflowCards([staged('awaiting_approval', [stage(4, 'Delivery', 'awaiting_approval')], { approval: { stage: 4, agent: 'Delivery', needs_approval_for: 'x', approve_via: 'fees_delivery' } })]);
  assert.equal(c.approval?.preview, null);
});
