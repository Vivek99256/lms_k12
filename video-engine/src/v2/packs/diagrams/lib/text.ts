// Text measurement without a browser. Layout code needs label sizes before anything is drawn, and animation must not read the DOM, so widths are
// estimated per glyph class (conservatively, so labels never end up closer than the estimate says). Pure; importable by plain Node.

const NARROW = new Set("iIl1.,;:'|!jtfr ()[]/\\-".split(''));
const WIDE = new Set('mwMW@%'.split(''));

/** Estimated advance of one code point, in em. Calibrated against Inter (Latin) and the Noto Indic faces, rounded up. */
function glyphEm(ch: string): number {
  const c = ch.codePointAt(0) ?? 0;
  if (c >= 0x0900 && c <= 0x0DFF) {
    // Devanagari (0900-097F) and Gujarati (0A80-0AFF): combining signs add little width; consonants and independent vowels are wide.
    if ((c >= 0x0900 && c <= 0x0902) || c === 0x093C || (c >= 0x0941 && c <= 0x0948) || c === 0x094D || (c >= 0x0951 && c <= 0x0957) || (c >= 0x0962 && c <= 0x0963)) return 0;
    if ((c >= 0x0A81 && c <= 0x0A82) || c === 0x0ABC || (c >= 0x0AC1 && c <= 0x0AC8) || c === 0x0ACD) return 0;
    if (c === 0x093E || c === 0x093F || c === 0x0940 || (c >= 0x0ABE && c <= 0x0AC0) || c === 0x0AC9 || (c >= 0x0ACB && c <= 0x0ACC) || (c >= 0x0949 && c <= 0x094C)) return 0.34;
    if (c >= 0x0966 && c <= 0x096F) return 0.6;
    return 0.66;
  }
  const ch1 = String.fromCodePoint(c);
  if (c === 32) return 0.3;
  if (c >= 48 && c <= 57) return 0.62;
  if (NARROW.has(ch1)) return 0.32;
  if (WIDE.has(ch1)) return 0.9;
  if (c >= 65 && c <= 90) return 0.7;
  if (c < 0x250) return 0.58;
  if (c >= 0x2000 && c <= 0x2BFF) return 0.7; // punctuation, arrows, maths operators
  return 0.9; // anything else (CJK, emoji, unknown): assume wide
}

/** Estimated width in px of a single line at font size `fs` (weight 400-600). */
export function textWidth(s: string, fs: number, weight = 500): number {
  let em = 0;
  for (const ch of s) em += glyphEm(ch);
  const bold = weight >= 700 ? 1.06 : 1;
  return em * fs * bold * 1.03;
}

/** Whether the string contains Indic glyphs (they need taller lines for matras above and below the baseline). */
export const hasIndic = (s: string): boolean => /[ऀ-ॿ઀-૿]/.test(s);
export const lineHeight = (s: string, fs: number): number => fs * (hasIndic(s) ? 1.5 : 1.28);

/** Break `s` into lines no wider than `maxW`. Words stay whole unless one alone is wider (then it is broken between characters). */
export function wrapText(s: string, maxW: number, fs: number, weight = 500, maxLines = 6): string[] {
  const words = s.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let cur = '';
  const push = (l: string) => { lines.push(l); };
  for (const w of words) {
    const trial = cur ? cur + ' ' + w : w;
    if (textWidth(trial, fs, weight) <= maxW || !cur) {
      if (!cur && textWidth(w, fs, weight) > maxW) {
        // a single over-long word: split by characters
        let part = '';
        for (const ch of w) {
          if (textWidth(part + ch, fs, weight) > maxW && part) { push(part); part = ch; } else part += ch;
        }
        cur = part;
      } else cur = trial;
    } else { push(cur); cur = w; }
  }
  if (cur) push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return kept;
  }
  return lines;
}

export type TextBlock = {lines: string[]; w: number; h: number; lh: number};
/** Wrapped block size. */
export function measureBlock(s: string, fs: number, maxW: number, weight = 500, maxLines = 6): TextBlock {
  const lines = wrapText(s, maxW, fs, weight, maxLines);
  const lh = lineHeight(s, fs);
  return {lines, w: Math.max(...lines.map((l) => textWidth(l, fs, weight))), h: lines.length * lh, lh};
}

/** Body font size for a panel: 32 px at the reference panel (1600x800) and up, never below 32. */
export const baseFont = (width: number, height: number): number => Math.max(32, Math.round(32 * Math.min(width / 1600, height / 800)));
/** A length unit that scales with the panel (1 at 1600x800), used for strokes and gaps. */
export const unitOf = (width: number, height: number): number => Math.max(0.55, Math.min(width / 1600, height / 800));
