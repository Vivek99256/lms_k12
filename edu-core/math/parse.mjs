// @ts-check
// Tokenizer + parser: text -> MathNode. Never throws on bad input; returns {ok:false, errors}.

import { Rational } from './rational.mjs';
import {
  VULGAR, SUPERSCRIPT_DIGITS, SUPERSCRIPT_MINUS, SUPERSCRIPT_PLUS, SUPERSCRIPT_N, SUBSCRIPT_DIGITS, MINUS_CHARS,
} from './ast.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */
/** @typedef {import('./ast.mjs').MathError} MathError */

export const MAX_SOURCE_LENGTH = 2000;
const MAX_DEPTH = 200;
const MAX_LETTER_RUN = 4;

// Short English words that must never be read as products of letters (checked for runs of 2+ letters).
const STOP_WORDS = new Set([
  'of', 'and', 'the', 'is', 'are', 'in', 'to', 'if', 'or', 'as', 'by', 'on', 'so', 'we', 'it', 'be', 'do', 'an', 'am',
  'my', 'us', 'you', 'for', 'with', 'then', 'not', 'no', 'he', 'she', 'his', 'her', 'was', 'has', 'had', 'but', 'any',
  'find', 'from', 'that', 'this', 'when', 'what', 'put', 'let', 'set', 'get', 'add', 'sub', 'div', 'mul',
  'one', 'two', 'four', 'five', 'six', 'nine', 'ten', 'plus', 'zero', 'half', 'over', 'into', 'minus', 'times',
]);
const FUNCTION_WORDS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'min', 'max', 'gcd', 'lcm', 'hcf', 'mod', 'lim', 'sum', 'det',
]);

const MINUS_SET = new Set(MINUS_CHARS.split(''));
const TIMES_SET = new Set(['×', '*', '·', '⋅', '∗', '∙']);
const SLASH_SET = new Set(['/', '∕', '⁄']);
const OPEN = { '(': ')', '[': ']', '{': '}' };
const CLOSE = { ')': '(', ']': '[', '}': '{' };

/**
 * @typedef {{t: string, s: number, e: number, ws: boolean, [k: string]: any}} Token
 */

/** @param {string} c */
function isLatin(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }
/** @param {string} c */
function isDigit(c) { return c >= '0' && c <= '9'; }
/** Greek letters other than pi (pi is a constant). @param {string} c */
function isGreek(c) {
  const k = c.charCodeAt(0);
  return ((k >= 0x391 && k <= 0x3A9) || (k >= 0x3B1 && k <= 0x3C9)) && c !== 'π';
}
/** @param {string} c */
function isSpace(c) { return /\s|​|‌|‍|⁠|﻿/.test(c); }

/**
 * @param {string} src
 * @returns {{tokens: Token[], error?: MathError}}
 */
