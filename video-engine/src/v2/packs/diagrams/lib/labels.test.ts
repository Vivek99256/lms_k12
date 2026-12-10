import assert from 'node:assert/strict';
import test from 'node:test';
import {boxesOverlap, layoutCallouts, packLanes, placeLabels, spread1D, type Box, type LabelReq} from './labels.ts';

const bounds: Box = {x: 0, y: 0, w: 800, h: 600};
const inside = (b: Box, c: Box) => b.x >= c.x - 1e-6 && b.y >= c.y - 1e-6 && b.x + b.w <= c.x + c.w + 1e-6 && b.y + b.h <= c.y + c.h + 1e-6;

test('labels around crowded anchors never overlap each other or markers, and stay in bounds', () => {
  const reqs: LabelReq[] = [];
  for (let i = 0; i < 12; i++) reqs.push({id: 'p' + i, ax: 300 + (i % 4) * 40, ay: 250 + Math.floor(i / 4) * 35, w: 110, h: 40, r: 8});
  const obstacles: Box[] = reqs.map((q) => ({x: q.ax - 8, y: q.ay - 8, w: 16, h: 16}));
  const placed = placeLabels(reqs, {bounds, obstacles});
  assert.equal(placed.length, 12);
  placed.forEach((a, i) => {
    assert.ok(inside(a, bounds), `label ${a.id} in bounds`);
    assert.equal(a.clash, false, `label ${a.id} found a free spot`);
    for (const o of obstacles) assert.ok(!boxesOverlap(a, o), `${a.id} clears markers`);
    placed.slice(i + 1).forEach((b) => assert.ok(!boxesOverlap(a, b), `${a.id} vs ${b.id}`));
  });
});

test('placement is deterministic and honours the preferred direction when free', () => {
  const reqs: LabelReq[] = [{id: 'a', ax: 400, ay: 300, w: 80, h: 36, r: 6, prefer: [270]}];
  const a = placeLabels(reqs, {bounds}), b = placeLabels(reqs, {bounds});
  assert.deepEqual(a, b);
  assert.ok(a[0].cy < 300, 'placed above');
});

test('a label near an edge is pushed inside', () => {
  const [p] = placeLabels([{id: 'e', ax: 5, ay: 5, w: 100, h: 40, r: 5}], {bounds});
  assert.ok(inside(p, bounds));
});

test('spread1D keeps order, gap and range', () => {
  const items = [{pos: 100, size: 40}, {pos: 105, size: 40}, {pos: 110, size: 40}, {pos: 400, size: 40}];
  const c = spread1D(items, 0, 600, 10);
  const order = [0, 1, 2, 3];
  for (let i = 1; i < 4; i++) assert.ok(c[order[i]] - c[order[i - 1]] >= 40 + 10 - 1e-6, `gap ${i}`);
  assert.ok(c[0] - 20 >= 0 && c[3] + 20 <= 600);
  assert.ok(Math.abs(c[3] - 400) < 1e-6, 'the isolated item does not move');
  const cluster = (c[0] + c[1] + c[2]) / 3;
  assert.ok(Math.abs(cluster - 105) < 15, 'a cluster spreads around its wanted centre');
});

test('spread1D respects the bounds when crowded at an edge, and a too-small range tightens the gap', () => {
  const c = spread1D([{pos: 0, size: 50}, {pos: 5, size: 50}, {pos: 10, size: 50}], 0, 200, 10);
  assert.ok(c[0] - 25 >= -1e-6);
  assert.ok(c[1] - c[0] >= 59.9 && c[2] - c[1] >= 59.9);
  const t = spread1D([{pos: 10, size: 50}, {pos: 20, size: 50}, {pos: 30, size: 50}], 0, 200, 30);
  assert.ok(t[0] - 25 >= -1e-6 && t[2] + 25 <= 200 + 1e-6 && t[1] - t[0] >= 50 - 1e-6);
  assert.deepEqual(spread1D([], 0, 10, 1), []);
});

test('packLanes alternates sides and steps out so labels and stems never collide', () => {
  const items = [100, 140, 180, 220, 600, 640, 700].map((pos) => ({pos, size: 150}));
  const lanes = packLanes(items, {maxLevels: 4, gap: 10});
  assert.equal(lanes[0].side, 0);
  assert.equal(lanes[1].side, 1);
  assert.ok(lanes.every((l) => !l.overflow));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (lanes[i].side !== lanes[j].side) continue;
    const a = items[i], b = items[j], la = lanes[i], lb = lanes[j];
    const aLo = a.pos - a.size / 2, aHi = a.pos + a.size / 2, bLo = b.pos - b.size / 2, bHi = b.pos + b.size / 2;
    if (la.level === lb.level) assert.ok(aHi + 10 <= bLo || bHi + 10 <= aLo, `same lane ${i},${j}`);
    else {
      const [near, far, nearItem, farItem] = la.level < lb.level ? [la, lb, a, b] : [lb, la, b, a];
      void near; void far;
      const lo = nearItem.pos - nearItem.size / 2, hi = nearItem.pos + nearItem.size / 2;
      assert.ok(farItem.pos < lo || farItem.pos > hi, `stem ${i},${j} clears nearer label`);
    }
  }
});

