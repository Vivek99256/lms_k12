import assert from 'node:assert/strict';
import test from 'node:test';
import {deriveMotionPlan} from './derive.ts';

const scene = (template: string, params: Record<string, unknown>, beats: string[] = [], title = '', texts: string[] = []) => ({template, title, params, beats, texts});

test('a scene with journey steps is a journey', () => {
  const p = deriveMotionPlan(scene('experiment_demo', {setup: ['Run 100 m east to Point A', 'Return 60 m west to Point B']}));
  assert.equal(p?.kind, 'journey');
  assert.equal(p?.kind === 'journey' && p.motion.legs.length, 2);
});

test('a forward-and-back description in the beats is a journey that returns to the start', () => {
  const p = deriveMotionPlan(scene('misconception_fix', {wrong: 'x'}, ['Show a car moving in a straight line', 'Show a person walking in a circle', 'Animate 10m forward and 10m back']));
  assert.equal(p?.kind, 'journey');
  if (p?.kind === 'journey') { assert.equal(p.motion.legs.length, 2); assert.equal(p.motion.distance, 20); assert.equal(p.motion.displacement, 0); }
});

test('a single measured move in the beats is a one-leg journey', () => {
  const p = deriveMotionPlan(scene('equation_walkthrough', {expression: 'v = s / t'}, ['Postman icon appears at origin point', 'Postman moves 40m East on grid', 'Show 40m / 20s calculation on screen']));
  assert.equal(p?.kind, 'journey');
  if (p?.kind === 'journey') assert.equal(p.motion.distance, 40);
});

test('a vehicle covering a distance in a time is a trip', () => {
  const p = deriveMotionPlan(scene('real_life_example', {scenario: 'A truck traveling 100 km in 2 hours'}));
  assert.deepEqual(p && p.kind === 'trip' ? [p.vehicle, p.distance, p.unit, p.hours] : null, ['truck', 100, 'km', 2]);
});

test('minutes become hours', () => {
  const p = deriveMotionPlan(scene('real_life_example', {scenario: 'A bus covering 30 km in 30 minutes'}));
  assert.equal(p?.kind === 'trip' && p.hours, 0.5);
});

test('a braking vehicle is braking', () => {
  assert.equal(deriveMotionPlan(scene('concept_intro', {question: "Why can't a moving car stop instantly?"}, ['Yellow cone appears and brake lights flash'], 'The Mystery of Braking Distance'))?.kind, 'braking');
});

test('graph scenes pick position, velocity or build from their labels and steps', () => {
  const pos = deriveMotionPlan(scene('graph_trend', {x_label: 'Time (seconds)', y_label: 'Position (metres)', shape: 'Straight line'}));
  const vel = deriveMotionPlan(scene('graph_trend', {x_label: 'Time (s)', y_label: 'Velocity (m/s)', shape: 'Linear upward slope'}));
  const build = deriveMotionPlan(scene('process_flow', {steps: ['Draw Perpendicular Axes', 'Assign Time to X-axis', 'Plot Data Points']}));
  assert.equal(pos?.kind === 'graph' && pos.graph.mode, 'position');
  assert.equal(vel?.kind === 'graph' && vel.graph.mode, 'velocity');
  assert.equal(build?.kind === 'graph' && build.graph.mode, 'build');
});

test('a scene no rule recognises is not drawn as a cartoon', () => {
  assert.equal(deriveMotionPlan(scene('knowledge_check', {question: 'Which is a vector?'}, ['Show options'])), null);
  assert.equal(deriveMotionPlan(scene('process_flow', {steps: ['Mix', 'Heat', 'Cool']})), null);
});

test('deriving is deterministic', () => {
  const s = scene('real_life_example', {scenario: 'A truck traveling 100 km in 2 hours'});
  assert.deepEqual(deriveMotionPlan(s), deriveMotionPlan(structuredClone(s)));
});

test('free fall, circles and equations are recognised from their own words', () => {
  const fall = deriveMotionPlan(scene('animated_illustration', {subject: 'Free Fall Acceleration', items: [{label: 'Gravity (g)', note: '9.8 metres per second squared'}]}, ['Ball released from hand at top.', "Text 'g = 9.8 m/s²' fades in."]));
  assert.deepEqual(fall?.kind === 'falling' && [fall.g, fall.items[0]], [9.8, 'Gravity (g)']);
  const circle = deriveMotionPlan(scene('cycle', {steps: ['Distance = 2πR', 'Displacement = 0']}, ['Draw circle with radius R equals 5m']));
  assert.deepEqual(circle?.kind === 'circle' && [circle.radius, circle.unit], [5, 'm']);
  const eq = deriveMotionPlan(scene('equation_walkthrough', {expression: 'v = u + at', terms: [{label: 'v', note: 'Final velocity'}]}, ['Show bike icon moving from 2 m/s to 5 m/s', 'Display calculation: 2 + (1 × 3) = 5']));
  assert.deepEqual(eq?.kind === 'equation' && eq.demo, {kind: 'speedup', u: 2, v: 5, a: 1, t: 3});
  const two = deriveMotionPlan(scene('equation_walkthrough', {expression: 's = ut + ½at²  &  v² = u² + 2as'}, ['Animate a car braking with a red s distance arrow']));
  assert.deepEqual(two?.kind === 'equation' && [two.rows.length, two.demo?.kind], [2, 'brake']);
});

test('a car on a circular track with no radius or circumference stays unrecognised', () => {
  assert.equal(deriveMotionPlan(scene('cause_effect', {cause: 'x'}, ['Show car on a circular track with inward arrow'])), null);
  assert.equal(deriveMotionPlan(scene('recap', {points: ['a']}, ['Animate a particle moving in a circle'])), null);
});

test('a knowledge check with options and an answer is a quiz; a recap with points is a recap', () => {
  const q = deriveMotionPlan(scene('knowledge_check', {question: 'Is velocity constant?', options: ['Yes', 'No'], answer_index: 1}, ['Show options']));
  assert.deepEqual(q?.kind === 'quiz' && [q.options.length, q.answerIndex], [2, 1]);
  const r = deriveMotionPlan(scene('recap', {points: ['a', 'b', 'c']}, ['Fade out']));
  assert.deepEqual(r?.kind === 'recap' && r.points, ['a', 'b', 'c']);
  assert.equal(deriveMotionPlan(scene('knowledge_check', {question: 'x', options: ['a', 'b'], answer_index: 5}, [])), null);
});
