import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitStart, revealFrame} from './beat-items.ts';

const beats = [
  {frame: 100, action: 'First two appear', items: [1, 2]},
  {frame: 400, action: 'Third appears', items: [3]},
  {frame: 900, action: 'Answer', reveal: true},
];

test('named items start at their beat and are staggered inside one beat', () => {
  assert.equal(explicitStart('process_flow', beats, 0, 30), 100);
  assert.equal(explicitStart('process_flow', beats, 1, 30), 109);
  assert.equal(explicitStart('process_flow', beats, 2, 30), 400);
});

test('an item no beat names, or a template without a main list, falls back to the even spread', () => {
  assert.equal(explicitStart('process_flow', beats, 3, 30), null);
  assert.equal(explicitStart('comparison', beats, 0, 30), null);
  assert.equal(explicitStart('process_flow', [{frame: 50, action: 'x'}], 0, 30), null);
});

test('cause_effect keeps the cause in slot 0 and effects from slot 1', () => {
  const b = [{frame: 60, action: 'cause', items: [0]}, {frame: 200, action: 'effect one', items: [1]}];
  assert.equal(explicitStart('cause_effect', b, 0, 30), 60);
  assert.equal(explicitStart('cause_effect', b, 1, 30), 200);
});

test('the answer is never revealed before the thinking time has passed', () => {
  assert.equal(revealFrame(beats, 500), 900);
  assert.equal(revealFrame(beats, 1200), 1200);
  assert.equal(revealFrame([{frame: 10, action: 'a'}], 500), null);
});
