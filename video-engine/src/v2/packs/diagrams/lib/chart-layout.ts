// Layout decisions for charts that do not need React: bar orientation, legend rows, pie label sizing. Pure; importable by plain Node.
import {measureBlock, textWidth} from './text.ts';

/**
 * Vertical bars need each category label to fit under its bar (two lines at most, no word broken) and each value label to fit over its bar.
 * When they do not (narrow panel, long names, many categories) horizontal bars read much better, so a vertical request falls back to horizontal.
 */
export function chooseBarOrientation(o: {kind: 'bar' | 'hbar'; categories: string[]; nSeries: number; valueLabelWidth: number; valueLabels: boolean; plotWidth: number; fs: number}): 'v' | 'h' {
  if (o.kind === 'hbar') return 'h';
  const n = Math.max(1, o.categories.length);
  const band = o.plotWidth / n;
  const wrapW = band * 0.96;
  for (const c of o.categories) {
    const b = measureBlock(c, o.fs, wrapW, 500, 3);
    if (b.lines.length > 2) return 'h';
    if (c.split(/\s+/).some((w) => textWidth(w, o.fs) > wrapW)) return 'h';
  }
  const slot = (band * 0.78) / Math.max(1, o.nSeries);
  if (o.valueLabels && o.valueLabelWidth > slot * 1.3) return 'h';
  return 'v';
}

export type LegendItem = {label: string; x: number; y: number; w: number};
/** Legend rows: swatch + name, wrapped to rows within `maxW`. Returns positions relative to the legend's top-left and the total height. */
export function legendRows(names: string[], fs: number, maxW: number): {items: LegendItem[]; h: number; w: number} {
  const swatch = fs * 0.9, gap = fs * 0.5, between = fs * 1.2, rowH = fs * 1.45;
  const items: LegendItem[] = [];
  let x = 0, row = 0, widest = 0;
  for (const name of names) {
    const w = swatch + gap + textWidth(name, fs);
    if (x > 0 && x + w > maxW) { x = 0; row++; }
    items.push({label: name, x, y: row * rowH, w});
    x += w + between;
    widest = Math.max(widest, x - between);
  }
  return {items, h: (row + 1) * rowH, w: widest};
}

/** Pie radius that leaves room for outside labels of width `labelW` and height `labelH` on both sides and above and below. */
export function pieRadius(width: number, height: number, labelW: number, labelH: number, fs: number): number {
  const byWidth = (width - 2 * (labelW + fs * 1.1)) / 2;
  const byHeight = (height - 2 * (labelH + fs * 0.6)) / 2;
  return Math.max(Math.min(byWidth, byHeight), Math.min(width, height) * 0.2);
}
