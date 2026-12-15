// @ts-check
// Exact evaluator. No floating point. Failure codes: div_zero, unbound_variable, irrational, domain, too_large, relation.

import { Rational, ZERO, ONE, bitLength, exactIntRoot } from './rational.mjs';
import { varKey } from './ast.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */
/** @typedef {{ok: true, value: Rational} | {ok: false, code: string, message: string, variable?: string, pos?: number}} EvalResult */

const MAX_RESULT_BITS = 200000;

class EvalFail extends Error {
  /** @param {string} code @param {string} message @param {Record<string, unknown>} [extra] */
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

/** @param {Rational} r */
function guardSize(r) {
  if (bitLength(r.num) + bitLength(r.den) > MAX_RESULT_BITS) throw new EvalFail('too_large', 'The number is too large to compute exactly.');
  return r;
}

/**
 * Rational ^ Rational. Integer exponents are exact; a fractional exponent is exact only when the root is rational.
 * @param {Rational} base @param {Rational} exp
 */
export function powRational(base, exp) {
  if (exp.isInteger()) {
    if (base.isZero()) {
      if (exp.isZero()) throw new EvalFail('domain', '0 to the power 0 is not defined.');
      if (exp.sign() < 0) throw new EvalFail('div_zero', 'Cannot raise 0 to a negative power.');
      return ZERO;
    }
    if (exp.isZero()) return ONE;
    const e = exp.num;
    const absE = e < 0n ? -e : e;
    const bits = BigInt(Math.max(bitLength(base.num), bitLength(base.den), 1));
    if (absE > 100000n || bits * absE > BigInt(MAX_RESULT_BITS)) throw new EvalFail('too_large', 'The power is too large to compute exactly.');
    return guardSize(base.pow(e));
  }
  // p/q with q > 1: root then integer power
  const q = exp.den;
  if (q > 64n) throw new EvalFail('irrational', 'This root is not computed exactly.');
  if (base.sign() < 0 && q % 2n === 0n) throw new EvalFail('domain', 'An even root of a negative number is not a real number.');
  if (base.isZero()) {
    if (exp.sign() < 0) throw new EvalFail('div_zero', 'Cannot raise 0 to a negative power.');
    return ZERO;
  }
  const root = base.root(Number(q));
  if (root === null) throw new EvalFail('irrational', 'The result is not a rational number.');
  return powRational(root, Rational.of(exp.num));
}

/**
 * @param {MathNode} node
 * @param {Record<string, Rational>} env
 * @returns {Rational}
 */
function ev(node, env) {
  switch (node.type) {
    case 'num': return node.value;
    case 'var': {
      const k = varKey(node);
      const v = env[k];
      if (v === undefined) throw new EvalFail('unbound_variable', `The variable ${k} has no value.`, { variable: k });
      return v;
    }
    case 'const': throw new EvalFail('irrational', 'π is not a rational number; it cannot be computed exactly.');
    case 'neg': return ev(node.arg, env).neg();
    case 'pos': case 'group': return ev(node.arg, env);
    case 'add': return guardSize(ev(node.left, env).add(ev(node.right, env)));
    case 'sub': return guardSize(ev(node.left, env).sub(ev(node.right, env)));
    case 'mul': return guardSize(ev(node.left, env).mul(ev(node.right, env)));
    case 'div': {
      const a = ev(node.left, env);
      const b = ev(node.right, env);
      if (b.isZero()) throw new EvalFail('div_zero', 'Division by zero.');
      return guardSize(a.div(b));
    }
    case 'pow': return powRational(ev(node.left, env), ev(node.right, env));
    case 'sqrt': {
      const a = ev(node.arg, env);
      if (a.sign() < 0) throw new EvalFail('domain', 'The square root of a negative number is not a real number.');
      const r = a.root(2);
      if (r === null) throw new EvalFail('irrational', 'The square root is not a rational number.');
      return r;
    }
    case 'abs': return ev(node.arg, env).abs();
    case 'percent': return ev(node.arg, env).div(Rational.of(100));
    case 'mixed': {
      if (node.denom.isZero()) throw new EvalFail('div_zero', 'Division by zero.');
      return node.whole.add(node.numer.div(node.denom));
    }
    case 'rel': case 'chain': throw new EvalFail('relation', 'A relation has no numeric value; use evaluateRelation.');
    default: throw new EvalFail('domain', `Unsupported node ${node.type}.`);
  }
}

/**
 * @param {unknown} env
 * @returns {Record<string, Rational>}
 */
function normaliseEnv(env) {
  /** @type {Record<string, Rational>} */
  const out = Object.create(null);
  if (!env || typeof env !== 'object') return out;
  for (const [k, v] of Object.entries(env)) {
    try { out[k] = Rational.from(v); } catch { /* ignore invalid binding */ }
  }
  return out;
}

/** @param {unknown} e @returns {EvalResult} */
function failure(e) {
  if (e instanceof EvalFail) return { ok: false, code: e.code, message: e.message, ...(e.extra) };
  if (e instanceof RangeError) return { ok: false, code: 'too_large', message: 'The number is too large to compute exactly.' };
  return { ok: false, code: 'domain', message: 'The expression could not be evaluated.' };
}

/**
 * Exact value of an expression node.
 * @param {MathNode} node
 * @param {Record<string, Rational | bigint | number | string>} [env]
 * @returns {EvalResult}
 */
export function evaluate(node, env = {}) {
  try {
    return { ok: true, value: ev(node, normaliseEnv(env)) };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Check a relation (or chain) node exactly.
 * @param {MathNode} node
 * @param {Record<string, Rational | bigint | number | string>} [env]
 * @returns {{ok: true, holds: boolean, values: Rational[]} | {ok: false, code: string, message: string, variable?: string}}
 */
export function evaluateRelation(node, env = {}) {
  /** @type {MathNode[]} */
  const operands = node.type === 'rel' ? [node.left, node.right] : node.type === 'chain' ? node.operands : [];
  /** @type {string[]} */
  const ops = node.type === 'rel' ? [node.op] : node.type === 'chain' ? node.ops : [];
  if (!operands.length) return { ok: false, code: 'domain', message: 'Not a relation.' };
  const e = normaliseEnv(env);
  /** @type {Rational[]} */
  const values = [];
  try {
    for (const o of operands) values.push(ev(o, e));
  } catch (err) {
    const f = failure(err);
    return f.ok ? { ok: false, code: 'domain', message: 'Could not evaluate.' } : f;
  }
  let holds = true;
  ops.forEach((op, i) => {
    const c = values[i].cmp(values[i + 1]);
    const r = op === '=' ? c === 0 : op === '≠' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0
      : op === '≤' ? c <= 0 : op === '≥' ? c >= 0 : false;
    if (!r) holds = false;
  });
  return { ok: true, holds, values };
}

export { exactIntRoot };
