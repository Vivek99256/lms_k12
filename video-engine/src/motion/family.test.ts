import assert from 'node:assert/strict';
import test from 'node:test';
import {deriveMotionPlan} from './derive.ts';

const scene = (template: string, params: Record<string, unknown>, beats: string[] = [], title = '', texts: string[] = []) => ({template, title, params, beats, texts});

test('a labelled diagram with a distance becomes a place with a tape and, when a compass word is present, a direction', () => {
  const p = deriveMotionPlan(scene('labeled_diagram', {subject: 'Describing Position', parts: [{label: 'Reference Point', note: 'origin'}, {label: 'Distance', note: '20 metres from the origin'}, {label: 'Direction', note: 'East of the school building'}]}, ['Draw a 20m line to the right']));
  assert.deepEqual(p?.kind === 'labeled' && [p.distance, p.unit, p.direction, p.parts.length], [20, 'm', 'East', 3]);
  const none = deriveMotionPlan(scene('labeled_diagram', {parts: [{label: 'A', note: ''}, {label: 'B', note: ''}]}, []));
  assert.equal(none, null, 'no distance in the words: not drawn');
});

test('a comparison of two viewpoints needs both sides and a train', () => {
  const side = (h: string) => ({heading: h, items: ['Reference: x', 'Position: y']});
  const p = deriveMotionPlan(scene('comparison', {left: side('Observer'), right: side('Passenger')}, ['Train moves past platform']));
  assert.deepEqual(p?.kind === 'comparison' && [p.left.heading, p.right.items.length], ['Observer', 2]);
  assert.equal(deriveMotionPlan(scene('comparison', {left: side('Observer')}, ['Train moves'])), null);
});

test('a straight-line convention takes its clock times and marker from the beats', () => {
  const beats = ['Highlight origin O', 'Show plus signs right and minus signs left', 'Display a digital clock frozen at 4 seconds', 'Animate a progress bar from 4 to 10 seconds', 'Label a point as positive 5 metres'];
  const p = deriveMotionPlan(scene('animated_illustration', {subject: 'Straight Line Convention', items: [{label: 'Origin O', note: ''}, {label: 'Positive (+)', note: ''}, {label: 'Negative (-)', note: ''}]}, beats));
  assert.deepEqual(p?.kind === 'numberline' && [p.clock, p.marker], [{from: 4, to: 10}, {value: 5, unit: 'm'}]);
  const neg = deriveMotionPlan(scene('animated_illustration', {items: [{label: 'Origin O', note: ''}, {label: 'Positive (+)', note: ''}, {label: 'Negative (-)', note: ''}]}, ['Label a point as negative 3 metres']));
  assert.deepEqual(neg?.kind === 'numberline' && neg.marker, {value: -3, unit: 'm'});
});

test('a model simplification reads its jet text, formula and unit from the scene', () => {
  const p = deriveMotionPlan(scene('model_simplification', {real_thing: 'A Moving Vehicle', details_removed: ['Engine noise'], details_kept: ['Change in velocity']}, ['Text overlay: Rate of Change of Velocity', 'Show jet with text: 900 km/h, Acceleration = 0'], 'Defining Acceleration', ['Acceleration = Change in Velocity / Time', 'Steady Speed = 0 Acceleration', 'Unit: m/s² or m s⁻²']));
  assert.ok(p?.kind === 'model');
  if (p?.kind === 'model') {
    assert.deepEqual(p.formula, {lhs: 'Acceleration', num: 'Change in Velocity', den: 'Time'});
    assert.deepEqual(p.jet, ['900 km/h', 'Acceleration = 0']);
    assert.equal(p.overlay, 'Rate of Change of Velocity');
    assert.equal(p.unit, 'm s⁻²');
    assert.equal(p.note, 'Steady Speed = 0 Acceleration');
  }
  assert.equal(deriveMotionPlan(scene('model_simplification', {real_thing: 'A Cell', details_kept: ['x']}, [])), null, 'not a vehicle: not drawn');
});

test('a cause with effects about a vehicle is a cause scene; one without acceleration is not', () => {
  const p = deriveMotionPlan(scene('cause_effect', {cause: 'Change in Velocity', effects: ['Speeding up', 'Slowing down', 'Turning']}, ['Show truck with a forward velocity arrow', 'Flip acceleration arrow backward', 'Text overlay: Negative Acceleration'], '', ['Constant Acceleration']));
  assert.deepEqual(p?.kind === 'cause' && [p.effects.length, p.overlay, p.graphNote], [3, 'Negative Acceleration', 'Constant Acceleration']);
  assert.equal(deriveMotionPlan(scene('cause_effect', {cause: 'x', effects: ['a', 'b']}, ['Show a truck'])), null);
});

test('a sorting board about stopping wins over the plain braking scene and carries its equation', () => {
  const p = deriveMotionPlan(scene('whiteboard_sort', {question: 'What determines stopping distance?', keep: ['Initial Speed u'], ignore: ['Car Color']}, ['Show car braking with long skid marks'], 'Stopping Distance Logic', ['v² = u² + 2as', 'v = 0', 's ∝ u²']));
  assert.deepEqual(p?.kind === 'sort' && [p.equation, p.proportion, p.stopLabel, p.keep.length, p.ignore.length], ['v² = u² + 2as', 's ∝ u²', 'v = 0', 1, 1]);
  assert.equal(deriveMotionPlan(scene('whiteboard_sort', {question: 'q', keep: ['a'], ignore: []}, ['Show car braking']))?.kind, 'braking', 'nothing to ignore: the plain braking scene, not an empty board');
});