function tokenize(src) {
  /** @type {Token[]} */
  const out = [];
  let i = 0;
  let ws = false;
  const n = src.length;
  /** @param {string} code @param {string} message @param {number} pos */
  const fail = (code, message, pos) => ({ tokens: out, error: { code, message, pos } });
  while (i < n) {
    const c = src[i];
    if (isSpace(c)) { ws = true; i += 1; continue; }
    const s = i;
    /** @param {{t: string, [k: string]: any}} t */
    const push = (t) => { out.push({ ...t, s, e: i, ws }); ws = false; };

    if (isDigit(c) || (c === '.' && i + 1 < n && isDigit(src[i + 1]))) {
      let j = i;
      while (j < n && isDigit(src[j])) j += 1;
      let form = 'int';
      if (src[j] === '.' && j + 1 < n && isDigit(src[j + 1])) {
        j += 1;
        while (j < n && isDigit(src[j])) j += 1;
        form = 'decimal';
      } else if (src[i] === '.') {
        return fail('bad_number', 'Unexpected decimal point.', i);
      }
      const raw = src.slice(i, j);
      i = j;
      push({ t: 'num', raw, form, value: Rational.parse(raw) });
      continue;
    }
    if (isLatin(c)) {
      let j = i;
      while (j < n && isLatin(src[j])) j += 1;
      const word = src.slice(i, j);
      const lower = word.toLowerCase();
      if (lower === 'sqrt') { i = j; push({ t: 'sqrt', raw: word }); continue; }
      if (word.length >= 2 && FUNCTION_WORDS.has(lower)) {
        return fail('unsupported_function', `Functions such as "${word}" are not supported.`, i);
      }
      if (word.length >= 2 && (STOP_WORDS.has(lower) || word.length > MAX_LETTER_RUN)) {
        return fail('unexpected_word', `"${word}" looks like a word, not a product of variables.`, i);
      }
      for (let k = 0; k < word.length; k += 1) {
        const ls = i + k;
        let le = ls + 1;
        let sub = null;
        if (k === word.length - 1) {
          const r = readSubscript(src, le);
          if (r.error) return fail('bad_subscript', r.error, le);
          if (r.sub !== null) { sub = r.sub; le = r.end; }
        }
        out.push({ t: 'id', name: word[k], sub, s: ls, e: le, ws: k === 0 ? ws : false });
        if (k === 0) ws = false;
        if (k === word.length - 1) i = le;
      }
      continue;
    }
    if (isGreek(c)) {
      i += 1;
      const r = readSubscript(src, i);
      if (r.error) return fail('bad_subscript', r.error, i);
      let sub = null;
      if (r.sub !== null) { sub = r.sub; i = r.end; }
      push({ t: 'id', name: c, sub });
      continue;
    }
    if (c === 'π') { i += 1; push({ t: 'pi' }); continue; }
    if (Object.prototype.hasOwnProperty.call(VULGAR, c)) {
      const [a, b] = /** @type {Record<string, number[]>} */ (VULGAR)[c];
      i += 1;
      push({ t: 'vul', raw: c, numer: a, denom: b });
      continue;
    }
    if (c in SUPERSCRIPT_DIGITS || c === SUPERSCRIPT_MINUS || c === SUPERSCRIPT_PLUS || c === SUPERSCRIPT_N) {
      let j = i;
      let text = '';
      while (j < n) {
        const d = src[j];
        if (d in SUPERSCRIPT_DIGITS) text += /** @type {Record<string, string>} */ (SUPERSCRIPT_DIGITS)[d];
        else if (d === SUPERSCRIPT_MINUS) text += '-';
        else if (d === SUPERSCRIPT_PLUS) text += '+';
        else if (d === SUPERSCRIPT_N) text += 'n';
        else break;
        j += 1;
      }
      i = j;
      push({ t: 'sup', text });
      continue;
    }
    if (c in SUBSCRIPT_DIGITS) return fail('bad_subscript', 'A subscript must follow a letter.', i);
    if (MINUS_SET.has(c)) { i += 1; push({ t: 'minus', raw: c }); continue; }
    if (c === '+') { i += 1; push({ t: 'plus' }); continue; }
    if (TIMES_SET.has(c)) { i += 1; push({ t: 'times', raw: c }); continue; }
    if (c === '÷') { i += 1; push({ t: 'div', style: 'obelus' }); continue; }
    if (SLASH_SET.has(c)) { i += 1; push({ t: 'div', style: 'slash' }); continue; }
    if (c === '^') { i += 1; push({ t: 'caret' }); continue; }
    if (c === '√') { i += 1; push({ t: 'sqrt', raw: c }); continue; }
    if (c === '%') { i += 1; push({ t: 'pct' }); continue; }
    if (c === '|') { i += 1; push({ t: 'bar' }); continue; }
    if (c === ':') return fail('unsupported_ratio', 'Ratios written with a colon are not supported; write a fraction instead.', i);
    if (c in OPEN) { i += 1; push({ t: 'open', ch: c }); continue; }
    if (c in CLOSE) { i += 1; push({ t: 'close', ch: c }); continue; }
    // relations
    if (c === '=') {
      if (src[i + 1] === '=') i += 1;
      i += 1; push({ t: 'rel', op: '=' }); continue;
    }
    if (c === '!' && src[i + 1] === '=') { i += 2; push({ t: 'rel', op: '≠' }); continue; }
    if (c === '≠') { i += 1; push({ t: 'rel', op: '≠' }); continue; }
    if (c === '<') {
      if (src[i + 1] === '=') { i += 2; push({ t: 'rel', op: '≤' }); continue; }
      i += 1; push({ t: 'rel', op: '<' }); continue;
    }
    if (c === '>') {
      if (src[i + 1] === '=') { i += 2; push({ t: 'rel', op: '≥' }); continue; }
      i += 1; push({ t: 'rel', op: '>' }); continue;
    }
    if (c === '≤' || c === '⩽') { i += 1; push({ t: 'rel', op: '≤' }); continue; }
    if (c === '≥' || c === '⩾') { i += 1; push({ t: 'rel', op: '≥' }); continue; }
    if (c === '≈') { i += 1; push({ t: 'rel', op: '≈' }); continue; }
    if (c === '_') return fail('bad_subscript', 'An underscore must follow a letter and be followed by digits.', i);
    return fail('unexpected_char', `Unexpected character "${c}".`, i);
  }
  return { tokens: out };
}

