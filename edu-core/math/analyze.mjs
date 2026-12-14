// @ts-check
// Validation report for one piece of maths text: what it contains and whether it is well-formed.

import { parseMath } from './parse.mjs';
import { evaluate, evaluateRelation } from './eval.mjs';
import { walk, collectVariables, hasVariables, unwrap } from './ast.mjs';
import { solveEquation } from './verify.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */

/**
 * @param {string} source
 * @returns {{
 *   valid: boolean, errors: import('./ast.mjs').MathError[], warnings: import('./ast.mjs').MathError[],
 *   kind: 'expression'|'equation'|'inequality'|'number'|null, variables: string[],
 *   numbers: {integers: number, decimals: number, fractions: number, negatives: number, percents: number},
 *   operators: string[], relations: string[], hasDivisionByZero: boolean, evaluable: boolean,
 *   value?: {num: string, den: string}, valueText?: string, valueDecimal?: string,
 *   holds?: boolean, equation?: {variable: string|null, degree: number, kind: string, solutions: string[]}
 * }}
 */
export function analyseMath(source) {
  const parsed = parseMath(source);
  const numbers = { integers: 0, decimals: 0, fractions: 0, negatives: 0, percents: 0 };
  if (!parsed.ok) {
    return {
      valid: false, errors: parsed.errors, warnings: [], kind: null, variables: [], numbers,
      operators: [], relations: [], hasDivisionByZero: false, evaluable: false,
    };
  }
  const node = parsed.node;
  /** @type {Set<string>} */
  const operators = new Set();
  /** @type {string[]} */
  const relations = [];
  let hasDivisionByZero = false;
  walk(node, (n) => {
    switch (n.type) {
      case 'num':
        if (n.form === 'decimal') numbers.decimals += 1;
        else if (n.form === 'vulgar') numbers.fractions += 1;
        else numbers.integers += 1;
        break;
      case 'mixed': numbers.fractions += 1; break;
      case 'neg': numbers.negatives += 1; operators.add('neg'); break;
      case 'pos': operators.add('pos'); break;
      case 'percent': numbers.percents += 1; operators.add('percent'); break;
      case 'add': case 'sub': case 'mul': case 'sqrt': case 'abs': operators.add(n.type); break;
      case 'div':
        operators.add('div');
        if (isIntLiteral(n.left) && isIntLiteral(n.right)) numbers.fractions += 1;
        if (!hasVariables(n.right)) {
          const r = evaluate(n.right);
          if (r.ok && r.value.isZero()) hasDivisionByZero = true;
        }
        break;
      case 'pow': {
        operators.add('pow');
        const b = evaluate(n.left);
        const e = evaluate(n.right);
        if (b.ok && e.ok && b.value.isZero() && e.value.sign() < 0) hasDivisionByZero = true;
        break;
      }
      case 'rel': relations.push(n.op); break;
      case 'chain': relations.push(...n.ops); break;
      default:
    }
  });
  let kind;
  if (node.type === 'rel' || node.type === 'chain') {
    const ops = node.type === 'rel' ? [node.op] : node.ops;
    kind = ops.every((o) => o === '=') ? 'equation' : 'inequality';
  } else if (isNumberLiteral(node)) kind = 'number';
  else kind = 'expression';

  const variables = collectVariables(node, true);
  /** @type {any} */
  const out = {
    valid: true, errors: [], warnings: parsed.warnings, kind, variables, numbers,
    operators: [...operators], relations, hasDivisionByZero, evaluable: false,
  };
  if (node.type === 'rel' || node.type === 'chain') {
    const r = evaluateRelation(node);
    out.evaluable = r.ok;
    if (r.ok) out.holds = r.holds;
    if (node.type === 'rel' && node.op === '=' && hasVariables(node)) {
      const s = solveEquation(node);
      if (s.status === 'ok') {
        out.equation = { variable: s.variable, degree: s.degree, kind: s.kind, solutions: s.roots.map((x) => x.toString()) };
      }
    }
  } else {
    const r = evaluate(node);
    out.evaluable = r.ok;
    if (r.ok) {
      out.value = r.value.toJSON();
      out.valueText = r.value.toString();
      out.valueDecimal = r.value.toDecimal();
    }
  }
  return out;
}

/** @param {MathNode} n */
function isIntLiteral(n) {
  const u = unwrap(n.type === 'neg' ? n.arg : n);
  return u.type === 'num' && u.form === 'int';
}

/** @param {MathNode} n */
function isNumberLiteral(n) {
  if (n.type === 'neg' || n.type === 'pos') return isNumberLiteral(n.arg);
  if (n.type === 'num' || n.type === 'mixed' || n.type === 'percent') return n.type !== 'percent' || isNumberLiteral(n.arg);
  if (n.type === 'div') return isIntLiteral(n.left) && isIntLiteral(n.right);
  return false;
}
