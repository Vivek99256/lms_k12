// Pen-stroke extraction from a glyph bitmap: thinning to a one-pixel skeleton, a distance transform for the stroke half-width, a graph of the skeleton,
// removal of short spurs, and joining of the branches that continue each other through a junction into single pen strokes.
// The result is a list of polylines with a radius per point (the "medial axis transform"): drawing a disc of that radius along every polyline gives
// the glyph back, so a mask built from it reveals exactly the glyph while the pen moves along a believable path.
// Pure and deterministic (no randomness, no I/O); importable by plain Node.
import type {Bitmap} from './raster.ts';

export type Pt = {x: number; y: number; r: number};
export type RawStroke = {pts: Pt[]; closed: boolean};
export type ExtractOptions = {
  /** Spur length (in multiples of the local radius, plus 2 px) below which a dead-end branch is dropped. Default 1.6. */
  spur?: number;
  /** Largest turn (degrees) at a junction that still counts as "the same pen stroke continuing". Default 55. */
  maxTurnDeg?: number;
  /** Polyline simplification tolerance in px. Default 0.6. */
  simplify?: number;
  /** Chaikin smoothing passes after simplification. Default 2. */
  smooth?: number;
  /** Extra width (px) the mask gets beyond the measured stroke half-width. Default 2. */
  pad?: number;
};

const OFF8: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]; // N NE E SE S SW W NW

/** Guo-Hall parallel thinning. Returns a new 0/1 array; the input is not modified. A 1 px border of the bitmap is treated as background. */
export function thin(bm: Bitmap): Uint8Array {
  const {w, h} = bm;
  const img = Uint8Array.from(bm.data);
  for (let x = 0; x < w; x++) { img[x] = 0; img[(h - 1) * w + x] = 0; }
  for (let y = 0; y < h; y++) { img[y * w] = 0; img[y * w + w - 1] = 0; }
  const del: number[] = [];
  for (let guard = 0; guard < 200; guard++) {
    let changed = false;
    for (let it = 0; it < 2; it++) {
      del.length = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!img[i]) continue;
        const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1], p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
        const C = (!p2 && (p3 || p4) ? 1 : 0) + (!p4 && (p5 || p6) ? 1 : 0) + (!p6 && (p7 || p8) ? 1 : 0) + (!p8 && (p9 || p2) ? 1 : 0);
        if (C !== 1) continue;
        const N1 = (p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8);
        const N2 = (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9);
        const N = Math.min(N1, N2);
        if (N < 2 || N > 3) continue;
        const m = it === 0 ? ((p6 || p7 || !p9) && p8) : ((p2 || p3 || !p5) && p4);
        if (!m) del.push(i);
      }
      if (del.length) { changed = true; for (const i of del) img[i] = 0; }
    }
    if (!changed) break;
  }
  return img;
}

/** Distance from each ink pixel centre to the nearest background pixel centre (exact Euclidean; 0 on background). */
export function distanceTransform(bm: Bitmap): Float32Array {
  const {w, h} = bm;
  const INF = 1e12;
  const f = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = bm.data[i] ? INF : 0;
  const pass = (n: number, get: (k: number) => number, set: (k: number, d: number) => void) => {
    for (let q = 0; q < n; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; set(q, (q - v[k]) * (q - v[k]) + f[v[k]]); }
  };
  for (let x = 0; x < w; x++) pass(h, (y) => g[y * w + x], (y, d) => { g[y * w + x] = d; });
  for (let y = 0; y < h; y++) pass(w, (x) => g[y * w + x], (x, d) => { g[y * w + x] = d; });
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(g[i] >= INF / 2 ? 0 : g[i]);
  return out;
}

type P = {x: number; y: number};
type Edge = {a: number; b: number; pts: P[]};
type Node = {x: number; y: number; r: number};

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const polyLen = (pts: P[]) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };

