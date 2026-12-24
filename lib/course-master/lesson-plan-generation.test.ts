import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeGeneration, parseGenerationStatus, type GenerationStatus } from './lesson-plan-generation';

const base: GenerationStatus = { state: 'not_generated', source: null, lesson_plan_id: null, blockers: [], advisories: [], error: null, can_retry: true };

describe('describeGeneration', () => {
  it('falls back to the plain empty state when there is no status', () => {
    const v = describeGeneration(null, 'Force');
    assert.equal(v.action, null);
    assert.equal(v.polling, false);
  });

  it('polls while generating and offers no action', () => {
    const v = describeGeneration({ ...base, state: 'generating', can_retry: false }, 'Force');
    assert.equal(v.polling, true);
    assert.equal(v.action, null);
  });

  it('lists what is missing when pending on data, and does not poll', () => {
    const v = describeGeneration({ ...base, state: 'pending', can_retry: false, blockers: [{ code: 'no_concept_intelligence', message: 'No concept has stored Concept Intelligence.' }] }, 'Force');
    assert.match(v.description, /No concept has stored Concept Intelligence\./);
    assert.equal(v.polling, false);
    assert.equal(v.action, null);
  });

  it('polls a queued run', () => {
    assert.equal(describeGeneration({ ...base, state: 'pending', queued: true }, 'Force').polling, true);
  });

  it('shows the safe error and a retry on failure', () => {
    const v = describeGeneration({ ...base, state: 'failed', error: 'Retry it.' }, 'Force');
    assert.equal(v.tone, 'danger');
    assert.equal(v.action, 'Retry generation');
  });

  it('offers to generate when ready but never started', () => {
    assert.equal(describeGeneration(base, 'Force').action, 'Generate lesson plan');
  });
});

describe('parseGenerationStatus', () => {
  it('rejects anything that is not a known state', () => {
    assert.equal(parseGenerationStatus(null), null);
    assert.equal(parseGenerationStatus({ state: 'bogus' }), null);
    assert.equal(parseGenerationStatus('x'), null);
  });

  it('keeps well-formed blockers and drops malformed ones', () => {
    const s = parseGenerationStatus({ state: 'pending', blockers: [{ code: 'a', message: 'ok' }, { code: 'b' }, 5], advisories: 'nope', can_retry: true });
    assert.deepEqual(s?.blockers, [{ code: 'a', message: 'ok' }]);
    assert.deepEqual(s?.advisories, []);
    assert.equal(s?.can_retry, true);
  });
});
