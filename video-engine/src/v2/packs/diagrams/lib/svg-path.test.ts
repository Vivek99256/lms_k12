import assert from 'node:assert/strict';
import test from 'node:test';
import {pathBBox, safePath} from './svg-path.ts';
import {decompose, fitGrid, splitAt, tallyGroups, valueOf} from './blocks.ts';

test('only drawing data is accepted as a path', () => {
  assert.equal(safePath('M0 0 L10 10 Z'), 'M0 0 L10 10 Z');
  assert.equal(safePath('M0,0 C 1e1 2 3 4 5 6'), 'M0,0 C 1e1 2 3 4 5 6');
  for (const bad of ['', 'L0 0', 'M0 0 <script>', 'M0 0 url(#x)', 'M0 0 Lfoo', 'javascript:alert(1)', 'M0 0 "', 'M0 0 ;', 'M' + '1 '.repeat(4000)]) assert.equal(safePath(bad), null, bad.slice(0, 20));
  assert.equal(safePath(42), null);
});

test('bounding box follows absolute and relative commands', () => {
  assert.deepEqual(pathBBox('M10 10 L50 10 L50 30 Z'), {minX: 10, minY: 10, maxX: 50, maxY: 30});
  assert.deepEqual(pathBBox('m10 10 l40 0 l0 20 z'), {minX: 10, minY: 10, maxX: 50, maxY: 30});
  assert.deepEqual(pathBBox('M0 0 H20 V10 h-5'), {minX: 0, minY: 0, maxX: 20, maxY: 10});
  const arc = pathBBox('M0 0 A5 5 0 0 1 20 0');
  assert.equal(arc!.maxX, 20);
  assert.equal(pathBBox('M0 0 C0 10 20 10 20 0')!.maxY, 10);
  assert.equal(pathBBox('nonsense'), null);
});

test('place value and tally', () => {
  assert.deepEqual(decompose(342), {hundreds: 3, tens: 4, ones: 2});
  assert.deepEqual(decompose(7), {hundreds: 0, tens: 0, ones: 7});
  assert.deepEqual(decompose(-5), {hundreds: 0, tens: 0, ones: 0});
  assert.deepEqual(decompose(5000), {hundreds: 9, tens: 9, ones: 9});
  assert.equal(valueOf(decompose(409)), 409);
  assert.deepEqual(tallyGroups(13), {full: 2, rest: 3});
});

test('grid fits the panel and splits cleanly', () => {
  const g = fitGrid(4, 6, 1000, 500);
  assert.ok(g.w <= 1000 + 1e-6 && g.h <= 500 + 1e-6);
  assert.ok(Math.abs(g.x0 * 2 + g.w - 1000) < 1e-6);
  const narrow = fitGrid(10, 10, 300, 800);
  assert.ok(narrow.w <= 300 + 1e-6);
  assert.deepEqual(splitAt(6, 2), [{from: 0, to: 1}, {from: 2, to: 5}]);
  assert.deepEqual(splitAt(6, 0), [{from: 0, to: 5}]);
  assert.deepEqual(splitAt(6, 9), [{from: 0, to: 5}]);
});

import {columnSlots, fitBaseTen, regroupCounts} from './blocks.ts';
test('base-ten tiles fit their columns in every state, and regrouping keeps the value', () => {
  const before = {hundreds: 3, tens: 4, ones: 12}, after = regroupCounts(before, 'ones', 'make')!;
  assert.deepEqual(after, {hundreds: 3, tens: 5, ones: 2});
  assert.equal(before.hundreds * 100 + before.tens * 10 + before.ones, after.hundreds * 100 + after.tens * 10 + after.ones);
  for (const [w, h] of [[1600, 800], [780, 800]] as const) {
    const {c, boxes} = fitBaseTen([before, after], w, h, 120);
    assert.ok(c > 8, `tile size ${c} at ${w}`);
    for (const lvl of [0, 1, 2] as const) {
      for (const st of [before, after]) {
        const n = lvl === 2 ? st.hundreds : lvl === 1 ? st.tens : st.ones;
        for (const s of columnSlots(lvl, n, c, boxes[lvl])) assert.ok(s.x + s.w <= boxes[lvl].x + boxes[lvl].w + 0.5 && s.y + s.h <= h - 120 + 0.5 && s.x >= boxes[lvl].x - 0.5);
      }
    }
  }
  assert.equal(regroupCounts({hundreds: 0, tens: 0, ones: 5}, 'tens', 'break'), null);
  assert.deepEqual(regroupCounts({hundreds: 2, tens: 1, ones: 0}, 'hundreds', 'break'), {hundreds: 1, tens: 11, ones: 0});
});

test('regroupStates: break and make both give a feasible before and after with the same total', async () => {
  const {regroupStates} = await import('./blocks.ts');
  const total = (c: {hundreds: number; tens: number; ones: number}) => c.hundreds * 100 + c.tens * 10 + c.ones;
  const mk = regroupStates(138, 'ones', 'make')!;
  assert.deepEqual(mk.before, {hundreds: 1, tens: 2, ones: 18});
  assert.deepEqual(mk.after, {hundreds: 1, tens: 3, ones: 8});
  assert.equal(total(mk.before), total(mk.after));
  const bk = regroupStates(243, 'tens', 'break')!;
  assert.deepEqual(bk.after, {hundreds: 2, tens: 3, ones: 13});
  assert.equal(regroupStates(7, 'ones', 'make'), null, 'no tens to unpack');
  assert.equal(regroupStates(7, 'tens', 'break'), null, 'no tens to break');
});
