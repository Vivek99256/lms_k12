// Test double for the maths module: just enough of findMathSpans/speakMath to exercise prepareNarration without edu-core/math.
// It follows the SPEC contract (UTF-16 offsets, `pieces` with from/to into span.display, spoken === pieces joined by one space).
// It is deliberately simple and is NOT the maths module: the real module is exercised separately once it exists.
const NUM = String.raw`(?:\d+(?:\.\d+)?)`;
const TERM = String.raw`(?:[-−]?${NUM}(?:\/${NUM})?|[a-z]\^\d)`;
const RUN = new RegExp(String.raw`${TERM}(?:[ ]*(?:[+×=]|[-−](?=\s))[ ]*${TERM})*`, 'g');

export function findMathSpans(text) {
  /** @type {any[]} */
  const spans = [];
  for (const m of text.matchAll(/\$([^$\s](?:[^$]*[^$\s])?)\$/g)) spans.push({start: m.index, end: m.index + m[0].length, source: m[1], display: m[1], explicit: true, kind: 'expression'});
  // automatic detection is conservative: the run needs an operator (or a fraction / unary minus) and a digit
  for (const m of text.matchAll(RUN)) {
    const s = m[0].trimEnd();
    if (!/[+×=]|^[-−]\d|\s[-−]\d|\d\/\d|\^/.test(s) || !/\d/.test(s)) continue;
    const start = m.index, end = m.index + s.length;
    if (spans.some((x) => start < x.end && x.start < end)) continue;
    spans.push({start, end, source: s, display: s, explicit: false, kind: 'expression'});
  }
  return spans.sort((a, b) => a.start - b.start);
}

const WORD = {'+': 'plus', '=': 'equals', '×': 'times', '/': 'over', '²': 'squared', '^': 'to the power', '−': 'minus'};
export function speakMath(span, lang) {
  const src = typeof span === 'string' ? span : span.display;
  /** @type {{from:number,to:number,text:string}[]} */
  const pieces = [];
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (/\s/.test(c)) continue;
    if (/\d/.test(c)) { let j = i; while (j < src.length && /[\d.]/.test(src[j])) j++; pieces.push({from: i, to: j, text: src.slice(i, j)}); i = j - 1; continue; }
    if (c === '-') { pieces.push({from: i, to: i + 1, text: 'minus'}); continue; }
    if (WORD[c]) { pieces.push({from: i, to: i + 1, text: lang === 'hi-IN' && c === '+' ? 'जमा' : WORD[c]}); continue; }
    if (/[a-z]/i.test(c)) { pieces.push({from: i, to: i + 1, text: ({x: 'ex', y: 'why'})[c] ?? c}); continue; }
  }
  return {spoken: pieces.map((p) => p.text).join(' '), pieces};
}
