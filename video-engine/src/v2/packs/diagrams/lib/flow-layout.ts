// Automatic, deterministic layout for node-link diagrams: layered (process / cause-effect chains), tree and cycle. Pure; importable by plain Node.
// The same input always gives the same output: no randomness, ties broken by input order.
import {spread1D} from './labels.ts';
import {measureBlock} from './text.ts';

export type NodeShape = 'rect' | 'pill' | 'circle' | 'diamond';
export type FlowKind = 'process' | 'chain' | 'tree' | 'cycle';
export type FlowNodeSpec = {id: string; label: string; shape?: NodeShape};
export type FlowEdgeSpec = {from: string; to: string; label?: string};
export type FlowSpec = {kind: FlowKind; nodes: FlowNodeSpec[]; edges: FlowEdgeSpec[]; dir?: 'lr' | 'tb' | 'auto'};

export type PlacedNode = {id: string; label: string; lines: string[]; shape: NodeShape; cx: number; cy: number; w: number; h: number; lh: number; fs: number; layer: number};
export type PlacedEdge = {from: string; to: string; label?: string; /** SVG path in px, from the source border to the target border */ d: string; /** arrow tip and unit direction at the target */ tip: {x: number; y: number; dx: number; dy: number}; /** midpoint for a label */ mid: {x: number; y: number}; reversed: boolean};
export type FlowLayout = {nodes: PlacedNode[]; edges: PlacedEdge[]; width: number; height: number; fs: number; dir: 'lr' | 'tb' | 'ring'; scale: number; overflow: boolean};

type V = {x: number; y: number};

// ------------------------------------------------------------------------------------------------ node boxes

/** Node size for a label at font size `fs`, wrapping at `maxW`. Diamonds and circles need extra room for the text. */
export function nodeBox(label: string, shape: NodeShape, fs: number, maxW: number): {w: number; h: number; lines: string[]; lh: number} {
  const padX = fs * 0.75, padY = fs * 0.5;
  const inner = shape === 'diamond' ? maxW * 0.8 : shape === 'circle' ? maxW * 0.85 : maxW;
  const b = measureBlock(label, fs, inner, 600, 5);
  let w = b.w + 2 * padX, h = b.h + 2 * padY;
  if (shape === 'diamond') { w = b.w * 1.75 + padX; h = b.h * 1.9 + padY * 1.2; }
  if (shape === 'circle') { const d = Math.max(w, h, Math.hypot(b.w, b.h) + padX); w = d; h = d; }
  return {w: Math.ceil(w), h: Math.ceil(h), lines: b.lines, lh: b.lh};
}

/** Where the line from the centre of a node box towards `toward` leaves the box (with `pad` px clearance). */
export function borderPoint(c: V, w: number, h: number, shape: NodeShape, toward: V, pad = 0): V {
  const dx = toward.x - c.x, dy = toward.y - c.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return {x: c.x, y: c.y};
  const ux = dx / len, uy = dy / len;
  const hw = w / 2 + pad, hh = h / 2 + pad;
  let t: number;
  if (shape === 'circle') t = hw;
  else if (shape === 'diamond') t = 1 / (Math.abs(ux) / hw + Math.abs(uy) / hh);
  else t = Math.min(Math.abs(ux) > 1e-9 ? hw / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? hh / Math.abs(uy) : Infinity);
  return {x: c.x + ux * t, y: c.y + uy * t};
}

// ------------------------------------------------------------------------------------------------ layered

type Item = {id: string; main: number; cross: number; dummy: boolean; layer: number; order: number; c: number};

export type LayeredOut = {pos: Map<string, {main: number; cross: number; layer: number}>; routes: {from: string; to: string; via: {main: number; cross: number}[]; reversed: boolean}[]; mainLen: number; crossLen: number};

