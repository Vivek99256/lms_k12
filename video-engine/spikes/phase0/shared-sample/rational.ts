// Exact rational arithmetic on BigInt. Pure module (no DOM, no React) so the same file can be imported by Remotion, Next.js and Node tests.
export type Q = {readonly n: bigint; readonly d: bigint};

const abs = (a: bigint) => (a < 0n ? -a : a);
export const gcd = (a: bigint, b: bigint): bigint => {
  a = abs(a); b = abs(b);
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
};

/** Normalised: gcd 1, denominator positive. */
export function q(n: bigint | number, d: bigint | number = 1): Q {
  let N = BigInt(n), D = BigInt(d);
  if (D === 0n) throw new RangeError('zero denominator');
  if (D < 0n) { N = -N; D = -D; }
  const g = gcd(N, D) || 1n;
  return {n: N / g, d: D / g};
}
export const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q): Q => {
  if (b.n === 0n) throw new RangeError('division by zero');
  return q(a.n * b.d, a.d * b.n);
};
export const neg = (a: Q): Q => ({n: -a.n, d: a.d});
export const compare = (a: Q, b: Q): -1 | 0 | 1 => {
  const l = a.n * b.d, r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
};
export const eq = (a: Q, b: Q) => compare(a, b) === 0;
export const toNumber = (a: Q) => Number(a.n) / Number(a.d);
/** "−19/56" with a real minus sign (U+2212); integers print without a denominator. */
export const toString = (a: Q, minus = '\u2212') => `${a.n < 0n ? minus : ''}${abs(a.n)}${a.d === 1n ? '' : `/${a.d}`}`;
export const parse = (s: string): Q => {
  const m = /^\s*([-\u2212]?)(\d+)(?:\/(\d+))?\s*$/.exec(s);
  if (!m) throw new SyntaxError(`bad rational: ${s}`);
  return q(BigInt(m[1] ? '-' + m[2] : m[2]), m[3] ? BigInt(m[3]) : 1n);
};
