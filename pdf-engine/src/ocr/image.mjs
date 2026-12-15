// Image operations for OCR preprocessing. Pure functions over { data: Uint8Array (grey, 0..255), width, height }; no I/O, no dependencies
// except @napi-rs/canvas for PNG encoding. Each operation is small and independently testable, and none is applied blindly: see plan.mjs.
import { createCanvas } from '@napi-rs/canvas';

export const grey = (data, width, height) => ({ data, width, height });

/** RGBA (as from canvas getImageData) -> grey, Rec. 601 luma. */
export function toGrey(rgba, width, height) {
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114 + 500) / 1000;
  return grey(out, width, height);
}

export function histogram(img) {
  const h = new Uint32Array(256);
  const d = img.data;
  for (let i = 0; i < d.length; i++) h[d[i]]++;
  return h;
}

function percentile(h, total, p) {
  const target = total * p;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += h[v]; if (acc >= target) return v; }
  return 255;
}

/** Page statistics that drive the preprocessing plan. `noise` = mean |pixel - 3x3 median| on a sample (grain / speckle). */
export function measure(img) {
  const h = histogram(img);
  const total = img.data.length;
  const p1 = percentile(h, total, 0.01), p5 = percentile(h, total, 0.05), p50 = percentile(h, total, 0.5), p95 = percentile(h, total, 0.95), p99 = percentile(h, total, 0.99);
  const t = otsu(img, h);
  let ink = 0; for (let v = 0; v < t; v++) ink += h[v];
  // background evenness: spread of the block-wise median brightness over a coarse grid (shadows, scanner vignetting)
  const gx = 8, gy = 8, medians = [];
  for (let by = 0; by < gy; by++) for (let bx = 0; bx < gx; bx++) {
    const x0 = Math.floor((bx * img.width) / gx), x1 = Math.floor(((bx + 1) * img.width) / gx), y0 = Math.floor((by * img.height) / gy), y1 = Math.floor(((by + 1) * img.height) / gy);
    const bh = new Uint32Array(256); let n = 0;
    for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) { bh[img.data[y * img.width + x]]++; n++; }
    if (n) medians.push(percentile(bh, n, 0.9)); // the paper level in this block (ink is the dark minority)
  }
  const bgSpread = medians.length ? Math.max(...medians) - Math.min(...medians) : 0;
  // grain: compare with the 3x3 median on a stride-4 sample
  let noiseSum = 0, noiseN = 0;
  const w = img.width, d = img.data, win = new Array(9);
  for (let y = 1; y < img.height - 1; y += 4) for (let x = 1; x < w - 1; x += 4) {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) win[k++] = d[(y + dy) * w + x + dx];
    win.sort((a, b) => a - b);
    noiseSum += Math.abs(d[y * w + x] - win[4]); noiseN++;
  }
  // contrast = paper level minus mean ink level (percentile spreads read 0 on a clean page because ink is under 5% of the pixels)
  let inkSum = 0; for (let v = 0; v < t; v++) inkSum += v * h[v];
  const inkMean = ink ? inkSum / ink : p1;
  return { p1, p5, p50, p95, p99, contrast: Math.round(p50 - inkMean), inkMean: Math.round(inkMean), paper: p50, otsu: t, inkFraction: ink / total, bgSpread, noise: noiseN ? noiseSum / noiseN : 0 };
}

export function otsu(img, h = histogram(img)) {
  const total = img.data.length;
  let sum = 0; for (let v = 0; v < 256; v++) sum += v * h[v];
  let sumB = 0, wB = 0, best = 0, thr = 127, last = -1;
  for (let v = 0; v < 256; v++) {
    wB += h[v]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += v * h[v];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = v; last = v; } else if (between === best && last === v - 1) last = v; // equal-variance plateau (e.g. a pure black/white image)
  }
  return last > thr ? Math.round((thr + last) / 2) : thr;
}

/** Linear stretch between the 1st and 99th percentile (robust to a few specks). Raises contrast of faded scans. */
export function stretchContrast(img) {
  const h = histogram(img);
  // ink is a small minority: take the darkest 0.5% as black and the paper median as white
  const lo = percentile(h, img.data.length, 0.005), hi = percentile(h, img.data.length, 0.5);
  if (hi - lo < 16) return img;
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = Math.max(0, Math.min(255, Math.round(((v - lo) * 255) / (hi - lo))));
  const out = new Uint8Array(img.data.length);
  for (let i = 0; i < out.length; i++) out[i] = lut[img.data[i]];
  return grey(out, img.width, img.height);
}