/** Layered layout in abstract (main, cross) coordinates; the caller maps them to x/y. Sizes are extents along each axis. */
export function layeredLayout(nodes: {id: string; main: number; cross: number}[], edges: {from: string; to: string}[], opts: {layerGap: number; nodeGap: number}): LayeredOut {
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const seen = new Set<string>();
  const es = edges.filter((e) => index.has(e.from) && index.has(e.to) && e.from !== e.to && !seen.has(e.from + '>' + e.to) && (seen.add(e.from + '>' + e.to), true));
  // 1. break cycles: edges that close a loop in a depth-first walk are laid out reversed
  const out = new Map<string, number[]>();
  es.forEach((e, i) => { (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(i); });
  const state = new Map<string, number>();
  const rev = new Set<number>();
  const dfs = (id: string) => {
    state.set(id, 1);
    for (const ei of out.get(id) ?? []) {
      const t = es[ei].to, s = state.get(t) ?? 0;
      if (s === 1) rev.add(ei); else if (s === 0) dfs(t);
    }
    state.set(id, 2);
  };
  for (const n of nodes) if (!state.get(n.id)) dfs(n.id);
  const dag = es.map((e, i) => (rev.has(i) ? {from: e.to, to: e.from, ei: i} : {from: e.from, to: e.to, ei: i}));
  // 2. longest-path layering
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const indeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (const e of dag) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const queue = nodes.filter((n) => !indeg.get(n.id)).map((n) => n.id);
  const outDag = new Map<string, string[]>();
  for (const e of dag) (outDag.get(e.from) ?? outDag.set(e.from, []).get(e.from)!).push(e.to);
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (const v of outDag.get(u) ?? []) {
      layer.set(v, Math.max(layer.get(v)!, layer.get(u)! + 1));
      indeg.set(v, indeg.get(v)! - 1);
      if (indeg.get(v) === 0) queue.push(v);
    }
  }
  // 3. dummies for long edges
  const items = new Map<string, Item>();
  nodes.forEach((n, i) => items.set(n.id, {id: n.id, main: n.main, cross: n.cross, dummy: false, layer: layer.get(n.id)!, order: i, c: 0}));
  const chains: {ei: number; ids: string[]}[] = [];
  let dummyN = 0;
  for (const e of dag) {
    const ids = [e.from];
    for (let l = layer.get(e.from)! + 1; l < layer.get(e.to)!; l++) {
      const id = `\u0000d${dummyN++}`;
      items.set(id, {id, main: 0, cross: 6, dummy: true, layer: l, order: nodes.length + dummyN, c: 0});
      ids.push(id);
    }
    ids.push(e.to);
    chains.push({ei: e.ei, ids});
  }
  const nLayers = Math.max(0, ...[...items.values()].map((i) => i.layer)) + 1;
  const layers: string[][] = Array.from({length: nLayers}, () => []);
  for (const it of [...items.values()].sort((a, b) => a.order - b.order)) layers[it.layer].push(it.id);
  const nbrs = new Map<string, {up: string[]; down: string[]}>();
  for (const id of items.keys()) nbrs.set(id, {up: [], down: []});
  for (const ch of chains) for (let i = 0; i + 1 < ch.ids.length; i++) { nbrs.get(ch.ids[i])!.down.push(ch.ids[i + 1]); nbrs.get(ch.ids[i + 1])!.up.push(ch.ids[i]); }
  // 4. crossing reduction: barycentre sweeps, stable
  const rank = new Map<string, number>();
  const reindex = () => layers.forEach((l) => l.forEach((id, i) => rank.set(id, i)));
  reindex();
  for (let sweep = 0; sweep < 8; sweep++) {
    const downSweep = sweep % 2 === 0;
    const range = downSweep ? [...Array(nLayers).keys()].slice(1) : [...Array(nLayers).keys()].slice(0, -1).reverse();
    for (const li of range) {
      const bary = new Map<string, number>();
      for (const id of layers[li]) {
        const ns = downSweep ? nbrs.get(id)!.up : nbrs.get(id)!.down;
        bary.set(id, ns.length ? ns.reduce((s, n) => s + rank.get(n)!, 0) / ns.length : rank.get(id)!);
      }
      layers[li] = layers[li].map((id, i) => ({id, i})).sort((a, b) => bary.get(a.id)! - bary.get(b.id)! || a.i - b.i).map((x) => x.id);
      layers[li].forEach((id, i) => rank.set(id, i));
    }
  }
  // 5. coordinates
  const layerMain: number[] = layers.map((l) => Math.max(0, ...l.map((id) => items.get(id)!.main)));
  const mainAt: number[] = [];
  let m = 0;
  layerMain.forEach((sz, i) => { mainAt.push(m + sz / 2); m += sz + opts.layerGap; });
  const mainLen = Math.max(0, m - opts.layerGap);
  // initial cross: stack each layer, centred on 0
  for (const l of layers) {
    let cur = 0;
    for (const id of l) { const it = items.get(id)!; it.c = cur + it.cross / 2; cur += it.cross + opts.nodeGap; }
    const total = cur - opts.nodeGap;
    for (const id of l) items.get(id)!.c -= total / 2;
  }
  // pull towards neighbours, keep order and spacing
  for (let pass = 0; pass < 10; pass++) {
    const downward = pass % 2 === 0;
    const seq = downward ? [...Array(nLayers).keys()] : [...Array(nLayers).keys()].reverse();
    for (const li of seq) {
      const l = layers[li];
      const want = l.map((id) => {
        const it = items.get(id)!, nb = nbrs.get(id)!;
        const ns = [...nb.up, ...nb.down];
        const use = pass > 6 ? ns : downward ? nb.up : nb.down;
        const list = use.length ? use : ns;
        return list.length ? list.reduce((s, n) => s + items.get(n)!.c, 0) / list.length : it.c;
      });
      const placed = spread1D(l.map((id, i) => ({pos: want[i], size: items.get(id)!.cross})), -1e6, 1e6, opts.nodeGap);
      l.forEach((id, i) => { items.get(id)!.c = placed[i]; });
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const it of items.values()) { lo = Math.min(lo, it.c - it.cross / 2); hi = Math.max(hi, it.c + it.cross / 2); }
  if (!Number.isFinite(lo)) { lo = 0; hi = 0; }
  const pos = new Map<string, {main: number; cross: number; layer: number}>();
  for (const [id, it] of items) pos.set(id, {main: mainAt[it.layer], cross: it.c - lo, layer: it.layer});
  const routes = chains.map((ch) => {
    const e = es[ch.ei];
    return {from: e.from, to: e.to, via: ch.ids.slice(1, -1).map((id) => ({main: pos.get(id)!.main, cross: pos.get(id)!.cross})), reversed: rev.has(ch.ei)};
  });
  // `via` stays in layering order (earlier layer first), also for reversed edges; the renderer flips the path
  return {pos, routes, mainLen, crossLen: hi - lo};
}

// ------------------------------------------------------------------------------------------------ tree

export function treeLayout(nodes: {id: string; main: number; cross: number}[], edges: {from: string; to: string}[], opts: {layerGap: number; nodeGap: number}): LayeredOut {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map<string, string>();
  const kids = new Map<string, string[]>();
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to) || e.from === e.to || parent.has(e.to)) continue;
    // refuse a parent assignment that would close a loop
    let up: string | undefined = e.from, loop = false;
    while (up) { if (up === e.to) { loop = true; break; } up = parent.get(up); }
    if (loop) continue;
    parent.set(e.to, e.from);
    (kids.get(e.from) ?? kids.set(e.from, []).get(e.from)!).push(e.to);
  }
  const roots = nodes.filter((n) => !parent.has(n.id)).map((n) => n.id);
  const depth = new Map<string, number>();
  const extent = new Map<string, number>();
  const compute = (id: string, d: number): number => {
    depth.set(id, d);
    const ks = kids.get(id) ?? [];
    const sum = ks.reduce((s, k) => s + compute(k, d + 1), 0) + Math.max(0, ks.length - 1) * opts.nodeGap;
    const e = Math.max(byId.get(id)!.cross, sum);
    extent.set(id, e);
    return e;
  };
  const totalCross = roots.reduce((s, r) => s + compute(r, 0), 0) + Math.max(0, roots.length - 1) * opts.nodeGap * 1.5;
  const pos = new Map<string, {main: number; cross: number; layer: number}>();
  const nDepth = Math.max(0, ...depth.values()) + 1;
  const layerMain = Array.from({length: nDepth}, (_, d) => Math.max(0, ...nodes.filter((n) => depth.get(n.id) === d).map((n) => n.main)));
  const mainAt: number[] = [];
  let m = 0;
  layerMain.forEach((sz) => { mainAt.push(m + sz / 2); m += sz + opts.layerGap; });
  const place = (id: string, start: number) => {
    const e = extent.get(id)!, ks = kids.get(id) ?? [];
    pos.set(id, {main: mainAt[depth.get(id)!], cross: start + e / 2, layer: depth.get(id)!});
    let cur = start + (e - (ks.reduce((s, k) => s + extent.get(k)!, 0) + Math.max(0, ks.length - 1) * opts.nodeGap)) / 2;
    for (const k of ks) { place(k, cur); cur += extent.get(k)! + opts.nodeGap; }
  };
  let start = 0;
  for (const r of roots) { place(r, start); start += extent.get(r)! + opts.nodeGap * 1.5; }
  const routes = edges.filter((e) => byId.has(e.from) && byId.has(e.to) && e.from !== e.to).map((e) => ({from: e.from, to: e.to, via: [], reversed: false}));
  return {pos, routes, mainLen: Math.max(0, m - opts.layerGap), crossLen: totalCross};
}

