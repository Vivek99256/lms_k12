import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clampSeek,
  formatClock,
  frontierTime,
  nextDue,
  roundTenths,
  summarize,
  validateMarkerTime,
  type InteractionOutcome,
} from './interactive-video';

const items = [{ time: 15 }, { time: 40 }, { time: '25.5' }];
const none = new Set<number>();

test('practice: opens at the timestamp when playback crosses it', () => {
  assert.deepEqual(nextDue({ prev: 14.9, curr: 15.02, items, resolved: none, mode: 'practice' }), {
    index: 0,
    snapTo: 15,
  });
  assert.equal(nextDue({ prev: 14.5, curr: 14.9, items, resolved: none, mode: 'practice' }), null);
});

test('practice: a seek over a question does not open it', () => {
  assert.equal(nextDue({ prev: 3, curr: 20, items, resolved: none, mode: 'practice' }), null);
  // a backwards jump is a seek too
  assert.equal(nextDue({ prev: 30, curr: 14.9, items, resolved: none, mode: 'practice' }), null);
});

test('practice: a resolved question never reopens, and resuming at the timestamp does not retrigger', () => {
  assert.equal(nextDue({ prev: 14.9, curr: 15.02, items, resolved: new Set([0]), mode: 'practice' }), null);
  assert.equal(nextDue({ prev: 15, curr: 15.1, items, resolved: none, mode: 'practice' }), null);
});

test('practice: a question at 0 opens on the first frame', () => {
  assert.deepEqual(nextDue({ prev: -1, curr: 0.02, items: [{ time: 0 }], resolved: none, mode: 'practice' }), {
    index: 0,
    snapTo: 0,
  });
});

test('practice: picks the earliest of several due interactions', () => {
  const close = [{ time: 10.4 }, { time: 10.2 }];
  assert.equal(nextDue({ prev: 10, curr: 10.6, items: close, resolved: none, mode: 'practice' })?.index, 1);
});

test('assessment: any unresolved question at or before the position is due, even after a seek', () => {
  assert.deepEqual(nextDue({ prev: 3, curr: 20, items, resolved: none, mode: 'assessment' }), {
    index: 0,
    snapTo: 15,
  });
  // 15 answered, jumped to 30: the 25.5 question is next, not the 40 one
  assert.deepEqual(nextDue({ prev: 16, curr: 30, items, resolved: new Set([0]), mode: 'assessment' }), {
    index: 2,
    snapTo: 25.5,
  });
  assert.equal(nextDue({ prev: 0, curr: 14, items, resolved: none, mode: 'assessment' }), null);
});

test('assessment: seeking is clamped to the first unanswered question', () => {
  const args = { duration: 60, items, mode: 'assessment' as const };
  assert.equal(clampSeek({ ...args, target: 50, resolved: none }), 15);
  assert.equal(clampSeek({ ...args, target: 50, resolved: new Set([0]) }), 25.5);
  assert.equal(clampSeek({ ...args, target: 50, resolved: new Set([0, 1, 2]) }), 50);
  // going back is always allowed
  assert.equal(clampSeek({ ...args, target: 5, resolved: none }), 5);
});

test('practice: seeking is only clamped to the video', () => {
  const args = { duration: 60, items, mode: 'practice' as const, resolved: none };
  assert.equal(clampSeek({ ...args, target: 50 }), 50);
  assert.equal(clampSeek({ ...args, target: 99 }), 60);
  assert.equal(clampSeek({ ...args, target: -3 }), 0);
});

test('frontierTime finds the first question still to answer', () => {
  assert.equal(frontierTime(items, none), 15);
  assert.equal(frontierTime(items, new Set([0, 2])), 40);
  assert.equal(frontierTime(items, new Set([0, 1, 2])), null);
});

test('summarize counts completed and correct answers; info cards are not scored; skips do not count', () => {
  const list = [
    { time: 1, interaction_type: 'multiple_choice' },
    { time: 2, interaction_type: 'true_false' },
    { time: 3, interaction_type: 'text_input' },
    { time: 4, interaction_type: 'multiple_choice' },
  ];
  const outcomes = new Map<number, InteractionOutcome>([
    [0, { selected: '3', correct: true, skipped: false }],
    [1, { selected: '2', correct: false, skipped: false }],
    [2, { selected: null, correct: null, skipped: false }],
    [3, { selected: null, correct: null, skipped: true }],
  ]);
  assert.deepEqual(summarize(list, outcomes), { total: 4, completed: 3, scored: 3, correct: 1 });
});

test('formatClock and roundTenths', () => {
  assert.equal(formatClock(65), '1:05');
  assert.equal(formatClock(65.34, true), '1:05.3');
  assert.equal(formatClock(65.37, true), '1:05.4');
  assert.equal(formatClock(10.1, true), '0:10.1');
  assert.equal(formatClock(59.97, true), '1:00.0');
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(formatClock(Number.NaN), '0:00');
  assert.equal(roundTenths(14.96), 15);
  assert.equal(roundTenths(-2), 0);
});

test('validateMarkerTime rejects times that playback can never reach', () => {
  assert.equal(validateMarkerTime(null, 60) !== '', true);
  assert.equal(validateMarkerTime(-1, 60) !== '', true);
  assert.equal(validateMarkerTime(30, 60), '');
  assert.match(validateMarkerTime(75, 60), /past the end/);
  assert.match(validateMarkerTime(59.9, 60), /past the end/);
  // duration unknown (still loading): only shape is checked
  assert.equal(validateMarkerTime(500, 0), '');
});
