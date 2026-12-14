// Pen direction and stroke order for the strokes of ONE glyph cluster, by the rules a teacher writes by: left to right, top to bottom, bowls counter-clockwise,
// the dot of an i after its stem, a crossbar after the stem it crosses, and (Devanagari) the headline after the letter body. Pure and deterministic.
import type {Pt, RawStroke} from './skeleton.ts';
import {strokeLength} from './skeleton.ts';
import type {TextScript} from './script.ts';

export type StrokeKind = 'stroke' | 'dot' | 'bar' | 'headline';
export type OrderedStroke = RawStroke & {kind: StrokeKind};
export type OrderOptions = {
  /** Bitmap box the strokes live in (only used for relative tests: top of the glyph, width). */
  w: number; h: number;
  script: TextScript | 'any';
};

type Box = {minX: number; maxX: number; minY: number; maxY: number};
const boxOf = (pts: Pt[]): Box => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  return {minX, maxX, minY, maxY};
};
const maxR = (pts: Pt[]) => pts.reduce((m, p) => Math.max(m, p.r), 0);

/** Signed area in y-down screen space: positive = clockwise on screen. */
function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
  return a / 2;
}

/** Rotate a closed polyline so it starts at its top-right-most point, and make it run counter-clockwise on screen. */
function orientRing(pts: Pt[]): Pt[] {
  let ring = pts.slice(0, -1);
  if (signedArea(pts) > 0) ring = ring.reverse(); // clockwise on screen -> reverse
  let best = 0, bestScore = -Infinity;
  const b = boxOf(ring), cx = (b.minX + b.maxX) / 2;
  ring.forEach((p, i) => { const s = -p.y + 0.35 * (p.x - cx); if (s > bestScore) { bestScore = s; best = i; } });
  const rot = [...ring.slice(best), ...ring.slice(0, best)];
  return [...rot, {...rot[0]}];
}

/** Direction of an open stroke: mostly horizontal strokes run left to right, all others top to bottom. */
function orientOpen(pts: Pt[]): Pt[] {
  if (pts.length < 2) return pts;
  const a = pts[0], b = pts[pts.length - 1];
  const dx = b.x - a.x, dy = b.y - a.y;
  const flip = Math.abs(dx) > 1.25 * Math.abs(dy) ? dx < 0 : dy < 0;
  return flip ? [...pts].reverse() : pts;
}

const near = (a: Pt[], b: Pt[], slack: number): boolean => {
  const ra = maxR(a), rb = maxR(b), lim = ra + rb + slack;
  const stepA = Math.max(1, Math.floor(a.length / 40)), stepB = Math.max(1, Math.floor(b.length / 40));
  for (let i = 0; i < a.length; i += stepA) for (let j = 0; j < b.length; j += stepB) if (Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y) <= lim) return true;
  return false;
};

/** Orient every stroke and put them in writing order. Never drops or merges strokes. */
export function orderStrokes(strokes: RawStroke[], opts: OrderOptions): OrderedStroke[] {
  if (!strokes.length) return [];
  const oriented = strokes.map((s) => ({...s, pts: s.closed && s.pts.length > 3 ? orientRing(s.pts) : orientOpen(s.pts)}));
  const all = boxOf(oriented.flatMap((s) => s.pts));
  const gw = Math.max(1, all.maxX - all.minX), gh = Math.max(1, all.maxY - all.minY);
  type Info = {s: RawStroke; box: Box; len: number; kind: StrokeKind; idx: number};
  const infos: Info[] = oriented.map((s, idx) => {
    const box = boxOf(s.pts), len = strokeLength(s.pts), bw = box.maxX - box.minX, bh = box.maxY - box.minY;
    const dot = len < 3.2 * maxR(s.pts) + 4 || (bw < 3 * maxR(s.pts) + 3 && bh < 3 * maxR(s.pts) + 3);
    const horiz = !s.closed && bh <= 0.3 * bw && bw >= 0.25 * gw;
    const headline = opts.script === 'devanagari' && horiz && bw >= 0.5 * gw && box.minY - all.minY <= 0.22 * gh;
    return {s, box, len, idx, kind: dot ? 'dot' : headline ? 'headline' : horiz ? 'bar' : 'stroke'};
  });
  const solid = infos.filter((i) => i.kind !== 'dot');
  const touches = (i: Info) => solid.some((o) => o !== i && near(i.s.pts, o.s.pts, 3));
  const bars = infos.filter((i) => i.kind === 'bar' && opts.script === 'latin' && i.box.minY - all.minY > 0.12 * gh && touches(i) && solid.filter((o) => o.kind === 'stroke').length > 0);
  const lateDots = infos.filter((i) => i.kind === 'dot' && solid.some((o) => o.kind === 'stroke' && o.box.minY > i.box.maxY && i.box.minX <= o.box.maxX + 8 && i.box.maxX >= o.box.minX - 8 && (o.box.maxY - o.box.minY) > (o.box.maxX - o.box.minX)));
  const heads = infos.filter((i) => i.kind === 'headline');
  const skip = new Set<Info>([...bars, ...lateDots, ...heads]);
  const tol = 0.06 * gw;
  // a ring has no natural start, so it sorts by its left side (a bowl is written before a stem to its right, after a stem on its left)
  const key = (i: Info) => (i.s.closed ? i.box.minX + 0.15 * (i.box.maxX - i.box.minX) : i.s.pts[0].x);
  const normal = infos.filter((i) => !skip.has(i)).sort((a, b) => {
    const ax = Math.round(key(a) / Math.max(1, tol)), bx = Math.round(key(b) / Math.max(1, tol));
    return ax - bx || a.s.pts[0].y - b.s.pts[0].y || a.idx - b.idx;
  });
  const byX = (a: Info, b: Info) => a.s.pts[0].x - b.s.pts[0].x || a.idx - b.idx;
  return [...normal, ...bars.sort(byX), ...lateDots.sort(byX), ...heads.sort(byX)].map((i) => ({...i.s, kind: i.kind}));
}
