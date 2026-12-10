// Curve sampling, clipping and draw-on helpers for function graphs. Pure; importable by plain Node.
export type Pt = [number, number];
export type Rect4 = {xmin: number; xmax: number; ymin: number; ymax: number};

/**
 * Sample y = f(x) over [x0, x1] into polyline pieces. A new piece starts where f is undefined (NaN/Infinity) or jumps across the whole view
 * (an asymptote), so the pen is never dragged across a discontinuity. Points are refined where the curve bends sharply.
 */
export function sampleFunction(f: (x: number) => number, x0: number, x1: number, view: Rect4, n = 480): Pt[][] {
  const pieces: Pt[][] = [];
  let cur: Pt[] = [];
  const flush = () => { if (cur.length > 1) pieces.push(cur); cur = []; };
  const yr = Math.max(1e-9, view.ymax - view.ymin);
  let prev: Pt | null = null;
  const add = (x: number) => {
    const y = f(x);
    if (!Number.isFinite(y)) { flush(); prev = null; return; }
    const pt: Pt = [x, y];
    if (prev && Math.abs(y - prev[1]) > yr * 1.6) {
      // A jump larger than the view is an asymptote when it crosses the view's centre line (or is enormous); steep but continuous curves are kept whole.
      const mid = (view.ymin + view.ymax) / 2;
      if ((y - mid) * (prev[1] - mid) < 0 || Math.abs(y - prev[1]) > yr * 8) flush();
    }
    cur.push(pt);
    prev = pt;
  };
  const steps = Math.max(8, Math.min(4000, Math.floor(n)));
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    // refine one level where the slope changes quickly between neighbours (cusps, high-frequency parts)
    if (i > 0 && cur.length >= 2) {
      const a = cur[cur.length - 2], b = cur[cur.length - 1];
      const s1 = (b[1] - a[1]) / Math.max(1e-12, b[0] - a[0]);
      const xm = (b[0] + x) / 2, ym = f(xm);
      if (Number.isFinite(ym)) {
        const s2 = (ym - b[1]) / Math.max(1e-12, xm - b[0]);
        if (Math.abs(s2 - s1) > (yr / Math.max(1e-9, x1 - x0)) * 6) add(xm);
      }
    }
    add(x);
  }
  flush();
  return pieces;
}

/** Clip one polyline to a rectangle (Liang-Barsky per segment). Returns the visible pieces, with exact intersection points at the border. */
export function clipPolyline(pts: Pt[], r: Rect4): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  const flush = () => { if (cur.length > 1) out.push(cur); cur = []; };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const dx = x1 - x0, dy = y1 - y0;
    let t0 = 0, t1 = 1, ok = true;
    const edges: [number, number][] = [[-dx, x0 - r.xmin], [dx, r.xmax - x0], [-dy, y0 - r.ymin], [dy, r.ymax - y0]];
    for (const [p, q] of edges) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; }
      else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; }
    }
    if (!ok) { flush(); continue; }
    const a: Pt = [x0 + t0 * dx, y0 + t0 * dy], b: Pt = [x0 + t1 * dx, y0 + t1 * dy];
    if (t0 > 0 || !cur.length) { flush(); cur.push(a); }
    cur.push(b);
    if (t1 < 1) flush();
  }
  flush();
  return out;
}

export const clipPieces = (pieces: Pt[][], r: Rect4): Pt[][] => pieces.flatMap((p) => clipPolyline(p, r));

export const polylineLength = (pts: Pt[]): number => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };

/**
 * The first `frac` (0..1) of the total length of several pieces, as pieces (the last one cut exactly), plus the pen position.
 * Used for "draw on" animation; lengths are measured in whatever space `pieces` are in (use screen px so the speed is uniform on screen).
 */
export function truncateByLength(pieces: Pt[][], frac: number): {pieces: Pt[][]; head: Pt | null; done: boolean} {
  const total = pieces.reduce((s, p) => s + polylineLength(p), 0);
  if (total <= 0) return {pieces: [], head: null, done: frac >= 1};
  let want = Math.max(0, Math.min(1, frac)) * total;
  const out: Pt[][] = [];
  let head: Pt | null = null;
  for (const p of pieces) {
    const len = polylineLength(p);
    if (want >= len - 1e-9) { out.push(p); head = p[p.length - 1]; want -= len; if (want <= 1e-9 && frac < 1) { break; } continue; }
    const part: Pt[] = [p[0]];
    let left = want;
    for (let i = 1; i < p.length; i++) {
      const seg = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (left >= seg) { part.push(p[i]); left -= seg; continue; }
      const t = seg > 0 ? left / seg : 0;
      part.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]);
      break;
    }
    if (part.length > 1) out.push(part);
    head = part[part.length - 1];
    break;
  }
  return {pieces: out, head, done: frac >= 1};
}

export const toPath = (pts: Pt[]): string => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('');

/** Closed area between a curve (as pieces) and a horizontal baseline over [from, to], as polygons in data space (one per visible piece). */
export function areaUnder(pieces: Pt[][], from: number, to: number, baseline: number): Pt[][] {
  const out: Pt[][] = [];
  for (const piece of pieces) {
    const clipped = clipPolyline(piece, {xmin: from, xmax: to, ymin: -Infinity, ymax: Infinity});
    for (const c of clipped) if (c.length > 1) out.push([[c[0][0], baseline], ...c, [c[c.length - 1][0], baseline]]);
  }
  return out;
}

/** y of the polyline pieces at x (first match), or null. */
export function valueAt(pieces: Pt[][], x: number): number | null {
  for (const p of pieces) for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    if ((x >= x0 && x <= x1) || (x >= x1 && x <= x0)) return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return null;
}
