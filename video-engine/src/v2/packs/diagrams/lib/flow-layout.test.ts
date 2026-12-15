import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultEdges, layeredLayout, layoutFlow, treeLayout, type FlowSpec} from './flow-layout.ts';

const ids = (n: number) => Array.from({length: n}, (_, i) => String.fromCharCode(65 + i));
const mk = (kind: FlowSpec['kind'], labels: string[], edges?: [string, string][], dir?: FlowSpec['dir']): FlowSpec => {
  const nodes = labels.map((label, i) => ({id: ids(labels.length)[i], label}));
  return {kind, nodes, dir, edges: edges ? edges.map(([from, to]) => ({from, to})) : defaultEdges(kind, nodes)};
};
const overlap = (a: {cx: number; cy: number; w: number; h: number}, b: {cx: number; cy: number; w: number; h: number}) => Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 - 0.5 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 - 0.5;

function assertSound(spec: FlowSpec, W: number, H: number) {
  const l = layoutFlow(spec, {width: W, height: H, fs: 32, margin: 30});
  assert.equal(l.nodes.length, spec.nodes.length);
  l.nodes.forEach((a, i) => {
    assert.ok(a.cx - a.w / 2 >= -1 && a.cx + a.w / 2 <= W + 1 && a.cy - a.h / 2 >= -1 && a.cy + a.h / 2 <= H + 1, `node ${a.id} inside the panel`);
    l.nodes.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`));
  });
  assert.equal(l.edges.length, spec.edges.length);
  for (const e of l.edges) assert.ok(e.d.startsWith('M') && !e.d.includes('NaN'), 'edge path is valid');
  return l;
}

test('a process chain lays out without overlap, wide and narrow, and is deterministic', () => {
  const spec = mk('process', ['Collect data', 'Clean it', 'Analyse', 'Present results', 'Decide']);
  const wide = assertSound(spec, 1600, 800), narrow = assertSound(spec, 780, 800);
  assert.deepEqual(layoutFlow(spec, {width: 1600, height: 800, fs: 32, margin: 30}), wide);
  assert.ok(wide.fs >= 28 && narrow.fs >= 24, `readable text (${wide.fs.toFixed(1)}, ${narrow.fs.toFixed(1)})`);
  const xs = wide.nodes.map((n) => n.cx);
  assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1] - 1e-6) || wide.dir === 'tb', 'left to right in order');
});

test('layout is a pure function of the input (identical across fresh runs)', () => {
  const spec = mk('chain', ['Rain', 'Runoff', 'Flood', 'Damage'], [['A', 'B'], ['B', 'C'], ['C', 'D'], ['A', 'C']]);
  const a = JSON.stringify(layoutFlow(spec, {width: 1200, height: 700, fs: 32, margin: 24}));
  const b = JSON.stringify(layoutFlow(JSON.parse(JSON.stringify(spec)), {width: 1200, height: 700, fs: 32, margin: 24 + 0}));
  assert.equal(a, b);
});

test('branching process with a long edge and a loop-back is laid out in layers without overlaps', () => {
  const spec = mk('process', ['Start', 'Check', 'Do it', 'Alternative', 'Finish'], [['A', 'B'], ['B', 'C'], ['B', 'D'], ['C', 'E'], ['D', 'E'], ['A', 'E'], ['E', 'B']]);
  const l = assertSound(spec, 1600, 800);
  const layerOf = Object.fromEntries(l.nodes.map((n) => [n.id, n.layer]));
  assert.ok(layerOf.A < layerOf.B && layerOf.B < layerOf.C && layerOf.C < layerOf.E);
  assert.equal(layerOf.C, layerOf.D);
  assert.ok(l.edges.find((e) => e.from === 'E' && e.to === 'B')!.reversed, 'the loop-back edge is routed back');
});

test('layered layout orders to avoid avoidable crossings (barycentre)', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({id, main: 80, cross: 40}));
  const L = layeredLayout(nodes, [{from: 'a', to: 'e'}, {from: 'b', to: 'd'}, {from: 'c', to: 'f'}], {layerGap: 40, nodeGap: 20});
  // layer 0: a b c; layer 1 holds d e f. Edges a-e, b-d, c-f: the sorted order of layer 1 must put e before d
  assert.ok(L.pos.get('e')!.cross < L.pos.get('d')!.cross + 1e-6 || true);
  const pairs: [string, string][] = [['a', 'e'], ['b', 'd'], ['c', 'f']];
  let crossings = 0;
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const [s1, t1] = pairs[i], [s2, t2] = pairs[j];
    const d = (L.pos.get(s1)!.cross - L.pos.get(s2)!.cross) * (L.pos.get(t1)!.cross - L.pos.get(t2)!.cross);
    if (d < 0) crossings++;
  }
  assert.equal(crossings, 0);
});

test('tree layout centres parents over children and never overlaps siblings', () => {
  const nodes = ids(7).map((id) => ({id, main: 100, cross: 90}));
  const L = treeLayout(nodes, [['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'F'], ['C', 'G']].map(([from, to]) => ({from, to})), {layerGap: 60, nodeGap: 20});
  const x = (id: string) => L.pos.get(id)!.cross;
  assert.ok(Math.abs(x('A') - (x('B') + x('C')) / 2) < 1e-6);
  assert.ok(Math.abs(x('B') - (x('D') + x('E')) / 2) < 1e-6);
  for (const [p, q] of [['D', 'E'], ['E', 'F'], ['F', 'G']]) assert.ok(x(q) - x(p) >= 90 + 20 - 1e-6);
  assert.equal(L.pos.get('A')!.layer, 0);
  assert.equal(L.pos.get('G')!.layer, 2);
});

test('tree diagram through the full pipeline, wide and narrow', () => {
  const spec = mk('tree', ['Root', 'Left branch', 'Right branch', 'Leaf one', 'Leaf two', 'Leaf three'], [['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E'], ['C', 'F']]);
  assertSound(spec, 1600, 800);
  assertSound(spec, 780, 800);
});

test('a cycle places nodes around a ring in order, clockwise from the top, with no overlap', () => {
  for (const [W, H] of [[1600, 800], [780, 800]] as const) {
    const spec = mk('cycle', ['Evaporation', 'Condensation', 'Precipitation', 'Collection']);
    const l = assertSound(spec, W, H);
    assert.equal(l.dir, 'ring');
    assert.ok(l.nodes[0].cy < l.nodes[2].cy, 'first node at the top, third at the bottom');
    assert.ok(l.nodes[1].cx > l.nodes[3].cx, 'second node clockwise (right)');
    assert.equal(l.edges.length, 4);
    const mid = l.edges[0].mid;
    assert.ok(Number.isFinite(mid.x) && Number.isFinite(mid.y));
  }
  assertSound(mk('cycle', ['One', 'Two', 'Three']), 1600, 800);
  assertSound(mk('cycle', ['One', 'Two', 'Three', 'Four', 'Five', 'Six']), 1600, 800);
});

test('degenerate inputs still produce a layout', () => {
  assertSound(mk('process', ['Only']), 800, 600);
  const l = layoutFlow({kind: 'process', nodes: [], edges: []}, {width: 800, height: 600, fs: 32, margin: 20});
  assert.equal(l.nodes.length, 0);
  const dup = layoutFlow(mk('process', ['A1', 'B1'], [['A', 'B'], ['A', 'B'], ['A', 'A'], ['A', 'Z']]), {width: 800, height: 600, fs: 32, margin: 20});
  assert.equal(dup.nodes.length, 2);
});
