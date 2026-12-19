import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chaptersForExamAssessmentQueue,
  filterExamAssessmentQueueCandidates,
} from './exam-assessment-queue-scope';

const chapters = [{ id: 11 }, { id: 12 }, { id: 13 }];

test('a selected chapter runs alone unless continuing is enabled', () => {
  assert.deepEqual(chaptersForExamAssessmentQueue(chapters, 12, false), [{ id: 12 }]);
});

test('continuing from a selected chapter includes only following matching chapters', () => {
  assert.deepEqual(chaptersForExamAssessmentQueue(chapters, 12, true), [{ id: 12 }, { id: 13 }]);
});

test('without a chapter selection, the queue starts at the first matching chapter', () => {
  assert.deepEqual(chaptersForExamAssessmentQueue(chapters, null, true), chapters);
  assert.deepEqual(chaptersForExamAssessmentQueue(chapters, null, false), [{ id: 11 }]);
});

test('an out-of-scope chapter never falls back to running every chapter', () => {
  assert.deepEqual(chaptersForExamAssessmentQueue(chapters, 99, true), []);
});

test('onlyReadyBank keeps chapters whose valid count meets the target (e.g. 100)', () => {
  const bank = [
    { id: 1, valid: 100, target: 100 },
    { id: 2, valid: 128, target: 100 },
    { id: 3, valid: 99, target: 100 },
    { id: 4, valid: 0, target: 100 },
  ];
  assert.deepEqual(
    filterExamAssessmentQueueCandidates(bank, { onlyReadyBank: true }).map((c) => c.id),
    [1, 2],
  );
});

test('skipCompletedIds excludes chapters already completed', () => {
  const bank = [
    { id: 1, valid: 100, target: 100 },
    { id: 2, valid: 120, target: 100 },
    { id: 3, valid: 105, target: 100 },
  ];
  assert.deepEqual(
    filterExamAssessmentQueueCandidates(bank, {
      onlyReadyBank: true,
      skipCompletedIds: new Set([1, 3]),
    }).map((c) => c.id),
    [2],
  );
});
