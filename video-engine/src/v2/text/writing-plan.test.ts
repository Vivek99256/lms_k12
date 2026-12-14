import assert from 'node:assert/strict';
import test from 'node:test';
import {buildPlan, makeChunks, cumulative, partialPoints, pointAt, stateAt, strokeEase, type StrokeIn} from './writing-plan.ts';

const line = (x1: number, y1: number, x2: number, y2: number, kind: StrokeIn['kind'] = 'stroke', r = 4, n = 12): StrokeIn => ({kind, pts: Array.from({length: n}, (_, i) => ({x: x1 + ((x2 - x1) * i) / (n - 1), y: y1 + ((y2 - y1) * i) / (n - 1), r}))});
const sample: StrokeIn[] = [line(0, 0, 0, 60), {...line(10, 0, 40, 30), pauseAfter: 1}, line(100, 0, 100, 60), line(100, 5, 140, 5, 'bar')];

test('stroke times are ordered, inside 0..1, and the plan ends at 1', () => {
  const p = buildPlan(sample, {size: 40});
  let prev = 0;
  for (const s of p.strokes) { assert.ok(s.t0 >= prev - 1e-12 && s.t1 > s.t0 && s.t1 <= 1 + 1e-9); prev = s.t1; }
  assert.ok(Math.abs(p.strokes[p.strokes.length - 1].t1 - 1) < 1e-9);
});

test('state at 0 has nothing written, at 1 everything, and in between it only grows', () => {
  const p = buildPlan(sample, {size: 40});
  assert.ok(stateAt(p, 0).local.every((v) => v === 0));
  assert.ok(stateAt(p, 1).local.every((v) => v === 1));
  let prev = stateAt(p, 0).local.map(() => 0);
  for (let i = 0; i <= 200; i++) {
    const now = stateAt(p, i / 200).local;
    now.forEach((v, k) => { assert.ok(v >= prev[k] - 1e-12); });
    prev = now;
  }
});

test('the pen never jumps: consecutive frames move it a bounded distance', () => {
  const p = buildPlan(sample, {size: 40});
  let last = stateAt(p, 0.0001).pen!, maxJump = 0;
  for (let i = 1; i <= 600; i++) { const s = stateAt(p, i / 600).pen!; maxJump = Math.max(maxJump, Math.hypot(s.x - last.x, s.y - last.y)); last = s; }
  assert.ok(maxJump < 25, `max pen step ${maxJump}`);
});

test('the pen is down while a stroke is being written and up in the gaps', () => {
  const p = buildPlan(sample, {size: 40});
  const mid = stateAt(p, (p.strokes[0].t0 + p.strokes[0].t1) / 2).pen!;
  assert.equal(mid.down, true);
  const gap = stateAt(p, (p.strokes[0].t1 + p.strokes[1].t0) / 2).pen!;
  assert.equal(gap.down, false);
});

test('a pause after a stroke lengthens the gap before the next', () => {
  const a = buildPlan([line(0, 0, 0, 60), line(10, 0, 10, 60)], {size: 40});
  const b = buildPlan([{...line(0, 0, 0, 60), pauseAfter: 2}, line(10, 0, 10, 60)], {size: 40});
  const gapA = a.strokes[1].t0 - a.strokes[0].t1, gapB = b.strokes[1].t0 - b.strokes[0].t1;
  assert.ok(gapB * b.weight > gapA * a.weight);
});

test('plans are deterministic', () => {
  assert.deepEqual(buildPlan(sample, {size: 40}), buildPlan(sample, {size: 40}));
  assert.deepEqual(stateAt(buildPlan(sample, {size: 40}), 0.37), stateAt(buildPlan(sample, {size: 40}), 0.37));
});

test('partial polylines have the requested length and end on the stroke', () => {
  const s = line(0, 0, 100, 0);
  const cum = cumulative(s.pts), st = {pts: s.pts, cum, len: cum[cum.length - 1]};
  const half = partialPoints(st, 0, s.pts.length - 1, 50);
  assert.ok(Math.abs(half[half.length - 1].x - 50) < 1e-9);
  assert.equal(partialPoints(st, 0, s.pts.length - 1, 1000).length, s.pts.length);
  const p = pointAt(st, 25);
  assert.ok(Math.abs(p.x - 25) < 1e-9 && Math.abs(p.angle) < 1e-9);
});

test('chunks cover the whole stroke, share boundaries, and split where the width changes', () => {
  const pts = Array.from({length: 30}, (_, i) => ({x: i * 3, y: 0, r: i < 15 ? 3 : 9}));
  const cum = cumulative(pts), chunks = makeChunks(pts, cum);
  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].from, 0);
  assert.equal(chunks[chunks.length - 1].to, pts.length - 1);
  for (let i = 1; i < chunks.length; i++) assert.equal(chunks[i].from, chunks[i - 1].to);
  assert.ok(chunks[chunks.length - 1].r >= 9 - 1e-9);
});

test('easing is monotone and fixed at the ends', () => {
  assert.equal(strokeEase(0), 0); assert.equal(strokeEase(1), 1);
  let prev = 0;
  for (let i = 1; i <= 50; i++) { const v = strokeEase(i / 50); assert.ok(v >= prev); prev = v; }
});
