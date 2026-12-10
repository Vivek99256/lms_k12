// Label placement: pure, deterministic solvers shared by every diagram component, so labels never overlap each other, markers or the panel edge.
//   placeLabels  - free labels around anchor points (vertex names, point labels, pie slices): ring search over compass directions
//   spread1D     - labels stacked along one axis with a minimum gap, closest to where they want to be (callout columns, vertical timelines)
//   packLanes    - labels along an axis alternating sides and stepping out in levels until they stop colliding (horizontal timelines)
//   layoutCallouts - labels in side columns with leader lines that do not cross
// No React, no DOM: importable by plain Node and covered by labels.test.ts.

export type Box = {x: number; y: number; w: number; h: number};

export const overlapArea = (a: Box, b: Box, pad = 0): number => {
  const w = Math.min(a.x + a.w + pad, b.x + b.w) - Math.max(a.x - pad, b.x);
  const h = Math.min(a.y + a.h + pad, b.y + b.h) - Math.max(a.y - pad, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};
export const boxesOverlap = (a: Box, b: Box, pad = 0): boolean => overlapArea(a, b, pad) > 0;
const outsideArea = (a: Box, bounds: Box): number => {
  const inW = Math.max(0, Math.min(a.x + a.w, bounds.x + bounds.w) - Math.max(a.x, bounds.x));
  const inH = Math.max(0, Math.min(a.y + a.h, bounds.y + bounds.h) - Math.max(a.y, bounds.y));
  return a.w * a.h - inW * inH;
};

export type LabelReq = {
  id: string;
  /** The point being labelled. */
  ax: number; ay: number;
  /** Label size (px). */
  w: number; h: number;
  /** Radius of the marker at the anchor, so the label clears it. */
  r?: number;
  /** Preferred directions in degrees, tried first (0 = right, 90 = down, in screen coordinates). */
  prefer?: number[];
  /** Try only the preferred directions first (labels that must stay in a region, such as an angle's wedge); the full compass is the fallback. */
  strict?: boolean;
};
export type PlacedLabel = {id: string; x: number; y: number; w: number; h: number; cx: number; cy: number; /** direction tried, degrees */ dir: number; /** 0 = nearest ring */ ring: number; /** true when no collision-free spot existed */ clash: boolean};

const COMPASS = [0, 180, 270, 90, 315, 225, 45, 135, 292.5, 247.5, 337.5, 202.5, 22.5, 157.5, 67.5, 112.5]; // right, left, up, down, then diagonals

/** Place every label at the nearest collision-free spot around its anchor. Deterministic: same input, same output; earlier labels have priority. */
export function placeLabels(reqs: LabelReq[], opts: {bounds: Box; obstacles?: Box[]; gap?: number; rings?: number; step?: number}): PlacedLabel[] {
  const gap = opts.gap ?? 6;
  const step = opts.step ?? Math.max(10, gap * 2.2);
  const rings = opts.rings ?? 14;
  const fixed: Box[] = [...(opts.obstacles ?? [])];
  const out: PlacedLabel[] = [];
  for (const q of reqs) {
    const pref = q.prefer ?? [];
    const allDirs = [...pref, ...COMPASS.filter((d) => !pref.includes(d))];
    let best: PlacedLabel | null = null, bestCost = Infinity;
    for (const dirs of q.strict && pref.length ? [pref, allDirs] : [allDirs]) {
    search:
    for (let ring = 0; ring <= rings; ring++) {
      const d = (q.r ?? 0) + gap + ring * step;
      for (let di = 0; di < dirs.length; di++) {
        const th = (dirs[di] * Math.PI) / 180;
        const cx = q.ax + Math.cos(th) * (d + q.w / 2), cy = q.ay + Math.sin(th) * (d + q.h / 2);
        const box: Box = {x: cx - q.w / 2, y: cy - q.h / 2, w: q.w, h: q.h};
        let cost = outsideArea(box, opts.bounds) * 40;
        for (const f of fixed) cost += overlapArea(box, f, gap / 2) * 40;
        const pen = ring * 6 + di * 0.8;
        if (cost < 1e-6) { best = {id: q.id, x: box.x, y: box.y, w: q.w, h: q.h, cx, cy, dir: dirs[di], ring, clash: false}; bestCost = 0; break search; }
        cost += pen;
        if (cost < bestCost) { bestCost = cost; best = {id: q.id, x: box.x, y: box.y, w: q.w, h: q.h, cx, cy, dir: dirs[di], ring, clash: true}; }
      }
    }
    if (best && !best.clash) break;
    }
    const placed = best!;
    out.push(placed);
    fixed.push({x: placed.x, y: placed.y, w: placed.w, h: placed.h});
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ 1D

/**
 * Spread items along an axis so consecutive items are at least `gap` apart (edge to edge) and everything stays in [lo, hi], moving each as little
 * as possible. Input order is by `pos`; the result is in input order. Returns centres.
 */
export function spread1D(items: {pos: number; size: number}[], lo: number, hi: number, gap: number): number[] {
  const n = items.length;
  if (!n) return [];
  const idx = items.map((_, i) => i).sort((a, b) => items[a].pos - items[b].pos || a - b);
  let g = gap;
  const total = idx.reduce((s, i) => s + items[i].size, 0);
  if (total + g * (n - 1) > hi - lo) g = Math.max(0, (hi - lo - total) / Math.max(1, n - 1)); // cannot fit: tighten the gap rather than leave the range
  const c = idx.map((i) => items[i].pos);
  // clamp then iterate (pool-adjacent-violators style: push blocks apart around their mean)
  type Blk = {from: number; to: number; start: number};
  const blocks: Blk[] = [];
  const sizeOf = (a: number, b: number) => { let s = 0; for (let k = a; k <= b; k++) s += items[idx[k]].size; return s + g * (b - a); };
  for (let k = 0; k < n; k++) {
    blocks.push({from: k, to: k, start: c[k] - items[idx[k]].size / 2});
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
      if (a.start + sizeOf(a.from, a.to) + g > b.start + 1e-9) {
        // merge: the merged block is centred on the mean of the members' wanted centres
        const from = a.from, to = b.to;
        let want = 0;
        for (let m = from; m <= to; m++) {
          const offset = sizeOf(from, m) - items[idx[m]].size / 2; // centre of member m within the block
          want += c[m] - offset;
        }
        blocks.splice(blocks.length - 2, 2, {from, to, start: want / (to - from + 1)});
      } else break;
    }
    // keep the last block inside the range
    const last = blocks[blocks.length - 1];
    last.start = Math.max(last.start, lo);
  }
  // forward fix-ups for lower bound, then backward for the upper bound
  const res = new Array<number>(n).fill(0);
  let cursor = lo;
  const starts: number[] = new Array(n).fill(0);
  for (const b of blocks) {
    let s = Math.max(b.start, cursor);
    for (let m = b.from; m <= b.to; m++) { starts[m] = s; s += items[idx[m]].size + g; }
    cursor = s;
  }
  let limit = hi;
  for (let m = n - 1; m >= 0; m--) {
    const sz = items[idx[m]].size;
    if (starts[m] + sz > limit) starts[m] = limit - sz;
    limit = starts[m] - g;
  }
  for (let m = 0; m < n; m++) res[idx[m]] = starts[m] + items[idx[m]].size / 2;
  return res;
}

export type LanePlacement = {side: 0 | 1; level: number; overflow: boolean};
/**
 * Alternate items between two sides of an axis and step them outward in levels until labels (intervals [pos - size/2, pos + size/2]) no longer
 * collide with each other nor with another label's stem (the line from the axis to the label at `pos`). Items keep their input order priority.
 */
export function packLanes(items: {pos: number; size: number}[], opts: {maxLevels?: number; gap?: number; sides?: 1 | 2} = {}): LanePlacement[] {
  const maxLevels = opts.maxLevels ?? 4, gap = opts.gap ?? 12, sides = opts.sides ?? 2;
  const placed: {side: number; level: number; lo: number; hi: number; pos: number}[] = [];
  const out: LanePlacement[] = [];
  const conflict = (side: number, level: number, lo: number, hi: number, pos: number) => {
    for (const q of placed) {
      if (q.side !== side) continue;
      if (q.level === level) { if (lo < q.hi + gap && q.lo - gap < hi) return true; }
      else if (q.level < level) { if (pos > q.lo - gap / 2 && pos < q.hi + gap / 2) return true; } // my stem passes through a nearer label
      else if (q.pos > lo - gap / 2 && q.pos < hi + gap / 2) return true;                          // their stem passes through my label
    }
    return false;
  };
  items.forEach((it, i) => {
    const lo = it.pos - it.size / 2, hi = it.pos + it.size / 2;
    const order = sides === 1 ? [0] : i % 2 === 0 ? [0, 1] : [1, 0];
    let chosen: LanePlacement | null = null;
    for (let level = 0; level < maxLevels && !chosen; level++) {
      for (const side of order) if (!conflict(side, level, lo, hi, it.pos)) { chosen = {side: side as 0 | 1, level, overflow: false}; break; }
    }
    if (!chosen) chosen = {side: order[0] as 0 | 1, level: maxLevels - 1, overflow: true};
    placed.push({side: chosen.side, level: chosen.level, lo, hi, pos: it.pos});
    out.push(chosen);
  });
  return out;
}

// ------------------------------------------------------------------------------------------------ callouts

export type CalloutReq = {id: string; ax: number; ay: number; w: number; h: number; side?: 'left' | 'right'};
export type CalloutPlaced = {id: string; side: 'left' | 'right'; x: number; y: number; w: number; h: number; /** where the leader meets the label */ lx: number; ly: number};

/**
 * Labels in a left and a right column with leader lines to their anchors. Each label goes to the nearer column unless `side` is given (counts are
 * balanced when both fit); inside a column labels keep the order of their anchors' heights, so leaders do not cross, and are spread to the
 * minimum gap while staying as close as possible to their anchors.
 */
export function layoutCallouts(reqs: CalloutReq[], opts: {left: Box | null; right: Box | null; centerX: number; gap: number}): CalloutPlaced[] {
  const {left, right, centerX, gap} = opts;
  const side = (q: CalloutReq): 'left' | 'right' => (!left ? 'right' : !right ? 'left' : q.side ?? (q.ax < centerX ? 'left' : 'right'));
  const groups: Record<'left' | 'right', CalloutReq[]> = {left: [], right: []};
  for (const q of reqs) groups[side(q)].push(q);
  // balance: when one column has far more labels than fit, move the most central ones across
  if (left && right) {
    const fit = (col: Box, list: CalloutReq[]) => list.reduce((s, q) => s + q.h + gap, -gap) <= col.h;
    for (const [from, to, fromBox, toBox] of [['left', 'right', left, right], ['right', 'left', right, left]] as const) {
      while (!fit(fromBox, groups[from]) && groups[from].length > 1) {
        const cand = groups[from].filter((q) => !q.side).sort((a, b) => Math.abs(a.ax - centerX) - Math.abs(b.ax - centerX))[0];
        if (!cand || !fit(toBox, [...groups[to], cand])) break;
        groups[from].splice(groups[from].indexOf(cand), 1);
        groups[to].push(cand);
      }
    }
  }
  const out: CalloutPlaced[] = [];
  for (const s of ['left', 'right'] as const) {
    const col = s === 'left' ? left : right;
    const list = groups[s];
    if (!col || !list.length) continue;
    const ys = spread1D(list.map((q) => ({pos: q.ay, size: q.h})), col.y, col.y + col.h, gap);
    list.forEach((q, i) => {
      const x = s === 'left' ? col.x + col.w - q.w : col.x; // labels hug the diagram side of their column
      const y = ys[i] - q.h / 2;
      out.push({id: q.id, side: s, x, y, w: q.w, h: q.h, lx: s === 'left' ? x + q.w : x, ly: ys[i]});
    });
  }
  return reqs.map((q) => out.find((o) => o.id === q.id)!);
}

/** Boxes that cover a polyline (one per about `step` px of its length, padded by `pad`): obstacles that keep labels off a drawn line or curve. */
export function polylineBoxes(pts: [number, number][], step: number, pad: number): Box[] {
  const out: Box[] = [];
  let acc = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const flush = () => { if (acc > 0 || minX < Infinity) out.push({x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad}); acc = 0; minX = minY = Infinity; maxX = maxY = -Infinity; };
  const see = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const x0 = ax + ((bx - ax) * k) / n, y0 = ay + ((by - ay) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, y1 = ay + ((by - ay) * (k + 1)) / n;
      const l = len / n;
      if (acc > 0 && acc + l > step) flush();
      see(x0, y0); see(x1, y1); acc += l;
    }
  }
  if (minX < Infinity) flush();
  return out;
}
