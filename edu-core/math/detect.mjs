// @ts-check
// Find maths inside narration prose. Deliberately conservative: when in doubt the text is left alone.

import { parseMath } from './parse.mjs';
import { VULGAR, SUPERSCRIPT_DIGITS, SUPERSCRIPT_MINUS, SUPERSCRIPT_PLUS, SUPERSCRIPT_N, SUBSCRIPT_DIGITS } from './ast.mjs';

/** @typedef {{start: number, end: number, source: string, display: string, explicit: boolean, kind: string, valid: boolean,
 *   innerStart?: number, innerEnd?: number, partial?: boolean, errors?: import('./ast.mjs').MathError[]}} MathSpan */

const STOP = new Set([
  'of', 'and', 'the', 'is', 'are', 'in', 'to', 'if', 'or', 'as', 'by', 'on', 'so', 'we', 'it', 'be', 'do', 'an', 'am', 'my', 'us',
  'you', 'for', 'with', 'then', 'not', 'no', 'he', 'she', 'his', 'her', 'was', 'has', 'had', 'but', 'any', 'one', 'two', 'six', 'ten',
  'sin', 'cos', 'tan', 'cot', 'sec', 'log', 'ln', 'exp', 'min', 'max', 'gcd', 'lcm', 'hcf', 'mod', 'lim', 'sum', 'det', 'add', 'sub',
  'div', 'mul', 'cue', 'new', 'old', 'all', 'can', 'may', 'our', 'out', 'who', 'how', 'why', 'yes', 'its', 'now', 'see', 'say',
]);
// A number glued to (or spaced from) these is a quantity with a unit or an ordinal, not a product of variables.
const UNITS = new Set(['cm', 'mm', 'km', 'kg', 'mg', 'ml', 'cl', 'dl', 'hr', 'hrs', 'min', 'sec', 'ms', 'mph', 'kmh', 'kph', 'am', 'pm', 'st', 'nd', 'rd', 'th', 'sq', 'cu']);
const CONNECTORS_BEFORE = new Set(['of', 'by', 'to', 'from', 'than', 'into', 'per', 'times', 'off', 'minus', 'plus', 'divided', 'multiplied', 'over', 'with']);
const CONNECTORS_AFTER = new Set(['of', 'times', 'percent', 'per', 'squared', 'cubed', 'divided', 'multiplied', 'plus', 'minus', 'over']);

const GAP_OK = /^[    ]{0,2}$/;
const GREEK = /[Α-Ωα-ω]/;

/**
 * @typedef {{k: string, s: number, e: number, v?: string, text: string, src?: string}} Tok
 */

/** @param {string} c */ const isDigit = (c) => c >= '0' && c <= '9';
/** @param {string} c */ const isLatin = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');

/**
 * Tokenise a segment of prose into maths-capable and breaking tokens.
 * @param {string} text @param {number} from @param {number} to
 * @returns {Tok[]}
 */
