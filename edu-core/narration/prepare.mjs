// @ts-check
// Narration preparation: author text -> sentences with a DISPLAY form (subtitles) and a SPOKEN form (what the TTS receives), plus the exact
// token map between the two so subtitles, emphasis and cue markers stay aligned after maths is spoken as words.
//
//   prepareNarration(text, {lang, mathSpeech, mathStyle, deps?}) -> {lang, sentences:[{display, spoken, displayTokens, spokenTokens, cues, mathSpans, warnings}]}
//
// Contract (edu-core/SPEC.md):
//   display        sentence as shown: cue markers removed, `$` delimiters removed, maths symbols KEPT
//   spoken         TTS input: every maths span replaced by its spoken words
//   displayTokens  whitespace tokens of `display`: {text, s0, s1}; s0..s1 (end exclusive) is the slice of `spokenTokens` they produce
//   cues           {id, tokenIndex} from zero-width markers {{cue:name}} placed before a word; tokenIndex indexes displayTokens
//   mathSpans      {source, display, spoken, tokenFrom, tokenTo}; tokenFrom..tokenTo is END-EXCLUSIVE over displayTokens
// With mathSpeech:false spoken === display; only language-aware sentence splitting and tokenising happen (and `$` / cue markers are removed).
//
// The maths module (edu-core/math/index.mjs, another owner) is loaded lazily: a missing module is tolerated until maths is actually requested
// without injected `deps`, so this file works (and is testable) before the maths module exists.
import {getLanguage, normaliseLanguageCode} from '../lang/index.mjs';

/**
 * @typedef {{from:number,to:number,text:string}} Piece
 * @typedef {{findMathSpans:(text:string, opts?:object)=>any[], speakMath:(spanOrSource:any, lang:string, opts?:object)=>{spoken:string, pieces?:Piece[]}}} MathDeps
 */

/** @type {MathDeps|null} */
let defaultMath = null;
/** @type {any} */
let defaultMathError = null;
try {
  // Top-level await keeps prepareNarration synchronous for callers.
  defaultMath = /** @type {MathDeps} */ (await import('../math/index.mjs'));
} catch (e) {
  defaultMathError = e;
}

export class MathUnavailableError extends Error {
  /** @param {any} [cause] */
  constructor(cause) {
    super(`Maths speech was requested but edu-core/math/index.mjs could not be loaded${cause ? `: ${cause.message ?? cause}` : ''}`);
    this.name = 'MathUnavailableError';
    this.code = 'math_unavailable';
  }
}

const CUE_RE = /\{\{cue:([A-Za-z0-9_.-]+)\}\}/g;
const ESC = ''; // stands for an escaped "\$" while the text is processed

/**
 * Explicit maths ranges `$...$` (delimiters included). The content must be non-empty, must not start or end with whitespace and must stay on one
 * line, so prose such as "costs $5 and $6" is not mistaken for maths.
 * @param {string} text
 * @returns {{start:number,end:number,inner:string}[]}
 */
export function findExplicitRanges(text) {
  /** @type {{start:number,end:number,inner:string}[]} */
  const out = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '$') { i++; continue; }
    const j = text.indexOf('$', i + 1);
    const inner = j > i ? text.slice(i + 1, j) : '';
    if (j > i && inner.length && !/^\s|\s$/u.test(inner) && !inner.includes('\n')) { out.push({start: i, end: j + 1, inner}); i = j + 1; } else i++;
  }
  return out;
}

/** Same-length mask of cue markers and explicit maths so sentence splitting cannot cut inside them. @param {string} text */
function maskForSplitting(text) {
  let out = text.replace(/\\\$/g, ESC + ESC).replace(CUE_RE, (m) => 'c'.repeat(m.length));
  const ranges = findExplicitRanges(out);
  for (const r of ranges.reverse()) out = out.slice(0, r.start) + 'm'.repeat(r.end - r.start) + out.slice(r.end);
  return out;
}

/**
 * One raw sentence -> T: cue markers removed, whitespace collapsed, escaped dollars protected, plus cue positions as indexes into T.
 * @param {string} raw
 * @returns {{T:string, cues:{id:string, at:number}[]}}
 */