test('packLanes flags overflow instead of overlapping silently', () => {
  const items = Array.from({length: 12}, (_, i) => ({pos: 100 + i * 5, size: 200}));
  const lanes = packLanes(items, {maxLevels: 2});
  assert.ok(lanes.some((l) => l.overflow));
});

test('callouts: no overlap, inside the columns, leaders do not cross inside a column', () => {
  const reqs = [
    {id: 'a', ax: 100, ay: 120, w: 200, h: 80}, {id: 'b', ax: 120, ay: 140, w: 200, h: 80}, {id: 'c', ax: 140, ay: 160, w: 200, h: 80},
    {id: 'd', ax: 520, ay: 100, w: 180, h: 60}, {id: 'e', ax: 500, ay: 300, w: 180, h: 60}, {id: 'f', ax: 560, ay: 280, w: 180, h: 60},
  ];
  const left: Box = {x: 0, y: 0, w: 220, h: 600}, right: Box = {x: 580, y: 0, w: 220, h: 600};
  const out = layoutCallouts(reqs, {left, right, centerX: 400, gap: 14});
  for (const o of out) assert.ok(inside(o, o.side === 'left' ? left : right), `${o.id} inside its column`);
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(!boxesOverlap(out[i], out[j]), `${out[i].id} vs ${out[j].id}`);
  for (const s of ['left', 'right'] as const) {
    const col = out.filter((o) => o.side === s).sort((p, q) => reqs.find((r) => r.id === p.id)!.ay - reqs.find((r) => r.id === q.id)!.ay);
    for (let i = 1; i < col.length; i++) assert.ok(col[i].ly > col[i - 1].ly, 'order follows anchor heights');
  }
  assert.deepEqual(out.map((o) => o.id), reqs.map((r) => r.id));
});

test('callouts use a single column when only one is offered', () => {
  const reqs = [{id: 'a', ax: 100, ay: 50, w: 100, h: 50}, {id: 'b', ax: 600, ay: 60, w: 100, h: 50}];
  const out = layoutCallouts(reqs, {left: null, right: {x: 500, y: 0, w: 200, h: 400}, centerX: 300, gap: 10});
  assert.ok(out.every((o) => o.side === 'right'));
  assert.ok(!boxesOverlap(out[0], out[1]));
});

import {polylineBoxes} from './labels.ts';
test('polyline boxes cover the line and are bounded in number', () => {
  const pts: [number, number][] = Array.from({length: 200}, (_, i) => [i * 4, 100 + Math.sin(i / 10) * 50]);
  const boxes = polylineBoxes(pts, 16, 4);
  assert.ok(boxes.length > 10 && boxes.length <= 120);
  const long = polylineBoxes([[0, 0], [400, 100]], 16, 2);
  assert.ok(long.every((b) => b.w <= 20 + 2 * 2 + 1 && b.h <= 20), 'long segments are subdivided');
  for (const [x, y] of pts) assert.ok(boxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h), 'every point is covered');
  assert.deepEqual(polylineBoxes([[0, 0]], 10, 1), []);
});

test('a label whose box sits exactly inside the bounds is not treated as outside them (float noise)', () => {
  const [p] = placeLabels([{id: 'x', ax: 339.2, ay: 54.4, w: 34.456320000000005, h: 41.6, r: 12, prefer: [191.86989764584405]}], {bounds: {x: 6, y: 6, w: 1588, h: 788}, obstacles: [{x: 327.2, y: 42.4, w: 24, h: 24}]});
  assert.equal(p.ring, 0);
  assert.equal(p.clash, false);
});

test('strict labels stay in their preferred wedge when it has room', () => {
  const [p] = placeLabels([{id: 'a', ax: 400, ay: 300, w: 60, h: 40, r: 4, prefer: [300, 310, 290], strict: true}], {bounds, obstacles: [{x: 330, y: 200, w: 300, h: 10}]});
  assert.ok(p.cy < 300 && p.cx > 400, 'placed up and to the right');
});
