import assert from 'node:assert/strict';
import test from 'node:test';
import {niceNum, niceTicks, formatNumber, decimalsFor} from './ticks.ts';
import {textWidth, wrapText, baseFont} from './text.ts';
import {histogramBins, pieSlices, valueDomain} from './chart-data.ts';

test('nice numbers are 1, 2, 5 times a power of ten', () => {
  assert.equal(niceNum(0.06, true), 0.05);
  assert.equal(niceNum(0.07, true), 0.1);
  assert.equal(niceNum(23, true), 20);
  assert.equal(niceNum(47, true), 50);
  assert.equal(niceNum(74, true), 100);
  assert.equal(niceNum(101, false), 200);
  assert.equal(niceNum(0, true), 1);
});

test('ticks cover the data with readable steps', () => {
  const t = niceTicks(0, 87, 5, {expand: true});
  assert.equal(t.step, 20);
  assert.deepEqual(t.ticks, [0, 20, 40, 60, 80, 100]);
  assert.equal(t.max, 100);
  const u = niceTicks(-3, 9, 6, {expand: true});
  assert.ok(u.ticks.includes(0));
  assert.ok(u.min <= -3 && u.max >= 9);
  assert.ok(u.ticks.length >= 4 && u.ticks.length <= 9);
});

test('fixed-range ticks stay inside the range and have no float noise', () => {
  const t = niceTicks(0, 1, 5);
  assert.deepEqual(t.ticks, [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.equal(t.decimals, 1);
  const w = niceTicks(-2.5, 7.5, 5);
  for (const v of w.ticks) assert.ok(v >= -2.5 && v <= 7.5);
  for (const v of niceTicks(0, 0.3, 3).ticks) assert.equal(String(v).length < 6, true);
});

test('degenerate and invalid ranges still give ticks', () => {
  assert.ok(niceTicks(5, 5).ticks.length >= 2);
  assert.ok(niceTicks(NaN, 3).ticks.length >= 2);
  assert.ok(niceTicks(10, -10).ticks.includes(0));
  assert.equal(decimalsFor(0.25), 2);
});

test('numbers format with true minus and Indian grouping when asked', () => {
  assert.equal(formatNumber(-5), '\u22125');
  assert.equal(formatNumber(1234567, 0, {indian: true, prefix: '₹'}), '₹12,34,567');
  assert.equal(formatNumber(42500, 0, {indian: true}), '42,500');
  assert.equal(formatNumber(1857, 0, {group: false}), '1857');
  assert.equal(formatNumber(2.5, 1), '2.5');
});

test('text width is monotonic and wrapping respects the width', () => {
  assert.ok(textWidth('Hello world', 32) > textWidth('Hello', 32));
  assert.ok(textWidth('मूल्य', 32) > 0);
  const lines = wrapText('The quick brown fox jumps over the lazy dog', 300, 32);
  assert.ok(lines.length > 1);
  for (const l of lines) assert.ok(textWidth(l, 32) <= 300 + 1);
  assert.deepEqual(wrapText('', 100, 32), ['']);
  const long = wrapText('Supercalifragilisticexpialidocious', 200, 32);
  for (const l of long) assert.ok(textWidth(l, 32) <= 200 + 1);
  assert.equal(baseFont(780, 800), 32);
  assert.ok(baseFont(1920, 1080) >= 38);
});

test('histogram bins are readable and count every value once', () => {
  const data = [3, 7, 8, 12, 14, 15, 15, 21, 28, 29, 30, 30];
  const bins = histogramBins(data, {binWidth: 10});
  assert.deepEqual(bins.map((b) => [b.from, b.to, b.count]), [[0, 10, 3], [10, 20, 4], [20, 30, 5]]);
  assert.equal(bins.reduce((s, b) => s + b.count, 0), data.length);
  const auto = histogramBins(data);
  assert.equal(auto.reduce((s, b) => s + b.count, 0), data.length);
  assert.deepEqual(histogramBins([]), []);
});

test('pie slices add up to a full turn and ignore bad values', () => {
  const s = pieSlices([1, 1, 2, -4, NaN]);
  assert.equal(s.length, 5);
  assert.ok(Math.abs(s[s.length - 1].endDeg - 360) < 1e-9);
  assert.equal(s[3].fraction, 0);
  assert.ok(Math.abs(s[2].fraction - 0.5) < 1e-9);
  assert.equal(pieSlices([0, 0]).every((x) => x.fraction === 0), true);
});

test('bar domains include zero, line domains do not have to', () => {
  const b = valueDomain([[12, 40, 33]], 'bar');
  assert.equal(b.min, 0);
  assert.ok(b.max >= 40);
  const l = valueDomain([[102, 110, 108]], 'line');
  assert.ok(l.min > 0 && l.min <= 102 && l.max >= 110);
});
