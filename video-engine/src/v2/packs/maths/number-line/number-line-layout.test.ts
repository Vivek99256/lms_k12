import assert from 'node:assert/strict';
import test from 'node:test';
import {Rational} from '../../../maths-core.ts';
import {arcGeometry, arcLevels, ceilRat, floorRat, jumpText, labelEvery, needsStack, niceStep, rat, tickValues, valueText, xOf} from './number-line-layout.ts';

const R = (s: string) => rat(s)!;
const strs = (xs: Rational[]) => xs.map((x) => x.toString());

test('floor and ceiling of rationals, including negatives', () => {
  assert.equal(floorRat(R('7/2')), 3n);
  assert.equal(ceilRat(R('7/2')), 4n);
  assert.equal(floorRat(R('-7/2')), -4n);
  assert.equal(ceilRat(R('-7/2')), -3n);
  assert.equal(floorRat(R('4')), 4n);
  assert.equal(ceilRat(R('-4')), -4n);
});

test('ticks are exact multiples of the step', () => {
  assert.deepEqual(strs(tickValues(R('0'), R('2'), R('1/2'))), ['0', '1/2', '1', '3/2', '2']);
  assert.deepEqual(strs(tickValues(R('-1'), R('1'), R('1/4'))), ['-1', '-3/4', '-1/2', '-1/4', '0', '1/4', '1/2', '3/4', '1']);
  assert.deepEqual(strs(tickValues(R('1/3'), R('1'), R('1/3'))), ['1/3', '2/3', '1']);
  assert.deepEqual(strs(tickValues(R('0.3'), R('1'), R('1/2'))), ['1/2', '1'], 'ticks are anchored at zero, so the range need not start on one');
  assert.deepEqual(strs(tickValues(R('-5'), R('5'), R('5'))), ['-5', '0', '5']);
});

test('degenerate ranges give no ticks', () => {
  assert.deepEqual(tickValues(R('0'), R('1'), R('0')), []);
  assert.deepEqual(tickValues(R('0'), R('1'), R('-1/2')), []);
  assert.deepEqual(tickValues(R('2'), R('1'), R('1')), []);
  assert.deepEqual(tickValues(R('0'), R('1000000'), R('1')), [], 'more than the cap');
});

test('a readable step is chosen for the range', () => {
  assert.equal(niceStep(R('0'), R('1')).toString(), '1/10');
  assert.equal(niceStep(R('0'), R('10')).toString(), '1');
  assert.equal(niceStep(R('0'), R('100')).toString(), '10');
  assert.equal(niceStep(R('-3'), R('3')).toString(), '1');
  assert.ok(tickValues(R('0'), R('7'), niceStep(R('0'), R('7'))).length <= 11);
  for (const hi of [1, 2, 3, 5, 8, 13, 40, 90, 250]) assert.ok(tickValues(R('0'), R(String(hi)), niceStep(R('0'), R(String(hi)))).length <= 11, `0..${hi}`);
});

test('labels as integers, fractions, mixed numbers and decimals', () => {
  assert.equal(valueText(R('3')), '3');
  assert.equal(valueText(R('3/4')), '3/4');
  assert.equal(valueText(R('-3/4')), '-3/4');
  assert.equal(valueText(R('7/4'), 'mixed'), '1 3/4');
  assert.equal(valueText(R('-7/4'), 'mixed'), '-1 3/4');
  assert.equal(valueText(R('1/4'), 'mixed'), '1/4');
  assert.equal(valueText(R('7/4'), 'fraction'), '7/4');
  assert.equal(valueText(R('1/4'), 'decimal'), '0.25');
  assert.equal(valueText(R('-1/2'), 'decimal'), '-0.5');
  assert.equal(valueText(R('1/3'), 'decimal'), '0.3333...');
  assert.equal(valueText(R('1/16'), 'auto'), '0.0625', 'large denominators fall back to a decimal');
  assert.equal(needsStack(['1', '3/4']), true);
  assert.equal(needsStack(['1', '2']), false);
});

test('positions are exact fractions of the width', () => {
  const lo = R('0'), hi = R('1');
  assert.equal(xOf(R('1/2'), lo, hi, 100, 700), 400);
  assert.ok(Math.abs(xOf(R('1/3'), lo, hi, 0, 900) - 300) < 1e-9);
  assert.ok(Math.abs(xOf(R('2/3'), lo, hi, 0, 900) - 600) < 1e-9);
  assert.equal(xOf(R('-1'), R('-2'), R('2'), 0, 400), 100);
  assert.equal(xOf(R('0'), R('-2'), R('2'), 0, 400), 200);
  // a tick well inside a big integer range stays exact
  assert.ok(Math.abs(xOf(R('1000001/3'), R('0'), R('1000000'), 0, 1000) - (1000001 / 3 / 1000000) * 1000) < 1e-9);
});

test('labels are thinned so neighbours keep a gap', () => {
  assert.equal(labelEvery(100, 40, 20), 1);
  assert.equal(labelEvery(30, 40, 20), 2);
  assert.equal(labelEvery(10, 40, 20), 6);
  assert.equal(labelEvery(0, 40, 20), 1);
});

test('overlapping arcs stack, disjoint and touching arcs share a level', () => {
  assert.deepEqual(arcLevels([{x1: 0, x2: 100}, {x1: 100, x2: 200}, {x1: 200, x2: 300}]), [0, 0, 0]);
  assert.deepEqual(arcLevels([{x1: 0, x2: 200}, {x1: 50, x2: 150}]), [0, 1]);
  assert.deepEqual(arcLevels([{x1: 0, x2: 100}, {x1: 50, x2: 150}, {x1: 120, x2: 400}]), [0, 1, 2]);
  assert.deepEqual(arcLevels([{x1: 200, x2: 0}, {x1: 100, x2: 150}]), [0, 1], 'direction does not matter');
});

test('an arc leaves and lands on the line and bulges the right way', () => {
  const up = arcGeometry(100, 300, 500, 80, true);
  assert.equal(up.apex.y, 420);
  assert.equal(up.apex.x, 200);
  assert.match(up.path, /^M 100.00 500.00 Q 200.00 340.00 300.00 500.00$/);
  assert.ok(up.tangent.y > 0 && up.tangent.x > 0, 'arrow at the end points down and forward');
  const down = arcGeometry(100, 300, 500, 80, false);
  assert.equal(down.apex.y, 580);
  const back = arcGeometry(300, 100, 500, 80, true);
  assert.ok(back.tangent.x < 0);
});

test('jump labels are the exact signed difference', () => {
  assert.equal(jumpText(R('1/4'), R('1')), '+3/4');
  assert.equal(jumpText(R('1'), R('1/4')), '-3/4');
  assert.equal(jumpText(R('0'), R('3')), '+3');
  assert.equal(jumpText(R('-1/2'), R('1/2')), '+1');
  assert.equal(jumpText(R('1/3'), R('1/3')), '+0');
});
