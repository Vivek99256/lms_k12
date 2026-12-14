// @ts-check
// Language-parameterised sentence boundary detection. Abbreviations, terminators and sentence-opening words are DATA supplied by each adapter.
// Rules (a boundary is a terminator run followed by whitespace or the end of the text):
//   - `? ! । ॥` (per language) always end a sentence.
//   - `.` ends a sentence unless it is: a decimal point (never followed by whitespace, so never a candidate), a known abbreviation
//     (Dr. Mr. Fig. No. ...), a dotted abbreviation (e.g. i.e. ગુ.સા.અ.), a single-letter initial (A. Kumar), or a list number at the start of a sentence (1. Add ...).
//   - Closing quotes/brackets after a terminator stay with the sentence.

/**
 * @typedef {Object} SentenceConfig
 * @property {string} terminators            characters that can end a sentence, e.g. ".?!"
 * @property {string[]} strongTerminators    those that always end it (`?`, `!`, danda); the rest need the abbreviation checks
 * @property {Record<string,'always'|'digit'|'lower'>} abbreviations
 *   lower-case abbreviation WITHOUT its final dot -> 'always' (never a boundary), 'digit' (not a boundary when the next token starts with a digit),
 *   'lower' (not a boundary when the next token starts with a lower-case letter or digit)
 * @property {string[]} [sentenceStarters]   lower-cased words that open a sentence; lets "point A. Then" split while "A. Kumar" does not
 * @property {boolean} [cased]               the script has upper/lower case (Latin); enables the capital-letter checks
 */

const CLOSERS = new Set(['"', '”', '’', "'", ')', ']', '}', '»', '”', '』', '」']);
const isSpace = (c) => c === undefined || /\s/u.test(c);

/**
 * @param {string} text
 * @param {SentenceConfig} cfg
 * @returns {{start:number,end:number}[]}   half-open UTF-16 ranges into `text` (whitespace trimmed)
 */
export function splitSentenceSpans(text, cfg) {
  const term = new Set([...cfg.terminators]);
  const strong = new Set(cfg.strongTerminators);
  /** @type {{start:number,end:number}[]} */
  const out = [];
  let start = 0;
  const push = (a, b) => {
    while (a < b && /\s/u.test(text[a])) a++;
    while (b > a && /\s/u.test(text[b - 1])) b--;
    if (b > a) out.push({start: a, end: b});
  };
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (!term.has(c)) { i++; continue; }
    // consume the run of terminators and closing quotes/brackets
    let j = i;
    while (j < n && term.has(text[j])) j++;
    const runEnd = j;
    while (j < n && CLOSERS.has(text[j])) j++;
    if (j < n && !isSpace(text[j])) { i = runEnd; continue; } // "2.5", "www.x.com", "a.b": not a boundary
    // next token (after whitespace)
    let k = j;
    while (k < n && /\s/u.test(text[k])) k++;
    const rest = text.slice(k);
    const nextTok = rest.split(/\s+/, 1)[0] ?? '';
    const run = text.slice(i, runEnd);
    const hasStrong = [...run].some((ch) => strong.has(ch));
    if (hasStrong || j >= n) { push(start, j); start = j; i = j; continue; }
    // only '.'/'…' style terminators from here
    const dots = run.length;
    // the token that ends at this dot, e.g. "Dr", "e.g", "A", "1"
    let b = i;
    while (b > start && !/\s/u.test(text[b - 1])) b--;
    const tok = text.slice(b, i); // without the dot run
    const isFirstToken = text.slice(start, b).trim() === '';
    if (dots === 1 && isBoundaryBlocked(tok, nextTok, isFirstToken, cfg)) { i = runEnd; continue; }
    if (dots >= 2 && cfg.cased && /^\p{Ll}/u.test(nextTok)) { i = runEnd; continue; } // "wait... then" continues
    push(start, j); start = j; i = j;
  }
  if (start < n) push(start, n);
  return out;
}

/** @param {string} tok @param {string} nextTok @param {boolean} first @param {SentenceConfig} cfg */
function isBoundaryBlocked(tok, nextTok, first, cfg) {
  const lower = tok.toLowerCase();
  const startsUpper = (s) => cfg.cased ? /^[\p{Lu}\p{Lt}]/u.test(s.replace(/^[("'“‘[]+/u, '')) : true;
  const startsLowerOrDigit = (s) => /^[\p{Ll}\p{Nd}]/u.test(s.replace(/^[("'“‘[]+/u, ''));
  // list number at the start of a sentence: "1. Add the ..."
  if (first && /^\(?\p{Nd}{1,3}\)?$/u.test(tok)) return true;
  // explicit abbreviations
  const kind = cfg.abbreviations[lower];
  if (kind === 'always') return true;
  if (kind === 'digit') return /^\p{Nd}/u.test(nextTok);
  if (kind === 'lower') return startsLowerOrDigit(nextTok);
  // dotted abbreviation: letters.letters  (e.g  i.e  U.S  ગુ.સા.અ)
  if (/^(?:[\p{L}\p{M}]{1,3}\.)+[\p{L}\p{M}]{1,3}$/u.test(tok)) {
    if (cfg.abbreviations[lower] === undefined && cfg.cased && startsUpper(nextTok)) return false; // "... in the U.S. The next"
    return true;
  }
  // single-letter initial (cased scripts only: in Hindi/Gujarati a lone consonant plus a vowel sign such as है/છે is a whole word that ends sentences).
  // A capital letter followed by a known sentence opener ("point A. Then") is a sentence end.
  if (cfg.cased && /^\p{L}$/u.test(tok)) {
    if (/^\p{Lu}$/u.test(tok) && cfg.sentenceStarters?.includes(nextTok.replace(/[^\p{L}]/gu, '').toLowerCase())) return false;
    return true;
  }
  return false;
}

/** @param {string} text @param {SentenceConfig} cfg @returns {string[]} */
export function splitSentences(text, cfg) {
  return splitSentenceSpans(String(text ?? ''), cfg).map((s) => text.slice(s.start, s.end));
}
