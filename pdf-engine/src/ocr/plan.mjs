// Chooses which preprocessing steps a page needs, from MEASUREMENTS of that page. Nothing is applied "just in case": every step has a
// measured trigger, and `plan.steps` records exactly what was done so a result can be reproduced and audited.
import { measure, stretchContrast, median3, thresholdAdaptive, thresholdOtsu, rotate, rotateQuarter, estimateSkew, textDirection } from './image.mjs';

export const DEFAULT_THRESHOLDS = {
  lowContrast: 140,      // paper level minus mean ink level below this: stretch
  grain: 3.0,            // mean |pixel - 3x3 median| above this: median filter
  uneven: 45,            // spread of block paper levels above this: adaptive threshold
  skewDegrees: 0.4,      // |skew| at or above this: deskew
  skewConfidence: 0.04,  // and the projection peak must be this much sharper than at 0 degrees
};

/** @returns {{ metrics, skew, direction, steps: string[] }} */
export function analyse(image, thresholds = DEFAULT_THRESHOLDS, { detectOrientation = true } = {}) {
  const metrics = measure(image);
  const direction = detectOrientation ? textDirection(image) : 'unknown';
  const skew = direction === 'sideways-text' ? { angle: 0, confidence: 0 } : estimateSkew(image);
  const steps = [];
  if (metrics.contrast < thresholds.lowContrast) steps.push('stretch');
  if (metrics.noise > thresholds.grain) steps.push('median');
  if (Math.abs(skew.angle) >= thresholds.skewDegrees && skew.confidence >= thresholds.skewConfidence) steps.push('deskew');
  if (metrics.bgSpread > thresholds.uneven) steps.push('adaptive');
  // estimateSkew reports the angle the page IS rotated by; rotate() must be given the opposite to straighten it (verified empirically)
  return { metrics, skew, correction: -skew.angle, direction, steps };
}

/**
 * Applies steps in a fixed, sensible order (contrast -> denoise -> rotate -> binarise). Returns the new image and the geometric
 * transform from OUTPUT pixels back to INPUT pixels, so OCR boxes can be mapped to the original page.
 * transform = { quarters, skew } : first undo the deskew, then undo the quarter turn.
 */
export function apply(image, steps, { skewDegrees = 0, quarters = 0 } = {}) {
  let img = image;
  const done = [];
  if (steps.includes('stretch')) { img = stretchContrast(img); done.push('stretch'); }
  if (steps.includes('median')) { img = median3(img); done.push('median'); }
  if (quarters) { img = rotateQuarter(img, quarters); done.push(`rotate${quarters * 90}`); }
  if (steps.includes('deskew') && skewDegrees) { img = rotate(img, skewDegrees); done.push(`deskew${skewDegrees}`); }
  if (steps.includes('adaptive')) { img = thresholdAdaptive(img, Math.max(15, (Math.round(img.width / 40) | 1))); done.push('adaptive'); }
  else if (steps.includes('otsu')) { img = thresholdOtsu(img); done.push('otsu'); }
  return { image: img, steps: done, transform: { quarters, skew: steps.includes('deskew') ? skewDegrees : 0, srcWidth: image.width, srcHeight: image.height } };
}

/**
 * Maps a point of the PREPROCESSED image back to the ORIGINAL rendered image. Forward order was: quarter turn, then deskew about the
 * centre of the quarter-turned image, so the inverse is: undo deskew (rotate()'s own inverse mapping), then undo the quarter turn.
 * `t.srcWidth/srcHeight` are the dimensions of the original image.
 */
export function unmapPoint(t, x, y) {
  const q = ((t.quarters % 4) + 4) % 4;
  const qw = q % 2 ? t.srcHeight : t.srcWidth, qh = q % 2 ? t.srcWidth : t.srcHeight; // size of the quarter-turned image
  let px = x, py = y;
  if (t.skew) {
    const r = (t.skew * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), cx = (qw - 1) / 2, cy = (qh - 1) / 2;
    const dx = px - cx, dy = py - cy;
    px = c * dx + s * dy + cx; py = -s * dx + c * dy + cy;
  }
  const W = t.srcWidth, H = t.srcHeight;
  if (q === 0) return [px, py];
  if (q === 2) return [W - 1 - px, H - 1 - py];
  if (q === 1) return [py, H - 1 - px];       // forward 90 cw: (x, y) -> (H-1-y, x)
  return [W - 1 - py, px];                    // forward 270 cw: (x, y) -> (y, W-1-x)
}

/** Maps an axis-aligned box of the preprocessed image to the smallest enclosing box in the original image. */
export function unmapBox(t, b) {
  const pts = [unmapPoint(t, b.x0, b.y0), unmapPoint(t, b.x1, b.y0), unmapPoint(t, b.x0, b.y1), unmapPoint(t, b.x1, b.y1)];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
