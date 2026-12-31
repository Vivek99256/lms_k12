import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForTeacherTraining } from './teacher-training-status';

const options = { intervalMs: 1, timeoutMs: 3, sleep: async () => {} };

test('a failed run is reported with the server reason', async () => {
  const states = [{ state: 'running' }, { state: 'failed', error: 'No textbook text.' }];
  const outcome = await waitForTeacherTraining(async () => states.shift() ?? null, options);
  assert.deepEqual(outcome, { ok: false, message: 'No textbook text.' });
});

test('a stored run succeeds and a failed status request is retried', async () => {
  let calls = 0;
  const outcome = await waitForTeacherTraining(async () => {
    if (++calls === 1) throw new Error('offline');
    return { state: 'stored' };
  }, options);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.pending, undefined);
});

test('a run still going at the deadline is pending, not stored', async () => {
  const outcome = await waitForTeacherTraining(async () => ({ state: 'queued' }), options);
  assert.equal(outcome.pending, true);
});
