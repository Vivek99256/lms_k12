import assert from 'node:assert/strict';
import test from 'node:test';

import { chaptersForExamAssessmentQueue } from './exam-assessment-queue-scope';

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
