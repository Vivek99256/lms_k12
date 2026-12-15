// @ts-check
// MathNode shapes, constants shared by the parser/speech layers, and small AST helpers.
//
// Node types (all carry `start`/`end`, UTF-16 offsets into the parsed source):
//   num     {value: Rational, raw, form: 'int'|'decimal'|'vulgar'}
//   var     {name, sub: string|null}          letter (Latin/Greek) with optional subscript digits
//   const   {name: 'pi'}                      symbol; not evaluable exactly
//   neg|pos {arg}                             unary minus / plus
//   add|sub|mul|div|pow {left, right, opStart, opEnd}   mul has `implicit`, div has `style: 'slash'|'obelus'`
//   sqrt|abs|percent {arg}
//   mixed   {whole, numer, denom: Rational, form: 'ascii'|'vulgar'}
//   group   {bracket: '('|'['|'{', arg}       remembers the user's own brackets for speech
//   rel     {op, left, right, opStart, opEnd}
//   chain   {operands: MathNode[], ops: string[], opRanges: [number, number][]}   a < b < c

import { Rational } from './rational.mjs';

/** @typedef {import('./rational.mjs').Rational} RationalT */
/**
 * @typedef {{type: string, start: number, end: number, [k: string]: any}} MathNode
 * @typedef {{code: string, message: string, pos: number}} MathError
 */

export const VULGAR = Object.freeze({
  '½': [1, 2], '¼': [1, 4], '¾': [3, 4],
  '⅓': [1, 3], '⅔': [2, 3], '⅕': [1, 5], '⅖': [2, 5], '⅗': [3, 5], '⅘': [4, 5],
  '⅙': [1, 6], '⅚': [5, 6], '⅛': [1, 8], '⅜': [3, 8], '⅝': [5, 8], '⅞': [7, 8],
  '⅐': [1, 7], '⅑': [1, 9], '⅒': [1, 10],
});

export const SUPERSCRIPT_DIGITS = Object.freeze({
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
});
export const SUPERSCRIPT_MINUS = '⁻';
export const SUPERSCRIPT_PLUS = '⁺';
export const SUPERSCRIPT_N = 'ⁿ';
export const SUBSCRIPT_DIGITS = Object.freeze({
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
});

/** Characters accepted as a minus sign (all normalise to unary/binary minus). */
export const MINUS_CHARS = '-−–‒‑﹣－';

/** Canonical relation symbols. */
export const RELATIONS = Object.freeze(['=', '≠', '<', '>', '≤', '≥', '≈']);

/** @param {MathNode} n */
export function varKey(n) {
  return n.sub ? `${n.name}_${n.sub}` : n.name;
}

/**
 * Depth-first walk. The visitor may return false to skip children.
 * @param {MathNode} node @param {(n: MathNode) => boolean | void} visit
 */
export function walk(node, visit) {
  if (visit(node) === false) return;
  switch (node.type) {
    case 'neg': case 'pos': case 'sqrt': case 'abs': case 'percent': case 'group':
      walk(node.arg, visit);
      break;
    case 'add': case 'sub': case 'mul': case 'div': case 'pow': case 'rel':
      walk(node.left, visit);
      walk(node.right, visit);
      break;
    case 'chain':
      for (const o of node.operands) walk(o, visit);
      break;
    default:
  }
}

/** Sorted list of variable keys (pi is reported as 'π' only when asked). @param {MathNode} node */
export function collectVariables(node, includePi = false) {
  /** @type {Set<string>} */
  const s = new Set();
  walk(node, (n) => {
    if (n.type === 'var') s.add(varKey(n));
    else if (includePi && n.type === 'const') s.add('π');
  });
  return [...s].sort();
}

/** @param {MathNode} node */
export function hasVariables(node) {
  let found = false;
  walk(node, (n) => {
    if (n.type === 'var' || n.type === 'const') found = true;
    return !found;
  });
  return found;
}

/** @param {MathNode} node */
export function hasRelation(node) {
  return node.type === 'rel' || node.type === 'chain';
}

/** Unwrap user brackets. @param {MathNode} n */
export function unwrap(n) {
  while (n.type === 'group') n = n.arg;
  return n;
}

const PREC = { add: 1, sub: 1, mul: 2, div: 2, neg: 3, pos: 3, pow: 4 };