// ------------------------------------------------------------------------------------------------ paths

/** A smooth path through anchors for a layered layout: horizontal (lr) or vertical (tb) tangents at every anchor. */
export function smoothPath(pts: V[], dir: 'lr' | 'tb'): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    if (dir === 'lr') { const mx = (p.x + q.x) / 2; d += `C${mx.toFixed(2)} ${p.y.toFixed(2)} ${mx.toFixed(2)} ${q.y.toFixed(2)} ${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }
    else { const my = (p.y + q.y) / 2; d += `C${p.x.toFixed(2)} ${my.toFixed(2)} ${q.x.toFixed(2)} ${my.toFixed(2)} ${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }
  }
  return d;
}

// ------------------------------------------------------------------------------------------------ the whole thing

export type FlowLayoutOpts = {width: number; height: number; fs: number; margin: number; minFs?: number};
const memo = new Map<string, FlowLayout>();

type Trial = {layout: FlowLayout; eff: number};

function layoutOnce(spec: FlowSpec, dir: 'lr' | 'tb' | 'ring', fs: number, wrapW: number, W: number, H: number, margin: number): Trial {
  const shapeOf = (n: FlowNodeSpec): NodeShape => n.shape ?? (spec.kind === 'cycle' ? 'pill' : 'rect');
  const boxes = new Map(spec.nodes.map((n) => [n.id, {n, ...nodeBox(n.label, shapeOf(n), fs, wrapW)}]));
  const gap = fs * 1.6, ngap = fs * 0.7;
  let placed: PlacedNode[] = [];
  let edges: PlacedEdge[] = [];
  let width = 0, height = 0;

  const mkNode = (id: string, cx: number, cy: number, layer: number): PlacedNode => {
    const b = boxes.get(id)!;
    return {id, label: b.n.label, lines: b.lines, shape: shapeOf(b.n), cx, cy, w: b.w, h: b.h, lh: b.lh, fs, layer};
  };

  if (dir === 'ring') {
    const n = spec.nodes.length;
    const maxW = Math.max(...[...boxes.values()].map((b) => b.w)), maxH = Math.max(...[...boxes.values()].map((b) => b.h));
    // The ring is as large as the panel allows; node boxes then have to avoid each other, which is checked by the caller through `overflow`.
    const rx = Math.max(maxW / 2 + 10, (W - 2 * margin - maxW) / 2), ry = Math.max(maxH / 2 + 10, (H - 2 * margin - maxH) / 2);
    const cxm = W / 2, cym = H / 2;
    const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    placed = spec.nodes.map((nd, i) => mkNode(nd.id, cxm + Math.cos(angle(i)) * rx, cym + Math.sin(angle(i)) * ry, i));
    const byId = new Map(placed.map((p) => [p.id, p]));
    // arcs along the ellipse, from where it leaves one box to where it enters the next
    const inside = (p: PlacedNode, x: number, y: number, pad: number) => {
      const dx = Math.abs(x - p.cx) / (p.w / 2 + pad), dy = Math.abs(y - p.cy) / (p.h / 2 + pad);
      return p.shape === 'circle' ? Math.hypot(dx, dy) <= 1 : p.shape === 'diamond' ? dx + dy <= 1 : dx <= 1 && dy <= 1;
    };
    const ptAt = (th: number) => ({x: cxm + Math.cos(th) * rx, y: cym + Math.sin(th) * ry});
    spec.edges.forEach((e) => {
      const a = byId.get(e.from), b = byId.get(e.to);
      if (!a || !b) return;
      const ia = spec.nodes.findIndex((x) => x.id === e.from), ib = spec.nodes.findIndex((x) => x.id === e.to);
      const forward = ((ib - ia + n) % n) <= n / 2; // shorter way round
      const sgn = forward ? 1 : -1;
      const t0 = angle(ia), span = forward ? ((ib - ia + n) % n) * ((2 * Math.PI) / n) : ((ia - ib + n) % n) * ((2 * Math.PI) / n);
      const step = 0.002;
      let s = 0;
      while (s < span && inside(a, ptAt(t0 + sgn * s).x, ptAt(t0 + sgn * s).y, 8)) s += step;
      let t = span;
      while (t > s && inside(b, ptAt(t0 + sgn * t).x, ptAt(t0 + sgn * t).y, 14)) t -= step;
      if (t <= s + 0.01) { s = Math.min(s, span * 0.3); t = Math.max(t, span * 0.7); }
      const p0 = ptAt(t0 + sgn * s), p1 = ptAt(t0 + sgn * t);
      const large = (t - s) > Math.PI ? 1 : 0;
      const sweep = sgn > 0 ? 1 : 0; // y down: increasing angle is clockwise
      const tan = {x: -Math.sin(t0 + sgn * t) * rx * sgn, y: Math.cos(t0 + sgn * t) * ry * sgn};
      const tl = Math.hypot(tan.x, tan.y) || 1;
      const mid = ptAt(t0 + sgn * (s + t) / 2);
      edges.push({from: e.from, to: e.to, label: e.label, d: `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}A${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${large} ${sweep} ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`, tip: {x: p1.x, y: p1.y, dx: tan.x / tl, dy: tan.y / tl}, mid, reversed: false});
    });
    width = W; height = H;
  } else {
    const horizontal = dir === 'lr';
    const lnodes = spec.nodes.map((n) => { const b = boxes.get(n.id)!; return {id: n.id, main: horizontal ? b.w : b.h, cross: horizontal ? b.h : b.w}; });
    const le = spec.edges.map((e) => ({from: e.from, to: e.to}));
    const L = spec.kind === 'tree' ? treeLayout(lnodes, le, {layerGap: gap, nodeGap: ngap}) : layeredLayout(lnodes, le, {layerGap: gap, nodeGap: ngap});
    const xy = (m: number, c: number): V => (horizontal ? {x: m, y: c} : {x: c, y: m});
    placed = spec.nodes.map((nd) => { const p = L.pos.get(nd.id)!; const q = xy(p.main, p.cross); return mkNode(nd.id, q.x, q.y, p.layer); });
    const byId = new Map(placed.map((p) => [p.id, p]));
    const lblMap = new Map(spec.edges.map((e) => [e.from + '>' + e.to, e.label]));
    for (const r of L.routes) {
      const a = byId.get(r.from)!, b = byId.get(r.to)!;
      const first = r.reversed ? b : a, last = r.reversed ? a : b; // layering order: first is in the earlier layer
      const side = (p: PlacedNode, s: 1 | -1): V => (horizontal ? {x: p.cx + s * p.w / 2, y: p.cy} : {x: p.cx, y: p.cy + s * p.h / 2});
      const chain: V[] = [side(first, 1), ...r.via.map((v) => xy(v.main, v.cross)), side(last, -1)];
      const pad = 6;
      // pull the endpoints off the border so arrowheads do not touch
      if (first.layer !== last.layer) {
        chain[0] = horizontal ? {x: chain[0].x + pad * 0.3, y: chain[0].y} : {x: chain[0].x, y: chain[0].y + pad * 0.3};
        chain[chain.length - 1] = horizontal ? {x: chain[chain.length - 1].x - pad, y: chain[chain.length - 1].y} : {x: chain[chain.length - 1].x, y: chain[chain.length - 1].y - pad};
      }
      let d: string, tip: PlacedEdge['tip'], mid: V;
      if (first.layer === last.layer) {
        const p0 = borderPoint({x: first.cx, y: first.cy}, first.w, first.h, first.shape, {x: last.cx, y: last.cy}, 2);
        const p1 = borderPoint({x: last.cx, y: last.cy}, last.w, last.h, last.shape, {x: first.cx, y: first.cy}, 8);
        const ux = p1.x - p0.x, uy = p1.y - p0.y, l = Math.hypot(ux, uy) || 1;
        d = `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}L${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
        tip = {x: p1.x, y: p1.y, dx: ux / l, dy: uy / l}; mid = {x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2};
      } else {
        const pts = r.reversed ? chain.slice().reverse() : chain;
        d = smoothPath(pts, horizontal ? 'lr' : 'tb');
        const last2 = pts[pts.length - 1], prev2 = pts[pts.length - 2];
        // end tangent of the final cubic: along the main axis, towards the target
        const sgn = (horizontal ? Math.sign(last2.x - prev2.x) : Math.sign(last2.y - prev2.y)) || (r.reversed ? -1 : 1);
        tip = horizontal ? {x: last2.x, y: last2.y, dx: sgn, dy: 0} : {x: last2.x, y: last2.y, dx: 0, dy: sgn};
        const mi = (pts.length - 1) / 2;
        const lo = pts[Math.floor(mi)], hi = pts[Math.ceil(mi)];
        mid = {x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2};
      }
      edges.push({from: r.from, to: r.to, label: lblMap.get(r.from + '>' + r.to), d, tip, mid, reversed: r.reversed});
    }
    width = horizontal ? L.mainLen : L.crossLen; height = horizontal ? L.crossLen : L.mainLen;
  }

  // fit: scale down uniformly if the layout is larger than the panel, then centre it
  const aw = W - 2 * margin, ah = H - 2 * margin;
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const p of placed) { bx0 = Math.min(bx0, p.cx - p.w / 2); bx1 = Math.max(bx1, p.cx + p.w / 2); by0 = Math.min(by0, p.cy - p.h / 2); by1 = Math.max(by1, p.cy + p.h / 2); }
  if (!Number.isFinite(bx0)) { bx0 = by0 = 0; bx1 = by1 = 1; }
  const bw = bx1 - bx0, bh = by1 - by0;
  const scale = dir === 'ring' ? Math.min(1, aw / Math.max(1, bw), ah / Math.max(1, bh)) : Math.min(1, aw / Math.max(1, bw), ah / Math.max(1, bh));
  const ox = (W - bw * scale) / 2 - bx0 * scale, oy = (H - bh * scale) / 2 - by0 * scale;
  const tr = (x: number, y: number) => ({x: x * scale + ox, y: y * scale + oy});
  const sPath = (d: string) => d.replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_m, a, b) => { const q = tr(Number(a), Number(b)); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; });
  const sPathArc = (d: string) => {
    // arcs carry radii and flags that must not be treated as coordinates: handle `M x y A rx ry rot large sweep x y`
    const m = /^M(-?[\d.]+) (-?[\d.]+)A(-?[\d.]+) (-?[\d.]+) 0 (\d) (\d) (-?[\d.]+) (-?[\d.]+)$/.exec(d);
    if (!m) return d;
    const p0 = tr(Number(m[1]), Number(m[2])), p1 = tr(Number(m[7]), Number(m[8]));
    return `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}A${(Number(m[3]) * scale).toFixed(2)} ${(Number(m[4]) * scale).toFixed(2)} 0 ${m[5]} ${m[6]} ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  };
  const nodes2 = placed.map((p) => { const q = tr(p.cx, p.cy); return {...p, cx: q.x, cy: q.y, w: p.w * scale, h: p.h * scale, lh: p.lh * scale, fs: p.fs * scale}; });
  const edges2 = edges.map((e) => { const t = tr(e.tip.x, e.tip.y), m = tr(e.mid.x, e.mid.y); return {...e, d: dir === 'ring' ? sPathArc(e.d) : e.d.startsWith('M') && e.d.includes('A') ? sPathArc(e.d) : sPath(e.d), tip: {...e.tip, x: t.x, y: t.y}, mid: m}; });
  let overflow = scale < 0.999 && fs * scale < 28;
  // ring layouts can still collide when boxes are wide: detect it
  if (dir === 'ring') for (let i = 0; i < nodes2.length && !overflow; i++) for (let j = i + 1; j < nodes2.length; j++) {
    const a = nodes2[i], b = nodes2[j];
    if (Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 6 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + 6) { overflow = true; break; }
  }
  return {layout: {nodes: nodes2, edges: edges2, width: W, height: H, fs: fs * scale, dir, scale, overflow}, eff: overflow ? fs * scale * 0.5 : fs * scale};
}

/** Lay a diagram out in a width x height panel. Tries node text sizes, wrap widths and (for chains and trees) both directions, and keeps the one with the largest on-screen text. */
export function layoutFlow(spec: FlowSpec, opts: FlowLayoutOpts): FlowLayout {
  const key = JSON.stringify([spec, opts.width, opts.height, opts.fs, opts.margin]);
  const hit = memo.get(key);
  if (hit) return hit;
  const dirs: ('lr' | 'tb' | 'ring')[] = spec.kind === 'cycle' ? ['ring'] : spec.dir === 'lr' ? ['lr'] : spec.dir === 'tb' ? ['tb'] : ['lr', 'tb'];
  const wraps = [5.5, 8, 11.5];
  let best: Trial | null = null;
  for (const dir of dirs) for (const wf of wraps) for (const k of [1, 0.9]) {
    const fs = opts.fs * k;
    const t = layoutOnce(spec, dir, fs, wf * fs, opts.width, opts.height, opts.margin);
    if (!best || t.eff > best.eff + 1e-6) best = t;
  }
  const result = best!.layout;
  if (memo.size > 200) memo.clear();
  memo.set(key, result);
  return result;
}

/** Edges to use when none are given: consecutive nodes, closing the loop for a cycle. Tree: each node hangs under the previous one at the matching level is NOT guessed. */
export function defaultEdges(kind: FlowKind, nodes: {id: string}[]): FlowEdgeSpec[] {
  const out: FlowEdgeSpec[] = [];
  for (let i = 0; i + 1 < nodes.length; i++) out.push({from: nodes[i].id, to: nodes[i + 1].id});
  if (kind === 'cycle' && nodes.length > 2) out.push({from: nodes[nodes.length - 1].id, to: nodes[0].id});
  return out;
}
