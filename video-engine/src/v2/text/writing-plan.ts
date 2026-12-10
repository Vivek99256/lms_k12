// The writing timeline: given the pen strokes of a block of text (already placed in pixels, in writing order) work out WHEN each stroke is drawn, where the
// pen is at any moment, and how much of each stroke is on the page. Everything is a pure function of a normalised time `u` in 0..1, so a frame is a function
// of the narration progress and nothing else. Pure; importable by plain Node.
export type PlanPt = {x: number; y: number; r: number};
export type StrokeKind = 'stroke' | 'dot' | 'bar' | 'headline' | 'rule' | 'mark';
export type StrokeIn = {pts: PlanPt[]; kind: StrokeKind; /** extra pause (in units of the size) AFTER this stroke, before the next */ pauseAfter?: number; tag?: string; /** colour of the ink (also of the pen tip while this stroke is written) */ color?: string; /** index of the text line / drawing the stroke belongs to */ group?: number};
export type PlanStroke = {
  id: number; pts: PlanPt[]; cum: number[]; len: number; kind: StrokeKind; tag?: string; color?: string; group?: number;
  /** normalised start/end time of the stroke in 0..1 */
  t0: number; t1: number;
  chunks: Chunk[];
};
/** A run of points that share (about) one half-width: the unit the mask is drawn in. */
export type Chunk = {from: number; to: number; r: number; startLen: number; endLen: number};
export type Hop = {from: PlanPt; to: PlanPt; tPause: number; tMove: number; tEnd: number};
export type Plan = {strokes: PlanStroke[]; hops: Hop[]; /** total length in abstract units, for scaling to a duration */ weight: number};
export type PlanOptions = {
  /** Size of the writing in px (font size): scales pauses and pen start-up. */
  size: number;
  /** Pause before every stroke, in units of the size (default 0.18). */
  strokeBase?: number;
  /** Extra pause after a word / a line, in units of the size. */
  wordPause?: number;
  linePause?: number;
};

const dist = (a: PlanPt, b: PlanPt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Cumulative arc length per point. */
export function cumulative(pts: PlanPt[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + dist(pts[i - 1], pts[i]));
  return out;
}

/** Split a stroke into chunks of roughly constant half-width (for a mask whose width follows the ink). */
export function makeChunks(pts: PlanPt[], cum: number[]): Chunk[] {
  if (pts.length < 2) return [];
  const chunks: Chunk[] = [];
  let from = 0, rMax = pts[0].r, rMin = pts[0].r;
  for (let i = 1; i < pts.length; i++) {
    const nMax = Math.max(rMax, pts[i].r), nMin = Math.min(rMin, pts[i].r);
    if (nMax - nMin > 0.3 * nMax + 0.5 && i - from >= 2) {
      chunks.push({from, to: i, r: rMax, startLen: cum[from], endLen: cum[i]});
      from = i; rMax = pts[i].r; rMin = pts[i].r;
    } else { rMax = nMax; rMin = nMin; }
  }
  chunks.push({from, to: pts.length - 1, r: rMax, startLen: cum[from], endLen: cum[pts.length - 1]});
  return chunks;
}

/** Build the timeline for strokes given in writing order. Gaps between strokes include the pen's trip; `pauseAfter` adds thinking time. */
export function buildPlan(strokes: StrokeIn[], opts: PlanOptions): Plan {
  const size = opts.size, base = (opts.strokeBase ?? 0.18) * size;
  const items: {s: StrokeIn; cum: number[]; len: number; weight: number; gapBefore: number; hopW: number; pauseW: number}[] = [];
  let weight = 0;
  strokes.forEach((s, i) => {
    const cum = cumulative(s.pts), len = cum[cum.length - 1] || 0;
    const prev = items[i - 1];
    let hopW = 0, pauseW = 0;
    if (prev) {
      hopW = Math.min(dist(prev.s.pts[prev.s.pts.length - 1], s.pts[0]), 4 * size) * 0.22;
      pauseW = (prev.s.pauseAfter ?? 0) * size;
    }
    const w = Math.max(len, 0.25 * size) + base;
    items.push({s, cum, len, weight: w, gapBefore: hopW + pauseW, hopW, pauseW});
    weight += w + hopW + pauseW;
  });
  const plan: Plan = {strokes: [], hops: [], weight: Math.max(1e-6, weight)};
  let t = 0;
  items.forEach((it, i) => {
    const gap = it.gapBefore / plan.weight;
    if (i > 0) {
      const prev = plan.strokes[i - 1];
      plan.hops.push({from: prev.pts[prev.pts.length - 1], to: it.s.pts[0], tPause: t, tMove: t + it.pauseW / plan.weight, tEnd: t + gap});
    }
    t += gap;
    const t0 = t, t1 = t + it.weight / plan.weight;
    plan.strokes.push({id: i, pts: it.s.pts, cum: it.cum, len: it.len, kind: it.s.kind, tag: it.s.tag, color: it.s.color, group: it.s.group, t0, t1, chunks: makeChunks(it.s.pts, it.cum)});
    t = t1;
  });
  return plan;
}

/** Slightly eased stroke progress: the pen speeds up after the start and slows towards the end, without ever stopping dead. */
export const strokeEase = (x: number) => { const c = Math.min(1, Math.max(0, x)); return 0.5 * c + 0.5 * (c * c * (3 - 2 * c)); };

export type PenState = {x: number; y: number; /** pen on the surface */ down: boolean; /** direction of travel in radians */ angle: number; /** index of the stroke being written, or -1 */ stroke: number};
export type PlanState = {
  /** 0..1 of each stroke that is on the page. */
  local: number[];
  pen: PenState | null;
};

/** Point on a stroke at arc length `s` (clamped), with the direction of travel. */
export function pointAt(st: {pts: PlanPt[]; cum: number[]; len: number}, s: number): {x: number; y: number; r: number; angle: number} {
  const {pts, cum} = st;
  if (pts.length === 1) return {...pts[0], angle: 0};
  const t = Math.min(st.len, Math.max(0, s));
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= t) lo = mid; else hi = mid; }
  const seg = cum[hi] - cum[lo] || 1, f = (t - cum[lo]) / seg;
  const a = pts[lo], b = pts[hi];
  return {x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, r: a.r + (b.r - a.r) * f, angle: Math.atan2(b.y - a.y, b.x - a.x)};
}

