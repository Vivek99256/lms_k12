// Structural (orthographic-syllable) validation of Devanagari and Gujarati text. Pure functions, no I/O.
//
// What this CAN find: character sequences that cannot occur in correctly encoded text - a vowel sign with no consonant before it,
// two vowel signs in a row, a virama after a vowel sign, a nukta after a non-consonant, a stray modifier, and so on. These are
// the signature of text whose glyph order or Unicode mapping was lost when the PDF was produced.
// What this CANNOT find: a font that maps a glyph to the WRONG but valid character (e.g. a consonant printed as another one).
// That text is structurally perfect, so only a comparison with the rendered page (OCR) can expose it. Never "corrected" here.

// Character classes. Ranges follow the Unicode charts for Devanagari (U+0900) and Gujarati (U+0A80).
const CLASS = new Map();
const put = (from, to, cls) => { for (let c = from; c <= to; c++) CLASS.set(c, cls); };

// Devanagari
put(0x0900, 0x0903, 'M');   // candrabindu, anusvara, visarga (modifiers)
put(0x0904, 0x0914, 'A');   // independent vowels
put(0x0915, 0x0939, 'C');   // consonants
put(0x093a, 0x093b, 'V');   // vowel signs (OE, OOE)
put(0x093c, 0x093c, 'N');   // nukta
put(0x093d, 0x093d, 'O');   // avagraha (neutral)
put(0x093e, 0x094c, 'V');   // vowel signs
put(0x094d, 0x094d, 'H');   // virama
put(0x094e, 0x094f, 'V');   // prishthamatra e, aw
put(0x0950, 0x0950, 'O');   // om
put(0x0951, 0x0954, 'X');   // accent marks (may follow anything)
put(0x0955, 0x0957, 'V');   // candra long e, ue, uue signs
put(0x0958, 0x095f, 'C');   // precomposed nukta consonants
put(0x0960, 0x0961, 'A');   // vocalic rr, ll
put(0x0962, 0x0963, 'V');   // vocalic l, ll signs
put(0x0964, 0x0965, 'P');   // danda, double danda
put(0x0966, 0x096f, 'D');   // digits
put(0x0970, 0x0970, 'P');   // abbreviation sign
put(0x0971, 0x0971, 'O');   // high spacing dot
put(0x0972, 0x0977, 'A');   // extra vowels
put(0x0978, 0x097f, 'C');   // extra consonants
// Gujarati
put(0x0a81, 0x0a83, 'M');
put(0x0a85, 0x0a94, 'A');
put(0x0a95, 0x0ab9, 'C');
put(0x0abc, 0x0abc, 'N');
put(0x0abd, 0x0abd, 'O');
put(0x0abe, 0x0acc, 'V');
put(0x0acd, 0x0acd, 'H');
put(0x0ad0, 0x0ad0, 'O');
put(0x0ae0, 0x0ae1, 'A');
put(0x0ae2, 0x0ae3, 'V');
put(0x0ae6, 0x0aef, 'D');
put(0x0af0, 0x0af0, 'P');
put(0x0af1, 0x0af1, 'O');
put(0x0af9, 0x0af9, 'C');

const ZW = new Set([0x200c, 0x200d]); // ZWNJ/ZWJ are legal around a virama; ignored for sequence checks

export const isIndicCp = (cp) => CLASS.has(cp);
export const isIndicLetterCp = (cp) => { const k = CLASS.get(cp); return k === 'C' || k === 'A' || k === 'V' || k === 'M' || k === 'H' || k === 'N'; };

/**
 * Validates one whitespace-delimited token. Returns the list of violations found (empty = structurally valid).
 * Violation codes:
 *   starts_with_dependent_sign   a vowel sign, virama, nukta or modifier at the start of a word (the consonant is missing or came later)
 *   vowel_sign_after_vowel_sign  two vowel signs in a row (e.g. ू + ि)
 *   vowel_sign_after_vowel       a vowel sign after an independent vowel
 *   vowel_sign_after_modifier    a vowel sign after anusvara / candrabindu / visarga
 *   virama_after_non_consonant   a virama that does not follow a consonant (or consonant + nukta)
 *   vowel_sign_after_virama      a vowel sign directly after a virama
 *   nukta_after_non_consonant    a nukta that does not follow a consonant
 *   modifier_after_invalid       anusvara / candrabindu / visarga that follows a virama, nukta-less non-letter, or another modifier
 *   latin_inside_indic_word      Latin letters glued into an Indic word with no punctuation between
 */
