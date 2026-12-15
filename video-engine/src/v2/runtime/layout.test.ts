import assert from 'node:assert/strict';
import test from 'node:test';
import {contentArea, layoutRegionNames, LAYOUT_REGIONS, overlaps, resolveLayout} from './layout.ts';
import type {LayoutSpec, Rect} from '../types.ts';
import {SAFE} from '../../lib/theme.ts';

const STAGES = [{w: 1920, h: 1080}, {w: 1280, h: 720}, {w: 1080, h: 1920}];
const PRESETS = Object.keys(LAYOUT_REGIONS) as Extract<LayoutSpec, {preset: string}>['preset'][];
const inside = (a: Rect, o: Rect) => a.x >= o.x && a.y >= o.y && a.x + a.w <= o.x + o.w && a.y + a.h <= o.y + o.h;

test('every preset yields its documented regions, inside the content area, without overlap', () => {
  for (const stage of STAGES) {
    const area = contentArea(stage, {captions: true});
    for (const preset of PRESETS) {
      for (const gap of [undefined, 0, 40]) {
        const rects = resolveLayout({preset, gap}, stage);
        assert.deepEqual(Object.keys(rects).sort(), [...LAYOUT_REGIONS[preset]].sort(), `${preset} regions`);
        const names = Object.keys(rects).filter((n) => n !== 'main');
        for (const n of names) {
          assert.ok(rects[n].w > 0 && rects[n].h > 0, `${preset}.${n} has size`);
          assert.ok(inside(rects[n], area), `${preset}.${n} inside the content area at ${stage.w}x${stage.h}`);
          assert.ok(inside(rects[n], {x: 0, y: 0, w: stage.w, h: stage.h}));
        }
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) assert.ok(!overlaps(rects[names[i]], rects[names[j]]), `${preset}: ${names[i]} overlaps ${names[j]}`);
        assert.deepEqual(rects.main, area);
      }
    }
  }
});

test('presets tile the content area exactly when the gap is zero', () => {
  const stage = {w: 1920, h: 1080};
  const rects = resolveLayout({preset: 'triptych', gap: 0}, stage);
  assert.equal(rects.left.w + rects.center.w + rects.right.w, rects.main.w);
  const strip = resolveLayout({preset: 'stage-strip', gap: 0}, stage);
  assert.equal(strip.stage.h + strip.strip.h, strip.main.h);
});

test('the content area keeps the legacy side margins and the caption band free', () => {
  const a = contentArea({w: 1920, h: 1080}, {captions: true});
  assert.equal(a.x, SAFE.x);
  assert.equal(a.w, SAFE.w);
  assert.equal(a.y + a.h, SAFE.y + SAFE.h, 'bottom edge is the legacy SAFE bottom, captions sit below');
  const noCaptions = contentArea({w: 1920, h: 1080}, {captions: false});
  assert.ok(noCaptions.h > a.h, 'without captions the art may use the band');
  const withHeader = contentArea({w: 1920, h: 1080}, {captions: true, header: true});
  assert.equal(withHeader.y, SAFE.y);
  assert.equal(withHeader.h, SAFE.h);
});

test('percent regions are fractions of the content area and a default main exists', () => {
  const stage = {w: 1920, h: 1080};
  const area = contentArea(stage, {captions: true});
  const rects = resolveLayout({regions: {a: {x: 0, y: 0, w: 50, h: 100}, b: {x: 50, y: 0, w: 50, h: 50}}}, stage);
  assert.equal(rects.a.x, area.x);
  assert.equal(rects.a.w, Math.round(area.w / 2));
  assert.equal(rects.b.x, Math.round(area.x + area.w / 2));
  assert.equal(rects.b.h, Math.round(area.h / 2));
  assert.deepEqual(rects.main, area);
  assert.deepEqual(layoutRegionNames({regions: {a: {x: 0, y: 0, w: 10, h: 10}}}).sort(), ['a', 'main']);
});

test('bad or out of range percent regions never throw and stay inside the stage', () => {
  const stage = {w: 1920, h: 1080};
  const rects = resolveLayout({regions: {over: {x: 80, y: 90, w: 60, h: 60}, nan: {x: NaN, y: 0, w: 10, h: 10}}}, stage);
  assert.ok(inside(rects.over, {x: 0, y: 0, w: stage.w, h: stage.h}));
  assert.ok(!('nan' in rects));
});

test('an explicit safe area overrides the default and results are deterministic', () => {
  const stage = {w: 1920, h: 1080};
  const safe = {x: 10, y: 20, w: 1000, h: 500};
  const a = resolveLayout({preset: 'split'}, stage, safe);
  const b = resolveLayout({preset: 'split'}, stage, safe);
  assert.deepEqual(a, b);
  assert.equal(a.left.x, 10);
  assert.equal(a.right.x + a.right.w, 1010);
  assert.equal(a.left.y, 20);
});

test('split-wide presets give the wide side more room', () => {
  const stage = {w: 1920, h: 1080};
  const l = resolveLayout({preset: 'split-wide-left'}, stage), rr = resolveLayout({preset: 'split-wide-right'}, stage);
  assert.ok(l.left.w > l.right.w);
  assert.ok(rr.right.w > rr.left.w);
});
