// @ts-check
// Deterministic verification. Tri-state results: 'verified' | 'refuted' | 'unknown'.
// 'refuted' only with exact proof; 'verified' only with exact proof; everything else is 'unknown'.

import { Rational, ZERO, ONE } from './rational.mjs';
import { parseMath } from './parse.mjs';
import { evaluate } from './eval.mjs';
import { polyFromNode } from './poly.mjs';
import { collectVariables, printMath, hasVariables, unwrap } from './ast.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */
/** @typedef {{status: 'verified'|'refuted'|'unknown', reason: string, detail?: Record<string, unknown>}} VerifyResult */

/** @param {string} reason @param {Record<string, unknown>} [detail] @returns {VerifyResult} */
const unknown = (reason, detail) => (detail ? { status: 'unknown', reason, detail } : { status: 'unknown', reason });
/** @param {string} reason @param {Record<string, unknown>} [detail] @returns {VerifyResult} */
const verified = (reason, detail) => (detail ? { status: 'verified', reason, detail } : { status: 'verified', reason });
/** @param {string} reason @param {Record<string, unknown>} [detail] @returns {VerifyResult} */
const refuted = (reason, detail) => (detail ? { status: 'refuted', reason, detail } : { status: 'refuted', reason });

/**
 * @typedef {{ok: true, node: MathNode, warnings: import('./ast.mjs').MathError[]} | {ok: false, result: VerifyResult}} Coerced
 */

/**
 * Accept a string, a MathNode, a Rational, an integer number/bigint, or {num, den}.
 * @param {unknown} input @returns {Coerced}
 */
export function coerce(input) {
  if (typeof input === 'string') {
    const p = parseMath(input);
    if (!p.ok) return { ok: false, result: unknown('The text could not be read as maths.', { errors: p.errors }) };
    return { ok: true, node: p.node, warnings: p.warnings };
  }
  if (input instanceof Rational) return { ok: true, node: numNode(input), warnings: [] };
  if (typeof input === 'bigint' || (typeof input === 'number' && Number.isInteger(input))) {
    return { ok: true, node: numNode(Rational.of(input)), warnings: [] };
  }
  if (input && typeof input === 'object') {
    const o = /** @type {Record<string, unknown>} */ (input);
    if (typeof o.type === 'string') return { ok: true, node: /** @type {MathNode} */ (input), warnings: [] };
    if ('num' in o && 'den' in o) {
      try { return { ok: true, node: numNode(Rational.from(o)), warnings: [] }; } catch { /* fall through */ }
    }
  }
  return { ok: false, result: unknown('This value cannot be used as maths.') };
}

/** @param {Rational} r @returns {MathNode} */
function numNode(r) {
  return { type: 'num', value: r, raw: r.toString(), form: 'int', start: 0, end: 0 };
}

// ---------------------------------------------------------------- sampling (rational functions)

const SAMPLE_VALUES = ['2', '3', '-5', '7', '1/2', '-3/2', '11', '13/3', '-7', '17', '4/5', '19', '-2/3', '23', '5/7', '-11', '29', '3/4', '-13', '31', '6/5', '-17/2', '37', '9/4'].map((s) => Rational.parse(s));
const SAMPLE_POINTS = 16;

/**
 * Compare two nodes at a fixed deterministic set of rational points.
 * @param {MathNode} a @param {MathNode} b @param {string[]} vars
 * @returns {{kind: 'mismatch', at: Record<string, string>, left: string, right: string} | {kind: 'agree', points: number} | {kind: 'undecided', reason: string}}
 */