export function validateIndicWord(token) {
  const violations = [];
  let prev = null;        // class of the previous significant character
  let sawIndic = false, sawLatin = false;
  for (const ch of token) {
    const cp = ch.codePointAt(0);
    if (ZW.has(cp)) continue;
    const k = CLASS.get(cp);
    if (!k) {
      if (/\p{Script=Latin}/u.test(ch)) sawLatin = true;
      // Any non-Indic character ends the current cluster: marks after it are checked against "start of word" below.
      prev = null; // punctuation inside a token (quotes, hyphens) restarts the cluster without reporting
      continue;
    }
    if (k === 'X' || k === 'O' || k === 'P' || k === 'D') { prev = k === 'X' ? prev : k; continue; }
    sawIndic = true;
    const dependent = k === 'V' || k === 'H' || k === 'N' || k === 'M';
    if (dependent && (prev === null)) {
      violations.push('starts_with_dependent_sign'); // nothing to attach to: at the start of the word or right after punctuation
    } else if (k === 'V') {
      if (prev === 'V') violations.push('vowel_sign_after_vowel_sign');
      else if (prev === 'A') violations.push('vowel_sign_after_vowel');
      else if (prev === 'M') violations.push('vowel_sign_after_modifier');
      else if (prev === 'H') violations.push('vowel_sign_after_virama');
      else if (prev === 'D' || prev === 'P' || prev === 'O') violations.push('starts_with_dependent_sign');
    } else if (k === 'H') {
      if (prev !== 'C' && prev !== 'N') violations.push('virama_after_non_consonant');
    } else if (k === 'N') {
      if (prev !== 'C') violations.push('nukta_after_non_consonant');
    } else if (k === 'M') {
      if (prev === 'H' || prev === 'M' || prev === 'N') violations.push('modifier_after_invalid');
    }
    prev = k;
  }
  if (sawIndic && sawLatin) violations.push('latin_inside_indic_word');
  return violations;
}

/** Counts violations over a list of tokens. `words` = tokens that contain an Indic letter; `invalidWords` = tokens with >= 1 violation. */
export function validateIndicText(tokens) {
  let words = 0, invalidWords = 0;
  const byCode = {};
  const examples = [];
  for (const t of tokens) {
    let has = false;
    for (const ch of t) { if (isIndicLetterCp(ch.codePointAt(0))) { has = true; break; } }
    if (!has) continue;
    words++;
    const v = validateIndicWord(t);
    if (v.length) {
      invalidWords++;
      for (const c of new Set(v)) byCode[c] = (byCode[c] || 0) + 1;
      if (examples.length < 5) examples.push({ text: t.slice(0, 24), violations: [...new Set(v)] });
    }
  }
  return { words, invalidWords, byCode, examples, rate: words ? invalidWords / words : 0 };
}

// ---- legacy (pre-Unicode) encoding, judged from the CONTENT, not from the font name --------------------------------------------
// Legacy Hindi/Gujarati fonts store Latin code points; the extracted "text" is Latin gibberish such as dksf'kdk thou dh ewy bdkbZ gS.
// Normal English words almost never glue a quote, bracket, caret, brace, bar or semicolon inside a lowercase word.
const CONTRACTION = /^(?:[a-z]+'(?:t|s|re|ve|ll|d|m)|[a-z]+s')$/i;
export function legacyEncodingSignal(text) {
  const tokens = text.split(/\s+/).filter((t) => t.length >= 3 && /[A-Za-z]/.test(t) && !/[^\x00-\x7f]/.test(t));
  if (tokens.length < 8) return { tokens: tokens.length, suspicious: 0, ratio: 0 };
  let suspicious = 0;
  for (const t of tokens) {
    const core = t.replace(/^[("'\[]+|[)"'\].,;:!?]+$/g, '');
    if (!core || CONTRACTION.test(core)) continue;
    if (/[a-zA-Z][\]\[{}|^~`;<>@][a-zA-Z]/.test(core) || /[a-z]'[a-z]/.test(core) || /[a-z][A-Z][a-z]*[A-Z]/.test(core) && !/^[A-Z]?[a-z]+[A-Z][a-z]+$/.test(core)) suspicious++;
  }
  return { tokens: tokens.length, suspicious, ratio: suspicious / tokens.length };
}
