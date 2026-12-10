import assert from 'node:assert/strict';
import test from 'node:test';
import {equationItems, layoutOrigins, planFractions, sceneBox, solveFrame, verifyFractions, type Progress} from './fraction-plan.ts';

const P = (o: Partial<Progress> = {}): Progress => ({enter: 1, split: 1, shade: 1, reslice: 0, move: 0, join: 0, ...o});
const shadedCount = (pieces: ReturnType<typeof solveFrame>, idPrefix: string) => pieces.filter((p) => p.id.startsWith(idPrefix) && p.roleB !== 'plain' && p.roleB !== 'ghost').length;

test('parameter validation catches wrong content', () => {
  assert.equal(verifyFractions({parts: 4, shaded: 3}).length, 0);
  assert.ok(verifyFractions({parts: 4, shaded: 5}).some((i) => i.path === 'shaded'));
  assert.ok(verifyFractions({parts: 0, shaded: 0}).some((i) => i.path === 'parts'));
  assert.ok(verifyFractions({parts: 4, shaded: 1, operation: 'add'}).some((i) => i.path === 'second'));
  assert.ok(verifyFractions({parts: 4, shaded: 3, operation: 'add', second: {parts: 4, shaded: 2}}).some((i) => /more than one whole/.test(i.message)), 'sum above one whole');
  assert.ok(verifyFractions({parts: 4, shaded: 1, operation: 'subtract', second: {parts: 4, shaded: 2}}).some((i) => /more than is there/.test(i.message)));
  assert.ok(verifyFractions({parts: 4, shaded: 1, operation: 'add', whole: 'bar', second: {parts: 4, shaded: 1, whole: 'cylinder'}}).some((i) => i.path === 'second.whole'));
  assert.ok(verifyFractions({parts: 4, shaded: 1, operation: 'equivalent', second: {parts: 6}}).length > 0, '6 is not a multiple or factor of 4');
  assert.ok(verifyFractions({parts: 3, shaded: 1, operation: 'equivalent', second: {parts: 6, shaded: 3}}).some((i) => i.path === 'second.shaded'), '3/6 is not 1/3');
  assert.equal(verifyFractions({parts: 4, shaded: 2, operation: 'equivalent', second: {parts: 2, shaded: 1}}).length, 0, 'simplifying: 2/4 = 1/2');
});

test('unlike denominators are re-sliced to the exact common number of parts', () => {
  const plan = planFractions({parts: 4, shaded: 3, operation: 'add', second: {parts: 6, shaded: 1}});
  assert.equal(plan.objs[0].L, 12); assert.equal(plan.objs[1].L, 12);
  assert.equal(plan.objs[0].kL, 9); assert.equal(plan.objs[1].kL, 2);
  assert.deepEqual(plan.result, {n: 11, d: 12});
  assert.ok(plan.reslices);
});

test('like denominators are not re-sliced', () => {
  const plan = planFractions({parts: 8, shaded: 3, operation: 'add', second: {parts: 8, shaded: 2}});
  assert.ok(!plan.reslices);
  assert.deepEqual(plan.result, {n: 5, d: 8});
});

test('compare gives the exact relation', () => {
  const rel = (a: [number, number], b: [number, number]) => planFractions({parts: a[1], shaded: a[0], operation: 'compare', second: {parts: b[1], shaded: b[0]}}).relation;
  assert.equal(rel([2, 3], [3, 4]), '<');
  assert.equal(rel([3, 4], [2, 3]), '>');
  assert.equal(rel([1, 2], [2, 4]), '=');
});

test('equivalent: same amount of the whole shaded after re-slicing', () => {
  const plan = planFractions({parts: 3, shaded: 2, operation: 'equivalent', second: {parts: 12}});
  const o = plan.objs[0];
  assert.equal(o.L, 12); assert.equal(o.kL, 8);
  const mid = solveFrame(plan, P({reslice: 0.5}));
  assert.equal(mid.length, 12);
  assert.equal(shadedCount(mid, '0:'), 8);
  assert.equal(solveFrame(plan, P({reslice: 0})).length, 3, 'before re-slicing the three coarse parts are drawn');
  assert.equal(solveFrame(plan, P({reslice: 1})).length, 12);
  const items = equationItems(plan, P({reslice: 1}));
  assert.deepEqual(items.filter((i) => i.kind === 'frac').map((i) => i.kind === 'frac' ? `${i.n}/${i.d}` : ''), ['2/3', '8/12']);
});

test('equivalent can also simplify (merge): 4 parts back to 2', () => {
  const plan = planFractions({parts: 4, shaded: 2, operation: 'equivalent', second: {parts: 2}});
  assert.equal(solveFrame(plan, P({reslice: 0})).length, 4);
  assert.equal(solveFrame(plan, P({reslice: 0.5})).length, 4);
  const end = solveFrame(plan, P({reslice: 1}));
  assert.equal(end.length, 2);
  assert.equal(shadedCount(end, '0:'), 1);
});

