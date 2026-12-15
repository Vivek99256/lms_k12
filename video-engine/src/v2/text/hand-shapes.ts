// Hand-drawn annotation strokes: underline, circle, arrow, bracket, brace, tick, cross and box, as polylines with a half-width per point (pen pressure:
// thinner at the ends). Seeded wobble, never random. Pure; importable by plain Node. The writing plan draws these exactly like text strokes.
import {mulberry32} from '../../lib/anim.ts';
import type {PlanPt} from './writing-plan.ts';

export type MarkKind = 'underline' | 'double_underline' | 'circle' | 'arrow' | 'bracket' | 'brace' | 'tick' | 'cross' | 'box';
export const MARK_KINDS: MarkKind[] = ['underline', 'double_underline', 'circle', 'arrow', 'bracket', 'brace', 'tick', 'cross', 'box'];
export type Box = {x: number; y: number; w: number; h: number};
export type Vec = {x: number; y: number};
export type MarkSpec = {
  kind: MarkKind;
  /** The region the mark refers to, in px of the drawing area. */
  rect?: Box;
  /** Arrow only: start and end in px. */
  from?: Vec; to?: Vec;
  /** Bracket and brace: which side of the rect the opening faces. Default `left`. */
  side?: 'left' | 'right' | 'top' | 'bottom';
  /** Pen width in px. Default derives from the rect. */
  width?: number;
  seed?: number;
  /** How much the hand wobbles, 0..2. Default 1. */
  wobble?: number;
};

const seedOf = (spec: MarkSpec) => (spec.seed ?? 1) * 7919 + MARK_KINDS.indexOf(spec.kind) * 104729 + Math.round((spec.rect?.x ?? spec.from?.x ?? 0) * 13 + (spec.rect?.y ?? spec.from?.y ?? 0) * 31);

/** Smooth 1-D noise: a few sines with seeded phases, in -1..1. */
function noise(rnd: () => number) {
  const p = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28], f = [1.3 + rnd(), 2.9 + rnd() * 1.4, 5.5 + rnd() * 2];
  return (t: number) => (Math.sin(t * f[0] * 6.28 + p[0]) * 0.55 + Math.sin(t * f[1] * 6.28 + p[1]) * 0.3 + Math.sin(t * f[2] * 6.28 + p[2]) * 0.15);
}

/** Sample a polyline densely (every `step` px) and add perpendicular wobble and a pressure profile. */
function pen(path: Vec[], halfW: number, wob: number, rnd: () => number, step = 5): PlanPt[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const L = cum[cum.length - 1] || 1, n = Math.max(2, Math.ceil(L / step));
  const nz = noise(rnd);
  const out: PlanPt[] = [];
  let seg = 0;
  for (let k = 0; k <= n; k++) {
    const s = (L * k) / n;
    while (seg < path.length - 2 && cum[seg + 1] < s) seg++;
    const a = path[seg], b = path[seg + 1], span = cum[seg + 1] - cum[seg] || 1, f = Math.min(1, Math.max(0, (s - cum[seg]) / span));
    const dx = b.x - a.x, dy = b.y - a.y, dl = Math.hypot(dx, dy) || 1;
    const t = k / n, wv = nz(t) * wob;
    const press = 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.6;
    out.push({x: a.x + dx * f - (dy / dl) * wv, y: a.y + dy * f + (dx / dl) * wv, r: halfW * press});
  }
  return out;
}

const bez = (a: Vec, c1: Vec, c2: Vec, b: Vec, n = 24): Vec[] => Array.from({length: n + 1}, (_, i) => {
  const t = i / n, u = 1 - t;
  return {x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y};
});

