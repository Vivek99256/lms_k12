import assert from 'node:assert/strict';
import test from 'node:test';
import {cameraAt, cameraCss, MAX_ZOOM} from './camera.ts';
import type {At, CameraKey, Rect} from '../types.ts';

const stage = {w: 1920, h: 1080};
const rects: Record<string, Rect> = {left: {x: 96, y: 72, w: 840, h: 798}, right: {x: 960, y: 72, w: 864, h: 798}, mid: {x: 760, y: 340, w: 400, h: 400}, tiny: {x: 1000, y: 500, w: 40, h: 30}};
const ms = (a: At) => ('ms' in a ? Math.round((a.ms / 1000) * 30) : null);
const cam = (keys: CameraKey[], f: number) => cameraAt(keys, ms, f, rects, stage, {fps: 30});
// what a viewer sees: the stage corners mapped back to world space must stay inside the stage
const viewport = (c: ReturnType<typeof cam>) => ({x0: -c.x / c.scale, y0: -c.y / c.scale, x1: (stage.w - c.x) / c.scale, y1: (stage.h - c.y) / c.scale});

test('no keys: the whole stage', () => {
  assert.deepEqual(cam([], 40), {x: 0, y: 0, scale: 1});
  assert.equal(cameraCss(cam([], 0)), 'none');
});

test('a focus key glides to the panel and ends centred on it', () => {
  const keys: CameraKey[] = [{at: {ms: 1000}, focus: 'mid', zoom: 1.6, ms: 900}];
  assert.deepEqual(cam(keys, 29), {x: 0, y: 0, scale: 1}, 'nothing moves before the key');
  const mid = cam(keys, 30 + 13), end = cam(keys, 200);
  assert.ok(mid.scale > 1 && mid.scale < end.scale, 'in between while moving');
  assert.ok(Math.abs(end.scale - 1.6) < 1e-9);
  const cx = (stage.w / 2 - end.x) / end.scale; // world x at the middle of the screen
  assert.ok(Math.abs(cx - (rects.mid.x + rects.mid.w / 2)) < 1);
});

test('no jumps: the largest change per frame is small, also when keys interrupt each other', () => {
  const keys: CameraKey[] = [
    {at: {ms: 500}, focus: 'left', zoom: 2, ms: 800},
    {at: {ms: 900}, focus: 'right', zoom: 1.8, ms: 800}, // fires while the first move is under way
    {at: {ms: 4000}, ms: 700}, // back to the full stage
  ];
  let prev = cam(keys, 0), prev2 = prev, worst = 0, worstS = 0;
  for (let f = 1; f < 300; f++) {
    const c = cam(keys, f);
    if (f > 2) assert.ok(Math.abs(c.x - prev.x) <= 2 * Math.abs(prev.x - prev2.x) + 8, `speed does not spike at frame ${f}`);
    prev2 = prev;
    worst = Math.max(worst, Math.abs(c.x - prev.x), Math.abs(c.y - prev.y));
    worstS = Math.max(worstS, Math.abs(c.scale - prev.scale));
    prev = c;
  }
  assert.ok(worst < 260, `max pan per frame ${worst}`); // 1500 px of travel in 0.8 s with an ease-in-out: peak slope about 3x the mean
  assert.ok(worstS < 0.15, `max zoom per frame ${worstS}`);
  assert.deepEqual(cam(keys, 299), {x: 0, y: 0, scale: 1}, 'ends back at the full stage');
});

test('zoom is clamped to 1..2.5 and the view never leaves the stage', () => {
  for (const zoom of [0.2, 1, 2, 5, 40]) {
    for (const focus of ['left', 'right', 'tiny', {x: 1900, y: 1060, w: 10, h: 10}, {x: -50, y: -50, w: 20, h: 20}] as CameraKey['focus'][]) {
      for (const easing of ['linear', 'inOut', 'back', 'spring'] as const) {
        const keys: CameraKey[] = [{at: {ms: 0}, focus, zoom, ms: 600, easing}];
        for (let f = 0; f < 60; f += 3) {
          const c = cam(keys, f), v = viewport(c);
          assert.ok(c.scale >= 1 - 1e-9 && c.scale <= MAX_ZOOM + 1e-9, `scale ${c.scale}`);
          assert.ok(v.x0 >= -1e-6 && v.y0 >= -1e-6 && v.x1 <= stage.w + 1e-6 && v.y1 <= stage.h + 1e-6, `viewport inside stage (${JSON.stringify(v)})`);
        }
      }
    }
  }
});

test('focus without zoom fits the panel; unknown panels and unresolved keys are ignored', () => {
  const fit = cam([{at: {ms: 0}, focus: 'left', ms: 100}], 100);
  assert.ok(fit.scale > 1 && fit.scale <= MAX_ZOOM);
  assert.deepEqual(cam([{at: {ms: 0}, focus: 'nope', zoom: 1.5, ms: 100}], 100).scale, 1.5 > 1 ? cam([{at: {ms: 0}, zoom: 1.5, ms: 100}], 100).scale : 1, 'unknown focus = zoom about the centre');
  assert.deepEqual(cameraAt([{at: {cue: 'missing'}, focus: 'left', zoom: 2}], () => null, 100, rects, stage), {x: 0, y: 0, scale: 1});
});

test('speed shortens the move and the result is deterministic', () => {
  const keys: CameraKey[] = [{at: {ms: 0}, focus: 'left', zoom: 2, ms: 1000}];
  const slow = cameraAt(keys, ms, 15, rects, stage, {fps: 30, speed: 1}), fast = cameraAt(keys, ms, 15, rects, stage, {fps: 30, speed: 2});
  assert.ok(fast.scale > slow.scale);
  assert.deepEqual(cameraAt(keys, ms, 15, rects, stage, {fps: 30}), slow);
});
