// @ts-check
// Unicode helpers shared by every language adapter. Word characters are letters, combining marks (Devanagari/Gujarati vowel signs, virama,
// nukta, anusvara) and numbers, plus ZWJ/ZWNJ which occur INSIDE Indic words (conjuncts) and must not break a token.
// Nothing here is language specific; nothing here mentions a subject.

/** One word character (letter, mark, number, or a zero-width joiner/non-joiner). */
export const WORD_CHAR_RE = /[\p{L}\p{M}\p{N}\u200C\u200D]/u;
/** A run of word characters. Built per call site with the `g` flag where needed. */
export const WORD_RUN_SRC = '[\\p{L}\\p{M}\\p{N}\\u200C\\u200D]+';

/** @param {string} ch */
export const isWordChar = (ch) => WORD_CHAR_RE.test(ch);

/** NFC-normalise (Devanagari/Gujarati strings may arrive decomposed, e.g. nukta forms). */
export const nfc = (s) => String(s ?? '').normalize('NFC');

/** Lower-case Latin script only: leaves Devanagari, Gujarati (no case) and other scripts untouched. */
export const lowerLatin = (s) => s.replace(/\p{Script=Latin}+/gu, (m) => m.toLowerCase());

/** Whitespace tokens, exactly as the legacy analyser produced them (`text.split(/\s+/)` on trimmed text), but never an empty list entry. */
export const splitWhitespace = (text) => {
  const t = String(text ?? '').trim();
  return t ? t.split(/\s+/) : [];
};

/** Unicode word tokens (letters, marks, numbers; inner apostrophes and hyphens kept). */
export const wordTokens = (text) => String(text ?? '').match(/[\p{L}\p{M}\p{N}\u200C\u200D]+(?:['’-][\p{L}\p{M}\p{N}\u200C\u200D]+)*/gu) ?? [];

/**
 * Strip everything that is not a word character, an apostrophe or a hyphen, and lower-case Latin only.
 * For English input this is the legacy `clean` (ASCII) widened to every script: Latin accents and Indic letters survive.
 * @param {string} tok
 */
// eslint-disable-next-line no-misleading-character-class -- ZWNJ and ZWJ are deliberate: they are part of Indic words
export const cleanToken = (tok) => lowerLatin(nfc(tok).replace(/[^\p{L}\p{M}\p{N}\u200C\u200D'’-]/gu, ''));

/** True for a token made only of digits (any script's decimal digits) with optional decimal/thousand separators. */
export const isNumeric = (tok) => /^\p{Nd}[\p{Nd}.,]*$/u.test(tok);

/** True when the token starts with a decimal digit of any script. */
export const startsWithDigit = (tok) => /^\p{Nd}/u.test(tok);

/** Regex source for "starts at a word boundary" and "ends at a word boundary", usable with Devanagari/Gujarati where `\b` fails. */
export const WB_BEFORE = '(?<![\\p{L}\\p{M}\\p{N}\\u200C\\u200D])';
export const WB_AFTER = '(?![\\p{L}\\p{M}\\p{N}\\u200C\\u200D])';

/**
 * Build a case-insensitive Unicode-bounded regex from alternatives (plain strings; regex metacharacters are escaped, spaces match any whitespace).
 * @param {string[]} alternatives
 * @param {{anchorStart?:boolean}} [opts] anchorStart: the phrase must open the sentence
 */
export function phraseRegex(alternatives, opts = {}) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const body = alternatives.map(esc).join('|');
  return new RegExp(`${opts.anchorStart ? '^' : WB_BEFORE}(?:${body})${WB_AFTER}`, 'iu');
}

/** True when `s` has at least one letter of any script. */
export const hasLetter = (s) => /\p{L}/u.test(s);