/** Extract pen strokes from a glyph bitmap. Strokes come out unordered and with arbitrary direction (see stroke-order.ts). */
export function extractStrokes(bm: Bitmap, opts: ExtractOptions = {}): RawStroke[] {
  const {w, h} = bm;
  const spurK = opts.spur ?? 1.6, maxTurn = ((opts.maxTurnDeg ?? 55) * Math.PI) / 180;
  const sk = thin(bm);
  const dt = distanceTransform(bm);
  const idx = (x: number, y: number) => y * w + x;
  const nbrs = (i: number): number[] => {
    const x = i % w, y = (i - x) / w, out: number[] = [];
    for (const [dx, dy] of OFF8) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && sk[idx(nx, ny)]) out.push(idx(nx, ny)); }
    return out;
  };
  const deg = new Int8Array(w * h);
  const pixels: number[] = [];
  for (let i = 0; i < w * h; i++) if (sk[i]) { pixels.push(i); deg[i] = nbrs(i).length; }

  // junction clusters (connected pixels with 3+ neighbours)
  const cluster = new Int32Array(w * h).fill(-1);
  const nodes: Node[] = [];
  const nodeOfPixel = new Int32Array(w * h).fill(-1);
  const clusterPixels: number[][] = [];
  for (const i of pixels) {
    if (deg[i] < 3 || cluster[i] >= 0) continue;
    const id = clusterPixels.length, members: number[] = [], stack = [i];
    cluster[i] = id;
    while (stack.length) { const c = stack.pop()!; members.push(c); for (const n of nbrs(c)) if (deg[n] >= 3 && cluster[n] < 0) { cluster[n] = id; stack.push(n); } }
    clusterPixels.push(members);
  }
  const cx = (i: number) => (i % w) + 0.5, cy = (i: number) => Math.floor(i / w) + 0.5;
  clusterPixels.forEach((members, id) => {
    let sx = 0, sy = 0, r = 0;
    for (const m of members) { sx += cx(m); sy += cy(m); r = Math.max(r, dt[m]); }
    nodes.push({x: sx / members.length, y: sy / members.length, r});
    for (const m of members) nodeOfPixel[m] = id;
  });
  for (const i of pixels) if (deg[i] <= 1) { nodeOfPixel[i] = nodes.length; nodes.push({x: cx(i), y: cy(i), r: dt[i]}); }

  const visited = new Uint8Array(w * h);
  const edges: Edge[] = [];
  const seenZero = new Set<string>();
  const walkFrom = (s: number, n0: number) => {
    const startNode = nodeOfPixel[s];
    if (nodeOfPixel[n0] >= 0) {
      if (nodeOfPixel[n0] === startNode) return;
      const key = Math.min(s, n0) + ':' + Math.max(s, n0);
      if (seenZero.has(key)) return;
      seenZero.add(key);
      edges.push({a: startNode, b: nodeOfPixel[n0], pts: [{x: nodes[startNode].x, y: nodes[startNode].y}, {x: nodes[nodeOfPixel[n0]].x, y: nodes[nodeOfPixel[n0]].y}]});
      return;
    }
    if (visited[n0]) return;
    const pts: P[] = [{x: nodes[startNode].x, y: nodes[startNode].y}];
    let prev = s, cur = n0, end = -1;
    for (let guard = 0; guard < w * h; guard++) {
      if (nodeOfPixel[cur] >= 0) { end = nodeOfPixel[cur]; break; }
      visited[cur] = 1; pts.push({x: cx(cur), y: cy(cur)});
      const cand = nbrs(cur).filter((q) => q !== prev && !visited[q] && !(startNode >= 0 && cluster[q] === startNode && cluster[prev] === startNode));
      if (!cand.length) break;
      // prefer a 4-connected step, then the nearest
      cand.sort((p, q) => (Math.abs(cx(p) - cx(cur)) + Math.abs(cy(p) - cy(cur))) - (Math.abs(cx(q) - cx(cur)) + Math.abs(cy(q) - cy(cur))));
      prev = cur; cur = cand[0];
    }
    if (end < 0) end = startNode;
    pts.push({x: nodes[end].x, y: nodes[end].y});
    edges.push({a: startNode, b: end, pts});
  };
  for (const i of pixels) {
    if (nodeOfPixel[i] < 0) continue;
    for (const n of nbrs(i)) { if (cluster[i] >= 0 && cluster[n] === cluster[i]) continue; walkFrom(i, n); }
  }

  // closed rings that touch no node
  const rings: RawStroke[] = [];
  for (const i of pixels) {
    if (visited[i] || nodeOfPixel[i] >= 0) continue;
    const pts: P[] = [];
    let prev = -1, cur = i;
    for (let guard = 0; guard < w * h; guard++) {
      visited[cur] = 1; pts.push({x: cx(cur), y: cy(cur)});
      const cand = nbrs(cur).filter((q) => q !== prev && !visited[q]);
      if (!cand.length) break;
      cand.sort((p, q) => (Math.abs(cx(p) - cx(cur)) + Math.abs(cy(p) - cy(cur))) - (Math.abs(cx(q) - cx(cur)) + Math.abs(cy(q) - cy(cur))));
      prev = cur; cur = cand[0];
    }
    if (pts.length > 2) pts.push({...pts[0]});
    rings.push({pts: pts.map((p) => ({...p, r: 0})), closed: true});
  }

  // ---- graph clean-up on edges
  const incident = (n: number) => { const out: {e: Edge; end: 'a' | 'b'}[] = []; for (const e of edges) { if (e.a === n) out.push({e, end: 'a'}); if (e.b === n) out.push({e, end: 'b'}); } return out; };
  const reversed = (p: P[]) => [...p].reverse();
  const merge = (n: number, h1: {e: Edge; end: 'a' | 'b'}, h2: {e: Edge; end: 'a' | 'b'}) => {
    // orient edge1 so it ends at n, edge2 so it starts at n
    const first = h1.end === 'b' ? h1.e.pts : reversed(h1.e.pts), firstFar = h1.end === 'b' ? h1.e.a : h1.e.b;
    if (h1.e === h2.e) { // both ends of one edge meet at n: a ring
      edges.splice(edges.indexOf(h1.e), 1);
      rings.push({pts: h1.e.pts.map((p) => ({...p, r: 0})), closed: true});
      return;
    }
    const second = h2.end === 'a' ? h2.e.pts : reversed(h2.e.pts), secondFar = h2.end === 'a' ? h2.e.b : h2.e.a;
    edges.splice(edges.indexOf(h1.e), 1); edges.splice(edges.indexOf(h2.e), 1);
    edges.push({a: firstFar, b: secondFar, pts: [...first, ...second.slice(1)]});
    void n;
  };
  const dirAt = (hh: {e: Edge; end: 'a' | 'b'}, n: number): P => {
    const pts = hh.end === 'a' ? hh.e.pts : reversed(hh.e.pts);
    const D = Math.max(3, nodes[n].r * 1.5 + 2);
    let acc = 0, q = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) { acc += dist(pts[i - 1], pts[i]); if (acc >= D) { q = pts[i]; break; } }
    const dx = q.x - pts[0].x, dy = q.y - pts[0].y, l = Math.hypot(dx, dy) || 1;
    return {x: dx / l, y: dy / l};
  };
  const kOf = (n: number) => incident(n).length;
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    // 1. drop short spurs (a dead end attached to a junction)
    for (const e of [...edges]) {
      const ka = kOf(e.a), kb = kOf(e.b);
      if (e.a === e.b) continue;
      const spurNode = ka === 1 && kb >= 3 ? e.b : kb === 1 && ka >= 3 ? e.a : -1;
      if (spurNode >= 0 && polyLen(e.pts) < spurK * nodes[spurNode].r + 2) { edges.splice(edges.indexOf(e), 1); changed = true; }
    }
    // 2. nodes with exactly two branches are not junctions: join their branches
    for (let n = 0; n < nodes.length; n++) {
      const inc = incident(n);
      if (inc.length === 2) { merge(n, inc[0], inc[1]); changed = true; }
    }
    if (!changed) break;
  }
  // 2b. two crossing strokes of different weight skeletonise to two nearby junctions joined by a short edge: treat them as ONE crossing
  for (let guard = 0; guard < 100; guard++) {
    let did = false;
    for (const e of [...edges]) {
      if (e.a === e.b || kOf(e.a) < 3 || kOf(e.b) < 3) continue;
      const lim = 2.6 * Math.max(nodes[e.a].r, nodes[e.b].r) + 3;
      if (polyLen(e.pts) > lim) continue;
      const A = nodes[e.a], B = nodes[e.b];
      nodes[e.a] = {x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, r: Math.max(A.r, B.r)};
      edges.splice(edges.indexOf(e), 1);
      for (const o of edges) { if (o.a === e.b) { o.a = e.a; o.pts[0] = {x: nodes[e.a].x, y: nodes[e.a].y}; } if (o.b === e.b) { o.b = e.a; o.pts[o.pts.length - 1] = {x: nodes[e.a].x, y: nodes[e.a].y}; } }
      did = true; break;
    }
    if (!did) break;
  }
  for (let n = 0; n < nodes.length; n++) { const inc = incident(n); if (inc.length === 2) merge(n, inc[0], inc[1]); }
  // 3. continuity at real junctions: pair the branches that continue each other
  for (let n = 0; n < nodes.length; n++) {
    for (let guard = 0; guard < 20; guard++) {
      const inc = incident(n);
      if (inc.length < 2) break;
      let best: [number, number] | null = null, bestDot = Math.cos(Math.PI - maxTurn);
      const dirs = inc.map((hh) => dirAt(hh, n));
      for (let i = 0; i < inc.length; i++) for (let j = i + 1; j < inc.length; j++) {
        const d = dirs[i].x * dirs[j].x + dirs[i].y * dirs[j].y;
        if (d < bestDot) { bestDot = d; best = [i, j]; }
      }
      if (!best) break;
      merge(n, inc[best[0]], inc[best[1]]);
    }
  }
  // rings created by merging may have lost the node centre; edges that start and end on the same node are rings too
  const strokes: RawStroke[] = [...rings];
  for (const e of edges) strokes.push({pts: e.pts.map((p) => ({...p, r: 0})), closed: e.a === e.b && e.pts.length > 3});

  // radius from the distance transform at the nearest pixel, then smooth / simplify
  const radiusAt = (p: P) => {
    let best = 0;
    const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = x0 + dx, y = y0 + dy; if (x >= 0 && y >= 0 && x < w && y < h) best = Math.max(best, dt[idx(x, y)]); }
    return Math.max(0.5, best - 0.5);
  };
  const out: RawStroke[] = [];
  for (const s of strokes) {
    if (s.pts.length < 2) continue;
    const pts = s.pts.map((p) => ({x: p.x, y: p.y, r: radiusAt(p)}));
    out.push({pts: refine(pts, s.closed, opts.simplify ?? 0.6, opts.smooth ?? 2), closed: s.closed});
  }
  // isolated pixels (dots)
  for (const i of pixels) if (deg[i] === 0) out.push({pts: [{x: cx(i), y: cy(i), r: radiusAt({x: cx(i), y: cy(i)})}], closed: false});
  repairCoverage(bm, dt, out, opts.pad ?? 2);
  return out;
}