function sampleCompare(a, b, vars) {
  let valid = 0;
  for (let k = 0; k < SAMPLE_POINTS; k += 1) {
    /** @type {Record<string, Rational>} */
    const env = {};
    vars.forEach((v, i) => { env[v] = SAMPLE_VALUES[(k * 5 + i * 11 + k * i) % SAMPLE_VALUES.length]; });
    const ra = evaluate(a, env);
    const rb = evaluate(b, env);
    if (!ra.ok || !rb.ok) {
      const fail = !ra.ok ? ra : /** @type {{code: string}} */ (rb);
      if (fail.code === 'div_zero') continue;
      return { kind: 'undecided', reason: `Cannot evaluate at a sample point (${fail.code}).` };
    }
    if (!ra.value.eq(rb.value)) {
      /** @type {Record<string, string>} */
      const at = {};
      for (const v of vars) at[v] = env[v].toString();
      return { kind: 'mismatch', at, left: ra.value.toString(), right: rb.value.toString() };
    }
    valid += 1;
  }
  if (valid < 12) return { kind: 'undecided', reason: 'Too few sample points were defined.' };
  return { kind: 'agree', points: valid };
}

// ---------------------------------------------------------------- expression equality

/** @param {Poly} p */
const polyText = (p) => p.toString();

/**
 * Are two expression nodes equal as expressions?
 * @param {MathNode} a @param {MathNode} b
 * @returns {VerifyResult}
 */
export function equalNodes(a, b) {
  const pa = polyFromNode(a);
  const pb = polyFromNode(b);
  for (const p of [pa, pb]) {
    if (!p.ok && p.code === 'div_zero') {
      return refuted('Division by zero is not defined.', { code: 'div_zero' });
    }
  }
  if (pa.ok && pb.ok) {
    const vars = [...new Set([...pa.poly.vars(), ...pb.poly.vars()])];
    if (pa.poly.equals(pb.poly)) {
      if (vars.length === 0) {
        const v = pa.poly.constantValue() ?? ZERO;
        return verified(`Both sides equal ${v.toString()}.`, { value: v.toString(), method: 'exact' });
      }
      return verified('The two expressions are identical after expanding.', { method: 'polynomial', canonical: polyText(pa.poly) });
    }
    if (vars.length === 0) {
      const l = pa.poly.constantValue() ?? ZERO;
      const r = pb.poly.constantValue() ?? ZERO;
      return refuted(`The two sides are different numbers: ${l.toString()} and ${r.toString()}.`, { left: l.toString(), right: r.toString(), method: 'exact' });
    }
    const names = collectVariables(a).concat(collectVariables(b));
    const evalVars = [...new Set(names)].sort();
    /** @type {Record<string, unknown>} */
    const detail = { method: 'polynomial', left: polyText(pa.poly), right: polyText(pb.poly) };
    if (evalVars.length === vars.length || vars.every((v) => v === 'π')) {
      const s = sampleCompare(a, b, evalVars);
      if (s.kind === 'mismatch') detail.counterexample = { at: s.at, left: s.left, right: s.right };
    }
    return refuted('The two expressions are not equal as expressions.', detail);
  }
  // At least one side is not a polynomial.
  for (const p of [pa, pb]) {
    if (!p.ok && (p.code === 'irrational' || p.code === 'domain' || p.code === 'too_large' || p.code === 'relation')) {
      return unknown(p.reason, { code: p.code });
    }
  }
  const vars = [...new Set([...collectVariables(a), ...collectVariables(b)])].sort();
  if (vars.length === 0) return unknown('The expressions cannot be compared exactly.');
  const s = sampleCompare(a, b, vars);
  if (s.kind === 'mismatch') {
    return refuted('The two expressions give different values.', { method: 'sampling', counterexample: { at: s.at, left: s.left, right: s.right } });
  }
  if (s.kind === 'agree') {
    return unknown(`The expressions agree at ${s.points} sample points but equality of rational expressions is not proved.`, { method: 'sampling', points: s.points });
  }
  return unknown(s.reason, { method: 'sampling' });
}

/**
 * @param {unknown} a @param {unknown} b
 * @returns {VerifyResult}
 */
