// Plane geometry helpers for diagrams: fitting a figure into a panel, angle computation, transformations and simple-polygon checks.
// Figures live in a y-up unit space (like a maths textbook); `fit` maps them to screen pixels (y down). Pure; importable by plain Node.
export type P2 = {x: number; y: number};
export type BBox = {minX: number; minY: number; maxX: number; maxY: number};

export const bboxOf = (pts: P2[]): BBox => {
  if (!pts.length) return {minX: 0, minY: 0, maxX: 1, maxY: 1};
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  return {minX, minY, maxX, maxY};
};
export const unionBBox = (a: BBox, b: BBox): BBox => ({minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY)});

export type Fit = {scale: number; tx: number; ty: number; /** unit -> px */ project: (p: P2) => P2; /** px -> unit */ unproject: (p: P2) => P2};
/**
 * Uniform scale + translation putting `box` (unit space, y up) in the middle of a width x height panel with `margin` px on every side.
 * Degenerate boxes (a single point or a line) are padded so the scale stays finite.
 */
export function fitBox(box: BBox, width: number, height: number, margin: number): Fit {
  let {minX, minY, maxX, maxY} = box;
  let w = maxX - minX, h = maxY - minY;
  if (w < 1e-9 && h < 1e-9) { w = 1; h = 1; minX -= 0.5; minY -= 0.5; maxX += 0.5; maxY += 0.5; }
  else if (w < 1e-9) { const pad = h * 0.5; minX -= pad; maxX += pad; w = maxX - minX; }
  else if (h < 1e-9) { const pad = w * 0.5; minY -= pad; maxY += pad; h = maxY - minY; }
  const aw = Math.max(1, width - 2 * margin), ah = Math.max(1, height - 2 * margin);
  const scale = Math.min(aw / w, ah / h);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const tx = width / 2 - cx * scale, ty = height / 2 + cy * scale;
  return {
    scale, tx, ty,
    project: (p) => ({x: p.x * scale + tx, y: ty - p.y * scale}),
    unproject: (p) => ({x: (p.x - tx) / scale, y: (ty - p.y) / scale}),
  };
}

export const dist = (a: P2, b: P2): number => Math.hypot(b.x - a.x, b.y - a.y);
export const sub = (a: P2, b: P2): P2 => ({x: a.x - b.x, y: a.y - b.y});
export const add = (a: P2, b: P2): P2 => ({x: a.x + b.x, y: a.y + b.y});
export const mul = (a: P2, k: number): P2 => ({x: a.x * k, y: a.y * k});
export const lerpP = (a: P2, b: P2, t: number): P2 => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
export const cross = (a: P2, b: P2): number => a.x * b.y - a.y * b.x;
export const dot = (a: P2, b: P2): number => a.x * b.x + a.y * b.y;
export const norm = (a: P2): P2 => { const l = Math.hypot(a.x, a.y) || 1; return {x: a.x / l, y: a.y / l}; };

/** Direction of a ray from `from` to `to` in degrees, counter-clockwise from +x (y up), 0..360. */
export const bearingDeg = (from: P2, to: P2): number => { const d = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI; return d < 0 ? d + 360 : d; };

/** The angle at `v` between rays to `a` and `b`, in degrees (0..180). */
export function angleAt(a: P2, v: P2, b: P2): number {
  const u = sub(a, v), w = sub(b, v);
  const lu = Math.hypot(u.x, u.y), lw = Math.hypot(w.x, w.y);
  if (lu < 1e-12 || lw < 1e-12) return 0;
  const c = Math.max(-1, Math.min(1, dot(u, w) / (lu * lw)));
  return (Math.acos(c) * 180) / Math.PI;
}

export const signedArea = (poly: P2[]): number => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
export const centroidOf = (pts: P2[]): P2 => pts.length ? {x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length} : {x: 0, y: 0};

