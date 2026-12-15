import assert from 'node:assert/strict';
import test from 'node:test';
import {layoutWrite, wordRects} from './layout.ts';
import {estimateMeasurer} from './measure.ts';

const base = {width: 1200, height: 500, maxSize: 96, minSize: 32, font: {family: 'Kalam'}, measure: estimateMeasurer};

test('every line fits the panel and baselines inside a source line are evenly spaced', () => {
  const laid = layoutWrite([{text: 'Rational numbers'}, {text: 'p/q with q not equal to zero, for example 3/4 and -5/6 and many more examples'}], base);
  assert.ok(laid.fits);
  for (const l of laid.lines) assert.ok(l.x >= 0 && l.x + l.width <= base.width, `line "${l.text}" inside the width`);
  const last = laid.lines[laid.lines.length - 1];
  assert.ok(last.baseline < base.height);
  const sub = laid.lines.filter((l) => l.src === 1);
  for (let i = 1; i < sub.length; i++) assert.ok(Math.abs(sub[i].baseline - sub[i - 1].baseline - sub[i].lineHeight) < 1e-6);
});

test('the base size shrinks for long text and never goes below the floor without saying so', () => {
  const small = layoutWrite([{text: 'Hi'}], base);
  const long = layoutWrite([{text: 'word '.repeat(60).trim()}], base);
  assert.ok(small.size > long.size);
  assert.ok(long.fits);
  assert.equal(long.belowMin, long.size < base.minSize);
});

test('relative scale gives a larger heading line on the same base', () => {
  const laid = layoutWrite([{text: 'Title', scale: 1.4}, {text: 'body line'}], base);
  assert.ok(laid.lines[0].size > laid.lines[1].size);
  assert.ok(Math.abs(laid.lines[0].size / laid.lines[1].size - 1.4) < 1e-9);
});

test('centre alignment centres each line', () => {
  const laid = layoutWrite([{text: 'short'}, {text: 'a much longer line of text here'}], {...base, align: 'center'});
  const [a, b] = laid.lines;
  assert.ok(Math.abs((a.x + a.width / 2) - base.width / 2) < 1);
  assert.ok(Math.abs((b.x + b.width / 2) - base.width / 2) < 1);
});

test('Gujarati and Devanagari lines wrap without cutting clusters and still fit a narrow panel', () => {
  const laid = layoutWrite([{text: 'સંમેય સંખ્યા એટલે ક્ષેત્રફળ અને પરિમેય સંખ્યાઓનો ગુણાકાર'}, {text: 'परिमेय संख्याएँ क्षेत्र का नाम और त्रिभुज'}], {...base, width: 520, height: 700});
  assert.ok(laid.fits);
  for (const l of laid.lines) assert.ok(l.width <= 520 + 0.5);
});

test('word rectangles follow the word positions, one per wrapped piece, and indices run on across pieces', () => {
  const laid = layoutWrite([{text: 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda'}], {...base, width: 600, height: 600});
  const all = laid.lines.flatMap((l) => l.words.map((w) => w.index));
  assert.deepEqual(all, Array.from({length: 11}, (_, i) => i));
  const r = wordRects(laid, 0, 0, 10);
  assert.equal(r.length, laid.lines.length);
  const r1 = wordRects(laid, 0, 1, 1);
  assert.equal(r1.length, 1);
  assert.ok(r1[0].w > 0);
});

test('layout is deterministic', () => {
  const a = layoutWrite([{text: 'x = 2'}, {text: 'ક્ષ ज्ञ'}], base);
  assert.deepEqual(a, layoutWrite([{text: 'x = 2'}, {text: 'ક્ષ ज्ञ'}], base));
});
