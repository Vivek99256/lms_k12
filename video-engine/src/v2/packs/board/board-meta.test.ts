import assert from 'node:assert/strict';
import test from 'node:test';
import meta from './meta.ts';
import {validateParams, toJsonSchema} from '../../params.ts';
import {BASE_INTENTS} from '../../types.ts';

test('the board pack lists its four components with stable ids', () => {
  assert.deepEqual(meta.components.map((c) => c.id), ['board.write', 'board.mark', 'board.text', 'board.keypoints']);
  for (const c of meta.components) {
    assert.ok(c.id.startsWith('board.'));
    assert.ok(c.version >= 1);
    assert.ok(c.examples.length >= 1, `${c.id} has an example`);
    assert.ok(c.intents.length >= 1);
    for (const i of c.intents) assert.ok((BASE_INTENTS as readonly string[]).includes(i), `${c.id} intent ${i}`);
    assert.ok(typeof c.title === 'string' && c.title === c.title.charAt(0).toUpperCase() + c.title.slice(1), 'sentence case title');
  }
});

test('every example passes its own schema and its own verify without errors', () => {
  for (const c of meta.components) for (const ex of c.examples) {
    assert.deepEqual(validateParams(c.params, ex.params), [], `${c.id}/${ex.name} schema`);
    const errors = (c.verify?.(ex.params) ?? []).filter((i) => i.level === 'error');
    assert.deepEqual(errors, [], `${c.id}/${ex.name} verify`);
    assert.ok(c.naturalMs && c.naturalMs(ex.params) > 500, `${c.id}/${ex.name} natural duration`);
  }
});

test('the schema rejects bad parameters', () => {
  const byId = Object.fromEntries(meta.components.map((c) => [c.id, c]));
  assert.ok(validateParams(byId['board.write'].params, {lines: []}).length > 0, 'write needs a line');
  assert.ok(validateParams(byId['board.write'].params, {lines: [{text: ''}]}).length > 0, 'empty text');
  assert.ok(validateParams(byId['board.write'].params, {lines: [{text: 'a'}], marks: [{kind: 'wiggle', line: 0}]}).length > 0, 'unknown mark kind');
  assert.ok(validateParams(byId['board.keypoints'].params, {points: [{text: 'one'}]}).length > 0, 'keypoints needs two points');
  assert.ok(validateParams(byId['board.keypoints'].params, {points: Array.from({length: 7}, () => ({text: 'x'}))}).length > 0, 'keypoints allows six');
  assert.ok(validateParams(byId['board.mark'].params, {marks: [{kind: 'circle', rect: {x: 0, y: 0, w: 1}}]}).length > 0, 'rect needs h');
  assert.ok(validateParams(byId['board.text'].params, {heading: 'x', unknown: 1}).length > 0, 'unknown parameter');
});

test('verify catches content problems', () => {
  const byId = Object.fromEntries(meta.components.map((c) => [c.id, c]));
  assert.ok(byId['board.write'].verify!({lines: [{text: 'a b'}], marks: [{kind: 'underline', line: 3}]}).some((i) => i.level === 'error'));
  assert.ok(byId['board.write'].verify!({lines: [{text: 'a b'}], marks: [{kind: 'underline', line: 0, from: 5}]}).some((i) => i.level === 'warning'));
  assert.ok(byId['board.mark'].verify!({marks: [{kind: 'arrow'}]}).some((i) => i.level === 'error'));
  assert.ok(byId['board.mark'].verify!({marks: [{kind: 'box'}]}).some((i) => i.level === 'error'));
  assert.ok(byId['board.mark'].verify!({marks: [{kind: 'box', rect: {x: 500, y: 2, w: 40, h: 20}}]}).some((i) => i.level === 'warning'), 'pixel values with units norm');
  assert.ok(byId['board.text'].verify!({}).some((i) => i.level === 'error'));
  assert.ok(byId['board.text'].verify!({term: 'x'}).some((i) => i.level === 'error'));
  assert.ok(byId['board.text'].verify!({body: ['a b c'], highlights: [{at: {ms: 1}, from: 1, to: 0}]}).some((i) => i.level === 'error'));
});

test('the parameter schemas convert to JSON Schema for the planner catalogue', () => {
  for (const c of meta.components) {
    const js = toJsonSchema(c.params) as {type: string; properties: Record<string, unknown>};
    assert.equal(js.type, 'object');
    assert.ok(Object.keys(js.properties).length > 0);
    assert.ok(JSON.stringify(js).length < 12000, `${c.id} schema size`);
  }
});

test('the pack guidance was written and names the components and their limits', () => {
  assert.ok(!/TODO/i.test(meta.guidance));
  assert.ok(meta.guidance.length > 400);
  for (const id of ['board.write', 'board.mark', 'board.text', 'board.keypoints']) assert.ok(meta.guidance.includes(id), `guidance mentions ${id}`);
});
