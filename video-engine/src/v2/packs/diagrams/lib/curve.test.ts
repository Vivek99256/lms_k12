import assert from 'node:assert/strict';
import test from 'node:test';
import {areaUnder, clipPolyline, polylineLength, sampleFunction, truncateByLength, valueAt, type Pt} from './curve.ts';
import {parseExpression} from './expr.ts';

const view = {xmin: -5, xmax: 5, ymin: -3, ymax: 3};

test('clipping cuts exactly at the border and keeps inside parts', () => {
  const pieces = clipPolyline([[-10, 0], [10, 0]], view);
  assert.equal(pieces.length, 1);
  assert.deepEqual(pieces[0], [[-5, 0], [5, 0]]);
  const diag = clipPolyline([[0, 0], [10, 10]], view);
  assert.deepEqual(diag[0][1], [3, 3]);
});

test('a curve leaving and re-entering the view becomes separate pieces, all inside', () => {
  const sin = (parseExpression('sin(x)') as {ok: true; fn: (x: number) => number}).fn;
  const v = {xmin: -7, xmax: 7, ymin: -0.5, ymax: 0.5};
  const raw = sampleFunction(sin, -7, 7, v, 600);
  const pieces = raw.flatMap((p) => clipPolyline(p, v));
  assert.ok(pieces.length >= 4, 'several arcs inside the band');
  for (const p of pieces) for (const [x, y] of p) { assert.ok(x >= -7 - 1e-9 && x <= 7 + 1e-9); assert.ok(y >= -0.5 - 1e-9 && y <= 0.5 + 1e-9); }
  assert.ok(pieces.some((p) => Math.abs(p[0][1]) === 0.5 || Math.abs(p[p.length - 1][1]) === 0.5), 'cut exactly at the band edge');
});

test('asymptotes split the curve instead of drawing across the jump', () => {
  const tan = (parseExpression('tan(x)') as {ok: true; fn: (x: number) => number}).fn;
  const v = {xmin: -6, xmax: 6, ymin: -4, ymax: 4};
  const pieces = sampleFunction(tan, -6, 6, v, 800);
  assert.ok(pieces.length >= 4, 'tan has several branches');
  for (const p of pieces) for (let i = 1; i < p.length; i++) assert.ok(!(p[i][1] * p[i - 1][1] < 0 && Math.abs(p[i][1] - p[i - 1][1]) > 8), 'no sign-flipping jump inside a piece');
  const rec = sampleFunction((x) => 1 / x, -3, 3, {xmin: -3, xmax: 3, ymin: -3, ymax: 3}, 600);
  assert.equal(rec.length, 2);
});

test('undefined regions leave gaps', () => {
  const sq = (parseExpression('sqrt(x)') as {ok: true; fn: (x: number) => number}).fn;
  const pieces = sampleFunction(sq, -4, 4, {xmin: -4, xmax: 4, ymin: -1, ymax: 3}, 400);
  assert.equal(pieces.length, 1);
  assert.ok(pieces[0][0][0] >= -1e-9);
});

test('draw-on: truncation is exact, monotonic and ends at the full curve', () => {
  const pieces: Pt[][] = [[[0, 0], [100, 0]], [[100, 50], [100, 150]]];
  const total = pieces.reduce((s, p) => s + polylineLength(p), 0);
  assert.equal(total, 200);
  const half = truncateByLength(pieces, 0.5);
  assert.equal(half.pieces.reduce((s, p) => s + polylineLength(p), 0), 100);
  assert.deepEqual(half.head, [100, 0]);
  let prev = 0;
  for (let i = 0; i <= 40; i++) {
    const t = truncateByLength(pieces, i / 40);
    const len = t.pieces.reduce((s, p) => s + polylineLength(p), 0);
    assert.ok(len >= prev - 1e-9);
    prev = len;
  }
  assert.equal(prev, 200);
  assert.equal(truncateByLength(pieces, 0).pieces.length === 0 || truncateByLength(pieces, 0).pieces.every((p) => polylineLength(p) === 0), true);
  assert.deepEqual(truncateByLength([], 0.5).pieces, []);
});

test('area under a curve is closed on the baseline and limited to the interval', () => {
  const pieces: Pt[][] = [[[0, 0], [2, 2], [4, 0]]];
  const area = areaUnder(pieces, 1, 3, 0);
  assert.equal(area.length, 1);
  assert.deepEqual(area[0][0], [1, 0]);
  assert.deepEqual(area[0][area[0].length - 1], [3, 0]);
  for (const [x] of area[0]) assert.ok(x >= 1 && x <= 3);
  assert.equal(valueAt(pieces, 1), 1);
  assert.equal(valueAt(pieces, 9), null);
});