/** 3x3 median filter: removes salt-and-pepper and scanner grain without blurring strokes the way a box blur does. */
export function median3(img) {
  const { width: w, height: h, data: d } = img;
  const out = new Uint8Array(d.length);
  const win = new Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { out[y * w + x] = d[y * w + x]; continue; }
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) { const row = (y + dy) * w + x; win[k++] = d[row - 1]; win[k++] = d[row]; win[k++] = d[row + 1]; }
      // partial selection of the median (5th of 9)
      for (let i = 0; i < 5; i++) { let m = i; for (let j = i + 1; j < 9; j++) if (win[j] < win[m]) m = j; const t = win[i]; win[i] = win[m]; win[m] = t; }
      out[y * w + x] = win[4];
    }
  }
  return grey(out, w, h);
}

/** Global Otsu binarisation to 0 / 255. */
export function thresholdOtsu(img) {
  const t = otsu(img);
  const out = new Uint8Array(img.data.length);
  for (let i = 0; i < out.length; i++) out[i] = img.data[i] > t ? 255 : 0;
  return grey(out, img.width, img.height);
}

/**
 * Adaptive (local-mean) threshold with an integral image: a pixel is ink when it is darker than (local mean - c). Copes with uneven
 * lighting where one global threshold would lose the dark side of the page. `window` ~ 1.5x the text line height in pixels.
 */
export function thresholdAdaptive(img, window = 31, c = 12) {
  const { width: w, height: h, data: d } = img;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += d[y * w + x]; integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row; }
  }
  const r = window >> 1, out = new Uint8Array(d.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = d[y * w + x] < mean - c ? 0 : 255;
    }
  }
  return grey(out, w, h);
}

/** Nearest-neighbour-free box downscale by an integer factor (fast, used for skew and orientation analysis only). */
export function downscale(img, factor) {
  if (factor <= 1) return img;
  const w = Math.floor(img.width / factor), h = Math.floor(img.height / factor);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) s += img.data[(y * factor + dy) * img.width + x * factor + dx];
    out[y * w + x] = s / (factor * factor);
  }
  return grey(out, w, h);
}

/** Ink pixel coordinates (dark pixels) of a down-scaled copy, at most `max` of them. */
function inkPoints(img, max = 90000) {
  const t = otsu(img);
  const pts = [];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[y * img.width + x] < t) pts.push(x, y);
  const stride = Math.max(1, Math.ceil(pts.length / 2 / max));
  if (stride === 1) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i += 2 * stride) out.push(pts[i], pts[i + 1]);
  return out;
}

/**
 * Skew angle in degrees (positive = text runs downward to the right) from the horizontal projection profile: when text lines are
 * horizontal, the row histogram of ink is the most "peaky". Coarse search then a fine search. Returns { angle, confidence } where
 * confidence compares the best score with the score at 0 degrees; a flat curve (no text lines) gives confidence ~0.
 */
export function estimateSkew(img, { range = 8, step = 0.5, fine = 0.1 } = {}) {
  const factor = Math.max(1, Math.round(img.width / 900));
  const small = downscale(img, factor);
  const pts = inkPoints(small);
  if (pts.length < 400) return { angle: 0, confidence: 0 };
  const rows = small.height + Math.ceil(small.width * Math.tan((range * Math.PI) / 180)) + 4;
  const offset = Math.ceil(small.width * Math.tan((range * Math.PI) / 180)) + 2;
  const score = (deg) => {
    const rad = (deg * Math.PI) / 180, s = Math.sin(rad), c = Math.cos(rad);
    const hist = new Float64Array(rows);
    for (let i = 0; i < pts.length; i += 2) {
      const y = Math.round(pts[i + 1] * c - pts[i] * s) + offset; // y after rotating the page by -deg
      if (y >= 0 && y < rows) hist[y]++;
    }
    let sq = 0; for (let i = 0; i < rows; i++) sq += hist[i] * hist[i];
    return sq;
  };
  let best = 0, bestScore = -1;
  for (let a = -range; a <= range + 1e-9; a += step) { const s = score(a); if (s > bestScore) { bestScore = s; best = a; } }
  let fineBest = best, fineScore = bestScore;
  for (let a = best - step; a <= best + step + 1e-9; a += fine) { const s = score(a); if (s > fineScore) { fineScore = s; fineBest = a; } }
  const s0 = score(0);
  return { angle: +fineBest.toFixed(2), confidence: s0 > 0 ? +Math.max(0, fineScore / s0 - 1).toFixed(3) : 0 };
}

