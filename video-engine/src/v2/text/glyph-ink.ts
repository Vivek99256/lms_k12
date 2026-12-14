// Browser side of the writer: rasterise ONE grapheme cluster with the canvas (which shapes Gujarati and Devanagari exactly like the page does), then
// extract its pen strokes. The result is cached by font + cluster and expressed in em units, so it is valid at every size. Deterministic: the same
// fonts always give the same bitmap and therefore the same strokes. Returns null before the fonts are ready (never caches a fallback-font result).
import type {Bitmap} from './raster.ts';
import {glyphStrokes} from './glyph-strokes.ts';
import {fontShorthand, type FontSpec} from './measure.ts';
import {scriptOf} from './script.ts';
import {isTextReady} from './ready.ts';
import type {ClusterInk, EmStroke} from './write-layout.ts';
import type {OrderedStroke} from './stroke-order.ts';

/** Raster size of the em square. Large enough for hair-line details, small enough that thinning takes a few ms per cluster. */
export const RASTER_EM = 150;
const PAD = 6;
const cache = new Map<string, ClusterInk | null>();
let canvas: HTMLCanvasElement | null = null;

export function canvasInk(cluster: string, font: FontSpec): ClusterInk | null {
  if (typeof document === 'undefined' || !isTextReady()) return null;
  const key = `${font.family}|${font.weight ?? 400}|${font.italic ? 1 : 0}|${cluster}`;
  if (cache.has(key)) return cache.get(key)!;
  canvas ??= document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return null;
  (ctx as CanvasRenderingContext2D & {textRendering?: string}).textRendering = 'geometricPrecision';
  ctx.font = fontShorthand(font, RASTER_EM);
  const m = ctx.measureText(cluster);
  const left = Math.max(0, m.actualBoundingBoxLeft), right = Math.max(1, m.actualBoundingBoxRight), asc = Math.max(1, m.actualBoundingBoxAscent), desc = Math.max(0, m.actualBoundingBoxDescent);
  const w = Math.ceil(left + right) + 2 * PAD, h = Math.ceil(asc + desc) + 2 * PAD;
  canvas.width = w; canvas.height = h;
  const c2 = canvas.getContext('2d', {willReadFrequently: true})!;
  (c2 as CanvasRenderingContext2D & {textRendering?: string}).textRendering = 'geometricPrecision';
  c2.font = fontShorthand(font, RASTER_EM);
  c2.fillStyle = '#000';
  c2.textBaseline = 'alphabetic';
  const ox = PAD + left, oy = PAD + asc;
  c2.fillText(cluster, ox, oy);
  const img = c2.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  let ink = 0;
  for (let i = 0; i < w * h; i++) if (img[i * 4 + 3] > 127) { data[i] = 1; ink++; }
  if (!ink) { cache.set(key, null); return null; }
  const bm: Bitmap = {w, h, data};
  const g = glyphStrokes(bm, scriptOf(cluster) === 'any' ? 'latin' : (scriptOf(cluster) as 'latin' | 'devanagari' | 'gujarati'));
  const conv = (list: OrderedStroke[]): EmStroke[] => list.map((s) => ({kind: s.kind, pts: s.pts.map((p) => ({x: (p.x - ox) / RASTER_EM, y: (p.y - oy) / RASTER_EM, r: p.r / RASTER_EM}))}));
  const out: ClusterInk = {body: conv(g.body), headline: conv(g.headline), above: conv(g.above)};
  cache.set(key, out);
  return out;
}

/** Extra mask width beyond the measured half-width, in em: the padding the coverage repair assumed (2 px at RASTER_EM). */
export const MASK_PAD_EM = 2 / RASTER_EM;
