// Pure helpers over SVG glyph outlines (absolute M/L/Q/C/Z, the output of HarfBuzz glyphToPath): flatten, bbox, point-at-fraction, ink centre per column.
export type Pt = {x: number; y: number};
export type Poly = Pt[];

const NUM = /-?\d*\.?\d+(?:e-?\d+)?/gi;
export function flatten(d: string, steps = 8): Poly[] {
  const polys: Poly[] = [];
  let cur: Poly = [];
  let px = 0, py = 0, sx = 0, sy = 0;
  const re = /([MLQCZ])([^MLQCZ]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const n = (m[2].match(NUM) || []).map(Number);
    switch (m[1]) {
      case 'M': if (cur.length > 1) polys.push(cur); px = sx = n[0]; py = sy = n[1]; cur = [{x: px, y: py}]; break;
      case 'L': px = n[0]; py = n[1]; cur.push({x: px, y: py}); break;
      case 'Q': for (let i = 1; i <= steps; i++) { const t = i / steps, u = 1 - t; cur.push({x: u * u * px + 2 * u * t * n[0] + t * t * n[2], y: u * u * py + 2 * u * t * n[1] + t * t * n[3]}); } px = n[2]; py = n[3]; break;
      case 'C': for (let i = 1; i <= steps; i++) { const t = i / steps, u = 1 - t; cur.push({x: u * u * u * px + 3 * u * u * t * n[0] + 3 * u * t * t * n[2] + t * t * t * n[4], y: u * u * u * py + 3 * u * u * t * n[1] + 3 * u * t * t * n[3] + t * t * t * n[5]}); } px = n[4]; py = n[5]; break;
      case 'Z': cur.push({x: sx, y: sy}); px = sx; py = sy; break;
    }
  }
  if (cur.length > 1) polys.push(cur);
  return polys;
}

export type Flat = {polys: Poly[]; len: number; cum: number[][]; bbox: {x0: number; y0: number; x1: number; y1: number}};
export function analyse(d: string): Flat | null {
  const polys = flatten(d);
  if (!polys.length) return null;
  let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const cum = polys.map((p) => { const c = [len]; for (let i = 0; i < p.length; i++) { x0 = Math.min(x0, p[i].x); x1 = Math.max(x1, p[i].x); y0 = Math.min(y0, p[i].y); y1 = Math.max(y1, p[i].y); if (i) { len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); c.push(len); } } return c; });
  return {polys, len, cum, bbox: {x0, y0, x1, y1}};
}

/** Point at fraction f (0..1) of the total outline length, concatenating contours in order (what stroke-dashoffset with pathLength=1 does). */
export function pointAt(a: Flat, f: number): Pt {
  const target = a.len * Math.min(1, Math.max(0, f));
  for (let k = 0; k < a.polys.length; k++) {
    const c = a.cum[k], p = a.polys[k];
    if (target <= c[c.length - 1] || k === a.polys.length - 1) {
      for (let i = 1; i < p.length; i++) if (target <= c[i] || i === p.length - 1) { const s = (target - c[i - 1]) / Math.max(1e-9, c[i] - c[i - 1]); return {x: p[i - 1].x + (p[i].x - p[i - 1].x) * s, y: p[i - 1].y + (p[i].y - p[i - 1].y) * s}; }
    }
  }
  return a.polys[0][0];
}

/** Mean y of the ink crossings of the vertical line x (the height a pen would be at while sweeping left to right). Falls back to the bbox centre. */
export function inkCentre(a: Flat, x: number): number {
  let sum = 0, cnt = 0;
  for (const p of a.polys) for (let i = 1; i < p.length; i++) {
    const A = p[i - 1], B = p[i];
    if ((A.x <= x && B.x > x) || (B.x <= x && A.x > x)) { sum += A.y + ((B.y - A.y) * (x - A.x)) / (B.x - A.x); cnt++; }
  }
  return cnt ? sum / cnt : (a.bbox.y0 + a.bbox.y1) / 2;
}
