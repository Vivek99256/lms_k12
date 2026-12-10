import assert from 'node:assert/strict';
import test from 'node:test';
import {fitText} from './fit.ts';
import {estimateMeasurer} from './measure.ts';
import {splitGraphemes} from './graphemes.ts';
import {breakLines, breakParagraph} from './wrap.ts';

const font = {family: 'Kalam'};
const w = (size: number) => (t: string) => estimateMeasurer(t, font, size);

test('lines never exceed the width and words stay whole', () => {
  const text = 'The product of two rational numbers is again a rational number';
  const lines = breakParagraph(text, 300, w(32));
  assert.ok(lines.length > 1);
  for (const l of lines) assert.ok(w(32)(l) <= 300, l);
  assert.equal(lines.join(' '), text);
});

test('a word wider than the line is cut at cluster boundaries only', () => {
  const word = 'क्षत्रज्ञश्रक्षत्रज्ञश्रक्षत्रज्ञश्र';
  const lines = breakParagraph(word, 90, w(32));
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), word);
  const all = new Set(splitGraphemes(word));
  for (const l of lines) for (const g of splitGraphemes(l)) assert.ok(all.has(g), `cluster ${g} was cut`);
  // every piece starts and ends on a cluster boundary: re-splitting the pieces gives the same clusters as splitting the whole
  assert.deepEqual(lines.flatMap((l) => splitGraphemes(l)), splitGraphemes(word));
});

test('newlines are kept and empty lines survive', () => {
  assert.deepEqual(breakLines('a\n\nb', 500, w(32)), ['a', '', 'b']);
});

test('fitText returns the largest whole size that fits both ways', () => {
  const text = 'Rational numbers are closed under addition';
  const a = fitText({text, font, maxWidth: 700, maxHeight: 400, maxSize: 96, minSize: 32, measure: estimateMeasurer});
  assert.ok(a.fits && !a.belowMin);
  assert.ok(a.width <= 700 && a.height <= 400);
  const bigger = fitText({text, font, maxWidth: 700, maxHeight: 400, maxSize: a.size + 1, minSize: a.size + 1, measure: estimateMeasurer});
  assert.ok(a.size === 96 || bigger.size === a.size, 'one pixel larger must not fit (unless capped)');
  assert.equal(Number.isInteger(a.size), true);
});

test('fitText is deterministic', () => {
  const input = {text: 'સંમેય સંખ્યા એટલે શું? ક્ષેત્રફળ', font, maxWidth: 500, maxHeight: 300, maxSize: 80, minSize: 32, measure: estimateMeasurer};
  assert.deepEqual(fitText(input), fitText(input));
});

test('too much text shrinks below the minimum rather than overflowing, and says so', () => {
  const text = 'word '.repeat(80).trim();
  const r = fitText({text, font, maxWidth: 400, maxHeight: 200, maxSize: 64, minSize: 32, measure: estimateMeasurer});
  assert.ok(r.belowMin);
  assert.ok(r.fits, 'still fits');
  assert.ok(r.size < 32);
});

test('Indic text gets more line height than Latin', () => {
  const lat = fitText({text: 'hello world', font, maxWidth: 2000, maxHeight: 2000, maxSize: 40, minSize: 32, measure: estimateMeasurer});
  const gu = fitText({text: 'નમસ્તે દુનિયા', font, maxWidth: 2000, maxHeight: 2000, maxSize: 40, minSize: 32, measure: estimateMeasurer});
  assert.ok(gu.lineHeightPx > lat.lineHeightPx);
});
