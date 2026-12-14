import assert from 'node:assert/strict';
import test from 'node:test';
import {validateParams} from '../../params.ts';
import meta from './meta.ts';

const comp = (id: string) => meta.components.find((c) => c.id === id)!;
const errors = (id: string, params: unknown) => (comp(id).verify?.(params as never) ?? []).filter((i) => i.level === 'error');

test('every example of every maths component fits its schema and passes its own verify', () => {
  assert.ok(meta.components.length >= 6);
  for (const c of meta.components) {
    assert.ok(c.examples.length >= 2, `${c.id} has examples`);
    for (const ex of c.examples) {
      assert.deepEqual(validateParams(c.params, ex.params).filter((i) => i.level === 'error'), [], `${c.id}/${ex.name} schema`);
      assert.deepEqual((c.verify?.(ex.params as never) ?? []).filter((i) => i.level === 'error'), [], `${c.id}/${ex.name} verify`);
    }
  }
});

test('component ids are namespaced and the guidance is written', () => {
  for (const c of meta.components) assert.match(c.id, /^maths\.[a-z_]+$/);
  assert.ok(!/TODO/.test(meta.guidance));
  for (const c of meta.components) assert.ok(meta.guidance.includes(c.id), `guidance mentions ${c.id}`);
});

test('a wrong stated fraction result is caught', () => {
  assert.equal(errors('maths.fraction_operation', {a: '3/4', b: '1/6', op: '+', result: '11/12'}).length, 0);
  assert.ok(errors('maths.fraction_operation', {a: '3/4', b: '1/6', op: '+', result: '10/12'}).length > 0);
});

test('a wrong jump label on the number line is caught', () => {
  const base = {min: '0', max: '2'};
  assert.equal(errors('maths.number_line', {...base, jumps: [{from: '1/2', to: '5/4', label: '+3/4'}]}).length, 0);
  assert.ok(errors('maths.number_line', {...base, jumps: [{from: '1/2', to: '5/4', label: '+1/2'}]}).length > 0);
});

test('a broken step in an equation chain is caught, a valid one is not', () => {
  assert.equal(errors('maths.equation_steps', {steps: [{eq: '2x + 3 = 11'}, {eq: '2x = 8', op: 'Subtract 3'}, {eq: 'x = 4', op: 'Divide by 2'}]}).length, 0);
  assert.ok(errors('maths.equation_steps', {steps: [{eq: '2x + 3 = 11'}, {eq: '2x = 14', op: 'Subtract 3'}, {eq: 'x = 7', op: 'Divide by 2'}]}).length > 0);
  assert.ok(errors('maths.equation_steps', {}).length > 0);
  assert.ok(errors('maths.equation_steps', {equation: 'x^2 = 4'}).length > 0);
});

test('worked steps: a false line and a false continuation are caught', () => {
  assert.equal(errors('maths.worked_steps', {lines: [{math: '3/4 + 1/6'}, {math: '= 9/12 + 2/12'}, {math: '= 11/12'}]}).length, 0);
  assert.ok(errors('maths.worked_steps', {lines: [{math: '3/4 + 1/6'}, {math: '= 9/12 + 2/12'}, {math: '= 10/12'}]}).length > 0);
  assert.ok(errors('maths.worked_steps', {lines: [{math: '2 + 2 = 5'}]}).length > 0);
  assert.ok(errors('maths.worked_steps', {lines: [{math: '= 4'}]}).length > 0);
  assert.ok(errors('maths.worked_steps', {lines: [{math: '1 + 1', text: 'both'}]}).length > 0);
});

test('typeset rejects text that is not maths and a false numeric claim', () => {
  assert.ok(errors('maths.typeset', {expr: '3 + + )'}).length > 0);
  assert.ok(errors('maths.typeset', {expr: '7 × 8 = 54'}).length > 0);
  assert.equal(errors('maths.typeset', {expr: '7 × 8 = 56'}).length, 0);
});

test('schema validation rejects out-of-range and unknown parameters', () => {
  const nl = comp('maths.number_line').params;
  assert.ok(validateParams(nl, {min: '0', max: '2', nonsense: 1}).length > 0);
  const ws = comp('maths.worked_steps').params;
  assert.ok(validateParams(ws, {lines: []}).length > 0);
  assert.ok(validateParams(ws, {lines: [{math: '1+1'}], lineGapMs: 5}).length > 0);
});