function extractCues(raw) {
  const collapse = (s) => s.replace(/\\\$/g, ESC).replace(/\s+/gu, ' ');
  /** @type {{id:string, at:number}[]} */
  const cues = [];
  let T = '';
  let last = 0;
  // a cue marker removed from between two spaces must not leave a double space
  const append = (piece) => { T += T.endsWith(' ') ? piece.replace(/^ /, '') : piece; };
  for (const m of raw.matchAll(CUE_RE)) {
    append(collapse(raw.slice(last, m.index)));
    last = m.index + m[0].length;
    if (/^[.,;:!?)\]।॥]/.test(raw.slice(last))) T = T.trimEnd(); // "now {{cue:x}}." must not leave a lone "." token
    cues.push({id: m[1], at: T.length});
  }
  append(collapse(raw.slice(last)));
  const lead = T.length - T.trimStart().length;
  T = T.trim();
  for (const c of cues) c.at = Math.max(0, Math.min(T.length, c.at - lead));
  return {T, cues};
}

/** @param {string} s */
const unescape = (s) => s.split(ESC).join('$');

/**
 * Prepare one sentence. Pure and synchronous.
 * @param {string} raw sentence text as authored (cue markers and `$` may be present)
 * @param {{lang:string, mathSpeech:boolean, mathStyle?:object, math:MathDeps|null}} o
 */
