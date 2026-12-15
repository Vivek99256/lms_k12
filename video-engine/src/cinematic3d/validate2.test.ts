import test from 'node:test';
import assert from 'node:assert/strict';
import {validate} from './validate2.ts';

const ctx = {sentenceStarts: [0.3, 5, 10], durationSeconds: 15, concepts: ['Models']};
const base = () => ({
  version: 2, idea: 'a ball and a book compared', env: 'lab', transition: 'fade',
  objects: [{id: 'a', type: 'shape', shape: 'sphere', pos: [-3, 0, 0], show: {s: 0}}, {id: 'b', type: 'prop', prop: 'book', pos: [3, 0, 0], show: {s: 2}}],
  camera: [{at: {s: 0}, focus: ['all'], angle: 'front', dist: 'wide'}, {at: {s: 2}, focus: ['b'], angle: 'low', dist: 'close'}],
  guide: [{at: {s: 0}, pose: 'wave'}], events: [{at: {s: 3}, target: 'a', do: 'pulse'}],
  covers: [{concept: 'Models', objects: ['a', 'b'], at: {s: 1}}],
});

test('accepts a well-formed spec', () => {
  const r = validate(base(), ctx);
  assert.deepEqual(r.errors, []);
  assert.ok(r.spec);
});
test('rejects fields and values outside the vocabulary (nothing can carry code)', () => {
  const s = base() as Record<string, unknown>;
  (s.objects as Record<string, unknown>[])[0].onclick = 'alert(1)';
  (s.objects as Record<string, unknown>[])[1].prop = 'rocket';
  const r = validate(s, ctx);
  assert.ok(r.errors.some((e) => e.includes('unknown field "onclick"')));
  assert.ok(r.errors.some((e) => e.includes('"rocket" is not a prop')));
  assert.equal(r.spec, null);
});
test('rejects an empty opening stage (quality lint runs once structure is valid)', () => {
  const s = base();
  s.objects[0].show = {s: 3} as never; s.objects[1].show = {s: 3} as never;
  assert.ok(validate(s, ctx).errors.some((e) => e.includes('stage is empty')));
});
test('rejects concepts that no object visualises', () => {
  const s = base() as {covers: unknown[]};
  s.covers = [];
  assert.ok(validate(s, ctx).errors.some((e) => e.includes('not covered')));
});
test('rejects objects that overlap on stage', () => {
  const o = base(); o.objects[1].pos = [-3, 0, 0] as never; o.objects[1].show = {s: 0} as never;
  assert.ok(validate(o, ctx).errors.some((e) => e.includes('overlap')));
});
