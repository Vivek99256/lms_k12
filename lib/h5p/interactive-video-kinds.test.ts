import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildMarkup,
  countBlanks,
  gradeInteraction,
  infoTitle,
  isComplete,
  normalizeAnswer,
  pairsToStored,
  parseMarkup,
  storedToPairs,
} from './interactive-video-kinds';

test('parseMarkup turns marked words into blanks and keeps alternatives', () => {
  const parsed = parseMarkup('The *Sun* is a *star/sun*.');
  assert.equal(parsed.text, 'The ___ is a ___.');
  assert.deepEqual(parsed.answers, [['Sun'], ['star', 'sun']]);
  assert.equal(countBlanks(parsed.text), 2);
});

test('buildMarkup is the inverse of parseMarkup', () => {
  const parsed = parseMarkup('A *cell/Cell* has a *nucleus*.');
  assert.equal(buildMarkup(parsed.text, parsed.answers), 'A *cell/Cell* has a *nucleus*.');
});

test('normalizeAnswer ignores case and extra whitespace', () => {
  assert.equal(normalizeAnswer('  New   DELHI '), 'new delhi');
});

test('fill in the blanks accepts any listed alternative, case and spacing aside', () => {
  const item = { interaction_type: 'fill_blanks', options: null };
  const correct = JSON.stringify([['Delhi', 'New Delhi'], ['India']]);
  assert.equal(gradeInteraction(item, JSON.stringify(['  new   delhi', 'INDIA']), correct).correct, true);
  const wrong = gradeInteraction(item, JSON.stringify(['Mumbai', 'India']), correct);
  assert.equal(wrong.correct, false);
  assert.deepEqual(wrong.details, [false, true]);
  assert.equal(gradeInteraction(item, JSON.stringify(['', 'India']), correct).correct, false);
});

test('drag the words compares the word behind the chosen option key', () => {
  const item = { interaction_type: 'drag_words', options: JSON.stringify({ 1: 'cell', 2: 'tissue', 3: 'organ' }) };
  const correct = JSON.stringify(['cell', 'organ']);
  assert.equal(gradeInteraction(item, JSON.stringify(['1', '3']), correct).correct, true);
  assert.deepEqual(gradeInteraction(item, JSON.stringify(['2', '3']), correct).details, [false, true]);
  assert.equal(gradeInteraction(item, JSON.stringify(['1', '']), correct).correct, false);
});

test('match pairs round-trips through the stored shape and grades by right-hand key', () => {
  const pairs = [
    { left: 'Sun', right: 'Star' },
    { left: 'Moon', right: 'Satellite' },
  ];
  const stored = pairsToStored(pairs);
  assert.deepEqual(storedToPairs(stored.options, stored.correct), pairs);
  const item = { interaction_type: 'match_pairs', options: stored.options };
  assert.equal(gradeInteraction(item, JSON.stringify(['1', '2']), stored.correct).correct, true);
  assert.equal(gradeInteraction(item, JSON.stringify(['2', '1']), stored.correct).correct, false);
});

test('a choice question still compares keys, and info cards are not graded', () => {
  assert.equal(gradeInteraction({ interaction_type: 'multiple_choice', options: null }, '3', '3').correct, true);
  assert.equal(gradeInteraction({ interaction_type: 'text_input', options: null }, 'x', 'x').correct, null);
  assert.equal(gradeInteraction({ interaction_type: 'true_false', options: null }, '1', '').correct, null);
});

test('isComplete needs every blank filled', () => {
  assert.equal(isComplete('fill_blanks', JSON.stringify(['a', 'b']), 2), true);
  assert.equal(isComplete('fill_blanks', JSON.stringify(['a', ' ']), 2), false);
  assert.equal(isComplete('drag_words', JSON.stringify(['1']), 2), false);
  assert.equal(isComplete('multiple_choice', '2', 4), true);
});

test('infoTitle reads the optional heading', () => {
  assert.equal(infoTitle(JSON.stringify({ title: 'Did you know?' })), 'Did you know?');
  assert.equal(infoTitle(null), '');
});

test('describeAnswer reads back what the learner submitted', async () => {
  const { describeAnswer } = await import('./interactive-video-kinds');
  assert.equal(describeAnswer({ interaction_type: 'fill_blanks', options: null }, JSON.stringify(['a', 'b'])), 'a, b');
  const bank = JSON.stringify({ 1: 'cell', 2: 'atom' });
  assert.equal(describeAnswer({ interaction_type: 'drag_words', options: bank }, JSON.stringify(['2', ''])), 'atom, —');
  const stored = pairsToStored([{ left: 'Sun', right: 'Star' }]);
  assert.equal(describeAnswer({ interaction_type: 'match_pairs', options: stored.options }, JSON.stringify(['1'])), 'Sun – Star');
});
