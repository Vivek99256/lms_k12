// "Nice number" axis ticks (Heckbert) and number formatting. Pure; importable by plain Node.

/** Round `x` to a nice number (1, 2, 5 times a power of ten). `round` picks the nearest; otherwise the next one up. */
export function niceNum(x: number, round: boolean): number {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const exp = Math.floor(Math.log10(x));
  const f = x / Math.pow(10, exp);
  let nf: number;
  if (round) nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  else nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nf * Math.pow(10, exp);
}

/** Decimal places needed to print multiples of `step` exactly. */
export function decimalsFor(step: number): number {
  if (!(step > 0) || !Number.isFinite(step)) return 0;
  let d = 0;
  let s = step;
  while (d < 8 && Math.abs(s - Math.round(s)) > 1e-9 * Math.max(1, Math.abs(s))) { s *= 10; d++; }
  return d;
}

/** Remove floating-point noise (0.30000000000000004 -> 0.3). */
export const clean = (v: number, decimals = 10): number => (Object.is(v, -0) ? 0 : Number(v.toFixed(decimals)));

export type Ticks = {min: number; max: number; step: number; ticks: number[]; decimals: number};

/**
 * Tick marks covering [min, max] with about `target` intervals. With `expand` the range grows to the tick grid (chart axes); otherwise the
 * ticks stay inside the range (coordinate axes, where the range is fixed by the author).
 */
export function niceTicks(min: number, max: number, target = 5, opts: {expand?: boolean; step?: number} = {}): Ticks {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return {min: 0, max: 1, step: 0.2, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], decimals: 1};
  if (min > max) [min, max] = [max, min];
  if (min === max) { const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.5 : 1; min -= pad; max += pad; }
  const range = niceNum(max - min, false);
  const step = opts.step && opts.step > 0 ? opts.step : niceNum(range / Math.max(1, target), true);
  const first = Math.ceil(min / step - 1e-9) * step;
  const decimals = decimalsFor(step);
  const lo = opts.expand ? Math.floor(min / step + 1e-9) * step : min;
  const hi = opts.expand ? Math.ceil(max / step - 1e-9) * step : max;
  const ticks: number[] = [];
  for (let v = opts.expand ? lo : first, i = 0; v <= hi + step * 1e-6 && i < 400; v += step, i++) ticks.push(clean(v, Math.max(decimals, 0) + 2));
  return {min: clean(lo, decimals + 2), max: clean(hi, decimals + 2), step, ticks, decimals};
}

/** Number as text with a fixed number of decimals, Indian grouping optional (`₹42,500`). The minus sign is a true minus. */
export function formatNumber(v: number, decimals = 0, opts: {indian?: boolean; group?: boolean; prefix?: string; suffix?: string} = {}): string {
  const neg = v < 0 && Number(Math.abs(v).toFixed(decimals)) !== 0;
  const abs = Math.abs(v).toFixed(decimals);
  let [int, frac] = abs.split('.');
  if (opts.group === false) { /* years, identifiers: never grouped */ } else if (opts.indian && int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    int = rest + ',' + last3;
  } else if (!opts.indian && int.length > 4) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '−' : '') + (opts.prefix ?? '') + int + (frac ? '.' + frac : '') + (opts.suffix ?? '');
}
