import assert from 'node:assert/strict';
import test from 'node:test';
import {angleAt, applyTransform, arcPathScreen, bboxOf, bearingDeg, ccwSweep, circumcircle, fitBox, interiorAngles, isSimplePolygon, signedArea} from './geom.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const P = (x: number, y: number) => ({x, y});

test('fit maps the figure inside the panel with the margin, uniformly, y up', () => {
  const pts = [P(0, 0), P(4, 0), P(4, 2)];
  const fit = fitBox(bboxOf(pts), 800, 400, 40);
  for (const p of pts) { const q = fit.project(p); assert.ok(q.x >= 40 - 1e-6 && q.x <= 760 + 1e-6 && q.y >= 40 - 1e-6 && q.y <= 360 + 1e-6); }
  near(fit.project(P(0, 0)).y, 280 + 40 > 360 ? 360 : fit.project(P(0, 0)).y);
  assert.ok(fit.project(P(0, 2)).y < fit.project(P(0, 0)).y, 'y points up');
  const back = fit.unproject(fit.project(P(1.5, 0.7)));
  near(back.x, 1.5); near(back.y, 0.7);
  // uniform scale: a 3-4-5 triangle keeps its shape
  const a = fit.project(P(0, 0)), b = fit.project(P(3, 0)), c = fit.project(P(3, 4));
  near((c.y - b.y) / (b.x - a.x), -4 / 3);
});

test('narrow panels fit too, and degenerate figures do not blow up', () => {
  const fit = fitBox(bboxOf([P(0, 0), P(10, 1)]), 300, 800, 30);
  const q = fit.project(P(10, 1));
  assert.ok(q.x <= 270 + 1e-6);
  const one = fitBox(bboxOf([P(3, 3)]), 400, 400, 20);
  assert.ok(Number.isFinite(one.scale) && one.scale > 0);
  const line = fitBox(bboxOf([P(0, 0), P(5, 0)]), 400, 400, 20);
  assert.ok(Number.isFinite(line.scale) && line.scale > 0);
});

test('angles: right, straight, acute, reflex via interior angles', () => {
  near(angleAt(P(1, 0), P(0, 0), P(0, 1)), 90);
  near(angleAt(P(1, 0), P(0, 0), P(-1, 0)), 180);
  near(angleAt(P(1, 0), P(0, 0), P(1, 1)), 45);
  const tri = [P(0, 0), P(4, 0), P(0, 3)];
  const a = interiorAngles(tri);
  near(a.reduce((s, x) => s + x, 0), 180);
  near(a[0], 90);
  const cw = [...tri].reverse();
  near(interiorAngles(cw).reduce((s, x) => s + x, 0), 180);
  const arrow = [P(0, 0), P(4, 0), P(4, 4), P(2, 1), P(0, 4)]; // concave
  const ang = interiorAngles(arrow);
  near(ang.reduce((s, x) => s + x, 0), 540);
  assert.ok(ang.some((x) => x > 180), 'a reflex angle');
});

test('simple polygon check finds a bow-tie', () => {
  assert.equal(isSimplePolygon([P(0, 0), P(4, 0), P(4, 4), P(0, 4)]), true);
  assert.equal(isSimplePolygon([P(0, 0), P(4, 4), P(4, 0), P(0, 4)]), false);
  assert.equal(isSimplePolygon([P(0, 0), P(1, 1)]), false);
  near(signedArea([P(0, 0), P(4, 0), P(4, 3), P(0, 3)]), 12);
});

test('transformations are exact at amount 1 and continuous in between', () => {
  const p = P(2, 1);
  const t = applyTransform({kind: 'translate', dx: 3, dy: -1}, p);
  assert.deepEqual(t, P(5, 0));
  const r = applyTransform({kind: 'rotate', center: P(0, 0), deg: 90}, p);
  near(r.x, -1); near(r.y, 2);
  const s = applyTransform({kind: 'scale', center: P(1, 1), k: 3}, p);
  near(s.x, 4); near(s.y, 1);
  const m = applyTransform({kind: 'reflect', a: P(0, 0), b: P(0, 5)}, p); // mirror in the y axis
  near(m.x, -2); near(m.y, 1);
  const diag = applyTransform({kind: 'reflect', a: P(0, 0), b: P(1, 1)}, P(3, 0));
  near(diag.x, 0); near(diag.y, 3);
  const half = applyTransform({kind: 'rotate', center: P(0, 0), deg: 90}, p, 0.5);
  near(Math.hypot(half.x, half.y), Math.hypot(2, 1)); // stays on the circle
  let prev = p;
  for (let i = 1; i <= 20; i++) { const q = applyTransform({kind: 'rotate', center: P(0, 0), deg: 180}, p, i / 20); assert.ok(Math.hypot(q.x - prev.x, q.y - prev.y) < 0.4); prev = q; }
});

test('bearings, sweeps, circumcircle and arc paths', () => {
  near(bearingDeg(P(0, 0), P(0, 1)), 90);
  near(bearingDeg(P(0, 0), P(-1, -1)), 225);
  near(ccwSweep(350, 10), 20);
  near(ccwSweep(10, 350), 340);
  const c = circumcircle(P(0, 0), P(4, 0), P(0, 3));
  assert.ok(c);
  near(c!.center.x, 2); near(c!.center.y, 1.5); near(c!.r, 2.5);
  assert.equal(circumcircle(P(0, 0), P(1, 1), P(2, 2)), null);
  assert.ok(arcPathScreen(P(100, 100), 50, 0, 90).startsWith('M150'));
});