export function verifyEquals(a, b) {
  const ca = coerce(a);
  if (!ca.ok) return ca.result;
  const cb = coerce(b);
  if (!cb.ok) return cb.result;
  if (isRelationNode(ca.node) || isRelationNode(cb.node)) return unknown('A relation is not an expression; use verifyClaim.');
  if (ca.warnings.length || cb.warnings.length) {
    return unknown('The notation is ambiguous (a division followed by a juxtaposed factor); add brackets.', { code: 'ambiguous', warnings: [...ca.warnings, ...cb.warnings] });
  }
  return equalNodes(ca.node, cb.node);
}

/** @param {MathNode} n */
function isRelationNode(n) { return n.type === 'rel' || n.type === 'chain'; }

// ---------------------------------------------------------------- claims

/**
 * Check one pair `a op b`.
 * @param {string} op @param {MathNode} a @param {MathNode} b @param {boolean} variablesAreIdentities
 * @returns {VerifyResult}
 */
function checkPair(op, a, b, variablesAreIdentities) {
  const numeric = !hasVariables(a) && !hasVariables(b);
  if (op === '=') {
    const r = equalNodes(a, b);
    if (!numeric && r.status === 'refuted' && !variablesAreIdentities) {
      return unknown('This is an equation in variables, not an identity; it is not an exact numeric claim.', { code: 'equation_not_identity' });
    }
    return r;
  }
  if (!numeric) {
    if (op === '≠') {
      const r = equalNodes(a, b);
      if (r.status === 'verified') return refuted('The two sides are identical, so they cannot be unequal.');
    }
    return unknown('An inequality or relation in variables is not an exact numeric claim.');
  }
  const ea = evaluate(a);
  const eb = evaluate(b);
  if (!ea.ok || !eb.ok) {
    const f = !ea.ok ? ea : /** @type {{code: string, message: string}} */ (eb);
    if (f.code === 'div_zero') return refuted('Division by zero is not defined.', { code: 'div_zero' });
    return unknown(f.message, { code: f.code });
  }
  const c = ea.value.cmp(eb.value);
  const detail = { left: ea.value.toString(), right: eb.value.toString() };
  if (op === '≈') {
    return c === 0 ? verified('The two sides are exactly equal.', detail) : unknown('An approximation is not checked exactly.', detail);
  }
  const holds = op === '≠' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '≤' ? c <= 0 : c >= 0;
  return holds ? verified(`${detail.left} ${op} ${detail.right} is true.`, detail) : refuted(`${detail.left} ${op} ${detail.right} is false.`, detail);
}

/**
 * Verify a statement with relations: `3 + 4 = 7`, `2 < 5 < 9`, `a(b + c) = ab + ac`.
 * @param {unknown} input
 * @param {{variablesAre?: 'identity'|'equation'}} [opts] how to treat `=` between expressions with variables
 * @returns {VerifyResult}
 */
export function verifyClaim(input, opts = {}) {
  const c = coerce(input);
  if (!c.ok) return c.result;
  if (!isRelationNode(c.node)) return unknown('There is no relation to check.');
  if (c.warnings.length) return unknown('The notation is ambiguous; add brackets.', { code: 'ambiguous', warnings: c.warnings });
  const identity = (opts.variablesAre ?? 'identity') === 'identity';
  const node = c.node;
  const operands = node.type === 'rel' ? [node.left, node.right] : node.operands;
  const ops = node.type === 'rel' ? [node.op] : node.ops;
  const parts = ops.map((op, i) => ({ op, ...checkPair(op, operands[i], operands[i + 1], identity) }));
  const bad = parts.find((p) => p.status === 'refuted');
  if (bad) return refuted(bad.reason, { parts: parts.map(strip) });
  const unk = parts.find((p) => p.status === 'unknown');
  if (unk) return unknown(unk.reason, { parts: parts.map(strip), ...(unk.detail?.code ? { code: unk.detail.code } : {}) });
  return verified(parts.length === 1 ? parts[0].reason : 'Every comparison in the chain is true.', { parts: parts.map(strip) });
}

/** @param {{op: string, status: string, reason: string}} p */
function strip(p) { return { op: p.op, status: p.status, reason: p.reason }; }

