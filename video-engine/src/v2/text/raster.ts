// Tiny path rasteriser (SVG path data -> 1-bit bitmap). Used by tests and offline tools so the stroke extraction can be checked against real glyph
// outlines without a browser. At render time the browser's canvas gives the bitmap instead. Pure; importable by plain Node.
export type Bitmap = {w: number; h: number; data: Uint8Array};
export type Poly = [number, number][];


/** Flatten absolute/relative M L H V Q C Z path data into polygons (curves sampled with `steps` segments). */
export function flattenPath(d: string, steps = 12): Poly[] {
  const polys: Poly[] = [];
  let cur: Poly = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  const tokens = d.match(/[MmLlHhVvQqCcSsTtZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) ?? [];
  let i = 0, cmd = '';
  const num = () => Number(tokens[i++]);
  const isCmd = (t: string) => /^[A-Za-z]$/.test(t);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'Z') { if (cur.length) polys.push(cur); cur = []; x = sx; y = sy; continue; }
    if (C === 'M') { if (cur.length) polys.push(cur); cur = []; const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; sx = x; sy = y; cur.push([x, y]); cmd = rel ? 'l' : 'L'; continue; }
    if (C === 'L') { const nx = num(), ny = num(); x = rel ? x + nx : nx; y = rel ? y + ny : ny; cur.push([x, y]); continue; }
    if (C === 'H') { const nx = num(); x = rel ? x + nx : nx; cur.push([x, y]); continue; }
    if (C === 'V') { const ny = num(); y = rel ? y + ny : ny; cur.push([x, y]); continue; }
    if (C === 'Q') {
      let cx = num(), cy = num(), ex = num(), ey = num();
      if (rel) { cx += x; cy += y; ex += x; ey += y; }
      for (let s = 1; s <= steps; s++) { const t = s / steps, u = 1 - t; cur.push([u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey]); }
      x = ex; y = ey; continue;
    }
    if (C === 'C') {
      let c1x = num(), c1y = num(), c2x = num(), c2y = num(), ex = num(), ey = num();
      if (rel) { c1x += x; c1y += y; c2x += x; c2y += y; ex += x; ey += y; }
      for (let s = 1; s <= steps; s++) { const t = s / steps, u = 1 - t; cur.push([u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex, u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey]); }
      x = ex; y = ey; continue;
    }
    throw new Error(`unsupported path command ${cmd}`);
  }
  if (cur.length) polys.push(cur);
  return polys;
}

/** Fill polygons with the non-zero rule, sampling each pixel at its centre. */
export function fillPolys(polys: Poly[], w: number, h: number): Bitmap {
  const data = new Uint8Array(w * h);
  for (let py = 0; py < h; py++) {
    const yc = py + 0.5;
    const xs: [number, number][] = [];
    for (const poly of polys) {
      const n = poly.length;
      for (let k = 0; k < n; k++) {
        const [x1, y1] = poly[k], [x2, y2] = poly[(k + 1) % n];
        if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push([x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1), y2 > y1 ? 1 : -1]);
      }
    }
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let k = 0; k < xs.length - 1; k++) {
      wind += xs[k][1];
      if (wind !== 0) {
        const from = Math.max(0, Math.ceil(xs[k][0] - 0.5)), to = Math.min(w - 1, Math.ceil(xs[k + 1][0] - 0.5) - 1);
        for (let px = from; px <= to; px++) data[py * w + px] = 1;
      }
    }
  }
  return {w, h, data};
}

/** Count of ink pixels. */
export const inkCount = (b: Bitmap) => b.data.reduce((a, v) => a + (v ? 1 : 0), 0);
