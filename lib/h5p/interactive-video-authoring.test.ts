import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findDuplicateTimes,
  hasErrors,
  interactionToRow,
  newRow,
  nextFreeTime,
  rowToInput,
  rowsToPreview,
  sortRowsByTime,
  validateRow,
  withTime,
} from './interactive-video-authoring';
import { parseTimeToSeconds } from './interactive-video';

function mcRow(time: string, overrides: Partial<ReturnType<typeof newRow>> = {}) {
  return { ...newRow('multiple_choice'), time, question: 'Q?', options: ['a', 'b', 'c', 'd'], correct: '3', ...overrides };
}

test('parseTimeToSeconds: seconds, mm:ss, hh:mm:ss and a fractional last part', () => {
  assert.equal(parseTimeToSeconds('30'), 30);
  assert.equal(parseTimeToSeconds('11:50'), 710);
  assert.equal(parseTimeToSeconds('1:30:00'), 5400);
  assert.equal(parseTimeToSeconds('0:15.5'), 15.5);
  assert.equal(parseTimeToSeconds('1.30'), 1.3);
  assert.equal(parseTimeToSeconds(''), null);
  assert.equal(parseTimeToSeconds('1:2:3:4'), null);
  assert.equal(parseTimeToSeconds('1.5:30'), null);
  assert.equal(parseTimeToSeconds('abc'), null);
});

test('newRow at a playback position formats the time as mm:ss.t', () => {
  assert.equal(newRow('true_false', 75.34).time, '1:15.3');
  assert.equal(newRow('multiple_choice').options.length, 4);
  assert.deepEqual(newRow('text_input', 3).options, []);
  assert.notEqual(newRow().uid, newRow().uid);
});

test('validateRow: a complete multiple-choice row is valid', () => {
  assert.equal(hasErrors(validateRow(mcRow('0:15'), 43.8)), false);
});

test('validateRow: time past the end of the video is rejected', () => {
  assert.match(validateRow(mcRow('1:00'), 43.8).time ?? '', /past the end/);
  // before the video has loaded only the shape is checked
  assert.equal(validateRow(mcRow('1:00'), 0).time, undefined);
  assert.ok(validateRow(mcRow('soon'), 43.8).time);
});

test('validateRow: per-type requirements', () => {
  assert.ok(validateRow(mcRow('0:10', { question: ' ' }), 60).question);
  assert.ok(validateRow(mcRow('0:10', { options: ['a', 'b', '', 'd'] }), 60).options);
  assert.ok(validateRow(mcRow('0:10', { correct: '' }), 60).correct);
  const tf = { ...newRow('true_false'), time: '0:10', question: 'Q' };
  assert.ok(validateRow(tf, 60).correct);
  assert.equal(hasErrors(validateRow({ ...tf, correct: '2' }, 60)), false);
  const info = { ...newRow('text_input'), time: '0:10', question: 'Fact' };
  assert.equal(hasErrors(validateRow(info, 60)), false);
  assert.match(validateRow(mcRow('0:10', { question: 'x'.repeat(501) }), 60).question ?? '', /500/);
});

test('rowToInput matches the payload the Laravel controller reads', () => {
  assert.deepEqual(rowToInput(mcRow('0:15.34', { question: ' Q? ' })), {
    time: 15.3,
    interaction_type: 'multiple_choice',
    question: 'Q?',
    options: ['a', 'b', 'c', 'd'],
    correct_answer: '3',
  });
  const tf = { ...newRow('true_false'), time: '20', question: 'T', correct: '1' };
  assert.deepEqual(rowToInput(tf).options, []);
});

test('interactionToRow reads stored rows, including legacy true/false answers', () => {
  const mc = interactionToRow({
    time: 15,
    interaction_type: 'multiple_choice',
    question: 'Q',
    options: '{"1":"Earth","2":"Moon","3":"Sun"}',
    correct_answer: '3',
  });
  assert.deepEqual(mc.options, ['Earth', 'Moon', 'Sun', '']);
  assert.equal(mc.correct, '3');
  assert.equal(mc.time, '0:15.0');
  assert.equal(
    interactionToRow({ time: 40, interaction_type: 'true_false', question: 'Q', options: null, correct_answer: 'true' }).correct,
    '1'
  );
  assert.equal(
    interactionToRow({ time: 1, interaction_type: 'text_input', question: 'Fact', options: null, correct_answer: null }).type,
    'text_input'
  );
});

test('sortRowsByTime orders by time and keeps unreadable times last', () => {
  const rows = [mcRow('1:00'), mcRow('bad'), mcRow('0:05'), mcRow('0:05')];
  const sorted = sortRowsByTime(rows);
  assert.deepEqual(
    sorted.map((row) => row.time),
    ['0:05', '0:05', '1:00', 'bad']
  );
  assert.equal(sorted[0], rows[2]);
  assert.equal(sorted[1], rows[3]);
});

test('withTime updates the time and clears its error', () => {
  const row = { ...mcRow('x'), errors: { time: 'bad' } };
  const next = withTime(row, 12.34);
  assert.equal(next.time, '0:12.3');
  assert.equal(next.errors.time, undefined);
});

test('rowsToPreview maps complete rows to player interactions and counts the rest', () => {
  const tf = { ...newRow('true_false'), time: '0:20', question: 'T', correct: '1' };
  const info = { ...newRow('text_input'), time: '0:30', question: 'Fact' };
  const broken = mcRow('0:05', { question: '' });
  const { items, skipped } = rowsToPreview([mcRow('0:15'), tf, info, broken], 60);
  assert.equal(skipped, 1);
  assert.equal(items.length, 3);
  assert.deepEqual(JSON.parse(items[0].options ?? '{}'), { '1': 'a', '2': 'b', '3': 'c', '4': 'd' });
  assert.equal(items[0].correct_answer, '3');
  assert.deepEqual(JSON.parse(items[1].options ?? '{}'), { '1': 'true', '2': 'false' });
  assert.equal(items[2].options, null);
  assert.equal(items[2].correct_answer, null);
  assert.equal(items[0].time, 15);
});

test('findDuplicateTimes flags rows that share a time at 0.1 s resolution', () => {
  const a = mcRow('0:15');
  const b = mcRow('15');
  const c = mcRow('0:15.5');
  const d = mcRow('bad');
  assert.deepEqual([...findDuplicateTimes([a, b, c, d])].sort(), [a.uid, b.uid].sort());
  assert.equal(findDuplicateTimes([a, c]).size, 0);
});

test('nextFreeTime steps past occupied tenths and stops at the limit', () => {
  const rows = [mcRow('0:15'), mcRow('0:15.1')];
  assert.equal(nextFreeTime(rows, 15, 60), 15.2);
  assert.equal(nextFreeTime(rows, 20, 60), 20);
  assert.equal(nextFreeTime([mcRow('0:15')], 15, 15.0), 15);
});
