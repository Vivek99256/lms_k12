import assert from 'node:assert/strict';
import test from 'node:test';
import {boundsOf, MARK_KINDS, markStrokes, type MarkSpec} from './hand-shapes.ts';

const rect = {x: 200, y: 100, w: 240, h: 60};

test('every mark kind produces at least one stroke of finite points', () => {
  for (const kind of MARK_KINDS) {
    const strokes = markStrokes({kind, rect, from: {x: 100, y: 300}, to: {x: 400, y: 200}});
    assert.ok(strokes.length >= 1, kind);
    for (const s of strokes) { assert.ok(s.length >= 2, kind); for (const p of s) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.r > 0, kind); }
  }
});

test('marks are deterministic for a seed and differ between seeds', () => {
  const a: MarkSpec = {kind: 'circle', rect, seed: 3};
  assert.deepEqual(markStrokes(a), markStrokes(a));
  assert.notDeepEqual(markStrokes(a), markStrokes({...a, seed: 4}));
});

test('marks stay near the region they annotate', () => {
  for (const kind of ['underline', 'double_underline', 'circle', 'box', 'tick', 'cross'] as const) {
    const b = boundsOf(markStrokes({kind, rect}));
    assert.ok(b.x > rect.x - 80 && b.x + b.w < rect.x + rect.w + 80, `${kind} x-range`);
    assert.ok(b.y > rect.y - 60 && b.y + b.h < rect.y + rect.h + 60, `${kind} y-range ${b.y} ${b.h}`);
  }
});

test('an underline sits below the region and runs along it', () => {
  const s = markStrokes({kind: 'underline', rect})[0];
  assert.ok(s[0].y > rect.y + rect.h - 2);
  assert.ok(s[s.length - 1].x > s[0].x + rect.w * 0.9);
});

test('a circle closes on itself (end near start, with overshoot)', () => {
  const s = markStrokes({kind: 'circle', rect})[0];
  assert.ok(Math.hypot(s[0].x - s[s.length - 1].x, s[0].y - s[s.length - 1].y) < Math.max(rect.w, rect.h) * 0.6);
  assert.ok(s.length > 40);
});

test('the pen is thinner at the ends than in the middle', () => {
  const s = markStrokes({kind: 'underline', rect, width: 8})[0];
  assert.ok(s[0].r < s[Math.floor(s.length / 2)].r);
});

test('an arrow draws a shaft and two head strokes that end on the tip', () => {
  const s = markStrokes({kind: 'arrow', from: {x: 100, y: 300}, to: {x: 400, y: 200}});
  assert.equal(s.length, 3);
  const tip = s[0][s[0].length - 1];
  for (const head of [s[1], s[2]]) { const e = head[head.length - 1]; assert.ok(Math.hypot(e.x - tip.x, e.y - tip.y) < 4); }
});

test('brackets face the requested side', () => {
  const l = boundsOf(markStrokes({kind: 'bracket', rect, side: 'left'}));
  const r = boundsOf(markStrokes({kind: 'bracket', rect, side: 'right'}));
  assert.ok(l.x + l.w < rect.x + 2);
  assert.ok(r.x > rect.x + rect.w - 2);
});
