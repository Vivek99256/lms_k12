import assert from 'node:assert/strict';
import test from 'node:test';
import {enterFrames, envelopeAt} from './transitions.ts';
import {emphasisAt, REST} from './emphasis.ts';
import type {Transition} from '../types.ts';

const base = {width: 800, height: 600, fps: 30};

test('every transition starts hidden or away and ends at rest', () => {
  for (const type of ['fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'scale'] as const) {
    const tr: Transition = {type, ms: 500};
    const a = envelopeAt({...base, transition: tr, frame: 0}), z = envelopeAt({...base, transition: tr, frame: enterFrames(tr, 30)});
    assert.equal(a.opacity, 0, type);
    assert.equal(a.entered, 0);
    assert.equal(z.opacity, 1);
    assert.equal(z.entered, 1);
    const nums = (z.transform.match(/-?[0-9]+(?:\.[0-9]+)?/g) ?? []).map(Number);
    assert.ok(z.transform === 'none' || (z.transform.startsWith('scale') ? nums[0] === 1 : nums.every((n) => Math.abs(n) < 0.01)), `${type} rests: ${z.transform}`);
  }
});

test('a panel is not visible before it enters, and progress is monotonic', () => {
  assert.equal(envelopeAt({...base, frame: -3}).visible, false);
  let prev = -1;
  for (let f = 0; f < 30; f++) { const e = envelopeAt({...base, transition: {type: 'slide-left'}, frame: f}); assert.ok(e.entered >= prev); prev = e.entered; }
});

test('speed shortens the entrance; none and draw show the panel at once', () => {
  assert.ok(enterFrames({type: 'fade', ms: 600}, 30, 2) < enterFrames({type: 'fade', ms: 600}, 30, 1));
  assert.equal(envelopeAt({...base, transition: {type: 'none'}, frame: 0}).opacity, 1);
  assert.equal(envelopeAt({...base, transition: {type: 'draw'}, frame: 0}).opacity, 1);
  assert.equal(envelopeAt({...base, transition: {type: 'draw'}, frame: 0}).transform, 'none');
});

test('a leaving panel plays its entrance backwards and then disappears', () => {
  const tr: Transition = {type: 'slide-up', ms: 400};
  const len = enterFrames(tr, 30);
  assert.equal(envelopeAt({...base, transition: tr, frame: 100, exitFrame: 100}).opacity, 1);
  const mid = envelopeAt({...base, transition: tr, frame: 100 + Math.round(len / 2), exitFrame: 100});
  assert.ok(mid.opacity > 0 && mid.opacity < 1);
  assert.equal(envelopeAt({...base, transition: tr, frame: 100 + len, exitFrame: 100}).visible, false);
  assert.equal(envelopeAt({...base, transition: {type: 'none'}, frame: 100, exitFrame: 100}).visible, false);
});

test('emphasis: rest outside the window, shapes inside it, deterministic', () => {
  assert.deepEqual(emphasisAt(undefined, 10, 30), REST);
  const items = [{kind: 'pulse' as const, startFrame: 30, ms: 600}, {kind: 'glow' as const, startFrame: 30, ms: 600}, {kind: 'underline' as const, startFrame: 30, ms: 1000}, {kind: 'shake' as const, startFrame: 90, ms: 600}];
  assert.deepEqual(emphasisAt(items, 29, 30), REST);
  const mid = emphasisAt(items, 39, 30);
  assert.ok(mid.scale > 1 && mid.ring > 0.9 && mid.underline > 0 && mid.underlineAlpha === 1);
  assert.deepEqual(emphasisAt(items, 39, 30), mid);
  assert.equal(emphasisAt(items, 80, 30).underlineAlpha, 0);
  const sh = emphasisAt(items, 95, 30);
  assert.ok(Math.abs(sh.dx) > 0 && Math.abs(sh.dx) <= 14);
  for (let f = 0; f < 200; f++) { const e = emphasisAt(items, f, 30); assert.ok(e.scale >= 1 && e.scale <= 1.05 && e.ring >= 0 && e.ring <= 1.0001); }
});
