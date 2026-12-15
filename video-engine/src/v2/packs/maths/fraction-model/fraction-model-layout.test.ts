import assert from 'node:assert/strict';
import test from 'node:test';
import {barParts, circleCentres, compareFractions, gridDims, gridParts, pieSlicePath, readModelFraction, sliceAngle, wholesFor} from './fraction-model-layout.ts';

const area = {x: 10, y: 20, w: 600, h: 100};

test('reading fractions: proper, improper, mixed, decimal, vulgar; negatives refused', () => {
  assert.deepEqual(readModelFraction('3/4'), {n: 3, d: 4});
  assert.deepEqual(readModelFraction('7/4'), {n: 7, d: 4});
  assert.deepEqual(readModelFraction('1 3/4'), {n: 7, d: 4});
  assert.deepEqual(readModelFraction('0.75'), {n: 3, d: 4});
  assert.deepEqual(readModelFraction('½'), {n: 1, d: 2});
  assert.deepEqual(readModelFraction('2/4'), {n: 2, d: 4}, 'unreduced fractions stay as written');
  assert.equal(readModelFraction('-1/2'), null);
  assert.equal(readModelFraction('x/2'), null);
});

test('wholes needed', () => {
  assert.equal(wholesFor({n: 3, d: 4}), 1);
  assert.equal(wholesFor({n: 4, d: 4}), 1);
  assert.equal(wholesFor({n: 5, d: 4}), 2);
  assert.equal(wholesFor({n: 0, d: 4}), 1);
});

test('bar parts tile the whole exactly and are equal', () => {
  for (const d of [1, 2, 3, 5, 8, 12]) {
    const {wholes, parts} = barParts(area, d, 1, 0);
    assert.equal(parts.length, d);
    assert.ok(Math.abs(parts.reduce((s, p) => s + p.w, 0) - area.w) < 1e-9);
    assert.ok(parts.every((p) => Math.abs(p.w - area.w / d) < 1e-9));
    assert.equal(wholes[0].x, area.x);
    for (let i = 1; i < d; i++) assert.ok(Math.abs(parts[i].x - (parts[i - 1].x + parts[i - 1].w)) < 1e-9);
  }
});

test('several wholes stay inside the area with the gap between them', () => {
  const {wholes, parts} = barParts(area, 4, 3, 20);
  assert.equal(wholes.length, 3);
  assert.equal(parts.length, 12);
  const last = wholes[2];
  assert.ok(Math.abs(last.x + last.w - (area.x + area.w)) < 1e-9);
  assert.ok(Math.abs(wholes[1].x - (wholes[0].x + wholes[0].w + 20)) < 1e-9);
});

test('grid dimensions are the squarest factor pair', () => {
  assert.deepEqual(gridDims(12), {rows: 3, cols: 4});
  assert.deepEqual(gridDims(9), {rows: 3, cols: 3});
  assert.deepEqual(gridDims(8), {rows: 2, cols: 4});
  assert.deepEqual(gridDims(7), {rows: 1, cols: 7});
  assert.deepEqual(gridDims(1), {rows: 1, cols: 1});
  for (let d = 1; d <= 24; d++) { const g = gridDims(d); assert.equal(g.rows * g.cols, d); assert.ok(g.cols >= g.rows); }
});

test('grid cells cover the whole area without overlap', () => {
  const {parts} = gridParts(area, 6, 1, 0);
  assert.equal(parts.length, 6);
  const total = parts.reduce((s, p) => s + p.w * p.h, 0);
  assert.ok(Math.abs(total - area.w * area.h) < 1e-6);
});

test('pie slices: angles run once around; one part is a full circle', () => {
  assert.equal(sliceAngle(0, 4), 0);
  assert.ok(Math.abs(sliceAngle(4, 4) - 2 * Math.PI) < 1e-12);
  assert.equal(pieSlicePath(0, 0, 10, 0, 1), null);
  const half = pieSlicePath(0, 0, 10, 0, 2)!;
  assert.match(half, /A 10.00 10.00 0 0 1/, 'a half is not a "large" arc');
  const threeQ = pieSlicePath(0, 0, 10, 0, 4)!;
  assert.match(threeQ, /^M 0.00 0.00 L 0.00 -10.00 A/, 'first slice starts at 12 o\'clock');
});

test('circles in a row share one radius and fit the area', () => {
  const cs = circleCentres({x: 0, y: 0, w: 500, h: 200}, 3, 20);
  assert.equal(cs.length, 3);
  assert.ok(cs.every((c) => c.r === cs[0].r));
  assert.ok(cs[0].cx - cs[0].r >= -1e-9 && cs[2].cx + cs[2].r <= 500 + 1e-9);
  assert.ok(cs[0].r <= 100);
});

test('comparison is exact', () => {
  assert.equal(compareFractions({n: 3, d: 4}, {n: 2, d: 3}), '>');
  assert.equal(compareFractions({n: 1, d: 3}, {n: 1, d: 2}), '<');
  assert.equal(compareFractions({n: 2, d: 4}, {n: 1, d: 2}), '=');
  assert.equal(compareFractions({n: 7, d: 7}, {n: 1, d: 1}), '=');
  assert.equal(compareFractions({n: 333333, d: 1000000}, {n: 1, d: 3}), '<');
});
