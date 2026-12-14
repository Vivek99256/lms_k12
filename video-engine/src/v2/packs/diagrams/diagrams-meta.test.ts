import assert from 'node:assert/strict';
import test from 'node:test';
import meta from './meta.ts';
import {validateParams} from '../../params.ts';
import {BASE_INTENTS} from '../../types.ts';

const byId = Object.fromEntries(meta.components.map((c) => [c.id, c]));
const errorsOf = (id: string, params: unknown) => (byId[id].verify?.(params as never) ?? []).filter((i) => i.level === 'error');

test('the pack lists its components with stable ids and valid intents', () => {
  assert.ok(meta.components.length >= 8);
  const seen = new Set<string>();
  for (const c of meta.components) {
    assert.ok(/^diagrams\.[a-z_]+$/.test(c.id), c.id);
    assert.ok(!seen.has(c.id), `${c.id} is unique`);
    seen.add(c.id);
    assert.ok(c.examples.length >= 1, `${c.id} has an example`);
    assert.ok(c.intents.length >= 1);
    for (const i of c.intents) assert.ok((BASE_INTENTS as readonly string[]).includes(i), `${c.id} intent ${i}`);
    assert.equal(c.title, c.title.charAt(0).toUpperCase() + c.title.slice(1), 'sentence case title');
  }
  assert.ok(!meta.guidance.includes('TODO'), 'guidance is written');
  for (const c of meta.components) assert.ok(meta.guidance.includes(c.id.replace('diagrams.', '')) || meta.guidance.includes(c.title.toLowerCase()), `guidance mentions ${c.id}`);
});

test('every example passes its own schema and verify, and has a natural duration', () => {
  for (const c of meta.components) for (const ex of c.examples) {
    assert.deepEqual(validateParams(c.params, ex.params), [], `${c.id}/${ex.name} schema`);
    assert.deepEqual((c.verify?.(ex.params) ?? []).filter((i) => i.level === 'error'), [], `${c.id}/${ex.name} verify`);
    assert.ok(c.naturalMs && c.naturalMs(ex.params) > 500, `${c.id}/${ex.name} natural duration`);
  }
});

test('the schemas reject unknown and malformed parameters', () => {
  for (const c of meta.components) {
    assert.ok(validateParams(c.params, {...(c.examples[0].params as object), notAParameter: 1}).length > 0, `${c.id} rejects unknown keys`);
    assert.ok(validateParams(c.params, 'nope').length > 0, `${c.id} rejects a non-object`);
  }
  assert.ok(validateParams(byId['diagrams.flow'].params, {kind: 'process', nodes: []}).length > 0, 'flow needs nodes');
  assert.ok(validateParams(byId['diagrams.timeline'].params, {events: []}).length > 0, 'timeline needs events');
});

test('verify catches content problems', () => {
  assert.ok(errorsOf('diagrams.flow', {kind: 'process', nodes: [{id: 'a', label: 'One'}, {id: 'a', label: 'Two'}]}).length > 0, 'duplicate flow ids');
  assert.ok(errorsOf('diagrams.flow', {kind: 'process', nodes: [{id: 'a', label: 'One'}, {id: 'b', label: 'Two'}], edges: [{from: 'a', to: 'zzz'}]}).length > 0, 'unknown edge target');
  assert.ok(errorsOf('diagrams.timeline', {events: [{label: 'A', pos: 1}, {label: 'B'}]}).length > 0, 'pos on some events only');
  assert.ok(errorsOf('diagrams.timeline', {events: [{label: 'A', pos: 5, to: 2}, {label: 'B', pos: 6}]}).length > 0, 'span ends before it starts');
  assert.ok(errorsOf('diagrams.array_blocks', {mode: 'array', rows: 30, cols: 30}).length > 0, 'array too large');
  assert.ok(errorsOf('diagrams.array_blocks', {mode: 'array', rows: 3, cols: 4, partition: {axis: 'rows', at: 9}}).length > 0, 'partition out of range');
  assert.ok(errorsOf('diagrams.labeled_diagram', {viewBox: [100, 100], shapes: [{id: 'a', kind: 'circle', x: 1, y: 1, r: 5}, {id: 'a', kind: 'circle', x: 2, y: 2, r: 5}], parts: [{label: 'x', id: 'a'}]}).length > 0, 'duplicate shape ids');
  assert.ok(errorsOf('diagrams.labeled_diagram', {viewBox: [100, 100], shapes: [{id: 'a', kind: 'circle', x: 1, y: 1, r: 5}], parts: [{label: 'x', id: 'missing'}]}).length > 0, 'part refers to a missing shape');
});