function prepareSentence(raw, o) {
  /** @type {string[]} */
  const warnings = [];
  const {T, cues: cueRaw} = extractCues(raw);

  // ---- segments: reported maths spans (spoken) and explicit `$..$` that stay prose (delimiters stripped)
  /** @typedef {{start:number,end:number,display:string,source:string,speak:boolean,explicit?:boolean}} Seg */
  /** @type {Seg[]} */
  let segs = [];
  const explicit = findExplicitRanges(T);
  if (o.mathSpeech) {
    if (!o.math) throw new MathUnavailableError(defaultMathError);
    let found = [];
    try { found = o.math.findMathSpans(unescape(T), {lang: o.lang}) ?? []; } catch (e) {
      warnings.push(`Maths detection failed (${/** @type {Error} */ (e).message}); the sentence is read as plain text.`);
    }
    for (const s of found) {
      if (!Number.isInteger(s?.start) || !Number.isInteger(s?.end) || s.start < 0 || s.end > T.length || s.end <= s.start) continue;
      let a = s.start, b = s.end;
      if (s.explicit) { // the reported range may or may not include its `$`; take them along so they are removed from the display
        if (T[a] !== '$' && T[a - 1] === '$') a -= 1;
        if (T[b - 1] !== '$' && T[b] === '$') b += 1;
      }
      const display = typeof s.display === 'string' && s.display.length ? s.display : (T[a] === '$' && T[b - 1] === '$' && b - a > 2 ? T.slice(a + 1, b - 1) : T.slice(a, b));
      segs.push({start: a, end: b, display, source: typeof s.source === 'string' ? s.source : display, speak: true, explicit: !!s.explicit});
    }
  }
  segs.sort((x, y) => x.start - y.start);
  segs = segs.reduce((acc, s) => { if (!acc.length || s.start >= acc[acc.length - 1].end) acc.push(s); return acc; }, /** @type {Seg[]} */ ([]));
  for (const e of explicit) { // explicit ranges nobody reported (or maths off): strip the delimiters, keep the text
    if (!segs.some((s) => s.start < e.end && e.start < s.end)) segs.push({start: e.start, end: e.end, display: e.inner, source: e.inner, speak: false});
  }
  segs.sort((x, y) => x.start - y.start);

  // ---- D (display) and S (spoken) with provenance: every UTF-16 unit of S remembers the D range it came from
  let D = '';
  let S = '';
  /** @type {number[]} */ const provLo = [];
  /** @type {number[]} */ const provHi = [];
  /** @type {{tFrom:number,tTo:number,dFrom:number,dTo:number,prose:boolean}[]} */
  const parts = [];
  /** @type {{dFrom:number,dTo:number,spoken:string,source:string,display:string}[]} */
  const mathOut = [];
  const emitS = (str, lo, hi) => { S += str; for (let u = 0; u < str.length; u++) { provLo.push(lo); provHi.push(hi); } };
  const emitProse = (tFrom, tTo) => {
    const dFrom = D.length;
    for (let t = tFrom; t < tTo; t++) { D += T[t]; emitS(T[t], D.length - 1, D.length); }
    parts.push({tFrom, tTo, dFrom, dTo: D.length, prose: true});
  };
  let pos = 0;
  for (const seg of segs) {
    emitProse(pos, seg.start);
    const dFrom = D.length;
    D += seg.display;
    const dTo = D.length;
    parts.push({tFrom: seg.start, tTo: seg.end, dFrom, dTo, prose: false});
    pos = seg.end;
    if (!seg.speak) { // delimiters stripped only
      for (let k = 0; k < seg.display.length; k++) emitS(seg.display[k], dFrom + k, dFrom + k + 1);
      continue;
    }
    let spokenStr = '';
    /** @type {Piece[]} */
    let pieces = [];
    try {
      const r = o.math.speakMath({start: seg.start, end: seg.end, source: seg.source, display: seg.display, explicit: !!seg.explicit}, o.lang, o.mathStyle ? {style: o.mathStyle} : undefined);
      spokenStr = String(r?.spoken ?? '').replace(/\s+/gu, ' ').trim();
      pieces = (r?.pieces ?? []).filter((p) => p && typeof p.text === 'string' && p.text.trim());
    } catch (e) {
      warnings.push(`Maths "${seg.display}" could not be spoken (${/** @type {Error} */ (e).message}); it is read as written.`);
    }
    if (!spokenStr) {
      if (!warnings.some((w) => w.startsWith(`Maths "${seg.display}"`))) warnings.push(`Maths "${seg.display}" has no spoken form; it is read as written.`);
      for (let k = 0; k < seg.display.length; k++) emitS(seg.display[k], dFrom + k, dFrom + k + 1);
      mathOut.push({dFrom, dTo, spoken: seg.display, source: seg.source, display: seg.display});
      continue;
    }
    const piecesOk = pieces.length > 0 && pieces.every((p) => Number.isFinite(p.from) && Number.isFinite(p.to) && p.from >= 0 && p.to >= p.from && p.to <= seg.display.length)
      && pieces.map((p) => p.text.replace(/\s+/gu, ' ').trim()).join(' ') === spokenStr;
    const sStart = S.length;
    if (piecesOk) {
      pieces.forEach((p, idx) => {
        if (idx > 0) emitS(' ', dFrom + p.from, dFrom + p.from);
        emitS(p.text.replace(/\s+/gu, ' ').trim(), dFrom + p.from, dFrom + p.to);
      });
    } else {
      if (pieces.length) warnings.push(`Maths "${seg.display}": the spoken pieces did not add up to the spoken text; the span is timed as one unit.`);
      emitS(spokenStr, dFrom, dTo);
    }
    mathOut.push({dFrom, dTo, spoken: S.slice(sStart), source: seg.source, display: seg.display});
  }
  emitProse(pos, T.length);

  // ---- tokens
  /** @type {{text:string,a:number,b:number}[]} */ const dTok = [];
  for (const m of D.matchAll(/\S+/gu)) dTok.push({text: m[0], a: m.index, b: m.index + m[0].length});
  /** @type {{text:string,a:number,b:number}[]} */ const sTok = [];
  for (const m of S.matchAll(/\S+/gu)) sTok.push({text: m[0], a: m.index, b: m.index + m[0].length});

  /** display token containing char `idx`, else the next token; dTok.length when past the end */
  const tokenAt = (idx) => { for (let t = 0; t < dTok.length; t++) if (idx < dTok[t].b) return t; return dTok.length; };

  const assigned = sTok.map((st) => {
    let lo = Infinity, hi = -Infinity;
    for (let u = st.a; u < st.b; u++) { lo = Math.min(lo, provLo[u]); hi = Math.max(hi, provHi[u]); }
    let at = lo;
    if (hi > lo) { while (at < hi && /\s/u.test(D[at] ?? ' ')) at++; if (at >= hi) at = lo; } // first visible char of the source range
    else if (lo > 0 && /\S/u.test(D[lo - 1] ?? ' ')) at = lo - 1; // zero-width piece: belongs to what precedes it
    return Math.min(tokenAt(at), Math.max(0, dTok.length - 1));
  });
  let reordered = false;
  for (let k = 1; k < assigned.length; k++) if (assigned[k] < assigned[k - 1]) { assigned[k] = assigned[k - 1]; reordered = true; }
  if (reordered) warnings.push('The spoken order of a maths span differs from its written order; the affected display tokens are timed together.');

  const displayTokens = dTok.map((t) => ({text: unescape(t.text), s0: 0, s1: 0}));
  let k = 0;
  for (let i = 0; i < displayTokens.length; i++) {
    displayTokens[i].s0 = k;
    while (k < sTok.length && assigned[k] === i) k++;
    displayTokens[i].s1 = k;
  }

  // ---- cues and maths spans: T index -> D index -> display token
  const tToD = (ti) => {
    for (const p of parts) {
      if (ti < p.tFrom || ti > p.tTo) continue;
      if (p.prose) return p.dFrom + (ti - p.tFrom);
      return ti <= p.tFrom ? p.dFrom : (ti >= p.tTo ? p.dTo : p.dFrom);
    }
    return D.length;
  };
  const cues = cueRaw.map((c) => {
    let tokenIndex = tokenAt(tToD(c.at));
    if (tokenIndex >= dTok.length) { tokenIndex = Math.max(0, dTok.length - 1); warnings.push(`Cue "${c.id}" is at the end of the sentence; it is attached to the last word.`); }
    return {id: c.id, tokenIndex};
  });
  const mathSpans = mathOut.map((m) => {
    const first = Math.min(tokenAt(m.dFrom), Math.max(0, dTok.length - 1));
    let last = first;
    for (let t = first; t < dTok.length && dTok[t].a < m.dTo; t++) last = t;
    return {source: unescape(m.source), display: unescape(m.display), spoken: unescape(m.spoken), tokenFrom: first, tokenTo: last + 1};
  });

  return {display: unescape(D.trim()), spoken: unescape(S.trim()), displayTokens, spokenTokens: sTok.map((t) => unescape(t.text)), cues, mathSpans, warnings};
}

