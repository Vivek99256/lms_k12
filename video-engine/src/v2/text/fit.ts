// Fit text into a box: the largest size (within limits) at which the wrapped text fits both the width and the height. Deterministic: same text, same
// ruler, same answer. Safe under `useV2Fonts` delayRender only if called after the fonts are loaded (use `useTextReady` in components).
import {breakLines} from './wrap.ts';
import {defaultMeasurer, type FontSpec, type Measurer} from './measure.ts';
import {scriptOf} from './script.ts';

export type FitInput = {
  /** Text with optional newlines. */
  text: string;
  font: FontSpec;
  maxWidth: number;
  maxHeight: number;
  maxSize: number;
  /** Below this the text is still shrunk when it cannot fit (never clipped), but `belowMin` is reported. */
  minSize: number;
  /** Line height as a multiple of the size. Default depends on the script: 1.3 Latin, 1.55 Devanagari/Gujarati. */
  lineHeight?: number;
  measure?: Measurer;
  /** Smallest size ever returned. Default 12. */
  floor?: number;
};
export type FitResult = {
  size: number;
  lines: string[];
  lineHeightPx: number;
  /** Widest line and total height at `size`. */
  width: number;
  height: number;
  fits: boolean;
  /** True when the fit needed a size below `minSize`. */
  belowMin: boolean;
};

export const defaultLineHeight = (text: string) => { const s = scriptOf(text); return s === 'devanagari' || s === 'gujarati' ? 1.55 : 1.3; };

export function fitText(input: FitInput): FitResult {
  const measure = input.measure ?? defaultMeasurer();
  const lh = input.lineHeight ?? defaultLineHeight(input.text);
  const floor = Math.max(1, input.floor ?? 12);
  const at = (size: number) => {
    const lines = breakLines(input.text, input.maxWidth, (t) => measure(t, input.font, size));
    const width = lines.reduce((m, l) => Math.max(m, measure(l, input.font, size)), 0);
    const height = lines.length * size * lh;
    return {size, lines, lineHeightPx: size * lh, width, height, fits: width <= input.maxWidth + 0.5 && height <= input.maxHeight + 0.5};
  };
  // sizes are whole pixels so the same layout comes out of every render; monotone enough for a binary search
  let lo = Math.max(floor, Math.floor(Math.min(input.minSize, input.maxSize))), hi = Math.max(lo, Math.floor(input.maxSize));
  if (at(hi).fits) return {...at(hi), belowMin: false};
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (at(mid).fits) lo = mid; else hi = mid - 1;
  }
  let r = at(lo);
  if (!r.fits) { // below the preferred minimum: keep shrinking, never clip
    let s = lo;
    while (!r.fits && s > floor) { s -= 1; r = at(s); }
    return {...r, belowMin: true};
  }
  return {...r, belowMin: lo < input.minSize};
}