test('add: shaded parts of B land exactly in the free slots of A and the amount is conserved', () => {
  const plan = planFractions({parts: 8, shaded: 3, operation: 'add', second: {parts: 8, shaded: 2}});
  const before = solveFrame(plan, P({move: 0}));
  assert.equal(shadedCount(before, '0:'), 3); assert.equal(shadedCount(before, '1:'), 2);
  const done = solveFrame(plan, P({move: 1, join: 1}));
  const mine = done.filter((p) => p.id.startsWith('0:') && p.opacity > 0.01);
  const travel = done.filter((p) => p.id.startsWith('m:'));
  assert.equal(travel.length, 2);
  assert.equal(shadedCount(mine, '0:') + travel.length, 5, 'result 5/8');
  // the arrivals sit exactly at the assembled slots 3 and 4 of A (join=1 -> no explosion)
  const origins = layoutOrigins(plan);
  const slot = (i: number) => solveFrame(plan, P({move: 0, join: 1})).find((p) => p.id === `0:8:${i}`)!;
  travel.forEach((t, k) => {
    const s = slot(3 + k);
    // a slab arrival is the piece moved by +kA*W/n; compare its translated centre with the slot's centre through the shift used by the piece geometry
    assert.ok(Math.abs(t.pos[1] - s.pos[1]) < 1e-9 && Math.abs(t.pos[2] - s.pos[2]) < 1e-9, 'same height and depth');
    assert.ok(origins[0][0] === s.pos[0], 'slot pieces sit at the object origin when joined');
  });
});

test('subtract removes the right number of shaded parts (ghosted)', () => {
  const plan = planFractions({parts: 6, shaded: 5, operation: 'subtract', second: {parts: 6, shaded: 2}});
  assert.deepEqual(plan.result, {n: 3, d: 6});
  const end = solveFrame(plan, P({move: 1}));
  assert.equal(end.filter((p) => p.id.startsWith('0:') && p.roleB === 'ghost').length, 2);
});

test('the scene box contains every piece position at full explosion', () => {
  const plan = planFractions({whole: 'cylinder', parts: 6, shaded: 2, operation: 'compare', second: {parts: 4, shaded: 1, whole: 'sphere'}});
  const box = sceneBox(plan);
  for (const p of solveFrame(plan, P({reslice: 1, move: 1}))) {
    assert.ok(p.pos[0] > box.min[0] - 1.2 && p.pos[0] < box.max[0] + 1.2, `x ${p.pos[0]} in ${box.min[0]}..${box.max[0]}`);
    assert.ok(p.pos[1] < box.max[1] + 0.1);
  }
});

test('no piece is drawn when the object has not entered (opacity 0) and the drop is continuous', () => {
  const plan = planFractions({parts: 4, shaded: 1});
  for (const p of solveFrame(plan, P({enter: 0}))) assert.equal(p.opacity, 0);
  const a = solveFrame(plan, P({enter: 0.5})), b = solveFrame(plan, P({enter: 0.51}));
  a.forEach((p, i) => assert.ok(Math.abs(p.pos[1] - b[i].pos[1]) < 0.05));
});

test('add (every kind of whole): an arriving part is geometrically identical to the slot it lands in', async () => {
  const {buildPart} = await import('./geometry.ts');
  const {rotY} = await import('../lib/vec.ts');
  for (const whole of ['bar', 'cube', 'cylinder', 'sphere'] as const) {
    const plan = planFractions({whole, parts: 6, shaded: 2, operation: 'add', second: {parts: 6, shaded: 3}});
    const end = solveFrame(plan, P({move: 1, join: 0.4}));
    const slots = end.filter((p) => p.id.startsWith('0:'));
    const travel = end.filter((p) => p.id.startsWith('m:'));
    assert.equal(travel.length, 3);
    travel.forEach((t, k) => {
      const dest = slots.find((s) => s.i === 2 + k)!;
      const a = buildPart(whole, t.n, t.i).positions, b = buildPart(whole, dest.n, dest.i).positions;
      const world = (pos: number[], ry: number, v: number[]) => { const r = rotY([v[0], v[1], v[2]], ry); return [r[0] + pos[0], r[1] + pos[1], r[2] + pos[2]]; };
      // vertex sets must coincide (travel arc is zero at move = 1 -> same height)
      for (let q = 0; q < a.length; q += 3) {
        const w = world(t.pos, t.rotY, [a[q], a[q + 1], a[q + 2]]);
        let best = Infinity;
        for (let u = 0; u < b.length; u += 3) { const d = world(dest.pos, dest.rotY, [b[u], b[u + 1], b[u + 2]]); best = Math.min(best, Math.hypot(w[0] - d[0], w[1] - d[1], w[2] - d[2])); }
        assert.ok(best < 1e-6, `${whole} arrival ${k} vertex ${q / 3} is ${best} away`);
      }
    });
  }
});