// ---------------------------------------------------------------- solving

/**
 * @typedef {{kind: 'all'} | {kind: 'none'} | {kind: 'set', roots: Rational[]} | {kind: 'unknown', reason: string}} SolSet
 */

/** Real solution set of `coeffs[0] + coeffs[1] v + coeffs[2] v^2 = 0` when decidable here. @param {Rational[]} c @returns {SolSet} */
function solveCoeffs(c) {
  let deg = c.length - 1;
  while (deg > 0 && c[deg].isZero()) deg -= 1;
  if (deg === 0) return c[0].isZero() ? { kind: 'all' } : { kind: 'none' };
  if (deg === 1) return { kind: 'set', roots: [c[0].neg().div(c[1])] };
  if (deg === 2) {
    const disc = c[1].mul(c[1]).sub(Rational.of(4).mul(c[2]).mul(c[0]));
    if (disc.sign() < 0) return { kind: 'none' };
    if (disc.isZero()) return { kind: 'set', roots: [c[1].neg().div(Rational.of(2).mul(c[2]))] };
    const sq = disc.root(2);
    if (sq === null) return { kind: 'unknown', reason: 'The roots are not rational.' };
    const two = Rational.of(2).mul(c[2]);
    const r1 = c[1].neg().sub(sq).div(two);
    const r2 = c[1].neg().add(sq).div(two);
    return { kind: 'set', roots: r1.lt(r2) ? [r1, r2] : [r2, r1] };
  }
  return { kind: 'unknown', reason: 'Equations above degree 2 are not solved.' };
}

/** @param {SolSet} s */
function describeSet(s) {
  if (s.kind === 'set') return s.roots.map((r) => r.toString());
  return s.kind;
}

/** @param {SolSet} a @param {SolSet} b */
function sameSet(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'set' && b.kind === 'set') return a.roots.length === b.roots.length && a.roots.every((r, i) => r.eq(b.roots[i]));
  return true;
}

/**
 * Solve a single-variable polynomial equation of degree <= 2 with rational roots.
 * @param {unknown} equation  string like "2x + 3 = 11" or a rel node
 * @param {string} [variable]
 * @returns {{status: 'ok', kind: 'unique'|'multiple'|'none'|'all', roots: Rational[], degree: number, variable: string|null} | {status: 'unknown', reason: string}}
 */
export function solveEquation(equation, variable) {
  const c = coerce(equation);
  if (!c.ok) return { status: 'unknown', reason: c.result.reason };
  const node = c.node;
  if (node.type !== 'rel' || node.op !== '=') return { status: 'unknown', reason: 'An equation with "=" is needed.' };
  const pl = polyFromNode(node.left);
  const pr = polyFromNode(node.right);
  if (!pl.ok) return { status: 'unknown', reason: pl.reason };
  if (!pr.ok) return { status: 'unknown', reason: pr.reason };
  const P = pl.poly.sub(pr.poly);
  const vars = P.vars();
  let v = variable ?? null;
  if (v === null) {
    if (vars.length > 1) return { status: 'unknown', reason: 'Several variables; say which one to solve for.' };
    v = vars[0] ?? null;
  } else if (vars.some((x) => x !== v)) {
    return { status: 'unknown', reason: 'The equation has other variables, so the answer is not a single number.' };
  }
  const coeffs = v === null ? [P.constantValue() ?? ZERO] : P.univariate(v);
  if (!coeffs) return { status: 'unknown', reason: 'The equation could not be reduced to one variable.' };
  const s = solveCoeffs(coeffs);
  if (s.kind === 'unknown') return { status: 'unknown', reason: s.reason };
  let degree = coeffs.length - 1;
  while (degree > 0 && coeffs[degree].isZero()) degree -= 1;
  if (s.kind === 'set') return { status: 'ok', kind: s.roots.length === 1 ? 'unique' : 'multiple', roots: s.roots, degree, variable: v };
  return { status: 'ok', kind: s.kind, roots: [], degree, variable: v };
}

