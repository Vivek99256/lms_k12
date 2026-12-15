// Pure logic of the cinematic_science style: narration anchors, camera timing, beam geometry, centrifuge physics, spec validation.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cameraAt, timeOf, type Spoken} from './timeline.ts';
import {beamSegments} from './beamMath.ts';
import {speedAt, spinState} from './spin.ts';
import {validateSpec} from './validate.ts';
import type {ScienceSpec} from './types.ts';

const sents: Spoken[] = [
  {text: 'We shine a laser.', start: 0.25, end: 2, words: [{word: 'We', start: 0.25, end: 0.5}, {word: 'shine', start: 0.58, end: 0.9}, {word: 'a', start: 0.99, end: 1.1}, {word: 'laser.', start: 1.14, end: 1.6}]},
  {text: 'The path glows.', start: 3, end: 5, words: [{word: 'The', start: 3, end: 3.2}, {word: 'path', start: 3.3, end: 3.7}, {word: 'glows.', start: 3.8, end: 4.4}]},
];

test('anchors land on the spoken word, with offsets; unknown words fall back to the sentence start', () => {
  assert.equal(timeOf({s: 1, w: 'laser'}, sents), 1.14);
  assert.equal(timeOf({s: 2, w: 'glow', dt: 0.5}, sents), 4.3);
  assert.equal(timeOf({s: 2, w: 'missing'}, sents), 3);
  assert.equal(timeOf({s: 9}, sents), 3); // clamps to the last sentence
});

test('a camera move starts at its anchor and arrives after its duration', () => {
  const keys = [{at: {s: 1}, pos: [0, 0, 10] as [number, number, number], look: [0, 0, 0] as [number, number, number]}, {at: {s: 2, w: 'path'}, pos: [0, 0, 4] as [number, number, number], look: [0, 0, 0] as [number, number, number], dur: 1}];
  const before = cameraAt(keys, sents, 3.2, 0), after = cameraAt(keys, sents, 4.5, 0);
  assert.ok(Math.hypot(...before.pos) > 9.8, 'still at the first framing before the word');
  assert.ok(Math.abs(Math.hypot(...after.pos) - 4) < 0.1, 'arrived after the move');
});

test('the beam crosses only vessels in its path, at the right chord', () => {
  const v = [
    {id: 'A', cx: 0, cz: 0, r: 0.3, scatter: 0, yTop: 0.5, yBot: 0.03},
    {id: 'B', cx: 1, cz: 0.2, r: 0.3, scatter: 1, yTop: 0.5, yBot: 0.03},
    {id: 'C', cx: 2, cz: 0.5, r: 0.3, scatter: 1, yTop: 0.5, yBot: 0.03}, // beam passes beside it
    {id: 'D', cx: 3, cz: 0, r: 0.3, scatter: 1, yTop: 0.2, yBot: 0.03}, // liquid below the beam
  ];
  const s = beamSegments(-1, 4, 0, v, 0.3);
  assert.deepEqual(s.map((x) => x.vesselId), ['A', 'B']);
  assert.ok(Math.abs(s[0].x1 - s[0].x0 - 0.6) < 1e-9);
  const h = Math.sqrt(0.09 - 0.04);
  assert.ok(Math.abs(s[1].x0 - (1 - h)) < 1e-9);
});

test('centrifuge: buckets hang at rest, swing out at speed, and separation only grows while spinning', () => {
  const p = {start: 1, full: 4, stop: 10, rampUp: 3, rampDown: 2};
  assert.equal(speedAt(p, 0.5), 0);
  assert.equal(speedAt(p, 6), 1);
  assert.equal(speedAt(p, 13), 0);
  const rest = spinState(p, 0.5), fast = spinState(p, 8), stopped = spinState(p, 13);
  assert.equal(rest.tilt, 0);
  assert.ok(fast.tilt > (85 * Math.PI) / 180, 'near horizontal at full speed');
  assert.ok(stopped.tilt < 0.01, 'hanging again after the stop');
  assert.ok(fast.progress > 0 && stopped.progress >= fast.progress);
  assert.equal(spinState(p, 20).progress, stopped.progress, 'no separation after the rotor stopped');
});

test('spec validation rejects unknown names and anchors on words that are not spoken', () => {
  const spec: ScienceSpec = {version: 1, scene: 'x', shots: [{
    id: 'a', start: {s: 1}, env: 'dark_lab',
    objects: [{id: 'laser', kind: 'laser', pos: [0, 0, 0]}, {id: 'b', kind: 'beaker', pos: [1, 0, 0], medium: 'chalk_suspension'}],
    processes: [{process: 'beam', targets: ['laser', 'b'], from: {s: 2, w: 'path'}}],
    camera: [{at: {s: 1}, pos: [0, 1, 3], look: [0, 0, 0]}],
    labels: [{text: 'Tyndall effect', at: {s: 2, w: 'glows'}}],
  }]};
  assert.deepEqual(validateSpec(spec, sents), []);
  const bad = JSON.parse(JSON.stringify(spec)) as ScienceSpec;
  bad.shots[0].env = 'moon' as never;
  bad.shots[0].objects[1].medium = 'lava' as never;
  bad.shots[0].labels![0].at = {s: 2, w: 'sparkles'};
  bad.shots[0].labels![0].text = 'TYNDALL EFFECT';
  const errs = validateSpec(bad, sents).join('\n');
  assert.match(errs, /unknown env moon/);
  assert.match(errs, /unknown medium lava/);
  assert.match(errs, /"sparkles" is not spoken/);
  assert.match(errs, /sentence case/);
});