/**
 * @param {string} text
 * @param {{lang?:string, mathSpeech?:boolean, mathStyle?:object, deps?:MathDeps}} [opts]
 */
export function prepareNarration(text, opts = {}) {
  const lang = normaliseLanguageCode(opts.lang);
  const adapter = getLanguage(lang);
  const mathSpeech = !!opts.mathSpeech;
  const math = opts.deps ?? defaultMath;
  if (mathSpeech && !math) throw new MathUnavailableError(defaultMathError);

  const src = adapter.normalise(String(text ?? ''));
  const spans = adapter.splitSentenceSpans(maskForSplitting(src));
  /** @type {ReturnType<typeof prepareSentence>[]} */
  const sentences = [];
  /** @type {string[]} */
  let carry = [];
  for (const {start, end} of spans) {
    const prepared = prepareSentence(src.slice(start, end), {lang, mathSpeech, mathStyle: opts.mathStyle, math});
    if (!prepared.display) { // a "sentence" that is only cue markers: hand them to the next sentence
      carry.push(...prepared.cues.map((c) => c.id));
      continue;
    }
    if (carry.length) { prepared.cues.unshift(...carry.map((id) => ({id, tokenIndex: 0}))); carry = []; }
    sentences.push(prepared);
  }
  if (carry.length && sentences.length) {
    const last = sentences[sentences.length - 1];
    for (const id of carry) last.cues.push({id, tokenIndex: Math.max(0, last.displayTokens.length - 1)});
    last.warnings.push('Cue markers after the last sentence were attached to its last word.');
  }
  return {lang, sentences};
}

export default prepareNarration;
