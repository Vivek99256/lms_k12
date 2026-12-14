// Layout of handwritten lines: one common base size chosen so every line, wrapped to the panel width, fits the panel; lines keep their own relative
// scale, baselines are aligned per line and the block is placed as a whole. Pure (the ruler is injected), so it is testable and deterministic.
import {splitWords} from './graphemes.ts';
import {breakLines} from './wrap.ts';
import {defaultLineHeight} from './fit.ts';
import type {FontSpec, Measurer} from './measure.ts';

export type LineSpec = {text: string; /** relative size, default 1 */ scale?: number; /** font for this line (default: the block font) */ font?: FontSpec; /** gap after this line as a fraction of its size (default: `gap`) */ gapAfter?: number; /** extra indent in px (a marker column) */ indent?: number};
export type LayoutOpts = {
  width: number; height: number; maxSize: number; minSize: number; font: FontSpec; measure: Measurer;
  align?: 'start' | 'center'; valign?: 'top' | 'middle';
  /** Gap between source lines as a fraction of the size. Default 0.18. */
  gap?: number;
  /** Padding inside the panel in px. */
  pad?: number;
};
export type WordBox = {text: string; /** index of the word within its SOURCE line */ index: number; x0: number; x1: number};
export type LaidLine = {text: string; src: number; sub: number; x: number; baseline: number; size: number; width: number; lineHeight: number; words: WordBox[]};
export type Laid = {size: number; lines: LaidLine[]; fits: boolean; belowMin: boolean; contentHeight: number};

/** Share of the size between the top of a line box and its baseline for the hand font (cap height plus a little). */
export const BASELINE_RATIO = 0.8;

export function layoutWrite(specs: LineSpec[], o: LayoutOpts): Laid {
  const pad = o.pad ?? Math.max(10, Math.round(o.width * 0.02));
  const innerW = Math.max(10, o.width - 2 * pad), innerH = Math.max(10, o.height - 2 * pad);
  const gap = o.gap ?? 0.18;
  const attempt = (base: number) => {
    const rows: {src: number; sub: number; text: string; size: number; lh: number; font: FontSpec; indent: number; gapAfter: number}[] = [];
    let height = 0, widest = 0;
    specs.forEach((sp, src) => {
      const size = base * (sp.scale ?? 1), lh = size * defaultLineHeight(sp.text), font = sp.font ?? o.font, indent = sp.indent ?? 0, gapAfter = sp.gapAfter ?? gap;
      const lines = breakLines(sp.text, innerW - indent, (t) => o.measure(t, font, size));
      lines.forEach((text, sub) => { rows.push({src, sub, text, size, lh, font, indent, gapAfter}); widest = Math.max(widest, o.measure(text, font, size) + indent); });
      height += lines.length * lh + (src < specs.length - 1 ? gapAfter * size : 0);
    });
    return {rows, height, widest, fits: widest <= innerW + 0.5 && height <= innerH + 0.5};
  };
  const floor = 12;
  let hi = Math.floor(o.maxSize), lo = Math.max(floor, Math.min(Math.floor(o.minSize), hi));
  let chosen = attempt(hi), size = hi;
  if (!chosen.fits) {
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (attempt(mid).fits) lo = mid; else hi = mid - 1; }
    size = lo; chosen = attempt(size);
    while (!chosen.fits && size > floor) { size -= 1; chosen = attempt(size); }
  }
  const top = o.valign === 'top' ? pad : pad + Math.max(0, (innerH - chosen.height) / 2);
  let y = top;
  const lines: LaidLine[] = [];
  chosen.rows.forEach((r, i) => {
    const width = o.measure(r.text, r.font, r.size);
    const x = o.align === 'center' ? pad + (innerW - width) / 2 : pad + r.indent;
    const baseline = y + (r.lh - r.size) / 2 + BASELINE_RATIO * r.size + 0.12 * r.size;
    const words: WordBox[] = [];
    let wi = 0;
    for (const w of splitWords(r.text)) {
      if (w.space) continue;
      words.push({text: w.text, index: wi++, x0: x + o.measure(r.text.slice(0, w.start), r.font, r.size), x1: x + o.measure(r.text.slice(0, w.end), r.font, r.size)});
    }
    lines.push({text: r.text, src: r.src, sub: r.sub, x, baseline, size: r.size, width, lineHeight: r.lh, words});
    y += r.lh;
    const next = chosen.rows[i + 1];
    if (next && next.src !== r.src) y += r.gapAfter * r.size;
  });
  // word indices continue across the wrapped pieces of one source line
  const seen = new Map<number, number>();
  for (const l of lines) { const start = seen.get(l.src) ?? 0; l.words.forEach((w, k) => { w.index = start + k; }); seen.set(l.src, start + l.words.length); }
  return {size, lines, fits: chosen.fits, belowMin: size < o.minSize, contentHeight: chosen.height};
}

/** Pixel rectangles (one per wrapped piece) covering words `from..to` of source line `src`. */
export function wordRects(laid: Laid, src: number, from: number, to: number): {x: number; y: number; w: number; h: number}[] {
  const out: {x: number; y: number; w: number; h: number}[] = [];
  for (const l of laid.lines) {
    if (l.src !== src) continue;
    const ws = l.words.filter((w) => w.index >= from && w.index <= to);
    if (!ws.length) continue;
    const x0 = Math.min(...ws.map((w) => w.x0)), x1 = Math.max(...ws.map((w) => w.x1));
    out.push({x: x0, y: l.baseline - 0.82 * l.size, w: x1 - x0, h: 1.0 * l.size});
  }
  return out;
}
