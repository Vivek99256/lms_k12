// Pixel checks for the QA preview (scripts/v2-qa.mjs): decode a PNG and look at the green margin and the magenta outline that PanelPreview draws with
// `qa: true`. Any pixel outside the outline that is not green is content that overflowed its panel. Node only (no browser); plain 8-bit RGB/RGBA PNGs.
import zlib from 'node:zlib';
import type {Rect} from '../types.ts';

export type Raster = {width: number; height: number; /** RGBA, 4 bytes per pixel. */ data: Uint8Array};

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export function decodePng(buf: Uint8Array): Raster {
  const b = Buffer.from(buf);
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, width = 0, height = 0, depth = 0, colour = 0, interlace = 0;
  const idat: Buffer[] = [];
  while (pos + 8 <= b.length) {
    const len = b.readUInt32BE(pos), type = b.toString('latin1', pos + 4, pos + 8), body = b.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; colour = body[9]; interlace = body[12]; }
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) throw new Error(`unsupported PNG (depth ${depth}, colour type ${colour}, interlace ${interlace})`);
  const bpp = colour === 6 ? 4 : 3, stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      cur[i] = (line[i] + (ft === 0 ? 0 : ft === 1 ? a : ft === 2 ? up : ft === 3 ? (a + up) >> 1 : paeth(a, up, c))) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      out[o] = cur[x * bpp]; out[o + 1] = cur[x * bpp + 1]; out[o + 2] = cur[x * bpp + 2]; out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    [prev, cur] = [cur, prev];
  }
  return {width, height, data: out};
}

const isGreen = (r: number, g: number, b: number) => r <= 40 && g >= 215 && b <= 40;
const isMagenta = (r: number, g: number, b: number) => r >= 215 && g <= 40 && b >= 215;

export type OverflowResult = {pixels: number; bbox: Rect | null};
/**
 * Pixels outside the panel's outline that are neither the green margin nor the magenta outline. `outline` is the outline width in px (PanelPreview: 2).
 * A couple of stray anti-aliased pixels are normal; callers fail on a small threshold, not on zero.
 */
export function scanOverflow(img: Raster, panel: Rect, outline = 2): OverflowResult {
  const x0 = panel.x - outline, y0 = panel.y - outline, x1 = panel.x + panel.w + outline, y1 = panel.y + panel.h + outline;
  let n = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let y = 0; y < img.height; y++) {
    const inBand = y >= y0 && y < y1;
    for (let x = 0; x < img.width; x++) {
      if (inBand && x >= x0 && x < x1) { x = x1 - 1; continue; } // inside the outline: not part of the margin
      const o = (y * img.width + x) * 4, r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
      if (isGreen(r, g, b) || isMagenta(r, g, b)) continue;
      n++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return {pixels: n, bbox: n ? {x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1} : null};
}

export type BlankResult = {changed: number; fraction: number; blank: boolean};
/** How much of the panel's interior differs from its most common colour (the surface). `blank` = fewer than `minPixels` pixels differ. */
export function scanBlank(img: Raster, panel: Rect, minPixels = 40): BlankResult {
  const counts = new Map<number, number>();
  const key = (o: number) => (img.data[o] << 16) | (img.data[o + 1] << 8) | img.data[o + 2];
  for (let y = panel.y; y < panel.y + panel.h; y++) for (let x = panel.x; x < panel.x + panel.w; x++) { const k = key((y * img.width + x) * 4); counts.set(k, (counts.get(k) ?? 0) + 1); }
  let bg = 0, best = -1;
  for (const [k, c] of counts) if (c > best) { best = c; bg = k; }
  const br = bg >> 16, bgG = (bg >> 8) & 255, bb = bg & 255;
  let changed = 0;
  for (let y = panel.y; y < panel.y + panel.h; y++) for (let x = panel.x; x < panel.x + panel.w; x++) {
    const o = (y * img.width + x) * 4;
    if (Math.abs(img.data[o] - br) > 12 || Math.abs(img.data[o + 1] - bgG) > 12 || Math.abs(img.data[o + 2] - bb) > 12) changed++;
  }
  const area = Math.max(1, panel.w * panel.h);
  return {changed, fraction: changed / area, blank: changed < minPixels};
}

/** Where PanelPreview puts the panel on its canvas (it centres it). */
export const panelRectOnCanvas = (canvas: {w: number; h: number}, panel: {w: number; h: number}): Rect => ({x: Math.round((canvas.w - panel.w) / 2), y: Math.round((canvas.h - panel.h) / 2), w: panel.w, h: panel.h});
/** The canvas PanelPreview's composition uses for a panel of this size (see Root.tsx: at least Full HD, with a 60 px margin each side). */
export const previewCanvas = (panel: {w: number; h: number}): {w: number; h: number} => ({w: Math.max(1920, panel.w + 120), h: Math.max(1080, panel.h + 120)});
