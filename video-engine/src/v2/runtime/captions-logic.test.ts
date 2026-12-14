import assert from 'node:assert/strict';
import test from 'node:test';
import {captionAt, estimateEm, paginate} from './captions-logic.ts';
import type {SceneTimeline} from '../panel-time.ts';

const GU = 'આપણે ભાગાકારની રીતે અપૂર્ણાંકોને સમાન ભાગોમાં વહેંચીને દરેક ભાગનું મૂલ્ય શોધીએ છીએ અને પછી જવાબ ચકાસીએ છીએ';
const HI = 'हम अपूर्णांकों को बराबर भागों में बांटते हैं और फिर हर भाग का मान निकालकर उत्तर की जांच करते हैं';
const mkTl = (text: string, withTokens: boolean): SceneTimeline => {
  const words = text.split(' ');
  const tokens = words.map((w, i) => ({i, text: w, startFrame: 30 + i * 12, endFrame: 30 + i * 12 + 10}));
  return {fps: 30, durationInFrames: 900, cues: {}, beats: [], panelEnds: {}, sentences: [{startFrame: 30, endFrame: 30 + words.length * 12, text, ...(withTokens ? {tokens} : {})}]};
};
const LAYOUT = {lineEm: 1640 / 44 - 2};

test('Indic clusters are wider than Latin letters and a cluster is never cut', () => {
  assert.ok(estimateEm('ક') > estimateEm('a'));
  assert.ok(estimateEm('અપૂર્ણાંકોને') > 3);
  assert.ok(estimateEm('') === 0);
});

test('pages cover every token once, in order, and none exceeds the budget', () => {
  for (const text of [GU, HI, 'a b c', 'one two three four five six seven eight nine ten eleven twelve '.repeat(6).trim()]) {
    const words = text.split(' ');
    const widths = words.map((w) => estimateEm(w));
    const pages = paginate(widths, 55);
    assert.deepEqual(pages.flat(), words.map((_, i) => i));
    for (const p of pages) assert.ok(p.length === 1 || p.reduce((a, i) => a + widths[i] + 0.3, 0) <= 55 + 1e-9, 'page within budget');
  }
  assert.equal(paginate([100], 55).length, 1, 'an over-long token keeps its own page');
});

test('word mode highlights the token being spoken, with past and future around it', () => {
  const tl = mkTl('one two three four', true);
  const v = captionAt(tl, 30 + 12 * 1 + 3, 'word', LAYOUT)!;
  assert.deepEqual(v.tokens.map((t) => t.state), ['past', 'active', 'future', 'future']);
  assert.equal(captionAt(tl, 29, 'word', LAYOUT), null, 'nothing before the first sentence');
  const early = captionAt(tl, 30, 'word', LAYOUT)!;
  assert.equal(early.tokens[0].state, 'active');
  const after = captionAt(tl, 30 + 4 * 12 + 9, 'word', LAYOUT)!;
  assert.ok(after.tokens.every((t) => t.state === 'past'), 'after the audio ended every word is read');
  assert.equal(captionAt(tl, 30 + 4 * 12 + 60, 'word', LAYOUT), null, 'removed after the hold');
});

test('sentence mode and sentences without token times show plain text', () => {
  const noTok = captionAt(mkTl('alpha beta gamma', false), 40, 'word', LAYOUT)!;
  assert.ok(noTok.tokens.every((t) => t.state === 'plain'));
  const sent = captionAt(mkTl('alpha beta gamma', true), 40, 'sentence', LAYOUT)!;
  assert.ok(sent.tokens.every((t) => t.state === 'plain'));
});

test('a long Gujarati or Hindi sentence is paged so the spoken word is always on the visible page', () => {
  for (const text of [GU, HI]) {
    const tl = mkTl(text, true);
    const words = text.split(' ');
    let lastPage = 0;
    for (let i = 0; i < words.length; i++) {
      const v = captionAt(tl, 30 + i * 12 + 2, 'word', LAYOUT)!;
      assert.ok(v.pages >= 1);
      assert.ok(v.tokens.some((t) => t.i === i && t.state === 'active'), `word ${i} is shown and active`);
      assert.ok(v.page >= lastPage, 'pages only move forward');
      lastPage = v.page;
      assert.equal(v.tokens.map((t) => t.text).join(' ').split(' ').every((w) => words.includes(w)), true, 'tokens are whole words');
    }
  }
});

test('captions fade in and out and never exceed alpha 1', () => {
  const tl = mkTl('one two', true);
  for (let f = 25; f < 200; f++) { const v = captionAt(tl, f, 'word', LAYOUT); if (v) assert.ok(v.alpha >= 0 && v.alpha <= 1); }
  assert.ok(captionAt(tl, 30, 'word', LAYOUT)!.alpha < 1);
});
