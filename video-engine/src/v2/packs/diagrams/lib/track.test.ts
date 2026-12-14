import assert from 'node:assert/strict';
import test from 'node:test';
import {EASE_FN, TRACK_EASINGS, maxStep, pathPoint, resolveKeys, sampleTrack, squashFromVelocity, type Key} from './track.ts';

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('every easing starts at 0 and ends at 1', () => {
  for (const e of TRACK_EASINGS) { near(EASE_FN[e](0), 0, 1e-9); near(EASE_FN[e](1), 1, 1e-6); }
  assert.ok(Math.max(...Array.from({length: 100}, (_, i) => EASE_FN.back(i / 99))) > 1, 'back overshoots');
  assert.ok(Math.min(...Array.from({length: 100}, (_, i) => EASE_FN.anticipate(i / 99))) < 0, 'anticipate pulls back first');
});

test('interpolation hits the keys exactly and holds outside them', () => {
  const keys: Key[] = [{frame: 10, x: 0, y: 5, easing: 'linear'}, {frame: 30, x: 100, easing: 'linear'}, {frame: 50, x: 100, y: 25, rotate: 90, easing: 'inOut'}];
  near(sampleTrack(keys, 0).x, 0);
  near(sampleTrack(keys, 10).x, 0);
  near(sampleTrack(keys, 20).x, 50);
  near(sampleTrack(keys, 30).x, 100);
  near(sampleTrack(keys, 99).x, 100);
  near(sampleTrack(keys, 10).y, 5);
  near(sampleTrack(keys, 50).y, 25);
  near(sampleTrack(keys, 30).y, 5 + (25 - 5) * EASE_FN.inOut((30 - 10) / (50 - 10)), 1e-9); // y is not keyed at 30: spans the keys that define it
  near(sampleTrack(keys, 50).rotate, 90);
  near(sampleTrack(keys, 0).scale, 1);
});

test('motion is continuous: no frame-to-frame jump larger than the speed allows', () => {
  const keys: Key[] = [
    {frame: 0, x: 0, y: 0, scale: 0, opacity: 0, easing: 'out'},
    {frame: 12, x: 0, y: 0, scale: 1, opacity: 1, easing: 'spring'},
    {frame: 60, x: 800, y: 0, rotate: 360, easing: 'inOut'},
    {frame: 90, x: 800, y: 300, easing: 'bounce'},
    {frame: 120, x: 200, y: 300, easing: 'anticipate'},
  ];
  const step = maxStep(keys, 0, 130);
  assert.ok(step.x < 800 * 0.15, `x step ${step.x}`);
  assert.ok(step.y < 300 * 0.25, `y step ${step.y}`);
  assert.ok(step.rotate < 360 * 0.1, `rotate step ${step.rotate}`);
  assert.ok(step.scale < 0.8 && step.opacity < 0.8, `scale and opacity change smoothly (${step.scale}, ${step.opacity})`);
});

test('unresolved references fall back in order, never back in time', () => {
  const resolve = (at: unknown) => (at === 'a' ? 30 : at === 'b' ? 10 : null);
  const keys = resolveKeys([{at: 'a', x: 1}, {at: 'b', x: 2}, {x: 3}, {at: 'zzz', x: 4}], resolve, 24, 0);
  assert.deepEqual(keys.map((k) => k.frame), [30, 30, 54, 78]);
  const first = resolveKeys([{x: 1}, {x: 2}], () => null, 20, 5);
  assert.deepEqual(first.map((k) => k.frame), [5, 25]);
  assert.equal(resolveKeys([], () => null, 10).length, 0);
});

test('paths: line passes through its points, orbit is closed and continuous', () => {
  const line = {kind: 'line' as const, points: [[0, 0], [100, 0], [100, 100]] as [number, number][]};
  near(pathPoint(line, 0).x, 0); near(pathPoint(line, 1).y, 100);
  const mid = pathPoint(line, 0.5, false);
  near(mid.x, 100); near(mid.y, 0, 1e-9);
  const orbit = {kind: 'orbit' as const, cx: 10, cy: 20, rx: 50, ry: 30};
  const a = pathPoint(orbit, 0), b = pathPoint(orbit, 1);
  near(a.x, b.x, 1e-9); near(a.y, b.y, 1e-9);
  near(pathPoint(orbit, 0.25).y, 50, 1e-9);
  let prev = pathPoint(line, 0);
  for (let i = 1; i <= 100; i++) { const q = pathPoint(line, i / 100); assert.ok(Math.hypot(q.x - prev.x, q.y - prev.y) < 6, 'smooth path has no jumps'); prev = q; }
  assert.deepEqual(pathPoint({kind: 'line', points: []}, 0.5), {x: 0, y: 0, heading: 0});
});

test('squash and stretch preserves area and is bounded', () => {
  const s = squashFromVelocity(5, 10, 0.4);
  near(s.sx * s.sy, 1);
  assert.ok(s.sx > 1 && s.sy < 1);
  const fast = squashFromVelocity(1000, 10, 0.4);
  assert.ok(fast.sx <= 1.4 + 1e-9);
  assert.deepEqual(squashFromVelocity(0, 10, 0.4), {sx: 1, sy: 1});
});