/** Rotate by `deg` about the centre, keeping the canvas size (corners filled with `fill`). Bilinear. Positive = clockwise on screen. */
export function rotate(img, deg, fill = 255) {
  if (Math.abs(deg) < 1e-6) return img;
  const { width: w, height: h, data: d } = img;
  const rad = (deg * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad), cx = (w - 1) / 2, cy = (h - 1) / 2;
  const out = new Uint8Array(d.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // inverse mapping: where in the source does output pixel (x, y) come from?
    const dx = x - cx, dy = y - cy;
    const sx = c * dx + s * dy + cx, sy = -s * dx + c * dy + cy;
    if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) { out[y * w + x] = fill; continue; }
    const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
    const top = d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx, bot = d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx;
    out[y * w + x] = top * (1 - fy) + bot * fy;
  }
  return grey(out, w, h);
}

/** Exact quarter-turn rotation (clockwise). The output size swaps for 90 / 270. */
export function rotateQuarter(img, quarters) {
  const q = ((quarters % 4) + 4) % 4;
  if (q === 0) return img;
  const { width: w, height: h, data: d } = img;
  if (q === 2) { const out = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) out[d.length - 1 - i] = d[i]; return grey(out, w, h); }
  const out = new Uint8Array(d.length);
  const nw = h, nh = w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (q === 1) out[x * nw + (h - 1 - y)] = d[y * w + x];       // 90 clockwise
    else out[(w - 1 - x) * nw + y] = d[y * w + x];              // 270 clockwise
  }
  return grey(out, nw, nh);
}

/**
 * Is the page rotated by a quarter turn? Text lines make the row projection of an upright page far "peakier" than its column
 * projection; a sideways page is the other way round. Returns 'portrait-text' | 'sideways-text' | 'unknown'. Upside-down (180) cannot
 * be told from this and is settled by OCR confidence (see run.mjs).
 */
export function textDirection(img) {
  // local threshold so a shadow or vignette does not read as ink
  const small = thresholdAdaptive(downscale(img, Math.max(1, Math.round(img.width / 700))), 25, 14);
  const t = 128;
  const rows = new Float64Array(small.height), cols = new Float64Array(small.width);
  let n = 0;
  for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) if (small.data[y * small.width + x] < t) { rows[y]++; cols[x]++; n++; }
  if (n < 400) return 'unknown';
  const spread = (a) => { let m = 0, v = 0; for (const x of a) m += x; m /= a.length; for (const x of a) v += (x - m) * (x - m); return v / a.length / (m * m + 1e-9); };
  const r = spread(rows), c = spread(cols);
  if (r > 1.4 * c) return 'portrait-text';
  if (c > 1.4 * r) return 'sideways-text';
  return 'unknown';
}

/** Sub-image [x0,x1) x [y0,y1) as its own bitmap. */
export function crop(img, x0, y0, x1, y1) {
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) out.set(img.data.subarray((y0 + y) * img.width + x0, (y0 + y) * img.width + x0 + w), y * w);
  return grey(out, w, h);
}

/** Paints detected table borders / underlines with the paper level so OCR does not read them as | _ or stray letters. Geometry is unchanged. */
export function eraseRules(img, rules, fill = 255, pad = 1) {
  const { width: w, height: h } = img;
  const out = new Uint8Array(img.data);
  for (const r of rules) {
    const t = Math.ceil(r.thickness / 2) + pad;
    const [x0, x1, y0, y1] = r.orient === 'h' ? [r.a0, r.a1, r.pos - t, r.pos + t] : [r.pos - t, r.pos + t, r.a0, r.a1];
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(w - 1, Math.ceil(x1)); x++) out[y * w + x] = fill;
  }
  return grey(out, w, h);
}

export function toPng(img) {
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  const id = ctx.createImageData(img.width, img.height);
  for (let i = 0, j = 0; i < img.data.length; i++, j += 4) { id.data[j] = id.data[j + 1] = id.data[j + 2] = img.data[i]; id.data[j + 3] = 255; }
  ctx.putImageData(id, 0, 0);
  return canvas.encode('png');
}