/**
 * Subscript after a letter: unicode digits or _digits or _{digits}.
 * @param {string} src @param {number} at
 * @returns {{sub: string | null, end: number, error?: string}}
 */
function readSubscript(src, at) {
  let j = at;
  let sub = '';
  while (j < src.length && src[j] in SUBSCRIPT_DIGITS) {
    sub += /** @type {Record<string, string>} */ (SUBSCRIPT_DIGITS)[src[j]];
    j += 1;
  }
  if (sub) return { sub, end: j };
  if (src[at] === '_') {
    j = at + 1;
    let braced = false;
    if (src[j] === '{') { braced = true; j += 1; }
    const ds = j;
    while (j < src.length && isDigit(src[j])) j += 1;
    if (j === ds) return { sub: null, end: at, error: 'A subscript needs one or more digits.' };
    sub = src.slice(ds, j);
    if (braced) {
      if (src[j] !== '}') return { sub: null, end: at, error: 'Unclosed subscript.' };
      j += 1;
    }
    return { sub, end: j };
  }
  return { sub: null, end: at };
}

class ParseFail extends Error {
  /** @param {MathError} err */
  constructor(err) {
    super(err.message);
    this.err = err;
  }
}

class Parser {
  /** @param {Token[]} tokens @param {string} src */
  constructor(tokens, src) {
    this.toks = tokens;
    this.src = src;
    this.p = 0;
    this.depth = 0;
    this.absDepth = 0;
    /** @type {MathError[]} */
    this.warnings = [];
  }

  /** @returns {Token | undefined} */
  peek(o = 0) { return this.toks[this.p + o]; }
  next() { return this.toks[this.p++]; }
  endPos() { return this.toks.length ? this.toks[this.toks.length - 1].e : 0; }

  /** @param {string} code @param {string} message @param {number} [pos] @returns {never} */
  fail(code, message, pos) {
    const t = this.peek();
    throw new ParseFail({ code, message, pos: pos ?? (t ? t.s : this.endPos()) });
  }