/**
 * Exact solution of a linear equation: a Rational, or {status:'unknown', reason, detail?}.
 * @param {unknown} equation @param {string} [variable]
 * @returns {Rational | {status: 'unknown', reason: string, detail?: Record<string, unknown>}}
 */
export function solveLinear(equation, variable) {
  const r = solveEquation(equation, variable);
  if (r.status !== 'ok') return { status: 'unknown', reason: r.reason };
  if (r.degree > 1) return { status: 'unknown', reason: 'The equation is not linear.', detail: { degree: r.degree } };
  if (r.kind === 'unique') return r.roots[0];
  return {
    status: 'unknown',
    reason: r.kind === 'none' ? 'The equation has no solution.' : 'Every value of the variable is a solution.',
    detail: { kind: r.kind },
  };
}

/**
 * Exact rational roots of a quadratic (or linear) equation.
 * @param {unknown} equation @param {string} [variable]
 * @returns {{status: 'ok', roots: Rational[], degree: number} | {status: 'unknown', reason: string}}
 */
export function solveQuadratic(equation, variable) {
  const r = solveEquation(equation, variable);
  if (r.status !== 'ok') return r;
  if (r.kind === 'none' || r.kind === 'all') return { status: 'unknown', reason: r.kind === 'none' ? 'No real solution.' : 'Every value is a solution.' };
  return { status: 'ok', roots: r.roots, degree: r.degree };
}

// ---------------------------------------------------------------- equation and inequality steps

/** @param {MathNode} n @returns {{ok: true, poly: Poly} | {ok: false, reason: string, code: string}} */
function relationPoly(n) {
  if (n.type !== 'rel') return { ok: false, reason: 'Not a single relation.', code: 'kind' };
  const l = polyFromNode(n.left);
  const r = polyFromNode(n.right);
  if (!l.ok) return { ok: false, reason: l.reason, code: l.code };
  if (!r.ok) return { ok: false, reason: r.reason, code: r.code };
  return { ok: true, poly: l.poly.sub(r.poly) };
}

/**
 * Is `after` an equivalent equation to `before`?
 * @param {MathNode} before @param {MathNode} after
 * @returns {VerifyResult}
 */
export function equationStep(before, after) {
  const p1 = relationPoly(before);
  const p2 = relationPoly(after);
  if (!p1.ok) return unknown(p1.reason, { code: p1.code });
  if (!p2.ok) return unknown(p2.reason, { code: p2.code });
  const A = p1.poly;
  const B = p2.poly;
  if (A.isZero() && B.isZero()) return verified('Both equations are always true.');
  const k = A.ratioTo(B);
  if (k !== null) return verified('The new equation is a nonzero multiple of the old one, so it has the same solutions.', { factor: k.toString() });
  const vars = [...new Set([...A.vars(), ...B.vars()])].sort();
  if (vars.length <= 1) {
    const v = vars[0] ?? null;
    const ca = v === null ? [A.constantValue() ?? ZERO] : A.univariate(v);
    const cb = v === null ? [B.constantValue() ?? ZERO] : B.univariate(v);
    if (ca && cb) {
      const sa = solveCoeffs(ca);
      const sb = solveCoeffs(cb);
      if (sa.kind !== 'unknown' && sb.kind !== 'unknown') {
        if (sameSet(sa, sb)) return verified('Both equations have exactly the same solutions.', { solutions: describeSet(sa) });
        return refuted('The new equation does not have the same solutions as the old one.', {
          code: 'solutions_differ', before: describeSet(sa), after: describeSet(sb), variable: v,
        });
      }
    }
    return unknown('The solutions of these equations are not decided exactly here.');
  }
  const linear = (/** @type {Poly} */ p) => p.totalDegree() === 1;
  const constNonzero = (/** @type {Poly} */ p) => p.isConstant() && !p.isZero();
  if ((linear(A) && linear(B)) || (linear(A) && constNonzero(B)) || (constNonzero(A) && linear(B))) {
    return refuted('The new equation does not describe the same relationship as the old one.', { code: 'solutions_differ' });
  }
  return unknown('These equations cannot be compared exactly here.');
}

