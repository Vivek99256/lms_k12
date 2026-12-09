// @ts-check
// Maths -> spoken words. Language data lives in lexicon/*.mjs; this file is generic.
//
// Lexicon shape (see lexicon/en.mjs for a complete example):
//   code, name, review?: {status, note}
//   style:      {fraction: 'ordinal'|'by'|'over', minus: 'minus'|'negative', times: 'times'|'into'|'multiplied by', brackets: 'auto'|'always'|'never'}
//   words:      {point, sub, pi, open, close}
//   minus:      {minus, negative}            word per style.minus
//   times:      {times, into, 'multiplied by'}
//   letters:    {a: 'ay', ...}               Latin letter names, spelled phonetically
//   greek:      {'α': 'alpha', ...}     lower-case Greek letter names (upper-case adds words.capital)
//   denominators: {2: [singular, plural], ...} | null   ordinal fraction words
//   templates:  {add, sub, mul, mulImplicit, div, over, pow, square, cube, sqrt, sqrtCompound, abs, absCompound,
//                neg, pos, percent, mixed, fractionBy, fractionOver, fractionOrdinal, rel: {...}, relJoin}
// Template placeholders: {a} {b} (operands), {w} {f} (mixed number), {n} {d} (fraction), {dw} (denominator word),
// {minus} {times} (resolved from style). {a!} forces spoken brackets around a compound operand.

import { parseMath } from './parse.mjs';
import { unwrap, varKey } from './ast.mjs';

/** @typedef {import('./ast.mjs').MathNode} MathNode */
/** @typedef {{from: number, to: number, text: string}} Piece */

export class UnsupportedMathLanguageError extends Error {
  /** @param {string} lang @param {string[]} supported */
  constructor(lang, supported) {
    super(`Unsupported language "${lang}". Supported for maths speech: ${supported.join(', ')}.`);
    this.name = 'UnsupportedLanguageError';
    this.language = lang;
  }
}

/** @type {Map<string, any>} */
const registry = new Map();
const ALIASES = new Map([['english', 'en'], ['hindi', 'hi'], ['gujarati', 'gu']]);

/** @param {unknown} v @returns {unknown} */
function nfcDeep(v) {
  if (typeof v === 'string') return v.normalize('NFC');
  if (Array.isArray(v)) return v.map(nfcDeep);
  if (v && typeof v === 'object') {
    /** @type {Record<string, unknown>} */
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k.normalize('NFC')] = nfcDeep(x);
    return o;
  }
  return v;
}

const REQUIRED_TEMPLATES = ['add', 'sub', 'mul', 'mulImplicit', 'div', 'over', 'pow', 'square', 'cube', 'sqrt', 'sqrtCompound', 'abs', 'absCompound', 'neg', 'pos', 'percent', 'mixed', 'fractionBy', 'fractionOver', 'rel', 'relJoin'];

/**
 * Register (or replace) the maths lexicon for a language code such as 'hi-IN'.
 * @param {string} code @param {any} lexicon
 */
export function registerMathLexicon(code, lexicon) {
  if (typeof code !== 'string' || !code.trim()) throw new TypeError('registerMathLexicon: a language code is required');
  if (!lexicon || typeof lexicon !== 'object') throw new TypeError('registerMathLexicon: a lexicon object is required');
  const lex = /** @type {any} */ (nfcDeep(lexicon));
  for (const k of ['style', 'words', 'letters', 'templates']) {
    if (!lex[k] || typeof lex[k] !== 'object') throw new TypeError(`registerMathLexicon: missing "${k}"`);
  }
  for (const k of REQUIRED_TEMPLATES) {
    if (lex.templates[k] === undefined) throw new TypeError(`registerMathLexicon: missing template "${k}"`);
  }
  for (const k of ['point', 'sub', 'pi', 'open', 'close']) {
    if (typeof lex.words[k] !== 'string') throw new TypeError(`registerMathLexicon: missing word "${k}"`);
  }
  const key = code.trim().toLowerCase().replace(/_/g, '-');
  lex.code = lex.code ?? code;
  registry.set(key, lex);
  const primary = key.split('-')[0];
  if (primary !== key && !registry.has(primary)) registry.set(primary, lex);
}

