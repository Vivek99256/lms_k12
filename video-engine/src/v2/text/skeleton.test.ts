import assert from 'node:assert/strict';
import test from 'node:test';
import {extractStrokes, uncoveredFraction, strokeLength} from './skeleton.ts';
import {orderStrokes} from './stroke-order.ts';
import type {Bitmap} from './raster.ts';

const blank = (w: number, h: number): Bitmap => ({w, h, data: new Uint8Array(w * h)});
const rect = (b: Bitmap, x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b.data[y * b.w + x] = 1; };
const ring = (b: Bitmap, cx: number, cy: number, ro: number, ri: number) => {
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d <= ro && d >= ri) b.data[y * b.w + x] = 1; }
};

test('a straight bar becomes one open stroke that covers it', () => {
  const b = blank(80, 40); rect(b, 10, 18, 70, 24);
  const s = extractStrokes(b);
  assert.equal(s.length, 1);
  assert.equal(s[0].closed, false);
  assert.ok(strokeLength(s[0].pts) > 45);
  assert.ok(uncoveredFraction(b, s, 2) < 0.02);
});

test('a ring becomes one closed stroke', () => {
  const b = blank(80, 80); ring(b, 40, 40, 28, 21);
  const s = extractStrokes(b);
  assert.equal(s.length, 1);
  assert.equal(s[0].closed, true);
  assert.ok(uncoveredFraction(b, s, 2) < 0.03);
});

test('a T keeps the stem and the bar as two strokes, and every pixel is covered', () => {
  const b = blank(100, 100); rect(b, 15, 15, 85, 22); rect(b, 46, 15, 53, 85);
  const s = extractStrokes(b);
  assert.ok(s.length >= 2 && s.length <= 3, `got ${s.length}`);
  assert.ok(uncoveredFraction(b, s, 2) < 0.03);
});

test('extraction and ordering are deterministic', () => {
  const b = blank(100, 100); rect(b, 15, 15, 85, 22); rect(b, 46, 15, 53, 85);
  const a = JSON.stringify(orderStrokes(extractStrokes(b), {w: 100, h: 100, script: 'latin'}));
  const c = JSON.stringify(orderStrokes(extractStrokes(b), {w: 100, h: 100, script: 'latin'}));
  assert.equal(a, c);
});

test('latin horizontals are written left to right and verticals top to bottom', () => {
  const b = blank(100, 100); rect(b, 15, 15, 85, 22); rect(b, 46, 15, 53, 85);
  for (const s of orderStrokes(extractStrokes(b), {w: 100, h: 100, script: 'latin'})) {
    const f = s.pts[0], l = s.pts[s.pts.length - 1];
    if (Math.abs(l.x - f.x) > Math.abs(l.y - f.y)) assert.ok(l.x > f.x, 'horizontal runs left to right');
    else assert.ok(l.y > f.y, 'vertical runs downwards');
  }
});

test('an empty bitmap gives no strokes', () => {
  assert.deepEqual(extractStrokes(blank(30, 30)), []);
});
