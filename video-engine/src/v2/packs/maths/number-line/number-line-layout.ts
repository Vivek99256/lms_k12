// Pure logic of the number line: exact tick values, labels as integers / decimals / fractions, positions, label thinning, arc stacking. Positions come from
// exact rationals (a tick at 1/3 sits at exactly a third of the way); floating point appears only in the final pixel mapping.
import {Rational, evaluateExact, toNumber} from '../../../maths-core.ts';

export const rat = (src: string): Rational | null => evaluateExact(src);
const R = (n: number | bigint, d: number | bigint = 1) => Rational.of(n, d);

const floorDiv = (a: bigint, b: bigint): bigint => { const q = a / b; return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q; };
export const floorRat = (r: Rational): bigint => floorDiv(r.num, r.den);
export const ceilRat = (r: Rational): bigint => -floorDiv(-r.num, r.den);

/** The multiples of `step` inside [lo, hi] (inclusive), exactly. Empty when step <= 0, lo > hi or there would be more than `cap` of them. */
export function tickValues(lo: Rational, hi: Rational, step: Rational, cap = 400): Rational[] {
  if (step.sign() <= 0 || lo.gt(hi)) return [];
  const k0 = ceilRat(lo.div(step)), k1 = floorRat(hi.div(step));
  if (k1 - k0 + 1n > BigInt(cap)) return [];
  const out: Rational[] = [];
  for (let k = k0; k <= k1; k++) out.push(step.mul(Rational.of(k)));
  return out;
}

const NICE = [R(1, 10), R(1, 5), R(1, 4), R(1, 2), R(1), R(2), R(5), R(10), R(20), R(25), R(50), R(100), R(200), R(250), R(500), R(1000)];
/** A readable step: the smallest of 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, ... that gives at most `maxTicks` ticks. */
export function niceStep(lo: Rational, hi: Rational, maxTicks = 11): Rational {
  const span = hi.sub(lo);
  for (const s of NICE) if (span.div(s).lte(R(maxTicks - 1))) return s;
  return NICE[NICE.length - 1];
}

export type LabelMode = 'auto' | 'integer' | 'decimal' | 'fraction' | 'mixed';
/** Text of a value for a tick or point label, in notation the typesetter reads (`-3/4`, `1 1/2`, `0.25`). */
export function valueText(v: Rational, mode: LabelMode = 'auto'): string {
  if (v.isInteger()) return v.num.toString();
  const neg = v.sign() < 0;
  const a = v.abs();
  const sign = neg ? '-' : '';
  const asFraction = () => `${sign}${a.num}/${a.den}`;
  const whole = a.num / a.den;
  const asMixed = () => (whole === 0n ? asFraction() : `${sign}${whole} ${a.num % a.den}/${a.den}`);
  const asDecimal = () => { const t = v.toDecimal(4); return t; };
  switch (mode) {
    case 'integer': return v.toDecimal(2);
    case 'decimal': return asDecimal();
    case 'fraction': return asFraction();
    case 'mixed': return asMixed();
    default: return a.den <= 12n ? asFraction() : asDecimal();
  }
}

/** Does a labelled tick need the stacked-fraction layout (height)? */
export const needsStack = (labels: string[]) => labels.some((l) => l.includes('/'));

/** Pixel position of `v` on a scale showing lo..hi across x0..x1. */
export function xOf(v: Rational, lo: Rational, hi: Rational, x0: number, x1: number): number {
  const t = toNumber(v.sub(lo).div(hi.sub(lo)));
  return x0 + t * (x1 - x0);
}

/** Smallest k (label every k-th tick) so that neighbouring labels keep `gap` px between them. */
export function labelEvery(spacing: number, widest: number, gap: number): number {
  if (spacing <= 0) return 1;
  return Math.max(1, Math.ceil((widest + gap) / spacing));
}

/** Stack level for arcs on one side so overlapping arcs do not collide: 0 for the first, higher when it overlaps an earlier arc's span. */
export function arcLevels(arcs: {x1: number; x2: number}[]): number[] {
  const levels: number[] = [];
  arcs.forEach((a, i) => {
    const lo = Math.min(a.x1, a.x2), hi = Math.max(a.x1, a.x2);
    let lvl = 0;
    for (let j = 0; j < i; j++) {
      const b = arcs[j];
      const blo = Math.min(b.x1, b.x2), bhi = Math.max(b.x1, b.x2);
      if (lo < bhi - 1e-6 && blo < hi - 1e-6) lvl = Math.max(lvl, levels[j] + 1);
    }
    levels.push(lvl);
  });
  return levels;
}

/** Quadratic arc between two x positions on the line `y`, bulging by `height` (up for negative y-direction). */
export function arcGeometry(x1: number, x2: number, y: number, height: number, up: boolean) {
  const mid = (x1 + x2) / 2;
  const cy = y + (up ? -2 : 2) * height;
  const apexY = y + (up ? -1 : 1) * height;
  // tangent at the end of a quadratic bezier is (end - control)
  const tx = x2 - mid, ty = y - cy;
  const len = Math.hypot(tx, ty) || 1;
  return {path: `M ${x1.toFixed(2)} ${y.toFixed(2)} Q ${mid.toFixed(2)} ${cy.toFixed(2)} ${x2.toFixed(2)} ${y.toFixed(2)}`, apex: {x: mid, y: apexY}, end: {x: x2, y}, tangent: {x: tx / len, y: ty / len}};
}

/** Signed difference text such as `+3/4` or `-1/2` (the default label of a jump). */
export function jumpText(from: Rational, to: Rational): string {
  const d = to.sub(from);
  return (d.sign() >= 0 ? '+' : '-') + valueText(d.abs(), 'auto');
}
