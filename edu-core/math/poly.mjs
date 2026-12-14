// @ts-check
// Multivariate polynomials with exact Rational coefficients (canonical form for expression equality).

import { Rational, ZERO, ONE } from './rational.mjs';
import { varKey } from './ast.mjs';
import { powRational } from './eval.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */

const MAX_TERMS = 3000;
const MAX_POW = 128;

/** @param {Array<[string, number]>} m */
function monoKey(m) {
  return m.map(([v, e]) => (e === 1 ? v : `${v}^${e}`)).join('*');
}

/**
 * @param {Array<[string, number]>} a @param {Array<[string, number]>} b
 * @returns {Array<[string, number]>}
 */
function monoMul(a, b) {
  /** @type {Map<string, number>} */
  const m = new Map();
  for (const [v, e] of a) m.set(v, (m.get(v) ?? 0) + e);
  for (const [v, e] of b) m.set(v, (m.get(v) ?? 0) + e);
  return [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
}

export class PolyTooLarge extends Error {}

export class Poly {
  /** @param {Map<string, {c: Rational, m: Array<[string, number]>}>} terms */
  constructor(terms = new Map()) {
    this.terms = terms;
  }

  static zero() { return new Poly(); }
  /** @param {Rational} r */
  static constant(r) {
    const p = new Poly();
    if (!r.isZero()) p.terms.set('', { c: r, m: [] });
    return p;
  }
  /** @param {string} name */
  static variable(name) {
    const p = new Poly();
    p.terms.set(monoKey([[name, 1]]), { c: ONE, m: [[name, 1]] });
    return p;
  }

  isZero() { return this.terms.size === 0; }
  isConstant() { return this.terms.size === 0 || (this.terms.size === 1 && this.terms.has('')); }
  /** @returns {Rational | null} */
  constantValue() {
    if (this.terms.size === 0) return ZERO;
    if (this.terms.size === 1 && this.terms.has('')) return /** @type {{c: Rational}} */ (this.terms.get('')).c;
    return null;
  }

  /** @returns {string[]} sorted variables that occur */
  vars() {
    /** @type {Set<string>} */
    const s = new Set();
    for (const t of this.terms.values()) for (const [v] of t.m) s.add(v);
    return [...s].sort();
  }

  totalDegree() {
    let d = 0;
    for (const t of this.terms.values()) {
      let k = 0;
      for (const [, e] of t.m) k += e;
      if (k > d) d = k;
    }
    return d;
  }

  /** @param {string} v */
  degreeIn(v) {
    let d = 0;
    for (const t of this.terms.values()) for (const [x, e] of t.m) if (x === v && e > d) d = e;
    return d;
  }

  /** @param {Poly} o */
  add(o) {
    const r = new Poly(new Map(this.terms));
    for (const [k, t] of o.terms) {
      const cur = r.terms.get(k);
      if (!cur) r.terms.set(k, t);
      else {
        const c = cur.c.add(t.c);
        if (c.isZero()) r.terms.delete(k);
        else r.terms.set(k, { c, m: cur.m });
      }
    }
    if (r.terms.size > MAX_TERMS) throw new PolyTooLarge();
    return r;
  }

  neg() {
    const r = new Poly();
    for (const [k, t] of this.terms) r.terms.set(k, { c: t.c.neg(), m: t.m });
    return r;
  }

  /** @param {Poly} o */
  sub(o) { return this.add(o.neg()); }

  /** @param {Rational} k */
  scale(k) {
    if (k.isZero()) return Poly.zero();
    const r = new Poly();
    for (const [key, t] of this.terms) r.terms.set(key, { c: t.c.mul(k), m: t.m });
    return r;
  }

  /** @param {Poly} o */
  mul(o) {
    if (this.terms.size * o.terms.size > MAX_TERMS * 20) throw new PolyTooLarge();
    /** @type {Map<string, {c: Rational, m: Array<[string, number]>}>} */
    const acc = new Map();
    for (const a of this.terms.values()) {
      for (const b of o.terms.values()) {
        const m = monoMul(a.m, b.m);
        const key = monoKey(m);
        const c = a.c.mul(b.c);
        const cur = acc.get(key);
        if (!cur) acc.set(key, { c, m });
        else {
          const s = cur.c.add(c);
          if (s.isZero()) acc.delete(key);
          else acc.set(key, { c: s, m });
        }
      }
      if (acc.size > MAX_TERMS) throw new PolyTooLarge();
    }
    return new Poly(acc);
  }

  /** @param {number} n integer >= 0 */
  pow(n) {
    if (n > MAX_POW) throw new PolyTooLarge();
    let result = Poly.constant(ONE);
    let base = /** @type {Poly} */ (this);
    let e = n;
    while (e > 0) {
      if (e & 1) result = result.mul(base);
      e >>= 1;
      if (e > 0) base = base.mul(base);
    }
    return result;
  }

  /** @param {Poly} o */
  equals(o) {
    if (this.terms.size !== o.terms.size) return false;
    for (const [k, t] of this.terms) {
      const u = o.terms.get(k);
      if (!u || !u.c.eq(t.c)) return false;
    }
    return true;
  }

  /**
   * If `o` = c * this for a nonzero rational c, return c; else null. Both must be nonzero.
   * @param {Poly} o @returns {Rational | null}
   */
  ratioTo(o) {
    if (this.isZero() || o.isZero() || this.terms.size !== o.terms.size) return null;
    /** @type {Rational | null} */
    let c = null;
    for (const [k, t] of this.terms) {
      const u = o.terms.get(k);
      if (!u) return null;
      const q = u.c.div(t.c);
      if (c === null) c = q;
      else if (!c.eq(q)) return null;
    }
    return c;
  }

  /**
   * Coefficients [c0, c1, ...] if the polynomial involves only variable `v` (constants allowed).
   * @param {string} v @returns {Rational[] | null}
   */
  univariate(v) {
    const deg = this.degreeIn(v);
    /** @type {Rational[]} */
    const out = Array.from({ length: deg + 1 }, () => ZERO);
    for (const t of this.terms.values()) {
      if (t.m.length === 0) out[0] = out[0].add(t.c);
      else if (t.m.length === 1 && t.m[0][0] === v) out[t.m[0][1]] = out[t.m[0][1]].add(t.c);
      else return null;
    }
    return out;
  }

  toString() {
    if (this.isZero()) return '0';
    const keys = [...this.terms.keys()].sort((a, b) => {
      const da = /** @type {{m: Array<[string, number]>}} */ (this.terms.get(a)).m.reduce((s, [, e]) => s + e, 0);
      const db = /** @type {{m: Array<[string, number]>}} */ (this.terms.get(b)).m.reduce((s, [, e]) => s + e, 0);
      return db - da || (a < b ? -1 : a > b ? 1 : 0);
    });
    return keys.map((k) => {
      const t = /** @type {{c: Rational, m: Array<[string, number]>}} */ (this.terms.get(k));
      return k === '' ? t.c.toString() : `${t.c.eq(ONE) ? '' : t.c.eq(ONE.neg()) ? '-' : `${t.c.toString()}*`}${k}`;
    }).join(' + ').replace(/\+ -/g, '- ');
  }
}

/**
 * @typedef {{ok: true, poly: Poly} | {ok: false, code: 'not_polynomial'|'irrational'|'div_zero'|'domain'|'too_large'|'relation', reason: string}} PolyResult
 */

class PolyFail extends Error {
  /** @param {string} code @param {string} reason */
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

/** @param {MathNode} node @returns {Poly} */
function toPoly(node) {
  switch (node.type) {
    case 'num': return Poly.constant(node.value);
    case 'mixed':
      if (node.denom.isZero()) throw new PolyFail('div_zero', 'Division by zero.');
      return Poly.constant(node.whole.add(node.numer.div(node.denom)));
    case 'var': return Poly.variable(varKey(node));
    // pi is treated as an indeterminate: sound because pi is transcendental (distinct polynomials differ numerically).
    case 'const': return Poly.variable('π');
    case 'neg': return toPoly(node.arg).neg();
    case 'pos': case 'group': return toPoly(node.arg);
    case 'add': return toPoly(node.left).add(toPoly(node.right));
    case 'sub': return toPoly(node.left).sub(toPoly(node.right));
    case 'mul': return toPoly(node.left).mul(toPoly(node.right));
    case 'percent': return toPoly(node.arg).scale(Rational.of(1, 100));
    case 'div': {
      const a = toPoly(node.left);
      const b = toPoly(node.right);
      const k = b.constantValue();
      if (k === null) throw new PolyFail('not_polynomial', 'Division by an expression with variables.');
      if (k.isZero()) throw new PolyFail('div_zero', 'Division by zero.');
      return a.scale(k.reciprocal());
    }
    case 'pow': {
      const base = toPoly(node.left);
      const exp = toPoly(node.right).constantValue();
      if (exp === null) throw new PolyFail('not_polynomial', 'The exponent contains a variable.');
      const bc = base.constantValue();
      if (bc !== null) {
        try {
          return Poly.constant(powRational(bc, exp));
        } catch (e) {
          const code = /** @type {{code?: string}} */ (e).code;
          throw new PolyFail(code === 'div_zero' || code === 'domain' || code === 'irrational' || code === 'too_large' ? code : 'domain', /** @type {Error} */ (e).message);
        }
      }
      if (!exp.isInteger()) throw new PolyFail('not_polynomial', 'A fractional power of an expression with variables.');
      if (exp.sign() < 0) throw new PolyFail('not_polynomial', 'A negative power of an expression with variables.');
      if (exp.num > BigInt(MAX_POW)) throw new PolyFail('too_large', 'The power is too large.');
      return base.pow(Number(exp.num));
    }
    case 'sqrt': {
      const a = toPoly(node.arg).constantValue();
      if (a === null) throw new PolyFail('not_polynomial', 'A square root of an expression with variables.');
      if (a.sign() < 0) throw new PolyFail('domain', 'The square root of a negative number is not a real number.');
      const r = a.root(2);
      if (r === null) throw new PolyFail('irrational', 'The square root is not a rational number.');
      return Poly.constant(r);
    }
    case 'abs': {
      const a = toPoly(node.arg).constantValue();
      if (a === null) throw new PolyFail('not_polynomial', 'An absolute value of an expression with variables.');
      return Poly.constant(a.abs());
    }
    default: throw new PolyFail('relation', 'Not an expression.');
  }
}

/**
 * Canonical polynomial for an expression node, or a reason it is not one.
 * @param {MathNode} node @returns {PolyResult}
 */
export function polyFromNode(node) {
  try {
    return { ok: true, poly: toPoly(node) };
  } catch (e) {
    if (e instanceof PolyFail) return { ok: false, code: /** @type {any} */ (e.code), reason: e.message };
    if (e instanceof PolyTooLarge) return { ok: false, code: 'too_large', reason: 'The expression is too large to expand.' };
    if (e instanceof RangeError) return { ok: false, code: 'too_large', reason: 'The numbers are too large.' };
    return { ok: false, code: 'not_polynomial', reason: 'The expression could not be expanded.' };
  }
}