/**
 * Thinning drops ball terminals, thick blobs and some short hooks, and spur pruning drops more. Find ink the strokes would not reveal and add what is
 * needed: extend a stroke that ends next to it, or add a short stroke from the nearest point. Mutates `strokes`.
 */
function repairCoverage(bm: Bitmap, dt: Float32Array, strokes: RawStroke[], pad: number) {
  const {w, h} = bm;
  const cov = new Uint8Array(w * h);
  const stamp = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) if ((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2 <= r * r) cov[py * w + px] = 1;
  };
  const stampLine = (a: Pt, b: Pt) => { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y))); for (let k = 0; k <= n; k++) { const t = k / n; stamp(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.r + (b.r - a.r) * t + pad); } };
  for (const s of strokes) { if (s.pts.length === 1) stamp(s.pts[0].x, s.pts[0].y, s.pts[0].r + pad); for (let i = 1; i < s.pts.length; i++) stampLine(s.pts[i - 1], s.pts[i]); }
  let ink = 0;
  for (let i = 0; i < w * h; i++) if (bm.data[i]) ink++;
  for (let round = 0; round < 16; round++) {
    let best = -1, bestD = 0, miss = 0;
    for (let i = 0; i < w * h; i++) if (bm.data[i] && !cov[i]) { miss++; if (dt[i] > bestD) { bestD = dt[i]; best = i; } }
    if (best < 0 || miss < Math.max(8, 0.004 * ink)) break;
    const px = (best % w) + 0.5, py = Math.floor(best / w) + 0.5, target: Pt = {x: px, y: py, r: Math.max(0.5, bestD - 0.5)};
    let near: {s: RawStroke; i: number} | null = null, nd = Infinity;
    for (const s of strokes) for (let i = 0; i < s.pts.length; i++) { const d = Math.hypot(s.pts[i].x - px, s.pts[i].y - py); if (d < nd) { nd = d; near = {s, i}; } }
    if (!near) { strokes.push({pts: [target], closed: false}); stamp(px, py, target.r + pad); continue; }
    const q = near.s.pts[near.i];
    const mid = (a: Pt, b: Pt): Pt[] => { const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 3)); return Array.from({length: n - 1}, (_, k) => { const t = (k + 1) / n; return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t}; }); };
    const s = near.s;
    if (!s.closed && near.i === s.pts.length - 1 && s.pts.length > 1) s.pts.push(...mid(q, target), target);
    else if (!s.closed && near.i === 0 && s.pts.length > 1) s.pts.unshift(target, ...mid(q, target).reverse());
    else strokes.push({pts: [q, ...mid(q, target), target], closed: false});
    stampLine(q, target); stamp(px, py, target.r + pad);
  }
}

