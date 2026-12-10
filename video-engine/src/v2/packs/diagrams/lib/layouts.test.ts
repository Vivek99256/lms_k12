import assert from 'node:assert/strict';
import test from 'node:test';
import {eventFractions, layoutTimeline, pickOrientation, type TLEvent} from './timeline-layout.ts';
import {layoutDiagram, shapeCenter, type DShape} from './diagram-layout.ts';
import {chooseBarOrientation, legendRows, pieRadius} from './chart-layout.ts';

const hit = (a: {x: number; y: number; w: number; h: number}, b: {x: number; y: number; w: number; h: number}) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const events = (n: number): TLEvent[] => Array.from({length: n}, (_, i) => ({label: `Event number ${i + 1}`, date: `Year ${i}`, detail: 'a short note'}));

test('event fractions are even without positions and proportional with them', () => {
  assert.deepEqual(eventFractions(events(3)).map((f) => f.t), [0, 0.5, 1]);
  assert.deepEqual(eventFractions([{label: 'a', pos: 0}, {label: 'b', pos: 25}, {label: 'c', pos: 100}]).map((f) => f.t), [0, 0.25, 1]);
  const spans = eventFractions([{label: 'a', pos: 0, to: 50}, {label: 'b', pos: 50, to: 100}]);
  assert.equal(spans[0].t2, 0.5);
  const clamp = eventFractions([{label: 'a', pos: -5}, {label: 'b', pos: 500}], {min: 0, max: 100});
  assert.deepEqual(clamp.map((f) => f.t), [0, 1]);
});

test('orientation follows the panel unless it is forced', () => {
  assert.equal(pickOrientation('auto', 1600, 800), 'horizontal');
  assert.equal(pickOrientation('auto', 780, 800), 'vertical');
  assert.equal(pickOrientation('vertical', 1600, 800), 'vertical');
});

test('timeline labels never overlap and are deterministic, wide and narrow', () => {
  for (const [w, h] of [[1600, 800], [780, 800]] as const) for (const n of [3, 5, 7]) {
    const input = {events: events(n)};
    const opts = {width: w, height: h, top: 0, fs: 32};
    const l = layoutTimeline(input, opts);
    assert.deepEqual(layoutTimeline(input, opts), l, 'deterministic');
    assert.equal(l.items.length, n);
    l.items.forEach((a, i) => {
      assert.ok(Number.isFinite(a.box.x) && Number.isFinite(a.box.y), 'finite');
      l.items.slice(i + 1).forEach((b) => assert.ok(!hit(a.box, b.box), `${w}x${h} n=${n}: ${i} overlaps ${i + 1}`));
    });
  }
});

test('diagram anchors resolve from shapes and callouts stay apart', () => {
  const shapes: DShape[] = [{id: 'a', kind: 'circle', x: 20, y: 30, r: 10}, {id: 'b', kind: 'rect', x: 50, y: 10, w: 20, h: 20}, {id: 'c', kind: 'line', x1: 0, y1: 0, x2: 10, y2: 20}];
  assert.deepEqual(shapeCenter(shapes[0]), {x: 20, y: 30});
  assert.deepEqual(shapeCenter(shapes[1]), {x: 60, y: 20});
  assert.deepEqual(shapeCenter(shapes[2]), {x: 5, y: 10});
  for (const [w, h] of [[1600, 800], [780, 800]] as const) {
    const parts = [{label: 'First part', id: 'a'}, {label: 'Second part', id: 'b'}, {label: 'Third part', id: 'c'}];
    const l = layoutDiagram({viewBox: [100, 100], shapes, parts}, {width: w, height: h, top: 0, fs: 32});
    assert.equal(l.parts.length, 3);
    assert.ok(l.art.x >= -1 && l.art.y >= -1 && l.art.x + l.art.w <= w + 1 && l.art.y + l.art.h <= h + 1, 'art inside the panel');
    const boxes = l.parts.map((p) => p.box).filter((b): b is NonNullable<typeof b> => !!b);
    boxes.forEach((a, i) => {
      assert.ok(a.x >= -1 && a.x + a.w <= w + 1 && a.y >= -1 && a.y + a.h <= h + 1, 'callout inside the panel');
      boxes.slice(i + 1).forEach((b) => assert.ok(!hit(a, b), 'callouts do not overlap'));
    });
  }
});

test('chart layout helpers', () => {
  assert.equal(chooseBarOrientation({kind: 'hbar', categories: ['a'], nSeries: 1, valueLabelWidth: 10, valueLabels: true, plotWidth: 800, fs: 32}), 'h');
  assert.equal(chooseBarOrientation({kind: 'bar', categories: ['A', 'B', 'C'], nSeries: 1, valueLabelWidth: 40, valueLabels: true, plotWidth: 1200, fs: 32}), 'v');
  assert.equal(chooseBarOrientation({kind: 'bar', categories: ['A very long category name here', 'Another quite long name', 'Third long category', 'Fourth long one', 'Fifth', 'Sixth'], nSeries: 3, valueLabelWidth: 60, valueLabels: true, plotWidth: 600, fs: 32}), 'h');
  const lg = legendRows(['One', 'Two', 'Three', 'Four'], 32, 300);
  assert.ok(lg.items.every((it) => it.x + it.w <= 300 + 1e-6 || it.x === 0), 'legend wraps');
  assert.ok(new Set(lg.items.map((i) => i.y)).size >= 2, 'legend uses more than one row');
  const r = pieRadius(1600, 800, 200, 40, 32);
  assert.ok(r > 0 && r <= 400);
  assert.ok(pieRadius(780, 800, 200, 40, 32) < r);
});
