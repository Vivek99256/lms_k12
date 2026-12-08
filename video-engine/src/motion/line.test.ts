import assert from 'node:assert/strict';
import test from 'node:test';
import {deriveLineMotion, legTimes, samplePath, stagesFrom, tickStep} from './line.ts';

const STEPS = ['Start at Point O', 'Run 100m to Point A', 'Return 60m to Point B'];

test('a journey is read from the setup steps', () => {
  const m = deriveLineMotion(STEPS)!;
  assert.deepEqual(m.legs.map((l) => [l.meters, l.dir, l.from, l.to]), [[100, 1, 0, 100], [60, -1, 100, 40]]);
  assert.deepEqual(m.points.map((p) => p.name), ['O', 'A', 'B']);
  assert.equal(m.distance, 160);
  assert.equal(m.displacement, 40);
});

test('steps that are not a journey keep the catalogue layout', () => {
  assert.equal(deriveLineMotion(['Kitchen shelf with rice, dal, wheat', 'Family of four at dining table']), null);
  assert.equal(deriveLineMotion([]), null);
  assert.equal(deriveLineMotion(['Run 5 km', 'Walk 300 m']), null, 'mixed units are not guessed');
});

test('names fall back to letters and a lone leg works', () => {
  const m = deriveLineMotion(['Walk 50 m to the gate'])!;
  assert.deepEqual(m.points.map((p) => p.name), ['O', 'A']);
  assert.equal(m.displacement, 50);
});

test('the path is continuous: no frame jumps, ends exactly on the points, never faster than a sprint', () => {
  const m = deriveLineMotion(STEPS)!;
  const start = 200, end = 480;
  let prev = samplePath(m, start - 5, start, end);
  assert.equal(prev.x, 0);
  let maxStep = 0;
  for (let f = start - 4; f <= end + 20; f++) {
    const s = samplePath(m, f, start, end);
    maxStep = Math.max(maxStep, Math.abs(s.x - prev.x));
    assert.ok(Math.abs(s.face) <= 1 + 1e-9);
    assert.ok(s.travelled >= prev.travelled - 1e-9, 'odometer never goes back');
    prev = s;
  }
  assert.ok(Math.abs(prev.x - 40) < 1e-6 && Math.abs(prev.travelled - 160) < 1e-6);
  assert.ok(maxStep < 2.2, `largest per-frame step ${maxStep} m`);
});

test('the mover stands still and turns at the far point', () => {
  const m = deriveLineMotion(STEPS)!;
  const t = legTimes(m, 200, 480);
  const mid = Math.round(t[0].arrive + 6);
  const s = samplePath(m, mid, 200, 480);
  assert.ok(Math.abs(s.x - 100) < 1e-6);
  assert.ok(s.speed < 1e-6);
  assert.ok(Math.abs(s.face) < 0.6, `facing at the turn ${s.face}`);
});

test('stages follow the plan beats and have sane fallbacks', () => {
  const s = stagesFrom([13, 201, 486, 778, 1004, 1259], 1469);
  assert.deepEqual([s.run, s.path, s.displacement, s.label, s.conclusion], [201, 486, 778, 1004, 1259]);
  assert.ok(s.runEnd > s.run && s.runEnd < s.path);
  const f = stagesFrom([], 1000);
  assert.ok(f.intro < f.run && f.run < f.runEnd && f.displacement < f.label && f.label < f.conclusion);
});

test('tick steps stay readable', () => {
  assert.equal(tickStep(100), 10);
  assert.equal(tickStep(5), 1);
  assert.ok(160 / tickStep(160) <= 11);
});
