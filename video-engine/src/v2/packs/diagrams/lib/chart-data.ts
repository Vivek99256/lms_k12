// Data preparation for charts: histogram bins, pie angles, value domains. Pure; importable by plain Node.
import {niceNum, niceTicks, decimalsFor, clean} from './ticks.ts';

export type Bin = {from: number; to: number; count: number};

/**
 * Histogram bins for raw data. Bin width: given, or a nice width from Sturges' rule. Bins are half-open [from, to) except the last, which includes
 * its upper edge, and start on a multiple of the width so edges are readable numbers.
 */
export function histogramBins(data: number[], opts: {binWidth?: number; start?: number; maxBins?: number} = {}): Bin[] {
  const v = data.filter((x) => Number.isFinite(x));
  if (!v.length) return [];
  const lo = Math.min(...v), hi = Math.max(...v);
  const maxBins = opts.maxBins ?? 14;
  let width = opts.binWidth && opts.binWidth > 0 ? opts.binWidth : niceNum((hi - lo || 1) / Math.min(maxBins, Math.max(3, Math.ceil(Math.log2(v.length) + 1))), true);
  const start = opts.start !== undefined ? opts.start : Math.floor(lo / width + 1e-9) * width;
  const d = decimalsFor(width) + 2;
  let count = Math.max(1, Math.ceil((hi - start) / width - 1e-9));
  if (hi === start + count * width) count += 0; // the maximum value falls into the last bin (closed upper edge)
  if (count > 60) { width = niceNum((hi - start) / 60, false); count = Math.max(1, Math.ceil((hi - start) / width - 1e-9)); }
  const bins: Bin[] = [];
  for (let i = 0; i < count; i++) bins.push({from: clean(start + i * width, d), to: clean(start + (i + 1) * width, d), count: 0});
  for (const x of v) {
    let i = Math.floor((x - start) / width + 1e-9);
    if (i >= count) i = count - 1;
    if (i < 0) continue;
    bins[i].count++;
  }
  return bins;
}

export type Slice = {index: number; value: number; fraction: number; startDeg: number; endDeg: number; midDeg: number};
/** Pie slices from values (negatives and non-numbers count as 0). Angles in degrees clockwise from 12 o'clock. */
export function pieSlices(values: number[]): Slice[] {
  const v = values.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const total = v.reduce((s, x) => s + x, 0);
  let a = 0;
  return v.map((value, index) => {
    const fraction = total > 0 ? value / total : 0, startDeg = a;
    a += fraction * 360;
    return {index, value, fraction, startDeg, endDeg: a, midDeg: (startDeg + a) / 2};
  });
}

/** Value-axis domain for bars (always includes 0) or lines (tight around the data unless `includeZero`), expanded to nice ticks. */
export function valueDomain(series: number[][], kind: 'bar' | 'line', opts: {min?: number; max?: number; includeZero?: boolean; target?: number; step?: number} = {}) {
  const all = series.flat().filter((x) => Number.isFinite(x));
  let lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
  if (kind === 'bar' || opts.includeZero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (opts.min !== undefined) lo = opts.min;
  if (opts.max !== undefined) hi = opts.max;
  if (hi === lo) hi = lo + 1;
  return niceTicks(lo, hi, opts.target ?? 5, {expand: true, step: opts.step});
}
