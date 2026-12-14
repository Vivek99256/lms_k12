import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isFinished, isManualStatus, nextAction } from './dev-workflow';

test('every phase of the reference maps to the call the reference names', () => {
  assert.equal(nextAction('draft').kind, 'start');
  assert.equal(nextAction('plan_rejected').kind, 'start');
  assert.equal(nextAction('awaiting_clarification').kind, 'clarify');
  assert.equal(nextAction('awaiting_plan_approval').kind, 'decide');
  assert.equal(nextAction('awaiting_approval').kind, 'decide');
  assert.equal(nextAction('executing').kind, 'advance');
  assert.equal(nextAction('blocked').kind, 'fix');
  assert.equal(nextAction('done').kind, 'none');
  assert.equal(nextAction('cancelled').kind, 'none');
  assert.ok(isFinished('done') && isFinished('cancelled') && !isFinished('executing'));
});

test('only the four hand-set task statuses are offered', () => {
  assert.ok(['ready', 'pending', 'blocked', 'cancelled'].every(isManualStatus));
  assert.ok(!['running', 'completed', 'failed', 'assigned', 'awaiting_approval'].some(isManualStatus));
});
