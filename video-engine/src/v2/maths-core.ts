// Typed facade over the shared exact-arithmetic core (edu-core/math, pure ESM). Maths components import ONLY from here, so what appears on screen is computed
// by the same BigInt rational engine the narration and the backend verifier use. No floating point decides a value; `toNumber` is for geometry only.
// Plain-Node importable (erasable TypeScript, no React).
import {Rational, parseMath, evaluate, verifySteps, solveEquation, equationStep, verifyClaim} from './maths-core-raw.mjs';
import type {RawMathNode, VerifyStatus} from './maths-core-raw.mjs';

export {Rational};
export type {VerifyStatus};

// ------------------------------------------------------------------------------------------------ parse tree

type Pos = {start: number; end: number};
/** The parser's tree (edu-core/math/ast.mjs), as a discriminated union. */
export type MathNode = Pos & (
  | {type: 'num'; value: Rational; raw: string; form: 'int' | 'decimal' | 'vulgar'}
  | {type: 'var'; name: string; sub: string | null}
  | {type: 'const'; name: string}
  | {type: 'neg' | 'pos' | 'sqrt' | 'abs' | 'percent'; arg: MathNode}
  | {type: 'add' | 'sub' | 'pow'; left: MathNode; right: MathNode}
  | {type: 'mul'; implicit: boolean; left: MathNode; right: MathNode}
  | {type: 'div'; style: 'slash' | 'obelus'; left: MathNode; right: MathNode}
  | {type: 'mixed'; whole: Rational; numer: Rational; denom: Rational; form: 'ascii' | 'vulgar'}
  | {type: 'group'; bracket: '(' | '[' | '{'; arg: MathNode}
  | {type: 'rel'; op: string; left: MathNode; right: MathNode}
  | {type: 'chain'; operands: MathNode[]; ops: string[]}
);

/** Letters reserved as stand-ins for text the parser does not know (currency sign, units, degree). A user variable must not use them. */
const SLOTS = ['Ξ', 'Ψ', 'Φ', 'Σ', 'Γ', 'Λ'];
export type Slot = {kind: 'currency' | 'unit' | 'tuple'; text: string};
export type ParsedExpr = {ok: true; node: MathNode; source: string; slots: Record<string, Slot>} | {ok: false; message: string; source: string};

/**
 * Splits `text` at commas (and, with `semicolons`, semicolons) that are outside brackets. A comma inside a number (`1,00,000`, `42,500`) belongs to the number.
 * One element when there is nothing to split.
 */
export function splitOutsideBrackets(text: string, semicolons = false): string[] {
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    const inNumber = ch === ',' && /\d/.test(text[i - 1] ?? '') && /^\d{2,3}(?!\d)/.test(text.slice(i + 1));
    if (depth === 0 && ((semicolons && ch === ';') || (ch === ',' && !inNumber))) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim());
  return parts.length > 1 ? parts : [text.trim()];
}

/** The elements of a text that is ONE bracketed group with commas inside, such as `(4, 3)`, `[2, 5)` or `{1, 2, 3}`; null for anything else. */
export function tupleElements(text: string): string[] | null {
  const t = text.trim();
  if (t.length < 5 || !'([{'.includes(t[0]) || !')]}'.includes(t[t.length - 1])) return null;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if ('([{'.includes(t[i])) depth++;
    else if (')]}'.includes(t[i])) { depth--; if (depth === 0 && i < t.length - 1) return null; } // the first bracket closes before the end: not one group
  }
  const parts = splitOutsideBrackets(t.slice(1, -1));
  return depth === 0 && parts.length > 1 && parts.every((x) => x !== '') ? parts : null;
}

