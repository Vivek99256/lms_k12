// Language handling for OCR. Detection is from the SCRIPT of what was read (and of any text layer), never from file names or metadata.
import { scriptOf } from '../extract/constants.mjs';

export const TESS = { en: 'eng', hi: 'hin', gu: 'guj' };
const ALIASES = { en: 'eng', eng: 'eng', english: 'eng', hi: 'hin', hin: 'hin', hindi: 'hin', gu: 'guj', guj: 'guj', gujarati: 'guj' };
export const ALL_LANGS = ['eng', 'hin', 'guj'];
const SCRIPT_TO_LANG = { latin: 'eng', devanagari: 'hin', gujarati: 'guj' };
export const TESS_TO_ISO = { eng: 'en', hin: 'hi', guj: 'gu' };

/** 'auto' / undefined -> null (detect). 'hi' | ['hi','en'] | 'hin+eng' -> ['hin','eng']. Throws on an unknown language so a typo is not silently ignored. */
export function parseLanguages(opt) {
  if (opt == null || opt === 'auto' || (Array.isArray(opt) && !opt.length)) return null;
  const list = (Array.isArray(opt) ? opt : String(opt).split(/[+,\s]+/)).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (list.includes('auto')) return null;
  const out = [];
  for (const l of list) {
    const code = ALIASES[l];
    if (!code) throw new Error(`Unsupported OCR language "${l}". Supported: en, hi, gu.`);
    if (!out.includes(code)) out.push(code);
  }
  return out;
}

/** Counts letters by script. Digits and punctuation carry no language information. */
export function scriptCounts(text) {
  const c = { latin: 0, devanagari: 0, gujarati: 0 };
  for (const ch of String(text ?? '')) { const s = scriptOf(ch.codePointAt(0)); if (s && s in c && /\p{L}|\p{M}/u.test(ch)) c[s]++; }
  return c;
}

/** Languages present in a text: a script counts when it holds at least `minShare` of the letters (default 4%) and 3 letters. */
export function detectLanguages(text, { minShare = 0.04 } = {}) {
  const c = scriptCounts(text);
  const total = c.latin + c.devanagari + c.gujarati;
  if (!total) return { langs: [], counts: c, total: 0 };
  const langs = Object.entries(c).filter(([, n]) => n >= 3 && n / total >= minShare).sort((a, b) => b[1] - a[1]).map(([s]) => SCRIPT_TO_LANG[s]);
  return { langs, counts: c, total };
}

/** Indic text is nearly always accompanied by Latin digits/words in curricula: keep eng with any Indic set. */
export const withEnglish = (langs) => (langs.includes('eng') || !langs.length ? langs : [...langs, 'eng']);
export const isoList = (langs) => langs.map((l) => TESS_TO_ISO[l] ?? l);