const LESS = new Set(['<', '≤']);

/** @param {MathNode} n */
function inequalityParts(n) {
  if (n.type !== 'rel' || !['<', '>', '≤', '≥'].includes(n.op)) return null;
  const l = polyFromNode(n.left);
  const r = polyFromNode(n.right);
  if (!l.ok || !r.ok) return { error: !l.ok ? l.reason : /** @type {{reason: string}} */ (r).reason };
  const less = LESS.has(n.op);
  const raw = l.poly.sub(r.poly);
  return { raw, Q: less ? raw : raw.neg(), strict: n.op === '<' || n.op === '>', less, op: n.op };
}

/**
 * @param {Rational[]} c  coefficients of Q (Q ⋄ 0 with ⋄ in {<, ≤})
 * @param {boolean} strict
 * @returns {{kind:'all'}|{kind:'none'}|{kind:'ray', dir:'lt'|'gt', r: Rational, strict: boolean}}
 */
function raySet(c, strict) {
  const c1 = c[1] ?? ZERO;
  const c0 = c[0] ?? ZERO;
  if (c1.isZero()) {
    const truth = strict ? c0.sign() < 0 : c0.sign() <= 0;
    return truth ? { kind: 'all' } : { kind: 'none' };
  }
  const r = c0.neg().div(c1);
  return { kind: 'ray', dir: c1.sign() > 0 ? 'lt' : 'gt', r, strict };
}

/**
 * Is `after` an equivalent inequality to `before` (sign-flip rule included)?
 * @param {MathNode} before @param {MathNode} after
 * @returns {VerifyResult}
 */
export function inequalityStep(before, after) {
  const a = inequalityParts(before);
  const b = inequalityParts(after);
  if (!a || !b) return unknown('Both steps must be inequalities.', { code: 'kind' });
  if ('error' in a) return unknown(String(a.error));
  if ('error' in b) return unknown(String(b.error));
  const k = a.raw.ratioTo(b.raw);
  const sameDirection = a.less === b.less;
  /** @param {string} code @param {string} reason @returns {VerifyResult} */
  const flipProblem = (code, reason) => refuted(reason, { code });
  const flipReason = () => {
    if (k && k.sign() < 0 && sameDirection) {
      return flipProblem('sign_not_flipped', 'Multiplying or dividing both sides by a negative number must reverse the inequality sign.');
    }
    if (k && k.sign() > 0 && !sameDirection) {
      return flipProblem('sign_flipped_wrongly', 'The inequality sign was reversed, but the factor is positive.');
    }
    return null;
  };
  const vars = [...new Set([...a.raw.vars(), ...b.raw.vars()])].sort();
  if (vars.length <= 1) {
    const v = vars[0] ?? null;
    const ca = v === null ? [a.Q.constantValue() ?? ZERO] : a.Q.univariate(v);
    const cb = v === null ? [b.Q.constantValue() ?? ZERO] : b.Q.univariate(v);
    if (ca && cb && ca.length <= 2 && cb.length <= 2) {
      const sa = raySet(ca, a.strict);
      const sb = raySet(cb, b.strict);
      if (sa.kind === 'ray' && sb.kind === 'ray') {
        if (sa.dir === sb.dir && sa.r.eq(sb.r) && sa.strict === sb.strict) return verified('Both inequalities have exactly the same solutions.');
        const fp = sa.r.eq(sb.r) && sa.strict === sb.strict && sa.dir !== sb.dir ? flipReason() : null;
        if (fp) return fp;
        return refuted('The new inequality does not have the same solutions as the old one.', {
          code: sa.r.eq(sb.r) && sa.dir !== sb.dir ? 'direction_wrong' : 'solutions_differ',
        });
      }
      if (sa.kind === sb.kind) return verified('Both inequalities have the same solutions.');
      return refuted('The new inequality does not have the same solutions as the old one.', { code: 'solutions_differ' });
    }
    return unknown('This inequality is not decided exactly here.');
  }
  // several variables: proportional forms only
  const q = a.Q.ratioTo(b.Q);
  if (q !== null && q.sign() > 0) {
    if (a.strict === b.strict) return verified('The new inequality is a positive multiple of the old one.');
    return refuted('Strict and non-strict signs are not interchangeable.', { code: 'strictness_changed' });
  }
  if (k !== null) {
    const fp = flipReason();
    if (fp) return fp;
  }
  return unknown('These inequalities cannot be compared exactly here.');
}