/** @param {string} lang */
export function getMathLexicon(lang) {
  let key = String(lang ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (ALIASES.has(key)) key = /** @type {string} */ (ALIASES.get(key));
  const lex = registry.get(key) ?? registry.get(key.split('-')[0]);
  if (!lex) throw new UnsupportedMathLanguageError(String(lang), supportedMathLanguages());
  return lex;
}

export function supportedMathLanguages() {
  return [...new Set([...registry.values()].map((l) => l.code))];
}

// ------------------------------------------------------------------ rendering

/** Precedence class used to decide where spoken brackets are needed. @param {MathNode} n */
function prec(n) {
  switch (n.type) {
    case 'add': case 'sub': return 1;
    case 'mul': case 'div': return 2;
    case 'neg': case 'pos': return 3;
    case 'pow': return 4;
    default: return 5;
  }
}

/** @param {MathNode} n */
function isIntLit(n) { return n.type === 'num' && n.form === 'int'; }

/** a/b with integer literals (numerator may carry a unary minus). @param {MathNode} n */
function isLiteralFraction(n) {
  if (n.type !== 'div' || n.style === 'obelus') return false;
  const l = n.left.type === 'neg' ? n.left.arg : n.left;
  return isIntLit(l) && isIntLit(n.right) && n.right.value.num > 0n;
}

/** @param {MathNode} n */
function isLetterLed(n) {
  if (n.type === 'var' || n.type === 'const') return true;
  if (n.type === 'pow') return isLetterLed(n.left);
  if (n.type === 'percent') return isLetterLed(n.arg);
  return false;
}

/** Operand that reads without a closing phrase. @param {MathNode} n */
function isSimpleOperand(n) {
  const u = unwrap(n);
  if (u.type === 'neg' || u.type === 'pos') return isSimpleOperand(u.arg);
  return u.type === 'num' || u.type === 'var' || u.type === 'const' || isLiteralFraction(u);
}

/**
 * Do the user's brackets around `inner` change the meaning in this position?
 * @param {MathNode} inner @param {string} role
 */
function bracketsNeeded(inner, role) {
  const p = prec(inner);
  const atomLike = inner.type === 'num' || inner.type === 'var' || inner.type === 'const' || inner.type === 'abs' || isLiteralFraction(inner);
  switch (role) {
    case 'mulL': case 'divL': return p < 2;
    case 'mulR': return p < 2;
    case 'divR': return p <= 2 && !isLiteralFraction(inner);
    case 'subR': return p === 1;
    case 'powBase': return !atomLike;
    case 'powExp': return !(atomLike || (inner.type === 'neg' && isSimpleOperand(inner.arg)));
    case 'negArg': return p === 1;
    case 'percentArg': return p <= 2 && !isLiteralFraction(inner);
    case 'fracPart': return p < 5;
    default: return false;
  }
}

class Speaker {
  /** @param {any} lex @param {string} src @param {Record<string, string>} style */
  constructor(lex, src, style) {
    this.lex = lex;
    this.src = src;
    this.style = style;
  }

  /** @param {string} text @param {number} from @param {number} to @returns {Piece[]} */
  lit(text, from, to) {
    const t = text.replace(/\s+/g, ' ').trim();
    return t ? [{ from, to, text: t }] : [];
  }

  /**
   * @param {string} tpl
   * @param {Record<string, Piece[]>} args
   * @param {[number, number]} op range for literal words
   * @param {[number, number]} [close] range for literal words after the last operand
   * @returns {Piece[]}
   */
  fill(tpl, args, op, close) {
    const toks = tpl.split(' ').filter(Boolean);
    let lastArg = -1;
    toks.forEach((t, i) => {
      const m = /^\{([a-z]+)(!?)\}$/.exec(t);
      if (m && args[m[1]]) lastArg = i;
    });
    /** @type {Piece[]} */
    const out = [];
    /** @type {string[]} */
    let buf = [];
    let bufRange = op;
    const flush = () => {
      if (buf.length) out.push(...this.lit(buf.join(' '), bufRange[0], bufRange[1]));
      buf = [];
    };
    toks.forEach((t, i) => {
      const m = /^\{([a-z]+)(!?)\}$/.exec(t);
      if (m && args[m[1]]) {
        flush();
        out.push(...args[m[1]]);
        return;
      }
      if (buf.length === 0) bufRange = i > lastArg && lastArg >= 0 && close ? close : op;
      buf.push(t);
    });
    flush();
    return out;
  }

  /** Fraction of two digit strings. @param {string} n @param {string} d @param {Piece[]} np @param {Piece[]} dp @param {[number, number]} op */
  fraction(n, d, np, dp, op) {
    const lex = this.lex;
    const t = lex.templates;
    let mode = this.style.fraction;
    const dens = lex.denominators;
    const di = Number(d);
    if (mode === 'ordinal' && !(dens && dens[di] && /^\d{1,2}$/.test(d))) mode = 'over';
    if (mode === 'ordinal' && n.length > 6) mode = 'over';
    if (mode === 'ordinal') {
      const forms = dens[di];
      const plural = n !== '1';
      return this.fill(t.fractionOrdinal ?? '{n} {dw}', { n: np, dw: this.lit(plural ? forms[1] : forms[0], dp[0]?.from ?? op[0], dp[0]?.to ?? op[1]) }, op);
    }
    return this.fill(mode === 'by' ? t.fractionBy : t.fractionOver, { n: np, d: dp }, op);
  }

  /** @param {MathNode} n */
  numberPieces(n) {
    const lex = this.lex;
    const { start, end } = n;
    const raw = n.raw ?? '';
    if (n.form === 'vulgar') {
      return this.fraction(String(n.value.num), String(n.value.den), this.lit(String(n.value.num), start, end), this.lit(String(n.value.den), start, end), [start, end]);
    }
    if (n.form === 'decimal') {
      const dot = raw.indexOf('.');
      const intPart = raw.slice(0, dot);
      const frac = raw.slice(dot + 1);
      /** @type {Piece[]} */
      const out = [];
      out.push(...this.lit(intPart === '' ? '0' : intPart, start, start + dot));
      out.push(...this.lit(lex.words.point, start + dot, start + dot + 1));
      for (let i = 0; i < frac.length; i += 1) out.push(...this.lit(frac[i], start + dot + 1 + i, start + dot + 2 + i));
      return out;
    }
    return this.lit(raw, start, end);
  }

  /** @param {MathNode} n */
  letterPieces(n) {
    const lex = this.lex;
    const name = n.name;
    /** @type {string} */
    let word;
    if (/^[a-zA-Z]$/.test(name)) word = lex.letters[name.toLowerCase()] ?? name;
    else {
      const lower = name.toLowerCase();
      const base = lex.greek?.[lower] ?? lower;
      word = lower === name ? base : `${lex.words.capital ?? ''} ${base}`;
    }
    const out = this.lit(word, n.start, n.end);
    if (n.sub) out.push(...this.lit(lex.words.sub, n.start + 1, n.end), ...this.lit(n.sub, n.start + 1, n.end));
    return out;
  }

  /**
   * Speak `node` placed in `role` of its parent. Groups are opened or dropped here.
   * @param {MathNode} node @param {string} role @returns {Piece[]}
   */
  operand(node, role) {
    if (node.type !== 'group') return this.speak(node);
    const mode = this.style.brackets;
    const inner = unwrap(node);
    const need = mode === 'always' ? true : mode === 'never' ? false : bracketsNeeded(inner, role);
    const body = this.speak(node.arg);
    if (!need) return body;
    return this.wrap(node, body);
  }

  /** @param {MathNode} node @param {Piece[]} body */
  wrap(node, body) {
    const w = this.lex.words;
    return [...this.lit(w.open, node.start, node.start + 1), ...body, ...this.lit(w.close, node.end - 1, node.end)];
  }

  /** @param {MathNode} node @returns {Piece[]} */
  speak(node) {
    const lex = this.lex;
    const t = lex.templates;
    switch (node.type) {
      case 'num': return this.numberPieces(node);
      case 'var': return this.letterPieces(node);
      case 'const': return this.lit(lex.words.pi, node.start, node.end);
      case 'group': return this.operand(node, 'top');
      case 'neg': {
        const op = /** @type {[number, number]} */ ([node.start, node.start + 1]);
        // after a binary minus the sign is spoken as the other word ("5 minus negative 3") when both would otherwise be the same word
        const clash = this.afterBinaryMinus && t.sub.split(/\s+/).includes(lex.minus.minus) && lex.minus.negative;
        const word = clash ? lex.minus.negative : (lex.minus[this.style.minus] ?? lex.minus.minus);
        return this.fill(t.neg.replace('{minus}', word), { a: this.operand(node.arg, 'negArg') }, op);
      }
      case 'pos': {
        const op = /** @type {[number, number]} */ ([node.start, node.start + 1]);
        return this.fill(t.pos, { a: this.operand(node.arg, 'negArg') }, op);
      }
      case 'add': {
        const op = /** @type {[number, number]} */ ([node.opStart, node.opEnd]);
        return this.fill(t.add, { a: this.operand(node.left, 'addL'), b: this.operand(node.right, 'addR') }, op);
      }
      case 'sub': {
        const op = /** @type {[number, number]} */ ([node.opStart, node.opEnd]);
        const left = this.operand(node.left, 'subL');
        const prev = this.afterBinaryMinus;
        this.afterBinaryMinus = unwrap(node.right).type === 'neg';
        const right = this.operand(node.right, 'subR');
        this.afterBinaryMinus = prev;
        return this.fill(t.sub, { a: left, b: right }, op);
      }
      case 'mul': return this.speakMul(node);
      case 'div': return this.speakDiv(node);
      case 'pow': return this.speakPow(node);
      case 'sqrt': return this.speakRoot(node, 'sqrt');
      case 'abs': return this.speakRoot(node, 'abs');
      case 'percent': {
        const op = /** @type {[number, number]} */ ([node.end - 1, node.end]);
        return this.fill(t.percent, { a: this.operand(node.arg, 'percentArg') }, op);
      }
      case 'mixed': return this.speakMixed(node);
      case 'rel': return this.speakRelPair(node.op, node.left, node.right, [node.opStart, node.opEnd]);
      case 'chain': {
        /** @type {Piece[]} */
        const out = [];
        node.ops.forEach((op, i) => {
          if (i > 0) out.push(...this.lit(t.relJoin, node.opRanges[i][0], node.opRanges[i][0]));
          out.push(...this.speakRelPair(op, node.operands[i], node.operands[i + 1], node.opRanges[i]));
        });
        return out;
      }
      default: return [];
    }
  }

  /** @param {string} op @param {MathNode} l @param {MathNode} r @param {[number, number]} range */
  speakRelPair(op, l, r, range) {
    const tpl = this.lex.templates.rel[op] ?? this.lex.templates.rel['='];
    return this.fill(tpl, { a: this.operand(l, 'top'), b: this.operand(r, 'top') }, range);
  }

  /** @param {MathNode} node */
  speakMul(node) {
    const t = this.lex.templates;
    const op = /** @type {[number, number]} */ ([node.opStart, node.opEnd]);
    const left = node.left;
    const right = node.right;
    const a = this.operand(left, 'mulL');
    const b = this.operand(right, 'mulR');
    if (node.implicit && left.type !== 'group' && isLetterLed(unwrap(right)) && right.type !== 'group') {
      return this.fill(t.mulImplicit, { a, b }, op);
    }
    const word = this.lex.times[this.style.times] ?? this.lex.times.times;
    return this.fill(t.mul.replace('{times}', word), { a, b }, op);
  }

  /** @param {MathNode} node */
  speakDiv(node) {
    const t = this.lex.templates;
    const op = /** @type {[number, number]} */ ([node.opStart, node.opEnd]);
    if (isLiteralFraction(node)) {
      const negative = node.left.type === 'neg';
      const nNode = negative ? node.left.arg : node.left;
      const nPieces = this.lit(nNode.raw, nNode.start, nNode.end);
      const dPieces = this.lit(node.right.raw, node.right.start, node.right.end);
      const frac = this.fraction(nNode.raw, node.right.raw, nPieces, dPieces, op);
      if (!negative) return frac;
      const word = this.lex.minus[this.style.minus] ?? this.lex.minus.minus;
      return this.fill(t.neg.replace('{minus}', word), { a: frac }, [node.left.start, node.left.start + 1]);
    }
    const a = this.operand(node.left, 'divL');
    const b = this.operand(node.right, 'divR');
    if (node.style === 'obelus') return this.fill(t.div, { a, b }, op);
    // a slash with compound operands: always bracket compound sides so "over" cannot be misheard
    return this.fill(t.over, { a: this.forceCompound(node.left, a), b: this.forceCompound(node.right, b) }, op);
  }

  /** Slash division reads "a over b": a bracketed sum must keep its brackets. @param {MathNode} orig @param {Piece[]} pieces */
  forceCompound(orig, pieces) {
    if (this.style.brackets === 'never') return pieces;
    if (orig.type === 'group') {
      const inner = unwrap(orig);
      if (prec(inner) <= 2 && !isLiteralFraction(inner) && pieces[0]?.text !== this.lex.words.open) return this.wrap(orig, pieces);
    }
    return pieces;
  }

  /** @param {MathNode} node */
  speakPow(node) {
    const t = this.lex.templates;
    const op = /** @type {[number, number]} */ ([node.opStart, node.opEnd]);
    const base = this.operand(node.left, 'powBase');
    const e = node.right;
    if (isIntLit(e) && e.raw === '2') return this.fill(t.square, { a: base }, op);
    if (isIntLit(e) && e.raw === '3') return this.fill(t.cube, { a: base }, op);
    return this.fill(t.pow, { a: base, b: this.operand(e, 'powExp') }, op);
  }

  /** @param {MathNode} node @param {'sqrt'|'abs'} kind */
  speakRoot(node, kind) {
    const t = this.lex.templates;
    const simple = isSimpleOperand(node.arg);
    const compoundKey = kind === 'sqrt' ? 'sqrtCompound' : 'absCompound';
    const tpl = simple ? t[kind] : t[compoundKey];
    const first = this.src.slice(node.start, node.start + 4).toLowerCase() === 'sqrt' ? 4 : 1;
    const op = /** @type {[number, number]} */ ([node.start, node.start + first]);
    const close = /** @type {[number, number]} */ ([node.end - 1, node.end]);
    let body = this.speak(node.arg.type === 'group' ? node.arg.arg : node.arg);
    // a postfix word ("{a!}") needs the operand fenced so the scope of the root is clear
    if (!simple && /\{a!\}/.test(tpl) && this.style.brackets !== 'never') {
      const wrapper = node.arg.type === 'group' ? node.arg : { start: node.arg.start, end: node.arg.end };
      body = this.wrap(/** @type {MathNode} */ (wrapper), body);
    }
    return this.fill(tpl, { a: body }, op, kind === 'abs' ? close : op);
  }

  /** @param {MathNode} node */
  speakMixed(node) {
    const t = this.lex.templates;
    const raw = node.raw ?? '';
    const whole = String(node.whole);
    const wp = this.lit(whole, node.start, node.start + whole.length);
    let fp;
    if (node.form === 'vulgar') {
      fp = this.fraction(String(node.numer), String(node.denom), this.lit(String(node.numer), node.end - 1, node.end), this.lit(String(node.denom), node.end - 1, node.end), [node.end - 1, node.end]);
    } else {
      const m = /^(\d+)(\s+)(\d+)(\s*)\/(\s*)(\d+)$/.exec(raw);
      const base = node.start;
      const ns = m ? base + m[1].length + m[2].length : node.start;
      const ne = m ? ns + m[3].length : node.end;
      const ds = m ? ne + m[4].length + 1 + m[5].length : node.start;
      const de = m ? ds + m[6].length : node.end;
      fp = this.fraction(String(node.numer), String(node.denom), this.lit(String(node.numer), ns, ne), this.lit(String(node.denom), ds, de), [ne, ds]);
    }
    return this.fill(t.mixed, { w: wp, f: fp }, [node.start + whole.length, node.start + whole.length]);
  }
}

/** @param {Record<string, string>} lexStyle @param {Record<string, string> | undefined} override */
function resolveStyle(lexStyle, override) {
  const allowed = {
    fraction: ['ordinal', 'by', 'over'],
    minus: ['minus', 'negative'],
    times: ['times', 'into', 'multiplied by'],
    brackets: ['auto', 'always', 'never'],
  };
  /** @type {Record<string, string>} */
  const out = { ...lexStyle };
  for (const [k, vals] of Object.entries(allowed)) {
    const v = override?.[k];
    if (typeof v === 'string' && vals.includes(v)) out[k] = v;
  }
  return out;
}

/**
 * Spoken form of a piece of maths.
 * @param {string | {source?: string, display?: string}} spanOrSource  maths text or a span from findMathSpans
 * @param {string} lang  'en', 'hi-IN', 'gu' ... (throws UnsupportedLanguageError for an unknown language)
 * @param {{style?: Record<string, string>}} [opts]
 * @returns {{ok: boolean, spoken: string, pieces: Piece[], lang: string, review?: {status: string, note: string}, errors?: import('./ast.mjs').MathError[]}}
 */
export function speakMath(spanOrSource, lang, opts = {}) {
  const lex = getMathLexicon(lang);
  const source = typeof spanOrSource === 'string' ? spanOrSource : String(spanOrSource?.source ?? spanOrSource?.display ?? '');
  const parsed = parseMath(source);
  /** @type {{ok: boolean, spoken: string, pieces: Piece[], lang: string, review?: any, errors?: any}} */
  const base = { ok: false, spoken: '', pieces: [], lang: lex.code };
  if (lex.review) base.review = lex.review;
  if (!parsed.ok) return { ...base, errors: parsed.errors };
  const speaker = new Speaker(lex, source, resolveStyle(lex.style, opts.style));
  const pieces = speaker.speak(parsed.node).filter((p) => p.text);
  const spoken = pieces.map((p) => p.text).join(' ');
  return { ...base, ok: true, spoken, pieces };
}

export { varKey };