  enter() {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) this.fail('too_deep', 'The expression is nested too deeply.');
  }
  leave() { this.depth -= 1; }

  parseStatement() {
    if (!this.toks.length) this.fail('empty', 'There is nothing to read.', 0);
    const first = this.parseExpr();
    /** @type {MathNode[]} */
    const operands = [first];
    /** @type {string[]} */
    const ops = [];
    /** @type {[number, number][]} */
    const ranges = [];
    while (this.peek() && this.peek()?.t === 'rel') {
      const r = /** @type {Token} */ (this.next());
      ops.push(r.op);
      ranges.push([r.s, r.e]);
      if (!this.peek()) this.fail('unexpected_end', 'Something is missing after the relation.', this.endPos());
      operands.push(this.parseExpr());
    }
    const stray = this.peek();
    if (stray) this.fail('unexpected_token', `Unexpected "${this.src.slice(stray.s, stray.e)}".`);
    if (ops.length === 0) return first;
    if (ops.length === 1) {
      return { type: 'rel', op: ops[0], left: operands[0], right: operands[1], opStart: ranges[0][0], opEnd: ranges[0][1], start: operands[0].start, end: operands[1].end };
    }
    return { type: 'chain', operands, ops, opRanges: ranges, start: operands[0].start, end: operands[operands.length - 1].end };
  }

  parseExpr() {
    this.enter();
    let left = this.parseTerm();
    for (;;) {
      const t = this.peek();
      if (!t || (t.t !== 'plus' && t.t !== 'minus')) break;
      this.next();
      if (!this.peek()) this.fail('unexpected_end', 'Something is missing after the operator.', this.endPos());
      const right = this.parseTerm();
      left = { type: t.t === 'plus' ? 'add' : 'sub', left, right, opStart: t.s, opEnd: t.e, start: left.start, end: right.end };
    }
    this.leave();
    return left;
  }

  /** @param {Token | undefined} t */
  startsImplicitOperand(t) {
    if (!t) return false;
    if (t.t === 'id' || t.t === 'pi' || t.t === 'open' || t.t === 'sqrt' || t.t === 'vul') return true;
    if (t.t === 'bar') return this.absDepth === 0;
    return false;
  }

  parseTerm() {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (t.t === 'times' || t.t === 'div') {
        this.next();
        if (!this.peek()) this.fail('unexpected_end', 'Something is missing after the operator.', this.endPos());
        let right = this.parseUnary();
        // After a division sign, a tight integer fraction such as 3/4 is one number (1/2 ÷ 3/4 divides by three quarters), not (1/2 ÷ 3) / 4.
        if (t.t === 'div' && t.style === 'obelus' && right.type === 'num' && right.form === 'int') {
          const sl = this.peek(), dn = this.peek(1);
          if (sl && sl.t === 'div' && sl.style === 'slash' && sl.s === right.end && dn && dn.t === 'num' && dn.form === 'int' && dn.s === sl.e) {
            this.next(); this.next();
            const den = { type: 'num', value: dn.value, raw: dn.raw, form: dn.form, start: dn.s, end: dn.e };
            right = { type: 'div', style: 'slash', left: right, right: den, opStart: sl.s, opEnd: sl.e, start: right.start, end: den.end };
          }
        }
        if (t.t === 'times') left = { type: 'mul', implicit: false, left, right, opStart: t.s, opEnd: t.e, start: left.start, end: right.end };
        else left = { type: 'div', style: t.style, left, right, opStart: t.s, opEnd: t.e, start: left.start, end: right.end };
        continue;
      }
      if (this.startsImplicitOperand(t)) {
        if (left.type === 'div') {
          this.warnings.push({
            code: 'ambiguous_division_implicit',
            message: 'A division followed by a juxtaposed factor is ambiguous; add brackets.',
            pos: left.start,
          });
        }
        const right = this.parseUnary(true);
        left = { type: 'mul', implicit: true, left, right, opStart: left.end, opEnd: right.start, start: left.start, end: right.end };
        continue;
      }
      break;
    }
    return left;
  }

  /** @param {boolean} [noSign] implicit-multiplication operands never begin with a sign */
  parseUnary(noSign = false) {
    const t = this.peek();
    if (!t) this.fail('unexpected_end', 'The expression ends too soon.', this.endPos());
    if (!noSign && (t.t === 'minus' || t.t === 'plus')) {
      this.next();
      this.enter();
      const arg = this.parseUnary();
      this.leave();
      return { type: t.t === 'minus' ? 'neg' : 'pos', arg, start: t.s, end: arg.end };
    }
    return this.parsePower();
  }

  parsePower() {
    let base = this.parsePostfix();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (t.t === 'caret') {
        this.next();
        const right = this.parseExponent();
        base = { type: 'pow', left: base, right, opStart: t.s, opEnd: t.e, start: base.start, end: right.end };
      } else if (t.t === 'sup') {
        this.next();
        const right = this.supNode(t);
        base = { type: 'pow', left: base, right, opStart: t.s, opEnd: t.e, start: base.start, end: t.e };
      } else break;
    }
    return base;
  }

  /** Exponent after ^ : optional sign, then a power chain (right associative). */
  parseExponent() {
    const t = this.peek();
    if (!t) this.fail('unexpected_end', 'An exponent is missing after "^".', this.endPos());
    if (t.t === 'minus' || t.t === 'plus') {
      this.next();
      this.enter();
      const arg = this.parseExponent();
      this.leave();
      return { type: t.t === 'minus' ? 'neg' : 'pos', arg, start: t.s, end: arg.end };
    }
    this.enter();
    const base = this.parsePostfix();
    const nx = this.peek();
    let node = base;
    if (nx && nx.t === 'caret') {
      this.next();
      const right = this.parseExponent();
      node = { type: 'pow', left: base, right, opStart: nx.s, opEnd: nx.e, start: base.start, end: right.end };
    }
    this.leave();
    return node;
  }

  /** @param {Token} t superscript token */
  supNode(t) {
    let text = t.text;
    let sign = '';
    if (text[0] === '-' || text[0] === '+') { sign = text[0]; text = text.slice(1); }
    /** @type {MathNode} */
    let core;
    if (/^[0-9]+$/.test(text)) {
      core = { type: 'num', value: Rational.parse(text), raw: text, form: 'int', start: t.s, end: t.e };
    } else if (text === 'n') {
      core = { type: 'var', name: 'n', sub: null, start: t.s, end: t.e };
    } else {
      this.fail('bad_superscript', 'This superscript is not supported.', t.s);
    }
    if (sign === '-') return { type: 'neg', arg: core, start: t.s, end: t.e };
    if (sign === '+') return { type: 'pos', arg: core, start: t.s, end: t.e };
    return core;
  }

  parsePostfix() {
    let node = this.parseAtom();
    for (;;) {
      const t = this.peek();
      if (t && t.t === 'pct') {
        this.next();
        node = { type: 'percent', arg: node, start: node.start, end: t.e };
        continue;
      }
      break;
    }
    return node;
  }

  parseAtom() {
    const t = this.peek();
    if (!t) this.fail('unexpected_end', 'The expression ends too soon.', this.endPos());
    switch (t.t) {
      case 'num': return this.parseNumber();
      case 'vul': {
        this.next();
        return { type: 'num', value: Rational.of(t.numer, t.denom), raw: t.raw, form: 'vulgar', start: t.s, end: t.e };
      }
      case 'id': {
        this.next();
        const nx = this.peek();
        if (nx && nx.t === 'num' && !nx.ws && t.sub === null) {
          this.fail('ambiguous', `Write "${t.name}_${nx.raw}" for a subscript or put an operator before ${nx.raw}.`, nx.s);
        }
        return { type: 'var', name: t.name, sub: t.sub, start: t.s, end: t.e };
      }
      case 'pi': this.next(); return { type: 'const', name: 'pi', start: t.s, end: t.e };
      case 'open': return this.parseGroup();
      case 'bar': return this.parseAbs();
      case 'sqrt': return this.parseSqrt();
      default:
        this.fail('unexpected_token', `Unexpected "${this.src.slice(t.s, t.e)}".`);
    }
  }

  parseNumber() {
    const t = /** @type {Token} */ (this.next());
    const nx = this.peek();
    /** @param {Token | undefined} n */
    const plainInt = (n) => !!n && n.t === 'num' && n.form === 'int';
    // mixed number: 2 1/3
    if (t.form === 'int' && nx && plainInt(nx) && nx.ws) {
      const slash = this.peek(1);
      const den = this.peek(2);
      if (slash && slash.t === 'div' && slash.style === 'slash' && den && plainInt(den)) {
        this.next(); this.next(); this.next();
        return {
          type: 'mixed', whole: t.value, numer: nx.value, denom: den.value, form: 'ascii',
          raw: this.src.slice(t.s, den.e), start: t.s, end: den.e,
        };
      }
    }
    // 2½ or 2 ½
    if (t.form === 'int' && nx && nx.t === 'vul') {
      this.next();
      return {
        type: 'mixed', whole: t.value, numer: Rational.of(nx.numer), denom: Rational.of(nx.denom), form: 'vulgar',
        raw: this.src.slice(t.s, nx.e), start: t.s, end: nx.e,
      };
    }
    if (nx && nx.t === 'num') {
      this.fail('unexpected_token', 'Two numbers in a row: an operator is missing.', nx.s);
    }
    return { type: 'num', value: t.value, raw: t.raw, form: t.form, start: t.s, end: t.e };
  }

  parseGroup() {
    const open = /** @type {Token} */ (this.next());
    const saved = this.absDepth;
    this.absDepth = 0;
    this.enter();
    if (!this.peek()) this.fail('unclosed_bracket', `The bracket "${open.ch}" is never closed.`, open.s);
    const nx = /** @type {Token} */ (this.peek());
    if (nx.t === 'close') this.fail('unexpected_token', 'Empty brackets.', nx.s);
    const arg = this.parseExpr();
    this.leave();
    this.absDepth = saved;
    const close = this.peek();
    if (!close) this.fail('unclosed_bracket', `The bracket "${open.ch}" is never closed.`, open.s);
    if (close.t === 'rel') this.fail('relation_in_group', 'A relation cannot sit inside brackets.', close.s);
    if (close.t !== 'close') this.fail('unexpected_token', `Unexpected "${this.src.slice(close.s, close.e)}".`);
    if (/** @type {Record<string,string>} */ (CLOSE)[close.ch] !== open.ch) {
      this.fail('mismatched_bracket', `"${open.ch}" is closed by "${close.ch}".`, close.s);
    }
    this.next();
    return { type: 'group', bracket: open.ch, arg, start: open.s, end: close.e };
  }

  parseAbs() {
    const open = /** @type {Token} */ (this.next());
    this.absDepth += 1;
    this.enter();
    if (!this.peek()) this.fail('unclosed_bar', 'The absolute value bar is never closed.', open.s);
    const arg = this.parseExpr();
    this.leave();
    this.absDepth -= 1;
    const close = this.peek();
    if (!close || close.t !== 'bar') this.fail('unclosed_bar', 'The absolute value bar is never closed.', open.s);
    this.next();
    return { type: 'abs', arg, start: open.s, end: close.e };
  }

  parseSqrt() {
    const t = /** @type {Token} */ (this.next());
    const nx = this.peek();
    if (!nx) this.fail('unexpected_end', 'A square root needs something under it.', this.endPos());
    let arg;
    if (nx.t === 'open') arg = this.parseGroup();
    else if (nx.t === 'sqrt') arg = this.parseSqrt();
    else if (nx.t === 'num') {
      this.next();
      arg = { type: 'num', value: nx.value, raw: nx.raw, form: nx.form, start: nx.s, end: nx.e };
    } else if (nx.t === 'vul') {
      this.next();
      arg = { type: 'num', value: Rational.of(nx.numer, nx.denom), raw: nx.raw, form: 'vulgar', start: nx.s, end: nx.e };
    } else if (nx.t === 'id') {
      this.next();
      arg = { type: 'var', name: nx.name, sub: nx.sub, start: nx.s, end: nx.e };
    } else if (nx.t === 'pi') {
      this.next();
      arg = { type: 'const', name: 'pi', start: nx.s, end: nx.e };
    } else {
      this.fail('unexpected_token', 'A square root needs a number, a letter or brackets after it.', nx.s);
    }
    const after = this.peek();
    if (after && (after.t === 'caret' || after.t === 'sup') && arg.type !== 'group') {
      this.fail('ambiguous', 'Write √(x²) or (√x)² with brackets; a power after a root sign is ambiguous.', after.s);
    }
    return { type: 'sqrt', arg, start: t.s, end: arg.end };
  }
}

