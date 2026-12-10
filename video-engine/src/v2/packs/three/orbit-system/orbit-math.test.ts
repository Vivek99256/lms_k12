import assert from 'node:assert/strict';
import test from 'node:test';
import {orbitPoints, reach, relativePosition, verifyOrbit, worldPosition, type Body} from './orbit-math.ts';
import {meta} from './orbit-system.meta.ts';
import {validateParams} from '../../../params.ts';

const bodies: Body[] = [
  {id: 'a', radius: 1},
  {id: 'p', radius: 0.3, orbit: 3, period: 1, phase: 30},
  {id: 'q', radius: 0.4, orbit: 5, period: 2.5, incline: 40},
  {id: 'm', radius: 0.1, orbit: 0.8, period: 0.2, parent: 'p'},
];
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('positions are periodic: after period/cycles of the timeline a body is back where it was', () => {
  const cycles = 3;
  for (let i = 1; i < bodies.length; i++) for (const tau of [0, 0.13, 0.41]) {
    const p = bodies[i].period ?? 1;
    // a moon also depends on its parent, so compare the position relative to the parent
    assert.ok(dist(relativePosition(bodies[i], tau, cycles), relativePosition(bodies[i], tau + p / cycles, cycles)) < 1e-9, `${bodies[i].id} at ${tau}`);
  }
});

test('positions are continuous in time, and the radius from the parent never changes', () => {
  for (let i = 0; i < bodies.length; i++) {
    let prev = worldPosition(bodies, i, 0, 2);
    for (let k = 1; k <= 400; k++) {
      const cur = worldPosition(bodies, i, k / 400, 2);
      assert.ok(dist(cur, prev) < 0.35, `${bodies[i].id} step ${k}`);
      prev = cur;
      const rel = relativePosition(bodies[i], k / 400, 2);
      assert.ok(Math.abs(Math.hypot(...rel) - (bodies[i].orbit ?? 0)) < 1e-9, 'constant distance from parent');
    }
  }
});

test('a moon follows its parent: its world position is the parent position plus its own orbit', () => {
  const tau = 0.37, w = worldPosition(bodies, 3, tau, 2), pw = worldPosition(bodies, 1, tau, 2);
  assert.ok(Math.abs(dist(w, pw) - 0.8) < 1e-9);
});

test('negative period runs the other way; inclination tilts the plane', () => {
  const fwd = relativePosition({radius: 1, orbit: 2, period: 1}, 0.1, 1), rev = relativePosition({radius: 1, orbit: 2, period: -1}, 0.1, 1);
  assert.ok(Math.abs(fwd[2] + rev[2]) < 1e-9 && Math.abs(fwd[0] - rev[0]) < 1e-9);
  const tilted = relativePosition({radius: 1, orbit: 2, incline: 90}, 0.25, 1);
  assert.ok(Math.abs(tilted[2]) < 1e-9 && Math.abs(Math.abs(tilted[1]) - 2) < 1e-9, 'a quarter turn on a vertical orbit is straight up or down');
});

test('reach and scene points contain every position the bodies can take', () => {
  assert.equal(reach(bodies, 3), 3.8);
  const pts = orbitPoints(bodies);
  const R = Math.max(...pts.map((p) => Math.hypot(p[0], p[2])));
  for (let k = 0; k <= 200; k++) for (let i = 0; i < bodies.length; i++) { const w = worldPosition(bodies, i, k / 200, 4); assert.ok(Math.hypot(w[0], w[2]) <= R + 1e-9); }
});

test('validation', () => {
  assert.deepEqual(verifyOrbit({bodies}).filter((i) => i.level === 'error'), []);
  assert.ok(verifyOrbit({bodies: []}).length > 0);
  assert.ok(verifyOrbit({bodies: [{id: 'a', radius: 1}, {id: 'a', radius: 1}]}).some((i) => /unique/.test(i.message)));
  assert.ok(verifyOrbit({bodies: [{id: 'a', radius: 1, parent: 'zz'}]}).some((i) => i.path === 'bodies[0].parent'));
  assert.ok(verifyOrbit({bodies: [{id: 'a', radius: 1, parent: 'b'}, {id: 'b', radius: 1, parent: 'a'}]}).some((i) => /loop/.test(i.message)));
  assert.ok(verifyOrbit({bodies: [{radius: 1, period: 0, orbit: 2}]}).some((i) => i.path === 'bodies[0].period'));
  assert.ok(verifyOrbit({bodies: [{radius: 1, ring: {inner: 2, outer: 1.5}}]}).some((i) => i.path === 'bodies[0].ring'));
  assert.ok(verifyOrbit({bodies: [{id: 'a', radius: 1}], highlight: [{at: {ms: 0}, body: 'nope'}]}).some((i) => i.path === 'highlight[0].body'));
});

test('every example validates against the schema and passes verify', () => {
  for (const ex of meta.examples) {
    assert.deepEqual(validateParams(meta.params, ex.params), [], ex.name);
    assert.deepEqual(meta.verify!(ex.params).filter((i) => i.level === 'error'), [], ex.name);
  }
});
