import assert from 'node:assert/strict';
import test from 'node:test';
import {cellCentre, cubeSlot, layerSizes, planUnitCubes, verifyUnitCubes} from './unit-cubes-plan.ts';
import {meta} from './unit-cubes.meta.ts';
import {validateParams} from '../../../params.ts';

test('a full block has l x w x h distinct cells, filled layer by layer', () => {
  const plan = planUnitCubes({length: 4, width: 3, height: 2});
  assert.equal(plan.count, 24); assert.equal(plan.volume, 24); assert.equal(plan.layers, 2); assert.ok(plan.full);
  const cells = new Set<string>();
  let lastLayer = 0;
  for (let i = 0; i < plan.count; i++) {
    const s = cubeSlot(plan, i);
    assert.ok(s.x >= 0 && s.x < 4 && s.z >= 0 && s.z < 3 && s.y >= 0 && s.y < 2);
    assert.ok(s.layer >= lastLayer, 'layers fill bottom to top');
    lastLayer = s.layer;
    cells.add(`${s.x},${s.y},${s.z}`);
  }
  assert.equal(cells.size, 24);
  assert.deepEqual(layerSizes(plan), [12, 12]);
});

test('a partly filled block (packing): the last layer is partial and no cube floats', () => {
  const plan = planUnitCubes({length: 3, width: 3, height: 3, count: 14});
  assert.equal(plan.layers, 2); assert.ok(!plan.full); assert.equal(plan.volume, 27);
  assert.deepEqual(layerSizes(plan), [9, 5]);
  for (let i = 0; i < plan.count; i++) { const s = cubeSlot(plan, i); if (s.y > 0) assert.ok(i - plan.perLayer >= 0, 'a cube above has one below it'); }
});

test('cells are centred on the vertical axis and rest on the ground', () => {
  const plan = planUnitCubes({length: 4, width: 2, height: 1});
  const xs = Array.from({length: plan.count}, (_, i) => cellCentre(plan, cubeSlot(plan, i)));
  assert.equal(Math.min(...xs.map((c) => c[0])), -1.5); assert.equal(Math.max(...xs.map((c) => c[0])), 1.5);
  assert.equal(Math.min(...xs.map((c) => c[1])), 0.5);
  assert.equal(Math.min(...xs.map((c) => c[2])), -0.5);
});

test('validation: sizes, cube limit, count and layer cues', () => {
  assert.equal(verifyUnitCubes({length: 4, width: 3, height: 2}).length, 0);
  assert.ok(verifyUnitCubes({length: 0, width: 3, height: 2}).length > 0);
  assert.ok(verifyUnitCubes({length: 13, width: 3, height: 2}).length > 0);
  assert.ok(verifyUnitCubes({length: 12, width: 12, height: 12}).some((i) => /more than/.test(i.message)));
  assert.ok(verifyUnitCubes({length: 2, width: 2, height: 2, count: 9}).some((i) => i.path === 'count'));
  assert.ok(verifyUnitCubes({length: 2, width: 2, height: 2, layerAt: [{ms: 0}, {ms: 1}, {ms: 2}]}).some((i) => i.path === 'layerAt'));
  assert.throws(() => planUnitCubes({length: 20, width: 1, height: 1}));
});

test('every example validates against the schema and passes verify', () => {
  for (const ex of meta.examples) {
    assert.deepEqual(validateParams(meta.params, ex.params), [], ex.name);
    assert.deepEqual(meta.verify!(ex.params), [], ex.name);
  }
  assert.ok(validateParams(meta.params, {length: 2, width: 2, height: 2, color: 'x'}).length > 0, 'unknown parameter rejected');
});
