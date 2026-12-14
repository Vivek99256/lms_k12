// Exact integer fraction helpers (no floating point) for labels and plans in the three pack.
export const gcd = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; };
export const lcm = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : Math.abs(a * b) / gcd(a, b));
export type Frac = {n: number; d: number};
/** Compare n1/d1 with n2/d2 by cross-multiplication: -1, 0 or 1. */
export const cmpFrac = (a: Frac, b: Frac): -1 | 0 | 1 => { const l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : l > r ? 1 : 0; };
export const addFrac = (a: Frac, b: Frac): Frac => ({n: a.n * b.d + b.n * a.d, d: a.d * b.d});
export const subFrac = (a: Frac, b: Frac): Frac => ({n: a.n * b.d - b.n * a.d, d: a.d * b.d});
export const reduceFrac = (a: Frac): Frac => { const g = gcd(a.n, a.d) || 1; return {n: a.n / g, d: a.d / g}; };