/** Interior angle at each vertex of a simple polygon (degrees), correct for concave vertices too (reflex angles are > 180). */
export function interiorAngles(poly: P2[]): number[] {
  const n = poly.length, ccw = signedArea(poly) > 0;
  return poly.map((v, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const raw = angleAt(a, v, b);
    const turn = cross(sub(v, a), sub(b, v)); // > 0: left turn
    const convex = ccw ? turn > 0 : turn < 0;
    return convex ? raw : 360 - raw;
  });
}

const segIntersect = (p1: P2, p2: P2, p3: P2, p4: P2): boolean => {
  const d1 = cross(sub(p4, p3), sub(p1, p3)), d2 = cross(sub(p4, p3), sub(p2, p3));
  const d3 = cross(sub(p2, p1), sub(p3, p1)), d4 = cross(sub(p2, p1), sub(p4, p1));
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};
/** True when no two non-adjacent edges of the closed polygon cross. */
export function isSimplePolygon(poly: P2[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    if (segIntersect(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
  }
  return true;
}

// ------------------------------------------------------------------------------------------------ transformations

export type Transform =
  | {kind: 'translate'; dx: number; dy: number}
  | {kind: 'reflect'; a: P2; b: P2}
  | {kind: 'rotate'; center: P2; deg: number}
  | {kind: 'scale'; center: P2; k: number};

export function applyTransform(t: Transform, p: P2, amount = 1): P2 {
  switch (t.kind) {
    case 'translate': return {x: p.x + t.dx * amount, y: p.y + t.dy * amount};
    case 'rotate': {
      const th = (t.deg * amount * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th), q = sub(p, t.center);
      return {x: t.center.x + q.x * c - q.y * s, y: t.center.y + q.x * s + q.y * c};
    }
    case 'scale': { const k = 1 + (t.k - 1) * amount; return {x: t.center.x + (p.x - t.center.x) * k, y: t.center.y + (p.y - t.center.y) * k}; }
    case 'reflect': {
      const d = norm(sub(t.b, t.a)), q = sub(p, t.a), along = dot(q, d);
      const foot = {x: t.a.x + d.x * along, y: t.a.y + d.y * along};
      // linear interpolation passes through the mirror line (a flip); amount = 1 is the exact mirror image
      return {x: p.x + (2 * (foot.x - p.x)) * amount, y: p.y + (2 * (foot.y - p.y)) * amount};
    }
  }
}

/** Circle through three points, or null when they are collinear. */
export function circumcircle(a: P2, b: P2, c: P2): {center: P2; r: number} | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d, uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return {center: {x: ux, y: uy}, r: Math.hypot(a.x - ux, a.y - uy)};
}

/** SVG arc path (screen px, y down) of the circle around `c` from direction `fromDeg` to `toDeg` (maths degrees, counter-clockwise, y up on the figure). */
export function arcPathScreen(c: P2, r: number, fromDeg: number, toDeg: number): string {
  let sweep = toDeg - fromDeg;
  while (sweep < 0) sweep += 360;
  while (sweep > 360) sweep -= 360;
  const pt = (deg: number) => ({x: c.x + Math.cos((deg * Math.PI) / 180) * r, y: c.y - Math.sin((deg * Math.PI) / 180) * r});
  if (sweep >= 359.99) { const a = pt(fromDeg), b = pt(fromDeg + 180); return `M${a.x} ${a.y}A${r} ${r} 0 1 0 ${b.x} ${b.y}A${r} ${r} 0 1 0 ${a.x} ${a.y}`; }
  const a = pt(fromDeg), b = pt(fromDeg + sweep);
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 0 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`; // sweep-flag 0 = counter-clockwise on screen with y down
}

/** The ccw sweep (degrees, 0..360) from direction `a` to direction `b` (both maths degrees). */
export const ccwSweep = (a: number, b: number): number => { let d = (b - a) % 360; if (d < 0) d += 360; return d; };