function tokenise(text, from, to) {
  /** @type {Tok[]} */
  const out = [];
  let i = from;
  /** @param {string} k @param {number} s @param {number} e @param {string} [v] */
  const push = (k, s, e, v) => { out.push({ k, s, e, v, text: text.slice(s, e) }); };
  while (i < to) {
    const c = text[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (isDigit(c) || (c === '.' && i + 1 < to && isDigit(text[i + 1]) && (i === from || !/[\p{L}\p{N}]/u.test(text[i - 1])))) {
      let j = i;
      while (j < to && isDigit(text[j])) j += 1;
      let decimal = false;
      if (text[j] === '.' && j + 1 < to && isDigit(text[j + 1])) {
        decimal = true;
        j += 1;
        while (j < to && isDigit(text[j])) j += 1;
      }
      push('num', i, j, decimal ? 'decimal' : 'int');
      i = j;
      continue;
    }
    if (isLatin(c)) {
      const re = /[A-Za-z]+(?:['’][A-Za-z]+)*/y;
      re.lastIndex = i;
      const m = /** @type {RegExpExecArray} */ (re.exec(text));
      let j = i + m[0].length;
      if (j > to) j = to;
      const word = text.slice(i, j);
      const lower = word.toLowerCase();
      if (word.length === 1) {
        // optional subscript on a lower-case letter
        let e = j;
        let sub = false;
        if (c === c.toLowerCase()) {
          let k = e;
          while (k < to && text[k] in SUBSCRIPT_DIGITS) k += 1;
          if (k > e) { e = k; sub = true; } else if (text[e] === '_' && isDigit(text[e + 1] ?? '')) {
            k = e + 1;
            while (k < to && isDigit(text[k])) k += 1;
            e = k;
            sub = true;
          }
        } else if (text[e] in SUBSCRIPT_DIGITS) {
          push('other', i, e + 1);
          i = e + 1;
          continue;
        }
        push('let', i, e, sub ? 'sub' : undefined);
        i = e;
        continue;
      }
      const okShape = word === lower || word === word.toUpperCase();
      if (okShape && word.length <= 3 && !/['’]/.test(word) && !STOP.has(lower)) {
        push(UNITS.has(lower) ? 'unit' : 'wordvar', i, j);
      } else {
        push('word', i, j);
      }
      i = j;
      continue;
    }
    if (GREEK.test(c)) {
      let e = i + 1;
      while (e < to && text[e] in SUBSCRIPT_DIGITS) e += 1;
      push('let', i, e);
      i = e;
      continue;
    }
    if (c === 'π') { push('let', i, i + 1); i += 1; continue; }
    if (Object.prototype.hasOwnProperty.call(VULGAR, c)) { push('vul', i, i + 1); i += 1; continue; }
    if (c in SUPERSCRIPT_DIGITS || c === SUPERSCRIPT_MINUS || c === SUPERSCRIPT_PLUS || c === SUPERSCRIPT_N) {
      let j = i;
      while (j < to && (text[j] in SUPERSCRIPT_DIGITS || text[j] === SUPERSCRIPT_MINUS || text[j] === SUPERSCRIPT_PLUS || text[j] === SUPERSCRIPT_N)) j += 1;
      push('sup', i, j);
      i = j;
      continue;
    }
    const two = text.slice(i, i + 2);
    if (two === '->' || two === '=>' || two === '<-' || two === '--') { push('other', i, i + 2); i += 2; continue; }
    if (two === '<=') { push('rel', i, i + 2, '≤'); i += 2; continue; }
    if (two === '>=') { push('rel', i, i + 2, '≥'); i += 2; continue; }
    if (two === '!=') { push('rel', i, i + 2, '≠'); i += 2; continue; }
    if (c === '=' || c === '<' || c === '>' || c === '≠' || c === '≤' || c === '≥' || c === '≈') { push('rel', i, i + 1, c); i += 1; continue; }
    if (c === '+') { push('plus', i, i + 1); i += 1; continue; }
    if (c === '-' || c === '−' || c === '–') { push('minus', i, i + 1, c); i += 1; continue; }
    if (c === '×' || c === '*' || c === '·' || c === '⋅') { push('times', i, i + 1, c); i += 1; continue; }
    if (c === '÷' || c === '/') { push('div', i, i + 1, c); i += 1; continue; }
    if (c === '^') { push('caret', i, i + 1); i += 1; continue; }
    if (c === '√') { push('sqrt', i, i + 1); i += 1; continue; }
    if (c === '%') { push('pct', i, i + 1); i += 1; continue; }
    if (c === '|') { push('bar', i, i + 1); i += 1; continue; }
    if (c === '(' || c === '[' || c === '{') { push('open', i, i + 1); i += 1; continue; }
    if (c === ')' || c === ']' || c === '}') { push('close', i, i + 1); i += 1; continue; }
    push('other', i, i + 1);
    i += 1;
  }
  return out;
}

const END_KINDS = new Set(['num', 'vul', 'sup', 'let', 'wordvar', 'close', 'pct', 'bar']);
const START_KINDS = new Set(['num', 'vul', 'let', 'wordvar', 'open', 'sqrt', 'bar']);
const RUN_KINDS = new Set([...END_KINDS, ...START_KINDS, 'rel', 'plus', 'minus', 'times', 'div', 'caret', 'sqrt', 'open']);

/** @param {Tok[]} toks */
function markTimesX(toks) {
  // "3 x 4": a lone x between spaced numbers is a multiplication sign
  for (let i = 1; i < toks.length - 1; i += 1) {
    const t = toks[i];
    if (t.k !== 'let' || (t.text !== 'x' && t.text !== 'X')) continue;
    const a = toks[i - 1];
    const b = toks[i + 1];
    if ((a.k === 'num' || a.k === 'close') && (b.k === 'num' || b.k === 'open') && t.s - a.e >= 1 && b.s - t.e >= 1 && t.s - a.e <= 2 && b.s - t.e <= 2) {
      t.k = 'times';
      t.v = '×';
      t.src = '×';
    }
  }
}

/**
 * "R2", "Q1", "A4": a letter glued to a following number is an identifier, not a product.
 * @param {Tok[]} toks
 */
function markIdentifiers(toks) {
  for (let i = 0; i + 1 < toks.length; i += 1) {
    const t = toks[i];
    const n = toks[i + 1];
    if ((t.k === 'let' || t.k === 'wordvar') && n.k === 'num' && n.s === t.e) {
      t.k = 'other';
      n.k = 'other';
    }
  }
}

/**
 * A letter or short word that follows a spaced number is a unit ("5 m", "20 cm"), not a variable.
 * @param {string} text @param {Tok[]} toks
 */
function markUnits(text, toks) {
  for (let i = 1; i < toks.length; i += 1) {
    const t = toks[i];
    const a = toks[i - 1];
    if ((t.k === 'let' || t.k === 'wordvar') && a.k === 'num' && t.s > a.e && /^[  ]{1,2}$/.test(text.slice(a.e, t.s))) t.k = 'unit';
  }
}

/**
 * Split tokens into chains of mutually adjacent maths tokens.
 * @param {string} text @param {Tok[]} toks
 * @returns {Tok[][]}
 */
function chains(text, toks) {
  /** @type {Tok[][]} */
  const out = [];
  /** @type {Tok[]} */
  let cur = [];
  const flush = () => { if (cur.length) out.push(cur); cur = []; };
  toks.forEach((t, idx) => {
    if (!RUN_KINDS.has(t.k)) { flush(); return; }
    const prev = cur[cur.length - 1];
    if (prev) {
      const gap = text.slice(prev.e, t.s);
      let ok = GAP_OK.test(gap);
      if (ok && END_KINDS.has(prev.k) && START_KINDS.has(t.k) && prev.k !== 'bar' && t.k !== 'bar') {
        const glued = gap === '';
        if (glued) ok = (prev.k === 'num' || prev.k === 'let' || prev.k === 'wordvar' || prev.k === 'close' || prev.k === 'sup') && (t.k === 'let' || t.k === 'wordvar' || t.k === 'open' || t.k === 'sqrt' || (t.k === 'vul' && prev.k === 'num'));
        else if (prev.k === 'num' && t.k === 'vul') ok = prev.v === 'int';
        else if (prev.k === 'num' && t.k === 'num' && prev.v === 'int' && t.v === 'int') {
          // mixed number "2 1/3"
          const slash = toks[idx + 1];
          const den = toks[idx + 2];
          ok = !!slash && !!den && slash.k === 'div' && slash.v === '/' && slash.s === t.e && den.k === 'num' && den.v === 'int' && den.s === slash.e;
        } else ok = false;
      }
      if (!ok) flush();
    }
    cur.push(t);
  });
  flush();
  return out;
}

/** Does the candidate carry a maths trigger? @param {Tok[]} run @param {string} text */
function hasTrigger(run, text) {
  for (let i = 0; i < run.length; i += 1) {
    const t = run[i];
    if (t.k === 'rel' || t.k === 'plus' || t.k === 'caret' || t.k === 'sqrt' || t.k === 'sup') return true;
    if (t.k === 'times' && (t.v === '×')) return true;
    if (t.k === 'div') {
      if (t.v === '÷') return true;
      const a = run[i - 1];
      const b = run[i + 1];
      if (a && b && a.k === 'num' && b.k === 'num' && a.v === 'int' && b.v === 'int' && a.e === t.s && b.s === t.e) return true;
    }
    if (t.k === 'minus') {
      if (t.v === '−') return true;
      if (i === 0 && t.v === '-') {
        const nx = run[1];
        if (nx && nx.s === t.e && (nx.k === 'num' || nx.k === 'let' || nx.k === 'wordvar' || nx.k === 'open' || nx.k === 'vul')) {
          const before = t.s === 0 ? '' : text[t.s - 1];
          if (before === '' || /[\s([{"'“‘=:]/.test(before)) return true;
        }
      }
    }
  }
  return false;
}

/** @param {string} text @param {number} s @param {number} e */
function boundaryOk(text, s, e) {
  const before = s > 0 ? text[s - 1] : '';
  const after = e < text.length ? text[e] : '';
  if (before && (/[\p{L}\p{N}_@#&?\\~/%$]/u.test(before))) return false;
  if (/[.,:?]/.test(before) && s > 1 && /[\p{L}\p{N}]/u.test(text[s - 2])) return false;
  if (after && /[\p{L}\p{N}_@#&\\~/]/u.test(after)) return false;
  // sentence punctuation may follow ("What is 5 + 3?"), but "?q=1", "x.com" and "2:3" may not
  if (/[.,:?]/.test(after) && e + 1 < text.length && /[\p{N}\p{L}]/u.test(text[e + 1])) return false;
  return true;
}

/**
 * An operator or ellipsis just outside the span means the span is only the tail or head of a longer expression.
 * @param {string} text @param {number} start @param {number} end
 */
function touchesOperator(text, start, end) {
  const left = text.slice(Math.max(0, start - 6), start).replace(/\s+$/, '');
  const right = text.slice(end, end + 6).replace(/^\s+/, '');
  return /[+\-\u2212\u2013\u00D7\u00F7*/^=<>\u2264\u2265\u2260\u2248\u221A]$|\.\.\.$|\u2026$/.test(left) || /^([+\-\u2212\u2013\u00D7\u00F7*/^=<>\u2264\u2265\u2260\u2248]|\.\.\.|\u2026)/.test(right);
}

/** @param {string} source */
function looksExcluded(source) {
  if (/^\d{1,4}([/.-])\d{1,2}\1\d{1,4}$/.test(source)) return true; // dates
  if (/^24\s*\/\s*7$/.test(source)) return true;
  if (/(^|[^A-Za-z])[fgh]\([a-z]\)/.test(source)) return true; // function notation is not supported
  return false;
}

/** @param {string} text @param {number} pos @param {boolean} backward */
function adjacentWord(text, pos, backward) {
  if (backward) {
    const m = /([A-Za-z]+)\s*$/.exec(text.slice(Math.max(0, pos - 24), pos));
    return m ? m[1].toLowerCase() : '';
  }
  const m = /^\s*([A-Za-z]+)/.exec(text.slice(pos, pos + 24));
  return m ? m[1].toLowerCase() : '';
}

/** @param {import('./ast.mjs').MathNode} node */
function kindOf(node) {
  if (node.type === 'rel' || node.type === 'chain') {
    const ops = node.type === 'rel' ? [node.op] : node.ops;
    return ops.every((o) => o === '=') ? 'equation' : 'inequality';
  }
  if (node.type === 'num' || (node.type === 'neg' && node.arg.type === 'num')) return 'number';
  return 'expression';
}

/** @param {string} text @param {number} from @param {number} to @returns {MathSpan[]} */
function autoSpans(text, from, to) {
  /** @type {MathSpan[]} */
  const spans = [];
  const toks = tokenise(text, from, to);
  markTimesX(toks);
  markIdentifiers(toks);
  markUnits(text, toks);
  for (const chain of chains(text, toks)) {
    if (chain.length > 40) continue;
    let s = 0;
    while (s < chain.length) {
      const first = chain[s];
      const canStart = START_KINDS.has(first.k) && first.k !== 'bar' ? true : first.k === 'minus' || first.k === 'sqrt' || first.k === 'bar';
      if (!canStart || first.k === 'plus') { s += 1; continue; }
      let accepted = false;
      for (let e = chain.length - 1; e >= s; e -= 1) {
        const last = chain[e];
        if (!END_KINDS.has(last.k)) continue;
        const run = chain.slice(s, e + 1);
        const start = run[0].s;
        const end = last.e;
        let source = '';
        let pos = start;
        for (const t of run) {
          source += text.slice(pos, t.s) + (t.src ?? text.slice(t.s, t.e));
          pos = t.e;
        }
        if (looksExcluded(source) || !boundaryOk(text, start, end)) continue;
        // a unary minus right after an operand in the same chain is really a subtraction
        const prevTok = s > 0 ? chain[s - 1] : null;
        const adjacentOperand = !!prevTok && END_KINDS.has(prevTok.k);
        const triggerRun = adjacentOperand && first.k === 'minus' ? run.slice(1) : run;
        if (!hasTrigger(adjacentOperand && first.k === 'minus' ? [{ ...first, k: 'minus', v: '–' }, ...triggerRun] : run, text)) continue;
        const parsed = parseMath(source);
        if (!parsed.ok) continue;
        const display = text.slice(start, end);
        const before = adjacentWord(text, start, true);
        const after = adjacentWord(text, end, false);
        const partial = (CONNECTORS_BEFORE.has(before) && gapOnly(text, start, before)) || (CONNECTORS_AFTER.has(after) && gapOnlyAfter(text, end))
          || touchesOperator(text, start, end);
        spans.push({
          start, end, source, display, explicit: false, kind: kindOf(parsed.node), valid: true, ...(partial ? { partial: true } : {}),
        });
        accepted = true;
        s = e + 1;
        break;
      }
      if (!accepted) s += 1;
    }
  }
  return spans;
}

/** The previous word touches the span (only spaces between). @param {string} text @param {number} start @param {string} word */
function gapOnly(text, start, word) {
  return new RegExp(`${word}\\s{0,2}$`, 'i').test(text.slice(Math.max(0, start - word.length - 3), start));
}
/** @param {string} text @param {number} end */
function gapOnlyAfter(text, end) { return /^\s{0,2}[A-Za-z]/.test(text.slice(end, end + 4)); }

/**
 * Explicit $...$ spans (TeX rules: no space after the opening or before the closing dollar, closing not followed by a digit).
 * @param {string} text
 * @returns {MathSpan[]}
 */
function explicitSpans(text) {
  /** @type {MathSpan[]} */
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\' && text[i + 1] === '$') { i += 2; continue; }
    if (c !== '$') { i += 1; continue; }
    if (text[i + 1] === '$' || i + 1 >= text.length || /\s/.test(text[i + 1])) { i += 1; continue; }
    let j = i + 1;
    let found = -1;
    while (j < text.length && j - i <= 400) {
      const d = text[j];
      if (d === '\n') break;
      if (d === '\\' && text[j + 1] === '$') { j += 2; continue; }
      if (d === '$') {
        if (!/\s/.test(text[j - 1]) && !(j + 1 < text.length && isDigit(text[j + 1]))) found = j;
        break;
      }
      j += 1;
    }
    if (found < 0) { i += 1; continue; }
    const inner = text.slice(i + 1, found).replace(/\\\$/g, '$');
    const parsed = parseMath(inner);
    out.push({
      start: i, end: found + 1, source: inner, display: inner, explicit: true,
      kind: parsed.ok ? kindOf(parsed.node) : 'invalid', valid: parsed.ok, innerStart: i + 1, innerEnd: found,
      ...(parsed.ok ? {} : { errors: parsed.errors }),
    });
    i = found + 1;
  }
  return out;
}

/**
 * Detect maths inside narration prose.
 * Offsets are UTF-16 indices into `text`. For explicit spans, start/end include the `$` delimiters
 * (text.slice(start, end) === '$' + display + '$') while display/source and innerStart/innerEnd exclude them.
 * @param {string} text
 * @param {{lang?: string, auto?: boolean}} [opts]  auto:false returns only explicit `$...$` spans
 * @returns {MathSpan[]}
 */
export function findMathSpans(text, opts = {}) {
  if (typeof text !== 'string' || !text) return [];
  const explicit = explicitSpans(text);
  if (opts.auto === false) return explicit;
  /** @type {MathSpan[]} */
  const all = [...explicit];
  let cursor = 0;
  for (const ex of [...explicit, { start: text.length, end: text.length }]) {
    if (ex.start > cursor) all.push(...autoSpans(text, cursor, ex.start));
    cursor = ex.end;
  }
  return all.sort((a, b) => a.start - b.start);
}