// ---------------------------------------------------------------- chains

/**
 * @param {unknown[]} steps
 * @param {{kind?: 'expression'|'equation'|'inequality'|'auto', variable?: string}} [opts]
 * @returns {{status: 'verified'|'refuted'|'unknown', kind: string | null, steps: Array<VerifyResult & {index: number, source: string}>, firstRefuted: number | null}}
 */
export function verifySteps(steps, opts = {}) {
  const list = Array.isArray(steps) ? steps : [];
  const coerced = list.map((s) => coerce(s));
  const sources = list.map((s, i) => {
    const c = coerced[i];
    if (typeof s === 'string') return s;
    return c.ok ? printMath(c.node) : '';
  });
  /** @type {string | null} */
  let kind = opts.kind && opts.kind !== 'auto' ? opts.kind : null;
  if (!kind) {
    const nodes = coerced.filter((c) => c.ok).map((c) => /** @type {{node: MathNode}} */ (c).node);
    const rels = nodes.filter((n) => n.type === 'rel');
    if (!rels.length) kind = 'expression';
    else if (rels.every((n) => n.op === '=')) kind = 'equation';
    else if (rels.every((n) => n.op !== '=' && n.op !== '≠' && n.op !== '≈')) kind = 'inequality';
    else kind = 'mixed';
  }
  /** @type {Array<VerifyResult & {index: number, source: string}>} */
  const results = [];
  list.forEach((_, i) => {
    const cur = coerced[i];
    /** @param {VerifyResult} r */
    const push = (r) => results.push({ index: i, source: sources[i], ...r });
    if (!cur.ok) { push(cur.result); return; }
    if (cur.warnings.length) {
      push(unknown('The notation is ambiguous; add brackets.', { code: 'ambiguous', warnings: cur.warnings }));
      return;
    }
    const node = cur.node;
    if (kind === 'expression' && isRelationNode(node)) { push(unknown('This step has a relation; use kind "equation".', { code: 'kind' })); return; }
    if (kind === 'equation' && !(node.type === 'rel' && node.op === '=')) { push(unknown('This step is not an equation.', { code: 'kind' })); return; }
    if (kind === 'inequality' && !(node.type === 'rel' && ['<', '>', '≤', '≥'].includes(node.op))) { push(unknown('This step is not an inequality.', { code: 'kind' })); return; }
    if (kind === 'mixed') { push(unknown('The steps mix expressions, equations and inequalities.', { code: 'kind' })); return; }
    if (i === 0) { push(verified('Starting step.')); return; }
    const prev = coerced[i - 1];
    if (!prev.ok) { push(unknown('The previous step could not be read.', { code: 'previous_unreadable' })); return; }
    if (prev.warnings.length) { push(unknown('The previous step is ambiguous.', { code: 'ambiguous' })); return; }
    if (kind === 'expression') push(equalNodes(prev.node, node));
    else if (kind === 'equation') push(equationStep(prev.node, node));
    else push(inequalityStep(prev.node, node));
  });
  const bad = results.find((r) => r.status === 'refuted');
  const status = bad ? 'refuted' : results.some((r) => r.status === 'unknown') || results.length === 0 ? 'unknown' : 'verified';
  return { status, kind, steps: results, firstRefuted: bad ? bad.index : null };
}

export { unwrap, ONE };
