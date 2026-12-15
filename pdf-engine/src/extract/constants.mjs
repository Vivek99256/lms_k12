export const SCHEMA = { name: 'scholar.pdf-extraction', version: '1.2.0' };
export const ENGINE = { name: 'scholar-pdf-engine', version: '0.4.0', method: 'pdfjs-text' };

export const DEFAULT_LIMITS = {
  maxBytes: 200 * 1024 * 1024,
  maxPages: 2000,
  pageTimeoutMs: 60_000,
  totalTimeoutMs: 30 * 60_000,
  maxTextItemsPerPage: 60_000,
  includeTextItems: true,
};

// Script ranges. Devanagari is shared by Hindi, Marathi, Sanskrit, Nepali: we report the script and a language GUESS.
export const SCRIPTS = [
  ['gujarati', 0x0a80, 0x0aff],
  ['devanagari', 0x0900, 0x097f],
  ['latin', 0x0041, 0x024f],
];
export function scriptOf(cp) {
  for (const [name, a, b] of SCRIPTS) if (cp >= a && cp <= b) { if (name === 'latin' && ((cp > 0x5a && cp < 0x61) || cp > 0x7a && cp < 0xc0)) return null; return name; }
  return null;
}
export const LANGUAGE_GUESS = { latin: 'en', gujarati: 'gu', devanagari: 'hi' };

// Indic combining marks that can never start a word. A word that starts with one has lost its consonant or had its order broken.
export function isDependentIndicMark(cp) {
  return (cp >= 0x0a81 && cp <= 0x0a83) || (cp >= 0x0abc && cp <= 0x0abc) || (cp >= 0x0abe && cp <= 0x0acd && cp !== 0x0ac6 && cp !== 0x0aca) || (cp >= 0x0ae2 && cp <= 0x0ae3)
    || (cp >= 0x0900 && cp <= 0x0903) || cp === 0x093a || cp === 0x093b || cp === 0x093c || (cp >= 0x093e && cp <= 0x094f) || (cp >= 0x0951 && cp <= 0x0957) || cp === 0x0962 || cp === 0x0963;
}

const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ' };
const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', m: 'ₘ' };
/** Unicode form of a raw script run, or null when some character has no Unicode super/subscript (caller then keeps ^{..} / _{..}). */
export function toScript(kind, s) {
  const map = kind === 'sup' ? SUP : SUB;
  let out = '';
  for (const ch of s) { const m = map[ch]; if (!m) return null; out += m; }
  return out;
}

export const BULLETS = new Set(['•', '▪', '◦', '‣', '∙', '●', '■', '□', '○', '–', '—', '-', '*', '➢', '➤', '►', '✓', '✔', '·', '\uf0b7', '\uf0a7', '\uf0d8', '\uf076', '\uf0fc']);
export const MATH_CHARS = new Set([...'=+−×÷±≤≥≠≈∑∫√∞πΔ∂∇∈∉⊂⊃∪∩→⇌⇒⇔∝∴∵°µΩαβγδθλμσφω<>']);
