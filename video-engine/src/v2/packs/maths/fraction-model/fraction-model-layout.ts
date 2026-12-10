// Pure geometry for fraction pictures (bar, circle, grid). A fraction n/d is drawn as `wholes` copies of a whole cut into d equal parts, with the first n parts
// shaded (n > d gives more than one whole). No React; every number here is integer arithmetic or plain geometry.
import {Rational, parseOperand, operandImproper, operandValue} from '../../../maths-core.ts';

export type ModelFrac = {n: number; d: number};
export type Rect = {x: number; y: number; w: number; h: number};
export const MAX_WHOLES = 4;
export const MAX_PARTS = 24;

/** Read `3/4`, `7/4`, `1 3/4` (mixed, shown as 7 quarters), `0.75`, `½`. Null when it is not a non-negative fraction a picture can show. */
export function readModelFraction(src: string): ModelFrac | null {
  const o = parseOperand(src);
  if (!o || o.neg) return null;
  const f = operandImproper(o);
  return {n: f.n, d: f.d};
}

/** How many wholes are needed to show n/d (at least 1). */
export const wholesFor = (f: ModelFrac): number => Math.max(1, Math.ceil(f.n / f.d));

/** Exact order of two fractions through the core: '<', '=' or '>'. */
export function compareFractions(a: ModelFrac, b: ModelFrac): '<' | '=' | '>' {
  const c = Rational.of(a.n, a.d).cmp(Rational.of(b.n, b.d));
  return c < 0 ? '<' : c > 0 ? '>' : '=';
}
export const modelValue = (f: ModelFrac) => operandValue({neg: false, whole: 0, n: f.n, d: f.d});

/** Bars: `wholes` equal segments in a row separated by `gap`; each is cut into d equal parts. Returns the rect of every part in reading order. */
export function barParts(area: Rect, d: number, wholes: number, gap: number): {wholes: Rect[]; parts: Rect[]} {
  const wholeW = (area.w - gap * (wholes - 1)) / wholes;
  const ws: Rect[] = [], parts: Rect[] = [];
  for (let k = 0; k < wholes; k++) {
    const x0 = area.x + k * (wholeW + gap);
    ws.push({x: x0, y: area.y, w: wholeW, h: area.h});
    for (let i = 0; i < d; i++) parts.push({x: x0 + (wholeW * i) / d, y: area.y, w: wholeW / d, h: area.h});
  }
  return {wholes: ws, parts};
}

/** The best rows x cols for an area model of d parts: as square as the factors allow, wider than tall. Primes give a single row. */
export function gridDims(d: number): {rows: number; cols: number} {
  let best = {rows: 1, cols: d};
  for (let r = 1; r * r <= d; r++) if (d % r === 0) best = {rows: r, cols: d / r};
  return best;
}

export function gridParts(area: Rect, d: number, wholes: number, gap: number): {wholes: Rect[]; parts: Rect[]} {
  const {rows, cols} = gridDims(d);
  const wholeW = (area.w - gap * (wholes - 1)) / wholes;
  const ws: Rect[] = [], parts: Rect[] = [];
  for (let k = 0; k < wholes; k++) {
    const x0 = area.x + k * (wholeW + gap);
    ws.push({x: x0, y: area.y, w: wholeW, h: area.h});
    for (let i = 0; i < d; i++) { const r = Math.floor(i / cols), c = i % cols; parts.push({x: x0 + (wholeW * c) / cols, y: area.y + (area.h * r) / rows, w: wholeW / cols, h: area.h / rows}); }
  }
  return {wholes: ws, parts};
}

/** Angle (radians, 0 = 12 o'clock, clockwise) at which part i of d starts. */
export const sliceAngle = (i: number, d: number) => (2 * Math.PI * i) / d;

/** SVG path of slice i of d on a circle; null for d = 1 (draw a full circle instead). */
export function pieSlicePath(cx: number, cy: number, r: number, i: number, d: number): string | null {
  if (d <= 1) return null;
  const a0 = sliceAngle(i, d) - Math.PI / 2, a1 = sliceAngle(i + 1, d) - Math.PI / 2;
  const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${p(a0)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} 1 ${p(a1)} Z`;
}

/** Circles in a row inside `area`: centres and a common radius (so wholes of different fractions look alike). */
export function circleCentres(area: Rect, wholes: number, gap: number): {cx: number; cy: number; r: number}[] {
  const r = Math.max(4, Math.min((area.w - gap * (wholes - 1)) / (2 * wholes), area.h / 2));
  const total = wholes * 2 * r + gap * (wholes - 1);
  const x0 = area.x + (area.w - total) / 2;
  return Array.from({length: wholes}, (_, k) => ({cx: x0 + r + k * (2 * r + gap), cy: area.y + area.h / 2, r}));
}

/** Which parts are shaded: the first n of wholes*d. */
export const isShaded = (partIndex: number, f: ModelFrac) => partIndex < f.n;
