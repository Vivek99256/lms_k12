// All pen strokes of one glyph cluster, in writing order, from its bitmap. Wraps the generic skeleton extraction with the one script-specific rule that
// matters for Devanagari: the headline (shirorekha) is a long horizontal bar that a writer draws AFTER the letter bodies, so it is cut out of the bitmap,
// extracted as its own stroke and returned separately (the writing plan then draws a whole word's headline in one sweep). Pure.
import type {Bitmap} from './raster.ts';
import {extractStrokes, type ExtractOptions, type Pt} from './skeleton.ts';
import {orderStrokes, type OrderedStroke} from './stroke-order.ts';
import type {TextScript} from './script.ts';

export type GlyphStrokes = {
  /** Letter body strokes, in writing order. */
  body: OrderedStroke[];
  /** Headline pieces (Devanagari only), left to right. */
  headline: OrderedStroke[];
  /** Marks that sit entirely above the headline (reph, top matras, anusvara): written last. */
  above: OrderedStroke[];
};

type Band = {y0: number; y1: number; runs: [number, number][]};

/** Find a long horizontal bar near the top of the ink (the headline). Null when the glyph has none. */
export function detectHeadline(bm: Bitmap): Band | null {
  const {w, h, data} = bm;
  let minX = w, maxX = -1, minY = h, maxY = -1;
  const longest = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let run = 0, best = 0;
    for (let x = 0; x < w; x++) {
      if (data[y * w + x]) { run++; best = Math.max(best, run); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } else run = 0;
    }
    longest[y] = best;
  }
  if (maxX < 0) return null;
  const gw = maxX - minX + 1, gh = maxY - minY + 1, maxRun = Math.max(...longest);
  const need = Math.max(0.45 * gw, 0.6 * maxRun, 12);
  let y0 = -1;
  for (let y = minY; y <= minY + 0.5 * gh; y++) if (longest[y] >= need) { y0 = y; break; }
  if (y0 < 0) return null;
  let y1 = y0;
  while (y1 + 1 <= maxY && longest[y1 + 1] >= need) y1++;
  if (y1 - y0 + 1 > 0.22 * gh) return null;
  const mid = Math.floor((y0 + y1) / 2), runs: [number, number][] = [];
  let start = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && data[mid * w + x] === 1;
    if (on && start < 0) start = x; else if (!on && start >= 0) { if (x - start >= Math.max(8, 0.15 * gw)) runs.push([start, x - 1]); start = -1; }
  }
  return runs.length ? {y0, y1, runs} : null;
}

export function glyphStrokes(bm: Bitmap, script: TextScript | 'any', opts: ExtractOptions = {}): GlyphStrokes {
  const band = script === 'devanagari' ? detectHeadline(bm) : null;
  if (!band) return {body: orderStrokes(extractStrokes(bm, opts), {w: bm.w, h: bm.h, script}), headline: [], above: []};
  const cut: Bitmap = {w: bm.w, h: bm.h, data: Uint8Array.from(bm.data)};
  for (let y = band.y0; y <= band.y1; y++) for (const [a, b] of band.runs) for (let x = a; x <= b; x++) cut.data[y * bm.w + x] = 0;
  const ordered = orderStrokes(extractStrokes(cut, opts), {w: bm.w, h: bm.h, script});
  const ym = (band.y0 + band.y1 + 1) / 2, r = (band.y1 - band.y0 + 1) / 2;
  const headline: OrderedStroke[] = band.runs.map(([a, b]) => {
    const n = Math.max(1, Math.round((b - a + 1) / 3));
    const pts: Pt[] = Array.from({length: n + 1}, (_, i) => ({x: a + ((b + 1 - a) * i) / n, y: ym, r}));
    return {pts, closed: false, kind: 'headline'};
  });
  const above: OrderedStroke[] = [], body: OrderedStroke[] = [];
  for (const s of ordered) (Math.max(...s.pts.map((p) => p.y + p.r)) <= band.y0 + 1 ? above : body).push(s);
  return {body, headline, above};
}