/**
 * Parse maths text. Never throws.
 * @param {string} source
 * @param {{maxLength?: number}} [opts]
 * @returns {{ok: true, node: MathNode, warnings: MathError[]} | {ok: false, errors: MathError[]}}
 */
export function parseMath(source, opts = {}) {
  if (typeof source !== 'string') {
    return { ok: false, errors: [{ code: 'empty', message: 'Expected text.', pos: 0 }] };
  }
  const max = opts.maxLength ?? MAX_SOURCE_LENGTH;
  if (source.length > max) {
    return { ok: false, errors: [{ code: 'too_long', message: `The expression is longer than ${max} characters.`, pos: max }] };
  }
  const { tokens, error } = tokenize(source);
  if (error) return { ok: false, errors: [error] };
  if (tokens.length === 0) return { ok: false, errors: [{ code: 'empty', message: 'There is nothing to read.', pos: 0 }] };
  const parser = new Parser(tokens, source);
  try {
    const node = parser.parseStatement();
    return { ok: true, node, warnings: parser.warnings };
  } catch (e) {
    if (e instanceof ParseFail) return { ok: false, errors: [e.err] };
    if (e instanceof RangeError) {
      return { ok: false, errors: [{ code: 'too_deep', message: 'The expression is too complex.', pos: 0 }] };
    }
    return { ok: false, errors: [{ code: 'internal', message: 'The expression could not be read.', pos: 0 }] };
  }
}
