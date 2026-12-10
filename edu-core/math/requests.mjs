// @ts-check
// Request handler behind bin/math-verify.mjs (kept here so tests can call it without spawning a process).

import { Rational } from './rational.mjs';
import { parseMath } from './parse.mjs';
import { evaluate } from './eval.mjs';
import { analyseMath } from './analyze.mjs';
import { verifyEquals, verifySteps, verifyClaim, solveEquation } from './verify.mjs';
import { findMathSpans } from './detect.mjs';

/** @param {Rational} r */
function rationalJson(r) {
  return { num: r.num.toString(), den: r.den.toString(), text: r.toString(), decimal: r.toDecimal() };
}

/** @param {unknown} v */
function str(v) { return typeof v === 'string' ? v : ''; }

/** @param {Record<string, unknown>} req */
function doEvaluate(req) {
  const p = parseMath(str(req.expr));
  if (!p.ok) return { status: 'error', error: p.errors[0] };
  /** @type {Record<string, Rational>} */
  const env = {};
  if (req.env && typeof req.env === 'object') {
    for (const [k, v] of Object.entries(req.env)) {
      try { env[k] = Rational.from(v); } catch { /* ignore a malformed binding */ }
    }
  }
  const r = evaluate(p.node, env);
  if (!r.ok) return { status: 'error', error: { code: r.code, message: r.message, pos: 0, ...(r.variable ? { variable: r.variable } : {}) } };
  return { status: 'ok', value: rationalJson(r.value) };
}

/** @param {Record<string, unknown>} req */
function doSolve(req) {
  const r = solveEquation(str(req.equation), typeof req.variable === 'string' && req.variable ? req.variable : undefined);
  if (r.status !== 'ok') return { status: 'unknown', reason: r.reason };
  return {
    status: 'ok', kind: r.kind, degree: r.degree, variable: r.variable, roots: r.roots.map(rationalJson),
    ...(r.kind === 'unique' ? { value: rationalJson(r.roots[0]) } : {}),
  };
}

/** @param {Record<string, unknown>} req */
function doScan(req) {
  const text = str(req.text);
  const spans = findMathSpans(text, { lang: str(req.lang) || undefined });
  const claims = spans.map((s) => {
    const base = { start: s.start, end: s.end, source: s.source, explicit: s.explicit, kind: s.kind };
    if (!s.valid) return { ...base, status: 'unknown', reason: 'The maths could not be read.' };
    const parsed = parseMath(s.source);
    if (!parsed.ok) return { ...base, status: 'unknown', reason: 'The maths could not be read.' };
    if (parsed.node.type !== 'rel' && parsed.node.type !== 'chain') return { ...base, status: 'not_a_claim', reason: 'There is no relation to check.' };
    if (s.partial) return { ...base, status: 'unknown', reason: 'The maths is mixed with words; it cannot be checked on its own.' };
    const r = verifyClaim(parsed.node, { variablesAre: 'equation' });
    // an equation to solve is not a claim that can be true or false by itself
    if (r.status === 'unknown' && r.detail?.code === 'equation_not_identity') {
      return { ...base, status: 'not_a_claim', reason: 'An equation in variables is not a numeric claim.' };
    }
    return { ...base, status: r.status, reason: r.reason };
  });
  return { claims };
}

/**
 * @param {unknown} raw
 * @returns {Record<string, unknown>}
 */
export function handleRequest(raw) {
  const req = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  const id = req.id ?? null;
  try {
    switch (req.type) {
      case 'evaluate': return { id, ...doEvaluate(req) };
      case 'equals': return { id, ...verifyEquals(str(req.a), str(req.b)) };
      case 'steps': {
        const r = verifySteps(Array.isArray(req.steps) ? req.steps : [], { kind: /** @type {any} */ (req.kind), variable: str(req.variable) || undefined });
        return { id, ...r };
      }
      case 'solve': return { id, ...doSolve(req) };
      case 'analyse': case 'analyze': return { id, status: 'ok', ...analyseMath(str(req.expr)) };
      case 'scan_text': return { id, status: 'ok', ...doScan(req) };
      default: return { id, status: 'error', error: { code: 'unknown_type', message: `Unknown request type "${String(req.type)}".`, pos: 0 } };
    }
  } catch {
    // Never leak internals or stack traces to the caller.
    return { id, status: 'error', error: { code: 'internal', message: 'The request could not be processed.', pos: 0 } };
  }
}

/**
 * @param {unknown} envelope
 * @returns {{results: Array<Record<string, unknown>>} | null} null when the envelope is malformed
 */
export function handleEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || !Array.isArray(/** @type {any} */ (envelope).requests)) return null;
  return { results: /** @type {any} */ (envelope).requests.map(handleRequest) };
}