/** @param {MathNode} n */
function precOf(n) {
  return PREC[/** @type {keyof typeof PREC} */ (n.type)] ?? 5;
}

/** Print `n`, wrapping in brackets when its precedence is below `min`. @param {MathNode} n @param {number} min */
function printAt(n, min) {
  const s = printMath(n);
  return precOf(n) < min || n.type === 'rel' || n.type === 'chain' ? `(${s})` : s;
}

/**
 * Canonical text for a node. print(parse(print(n))) === print(n) for every parsed node; brackets are added only
 * where the tree needs them, and user brackets (group nodes) are kept.
 * @param {MathNode} node
 * @returns {string}
 */
export function printMath(node) {
  switch (node.type) {
    case 'num': return node.raw === undefined ? node.value.toDecimal(30) : node.raw;
    case 'var': return varKey(node);
    case 'const': return '\u03C0';
    case 'neg': return `-${printAt(node.arg, 3)}`;
    case 'pos': return `+${printAt(node.arg, 3)}`;
    case 'add': return `${printAt(node.left, 1)} + ${printAt(node.right, 2)}`;
    case 'sub': return `${printAt(node.left, 1)} - ${printAt(node.right, 2)}`;
    case 'mul': {
      const l = printAt(node.left, 2);
      const r = printAt(node.right, 3);
      return node.implicit ? `${l}${r}` : `${l} \u00D7 ${r}`;
    }
    case 'div': {
      const l = printAt(node.left, 2);
      const r = printAt(node.right, 3);
      return node.style === 'obelus' ? `${l} \u00F7 ${r}` : `${l}/${r}`;
    }
    case 'pow': {
      const base = node.left.type === 'sqrt' ? `(${printMath(node.left)})` : printAt(node.left, 5);
      return `${base}^${printExponent(node.right)}`;
    }
    case 'sqrt': {
      const a = node.arg;
      const simple = a.type === 'group' || a.type === 'num' || a.type === 'var' || a.type === 'const' || a.type === 'sqrt';
      return simple ? `\u221A${printMath(a)}` : `\u221A(${printMath(a)})`;
    }
    case 'abs': return `|${printMath(node.arg)}|`;
    case 'percent': return `${printAt(node.arg, 5)}%`;
    case 'mixed': return `${node.whole.toString()} ${node.numer.toString()}/${node.denom.toString()}`;
    case 'group': {
      const [o, c] = node.bracket === '[' ? ['[', ']'] : node.bracket === '{' ? ['{', '}'] : ['(', ')'];
      return `${o}${printMath(node.arg)}${c}`;
    }
    case 'rel': return `${printMath(node.left)} ${node.op} ${printMath(node.right)}`;
    case 'chain': {
      let out = printMath(node.operands[0]);
      node.ops.forEach((op, i) => { out += ` ${op} ${printMath(node.operands[i + 1])}`; });
      return out;
    }
    default: return '';
  }
}

/** @param {MathNode} n */
function printExponent(n) {
  if (n.type === 'num' && n.form === 'int') return n.raw;
  if (n.type === 'var' || n.type === 'group' || n.type === 'pow') return printMath(n);
  if (n.type === 'neg' && n.arg.type === 'num' && n.arg.form === 'int') return `-${n.arg.raw}`;
  return `(${printMath(n)})`;
}

/**
 * Structure-only copy (types, values, names) used for comparing trees in tests.
 * @param {MathNode} n @returns {unknown}
 */
export function shape(n) {
  switch (n.type) {
    case 'num': return ['num', n.value.toString()];
    case 'var': return ['var', varKey(n)];
    case 'const': return ['const', n.name];
    case 'mixed': return ['mixed', n.whole.toString(), n.numer.toString(), n.denom.toString()];
    case 'neg': case 'pos': case 'sqrt': case 'abs': case 'percent': return [n.type, shape(n.arg)];
    case 'group': return ['group', shape(n.arg)];
    case 'add': case 'sub': case 'mul': case 'div': case 'pow': return [n.type, shape(n.left), shape(n.right)];
    case 'rel': return ['rel', n.op, shape(n.left), shape(n.right)];
    case 'chain': return ['chain', n.ops, n.operands.map(shape)];
    default: return [n.type];
  }
}

export { Rational };