export function stateAt(plan: Plan, u: number): PlanState {
  const local = plan.strokes.map((s) => (u <= s.t0 ? 0 : u >= s.t1 ? 1 : strokeEase((u - s.t0) / (s.t1 - s.t0))));
  if (!plan.strokes.length || u <= 0) return {local, pen: null};
  let pen: PenState | null = null;
  const lastIdx = plan.strokes.length - 1;
  if (u >= plan.strokes[lastIdx].t1) {
    const s = plan.strokes[lastIdx], p = s.pts[s.pts.length - 1];
    return {local, pen: {x: p.x, y: p.y, down: false, angle: 0, stroke: -1}};
  }
  for (let i = 0; i < plan.strokes.length; i++) {
    const s = plan.strokes[i];
    if (u >= s.t0 && u < s.t1) {
      const p = pointAt(s, local[i] * s.len);
      pen = {x: p.x, y: p.y, down: true, angle: p.angle, stroke: i};
      break;
    }
    const hop = plan.hops[i];
    if (hop && u >= hop.tPause && u < hop.tEnd) {
      if (u < hop.tMove) pen = {x: hop.from.x, y: hop.from.y, down: false, angle: 0, stroke: -1};
      else {
        const f = (u - hop.tMove) / Math.max(1e-9, hop.tEnd - hop.tMove), e = f * f * (3 - 2 * f);
        const d = dist(hop.from, hop.to);
        pen = {x: hop.from.x + (hop.to.x - hop.from.x) * e, y: hop.from.y + (hop.to.y - hop.from.y) * e - Math.sin(Math.PI * e) * Math.min(0.12 * d, 14), down: false, angle: 0, stroke: -1};
      }
      break;
    }
  }
  if (!pen) { const s = plan.strokes[0], p = s.pts[0]; pen = {x: p.x, y: p.y, down: false, angle: 0, stroke: -1}; }
  return {local, pen};
}

/** The first `s` px of a stroke as a polyline (the last point interpolated). Returns at least one point once s > 0. */
export function partialPoints(st: {pts: PlanPt[]; cum: number[]; len: number}, from: number, to: number, s: number): PlanPt[] {
  const out: PlanPt[] = [];
  for (let i = from; i <= to; i++) {
    if (st.cum[i] <= s) out.push(st.pts[i]);
    else { const prev = st.pts[i - 1], seg = st.cum[i] - st.cum[i - 1] || 1, f = (s - st.cum[i - 1]) / seg; if (f > 0) out.push({x: prev.x + (st.pts[i].x - prev.x) * f, y: prev.y + (st.pts[i].y - prev.y) * f, r: prev.r + (st.pts[i].r - prev.r) * f}); break; }
  }
  return out;
}

/** SVG path data (M/L) for points, to 2 decimals. */
export function pathData(pts: PlanPt[]): string {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + pts[i].x.toFixed(2) + ' ' + pts[i].y.toFixed(2);
  return d;
}