/** Replaces every bracketed group that has commas inside by a slot letter; the elements are returned so each can be read as maths on its own. */
function liftTuples(src: string, take: (s: Slot) => string | null): {text: string; elements: string[][]; overflow: boolean} | null {
  const elements: string[][] = [];
  let out = '', i = 0, overflow = false;
  while (i < src.length) {
    if ('([{'.includes(src[i])) {
      let depth = 0, j = i;
      for (; j < src.length; j++) {
        if ('([{'.includes(src[j])) depth++;
        else if (')]}'.includes(src[j]) && --depth === 0) break;
      }
      const group = j < src.length ? src.slice(i, j + 1) : '';
      const parts = group ? tupleElements(group) : null;
      if (parts) {
        const k = take({kind: 'tuple', text: group.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ')});
        if (!k) overflow = true; else out += k;
        elements.push(parts);
        i = j + 1;
        continue;
      }
    }
    out += src[i++];
  }
  return elements.length ? {text: out, elements, overflow} : null;
}

/**
 * Parse a maths expression written as text. Beyond the core grammar this accepts `₹` before a number, a degree sign after one and `unit` written in
 * backticks (`` 250 `kg` ``); these become upright text, never variables. Never throws.
 */
export function parseExpression(source: string): ParsedExpr {
  const slots: Record<string, Slot> = {};
  let next = 0;
  const take = (s: Slot): string | null => { if (next >= SLOTS.length) return null; const k = SLOTS[next++]; slots[k] = s; return k; };
  let overflow = false;
  let src = source;
  // Ordered pairs, intervals, sets and calls such as `(4, 3)`, `[2, 5)`, `{1, 2}`, `f(x, y)` are kept whole as one upright item; every element must still read as maths.
  const lifted = liftTuples(src, take);
  if (lifted) {
    if (lifted.overflow) return {ok: false, message: 'too many units, currency signs or number groups in one expression', source};
    for (const group of lifted.elements) for (const el of group) {
      const inner = parseExpression(el);
      if (!inner.ok) return {ok: false, message: `in the group "${group.join(', ')}": ${inner.message}`, source};
    }
    src = lifted.text;
  }
  src = src.replace(/`([^`]{1,12})`/g, (_m, u: string) => { const k = take({kind: 'unit', text: u}); if (!k) { overflow = true; return ''; } return k; });
  // An amount such as ₹42,500 or ₹18.5 is kept whole as one atom (the parser has no currency and rejects a letter directly before digits).
  src = src.replace(/₹\s?(\d[\d,]*(?:\.\d+)?)?/g, (_m, amount: string | undefined) => { const k = take({kind: 'currency', text: '₹' + (amount ?? '')}); if (!k) { overflow = true; return ''; } return k; });
  src = src.replace(/°/g, () => { const k = take({kind: 'unit', text: '°'}); if (!k) { overflow = true; return ''; } return k; });
  if (overflow) return {ok: false, message: 'too many units or currency signs in one expression', source};
  const r = parseMath(src);
  if (!r.ok) return {ok: false, message: r.errors[0]?.message ?? 'cannot read this expression', source};
  // The core guarantees this shape (edu-core/math/ast.mjs); the raw type is deliberately loose, hence the single cast.
  return {ok: true, node: r.node as unknown as MathNode, source, slots};
}

/**
 * Two bracketed groups written equal ("M = ((1+4)/2, (2+6)/2) = (2.5, 4)") must agree element by element, exactly. Returns the first difference, or null when
 * nothing is provably wrong (a group with variables or a different shape of text is never judged).
 */
export function checkTupleEquality(source: string): string | null {
  const sides = source.split('=').map((x) => tupleElements(x));
  for (let k = 0; k + 1 < sides.length; k++) {
    const a = sides[k], b = sides[k + 1];
    if (!a || !b) continue;
    if (a.length !== b.length) return `the two sides have ${a.length} and ${b.length} values`;
    for (let i = 0; i < a.length; i++) {
      const x = evaluateExact(a[i]), y = evaluateExact(b[i]);
      if (x && y && x.toString() !== y.toString()) return `value ${i + 1} is ${x.toString()} on one side and ${y.toString()} on the other`;
    }
  }
  return null;
}

/** Exact value of an expression without variables, or null (variables, irrational, invalid, division by zero). */
export function evaluateExact(source: string): Rational | null {
  const p = parseExpression(source);
  if (!p.ok || Object.keys(p.slots).length) return null;
  const e = evaluate(p.node as unknown as RawMathNode);
  return e.ok ? e.value : null;
}

/** For geometry only (positions, sizes). Never used to decide equality. */
export function toNumber(r: Rational): number {
  const neg = r.num < 0n;
  const n = neg ? -r.num : r.num;
  const whole = n / r.den;
  const rem = n % r.den;
  const v = Number(whole) + Number(rem) / Number(r.den);
  return neg ? -v : v;
}

export const ratStr = (r: Rational): string => r.toString();

// ------------------------------------------------------------------------------------------------ integers

export function gcd(a: number, b: number): number { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
export function lcm(a: number, b: number): number { return a === 0 || b === 0 ? 0 : Math.abs(a / gcd(a, b) * b); }

// ------------------------------------------------------------------------------------------------ fractions

/** A fraction as written: numerator over denominator, NOT reduced. `d` > 0; the sign lives on `n`. */
export type Frac = {n: number; d: number};
/** An operand as the learner reads it: optional whole part, optional minus, numerator over denominator (improper allowed). */
export type Operand = {neg: boolean; whole: number; n: number; d: number};

export const isSafe = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= 1_000_000;
const rat = (f: Frac): Rational => Rational.of(f.n, f.d);
export const operandValue = (o: Operand): Rational => { const v = Rational.of(o.whole * o.d + o.n, o.d); return o.neg ? v.neg() : v; };
/** Improper numerator over the operand's own denominator, signed. */
export const operandImproper = (o: Operand): Frac => ({n: (o.neg ? -1 : 1) * (o.whole * o.d + o.n), d: o.d});

/** Text of a fraction the parser and the typesetter both understand: `3/4`, `-3/4`. */
export const fracText = (f: Frac): string => (f.d === 1 ? String(f.n) : `${f.n}/${f.d}`);
export function operandText(o: Operand): string {
  const body = o.whole !== 0 && o.n !== 0 ? `${o.whole} ${o.n}/${o.d}` : o.whole !== 0 && o.n === 0 ? String(o.whole) : o.d === 1 ? String(o.n) : `${o.n}/${o.d}`;
  return (o.neg ? '-' : '') + body;
}

/** Read an operand such as `3/4`, `-2 1/3`, `5`, `½`, `0.75` (exact) from text, keeping the written (unreduced) numerator and denominator. */
export function parseOperand(source: string): Operand | null {
  const p = parseExpression(source.trim());
  if (!p.ok || Object.keys(p.slots).length) return null;
  const take = (node: MathNode): Operand | null => {
    switch (node.type) {
      case 'num': return {neg: false, whole: 0, n: Number(node.value.num), d: Number(node.value.den)};
      case 'neg': { const o = take(node.arg); return o ? {...o, neg: !o.neg} : null; }
      case 'pos': return take(node.arg);
      case 'group': return take(node.arg);
      case 'mixed': return {neg: false, whole: Number(node.whole.num), n: Number(node.numer.num), d: Number(node.denom.num)};
      case 'div': {
        if (node.style !== 'slash') return null;
        const l = take(node.left), r = take(node.right);
        if (!l || !r || l.whole || r.whole || l.d !== 1 || r.d !== 1 || r.n === 0 || r.neg) return null;
        return {neg: l.neg, whole: 0, n: l.n, d: r.n};
      }
      default: return null;
    }
  };
  const o = take(p.node);
  if (!o || !isSafe(o.whole) || !isSafe(o.n) || !isSafe(o.d) || o.d <= 0) return null;
  return o;
}

export type FractionOpPlan = {
  op: '+' | '-';
  a: Operand;
  b: Operand;
  /** Operands as improper fractions over their own denominators (unreduced). */
  aImp: Frac;
  bImp: Frac;
  hasMixedInput: boolean;
  sameDenominator: boolean;
  lcd: number;
  ka: number;
  kb: number;
  aConv: Frac;
  bConv: Frac;
  /** Numerator of the combined fraction over `lcd` (signed). */
  combined: Frac;
  /** gcd of the combined fraction's numerator and denominator (1 = already in lowest terms). */
  simplifyBy: number;
  result: Frac;
  /** Whole-and-fraction form when |result| > 1 and not a whole number. */
  mixed: {neg: boolean; whole: number; n: number; d: number} | null;
  exact: Rational;
};

/** Exact plan for `a op b`. The numbers are integer arithmetic; `exact` comes from the core and is cross-checked (a mismatch throws: it would be a bug). */
export function planFractionOp(a: Operand, b: Operand, op: '+' | '-'): FractionOpPlan {
  const aImp = operandImproper(a), bImp = operandImproper(b);
  const sameDenominator = aImp.d === bImp.d;
  const lcd = lcm(aImp.d, bImp.d);
  const ka = lcd / aImp.d, kb = lcd / bImp.d;
  const aConv: Frac = {n: aImp.n * ka, d: lcd}, bConv: Frac = {n: bImp.n * kb, d: lcd};
  const cn = op === '+' ? aConv.n + bConv.n : aConv.n - bConv.n;
  const combined: Frac = {n: cn, d: lcd};
  const g = cn === 0 ? lcd : gcd(cn, lcd);
  const result: Frac = {n: cn / g, d: lcd / g};
  const exact = op === '+' ? operandValue(a).add(operandValue(b)) : operandValue(a).sub(operandValue(b));
  if (!exact.eq(rat(result))) throw new Error('fraction plan disagrees with the exact core');
  const abs = Math.abs(result.n);
  const mixed = result.d !== 1 && abs > result.d ? {neg: result.n < 0, whole: Math.floor(abs / result.d), n: abs % result.d, d: result.d} : null;
  return {op, a, b, aImp, bImp, hasMixedInput: a.whole !== 0 || b.whole !== 0, sameDenominator, lcd, ka, kb, aConv, bConv, combined, simplifyBy: g, result, mixed, exact};
}

/** Reduce a fraction exactly (denominator > 0). */
export function simplifyFrac(f: Frac): Frac { const g = f.n === 0 ? f.d : gcd(f.n, f.d); return {n: f.n / g, d: f.d / g}; }

// ------------------------------------------------------------------------------------------------ equations

/** `a x + b` with exact rational coefficients. */
export type Linear = {a: Rational; b: Rational};
const ZERO = Rational.of(0);

/** Reduce an expression to `a v + b`; null when it is not linear in `v` (products of variables, variable denominators, powers, other variables). */
export function linearForm(node: MathNode, v: string): Linear | null {
  switch (node.type) {
    case 'num': return {a: ZERO, b: node.value};
    case 'mixed': return {a: ZERO, b: Rational.of(node.whole.num, 1n).add(Rational.of(node.numer.num, node.denom.num))};
    case 'var': return node.name + (node.sub ? '_' + node.sub : '') === v ? {a: Rational.of(1), b: ZERO} : null;
    case 'group': case 'pos': return linearForm(node.arg, v);
    case 'neg': { const l = linearForm(node.arg, v); return l ? {a: l.a.neg(), b: l.b.neg()} : null; }
    case 'percent': { const l = linearForm(node.arg, v); const k = Rational.of(1, 100); return l ? {a: l.a.mul(k), b: l.b.mul(k)} : null; }
    case 'add': case 'sub': {
      const l = linearForm(node.left, v), r = linearForm(node.right, v);
      if (!l || !r) return null;
      return node.type === 'add' ? {a: l.a.add(r.a), b: l.b.add(r.b)} : {a: l.a.sub(r.a), b: l.b.sub(r.b)};
    }
    case 'mul': {
      const l = linearForm(node.left, v), r = linearForm(node.right, v);
      if (!l || !r) return null;
      if (l.a.isZero()) return {a: r.a.mul(l.b), b: r.b.mul(l.b)};
      if (r.a.isZero()) return {a: l.a.mul(r.b), b: l.b.mul(r.b)};
      return null;
    }
    case 'div': {
      const l = linearForm(node.left, v), r = linearForm(node.right, v);
      if (!l || !r || !r.a.isZero() || r.b.isZero()) return null;
      return {a: l.a.div(r.b), b: l.b.div(r.b)};
    }
    default: return null;
  }
}

export type StepVerdict = {index: number; source: string; status: VerifyStatus; reason: string};
/** Check that each equation in the chain has the same solutions as the one before it, exactly. `refuted` = provably wrong; `unknown` = not decided here. */
export function checkEquationChain(steps: string[], variable?: string): {status: VerifyStatus; steps: StepVerdict[]; firstRefuted: number | null} {
  const r = verifySteps(steps, {kind: 'equation', ...(variable ? {variable} : {})});
  return {status: r.status, steps: r.steps.map((s) => ({index: s.index, source: s.source, status: s.status, reason: s.reason})), firstRefuted: r.firstRefuted};
}

/** Exact solution of a single-variable equation, or null (not linear / no unique solution). */
export function solveLinearExact(equation: string, variable?: string): Rational | null {
  const p = parseExpression(equation);
  if (!p.ok) return null;
  const r = solveEquation(p.node as unknown as RawMathNode, variable);
  if (r.status !== 'ok' || r.kind !== 'unique' || r.degree > 1) return null;
  return r.roots[0] ?? null;
}

/** Do two equations have the same solutions? Delegated to the core. */
export function sameSolutions(before: string, after: string): VerifyStatus {
  const a = parseExpression(before), b = parseExpression(after);
  if (!a.ok || !b.ok) return 'unknown';
  return equationStep(a.node as unknown as RawMathNode, b.node as unknown as RawMathNode).status;
}

/**
 * Exact check of a numeric claim such as `3/4 + 2/3 = 17/12`: `refuted` only when provably false. Claims with variables, currency or units are `unknown`
 * here (they are equations to solve, not statements to confirm).
 */
export function checkClaim(source: string): {status: VerifyStatus; reason: string} {
  const p = parseExpression(source);
  if (!p.ok) return {status: 'unknown', reason: p.message};
  if (Object.keys(p.slots).length) return {status: 'unknown', reason: 'contains units or currency'};
  const r = verifyClaim(p.node as unknown as RawMathNode, {variablesAre: 'equation'});
  return {status: r.status, reason: r.reason};
}