/** Light moving-average smoothing, Ramer-Douglas-Peucker simplification and Chaikin corner cutting. Open strokes keep their endpoints; rings stay closed. */
export function refine(pts: Pt[], closed: boolean, eps: number, chaikin: number): Pt[] {
  if (closed && pts.length > 4) return refineRing(pts.slice(0, -1), eps, chaikin);
  let p = pts;
  const n = p.length;
  if (n >= 5) {
    for (let pass = 0; pass < 2; pass++) {
      const q = p.map((pt) => ({...pt}));
      for (let i = 1; i < n - 1; i++) {
        const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
        let sx = 0, sy = 0, sr = 0, c = 0;
        for (let k = a; k <= b; k++) { sx += p[k].x; sy += p[k].y; sr += p[k].r; c++; }
        q[i] = {x: sx / c, y: sy / c, r: sr / c};
      }
      p = q;
    }
  }
  p = rdp(p, eps);
  for (let it = 0; it < chaikin && p.length > 2; it++) {
    const q: Pt[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push({x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, r: a.r * 0.75 + b.r * 0.25}, {x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, r: a.r * 0.25 + b.r * 0.75});
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/** A ring (without the repeated closing point): wrap-around smoothing, simplification split at the farthest point, closed Chaikin. Returns a closed polyline. */
function refineRing(ring: Pt[], eps: number, chaikin: number): Pt[] {
  const n = ring.length;
  let p = ring;
  for (let pass = 0; pass < 2; pass++) {
    p = p.map((_, i) => {
      let sx = 0, sy = 0, sr = 0;
      for (let k = -2; k <= 2; k++) { const q = p[(i + k + n) % n]; sx += q.x; sy += q.y; sr += q.r; }
      return {x: sx / 5, y: sy / 5, r: sr / 5};
    });
  }
  let far = 0, dmax = -1;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[i].x - p[0].x, p[i].y - p[0].y); if (d > dmax) { dmax = d; far = i; } }
  const first = rdp(p.slice(0, far + 1), eps), second = rdp([...p.slice(far), p[0]], eps);
  let q = [...first, ...second.slice(1, -1)]; // closed without the duplicate
  for (let it = 0; it < chaikin && q.length > 2; it++) {
    const o: Pt[] = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      o.push({x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, r: a.r * 0.75 + b.r * 0.25}, {x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, r: a.r * 0.25 + b.r * 0.75});
    }
    q = o;
  }
  return [...q, q[0]];
}

function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let dmax = 0, im = -1;
    const A = pts[a], B = pts[b], L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((B.x - A.x) * (A.y - pts[i].y) - (A.x - pts[i].x) * (B.y - A.y)) / L;
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > eps && im > 0) { keep[im] = 1; stack.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Total length of a stroke polyline. */
export const strokeLength = (pts: Pt[]) => polyLen(pts);

/** Fraction of ink pixels NOT within `r + pad` of some stroke point (0 = the strokes reveal the whole glyph). Densifies segments so gaps do not count. */
export function uncoveredFraction(bm: Bitmap, strokes: {pts: Pt[]}[], pad: number): number {
  const {w, h} = bm;
  const cov = new Uint8Array(w * h);
  for (const s of strokes) {
    const pts = s.pts;
    for (let i = 0; i < Math.max(1, pts.length - 1); i++) {
      const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, r = (a.r + (b.r - a.r) * t) + pad;
        const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r));
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) if ((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2 <= r * r) cov[py * w + px] = 1;
      }
    }
  }
  let ink = 0, miss = 0;
  for (let i = 0; i < w * h; i++) if (bm.data[i]) { ink++; if (!cov[i]) miss++; }
  return ink ? miss / ink : 0;
}