/** The strokes of one mark, in the order a hand draws them. */
export function markStrokes(spec: MarkSpec): PlanPt[][] {
  const rnd = mulberry32(seedOf(spec) >>> 0);
  const wobK = spec.wobble ?? 1;
  const rect = spec.rect ?? (spec.from && spec.to ? {x: Math.min(spec.from.x, spec.to.x), y: Math.min(spec.from.y, spec.to.y), w: Math.abs(spec.to.x - spec.from.x), h: Math.abs(spec.to.y - spec.from.y)} : {x: 0, y: 0, w: 100, h: 40});
  const {x, y, w, h} = rect;
  const base = Math.min(w, h);
  const width = spec.width ?? Math.min(9, Math.max(3.5, base * 0.07));
  const halfW = width / 2;
  const wob = Math.min(3.5, Math.max(0.6, base * 0.012)) * wobK;
  const jit = (m: number) => (rnd() - 0.5) * 2 * m * wobK;
  switch (spec.kind) {
    case 'underline':
    case 'double_underline': {
      const gap = Math.max(4, h * 0.08), y0 = y + h + gap;
      const run = (yy: number, dir: 1 | -1) => {
        const a: Vec = {x: x - w * 0.02 + jit(2), y: yy + jit(1.5)}, b: Vec = {x: x + w * 1.02 + jit(2), y: yy - Math.min(5, w * 0.012) + jit(1.5)};
        return pen(dir === 1 ? [a, b] : [b, a], halfW, wob, rnd);
      };
      return spec.kind === 'underline' ? [run(y0, 1)] : [run(y0, 1), run(y0 + width * 1.9 + 2, -1)];
    }
    case 'circle': {
      const cx = x + w / 2, cy = y + h / 2, rx = w / 2 * 1.12 + base * 0.18 + 6, ry = h / 2 * 1.18 + base * 0.14 + 5;
      const th0 = -Math.PI * 0.62 + jit(0.12), turns = 1.1, n = 90;
      const pts: Vec[] = Array.from({length: n + 1}, (_, i) => {
        const t = i / n, th = th0 - Math.PI * 2 * turns * t, grow = 1 + 0.045 * t - 0.02 * Math.sin(t * 9);
        return {x: cx + Math.cos(th) * rx * grow, y: cy + Math.sin(th) * ry * grow};
      });
      return [pen(pts, halfW, wob * 0.8, rnd, 6)];
    }
    case 'box': {
      const m = Math.max(5, base * 0.12), x0 = x - m, y0 = y - m, x1 = x + w + m, y1 = y + h + m, o = Math.min(14, base * 0.2);
      const path: Vec[] = [{x: x0 - o * 0.3 + jit(2), y: y0 + jit(2)}, {x: x1 + o * 0.4 + jit(2), y: y0 - 2 + jit(2)}, {x: x1 + jit(2), y: y1 + o * 0.35 + jit(2)}, {x: x0 + jit(2), y: y1 + jit(2)}, {x: x0 + jit(2) + 1, y: y0 - o * 0.45}];
      return [pen(path, halfW, wob, rnd)];
    }
    case 'tick': {
      const path: Vec[] = [{x: x + w * 0.1, y: y + h * 0.55}, {x: x + w * 0.38, y: y + h * 0.9 + jit(1.5)}, {x: x + w * 0.92, y: y + h * 0.08}];
      return [pen(path, halfW * 1.15, wob * 0.7, rnd)];
    }
    case 'cross': {
      const m = Math.min(w, h) * 0.08;
      return [
        pen([{x: x + m + jit(2), y: y + m + jit(2)}, {x: x + w - m + jit(2), y: y + h - m + jit(2)}], halfW * 1.1, wob * 0.6, rnd),
        pen([{x: x + w - m + jit(2), y: y + m + jit(2)}, {x: x + m + jit(2), y: y + h - m + jit(2)}], halfW * 1.1, wob * 0.6, rnd),
      ];
    }
    case 'arrow': {
      const a = spec.from ?? {x, y: y + h / 2}, b = spec.to ?? {x: x + w, y: y + h / 2};
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, bow = L * 0.06 * (rnd() > 0.5 ? 1 : -1);
      const shaft = bez(a, {x: a.x + dx * 0.33 + nx * bow, y: a.y + dy * 0.33 + ny * bow}, {x: a.x + dx * 0.66 + nx * bow, y: a.y + dy * 0.66 + ny * bow}, b);
      const ex = dx / L, ey = dy / L, hl = Math.min(34, Math.max(14, L * 0.22)), ang = 0.5;
      const head = (s: number): Vec[] => [{x: b.x - (ex * Math.cos(s * ang) - ey * Math.sin(s * ang)) * hl, y: b.y - (ey * Math.cos(s * ang) + ex * Math.sin(s * ang)) * hl}, b];
      return [pen(shaft, halfW, wob * 0.6, rnd), pen(head(1), halfW, 0.3, rnd, 4), pen(head(-1), halfW, 0.3, rnd, 4)];
    }
    case 'bracket':
    case 'brace': {
      const side = spec.side ?? 'left';
      const vert = side === 'left' || side === 'right';
      const len = vert ? h : w, depth = Math.min(Math.max(10, (vert ? w : h) * 0.5), spec.kind === 'brace' ? 34 : 26);
      // drawn in a local frame (u along the bracket, v out from the content), then mapped to the side
      const local: Vec[] = spec.kind === 'bracket'
        ? [{x: 0, y: depth}, {x: 0, y: 0}, {x: len, y: 0}, {x: len, y: depth}]
        : [...bez({x: 0, y: depth}, {x: 0, y: depth * 0.5}, {x: len * 0.04, y: depth * 0.45}, {x: len * 0.14, y: depth * 0.4}, 10), ...bez({x: len * 0.14, y: depth * 0.4}, {x: len * 0.4, y: depth * 0.35}, {x: len * 0.5, y: depth * 0.3}, {x: len * 0.5, y: -depth * 0.15}, 12).slice(1), ...bez({x: len * 0.5, y: -depth * 0.15}, {x: len * 0.5, y: depth * 0.3}, {x: len * 0.6, y: depth * 0.35}, {x: len * 0.86, y: depth * 0.4}, 12).slice(1), ...bez({x: len * 0.86, y: depth * 0.4}, {x: len * 0.96, y: depth * 0.45}, {x: len, y: depth * 0.5}, {x: len, y: depth}, 10).slice(1)];
      const map = (p: Vec): Vec => {
        const gap = 8;
        if (side === 'left') return {x: x - gap - p.y, y: y + p.x};
        if (side === 'right') return {x: x + w + gap + p.y, y: y + p.x};
        if (side === 'top') return {x: x + p.x, y: y - gap - p.y};
        return {x: x + p.x, y: y + h + gap + p.y};
      };
      return [pen(local.map(map), halfW, wob * 0.5, rnd, 4)];
    }
  }
}

/** Bounding box of a set of strokes including the pen width. */
export function boundsOf(strokes: PlanPt[][]): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) for (const p of s) { minX = Math.min(minX, p.x - p.r); minY = Math.min(minY, p.y - p.r); maxX = Math.max(maxX, p.x + p.r); maxY = Math.max(maxY, p.y + p.r); }
  return {x: minX, y: minY, w: maxX - minX, h: maxY - minY};
}
