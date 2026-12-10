// Grapheme (orthographic cluster) splitting. The browser shapes text correctly; the only thing this module guarantees is WHERE a line may break and
// WHERE a reveal may cut: never inside a cluster. Intl.Segmenter does most of the work (Unicode 15.1 keeps consonant + virama + consonant together), and
// a second pass joins what an older ICU would split, so the result does not depend on the engine version. Pure; importable by plain Node.

const VIRAMA = new Set([0x094d, 0x0acd]);
const ZWJ = 0x200d;
const ZWNJ = 0x200c;
const isConsonant = (cp: number) =>
  (cp >= 0x0915 && cp <= 0x0939) || (cp >= 0x0958 && cp <= 0x095f) || (cp >= 0x0978 && cp <= 0x097f) || (cp >= 0x0a95 && cp <= 0x0ab9) || cp === 0x0af9;
// Combining marks, vowel signs, anusvara, visarga, nukta, candrabindu, virama and the joiners: they never start a cluster of their own.
const isDependent = (cp: number) =>
  (cp >= 0x0900 && cp <= 0x0903) || cp === 0x093a || cp === 0x093b || cp === 0x093c || (cp >= 0x093e && cp <= 0x094f) || (cp >= 0x0951 && cp <= 0x0957) ||
  cp === 0x0962 || cp === 0x0963 || (cp >= 0xa8e0 && cp <= 0xa8ff) ||
  (cp >= 0x0a81 && cp <= 0x0a83) || cp === 0x0abc || (cp >= 0x0abe && cp <= 0x0acd && cp !== 0x0ac6) || cp === 0x0ae2 || cp === 0x0ae3 || (cp >= 0x0afa && cp <= 0x0aff) ||
  cp === ZWJ || cp === ZWNJ || (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0xfe00 && cp <= 0xfe0f);

const cps = (s: string): number[] => Array.from(s, (c) => c.codePointAt(0)!);
const firstCp = (s: string) => s.codePointAt(0)!;
const lastCp = (s: string) => { const a = cps(s); return a[a.length - 1]; };

let segmenter: Intl.Segmenter | null | undefined;
function baseSegments(text: string): string[] {
  if (segmenter === undefined) segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('und', {granularity: 'grapheme'}) : null;
  if (segmenter) return Array.from(segmenter.segment(text), (x) => x.segment);
  return fallbackSegments(text);
}

/** Without Intl.Segmenter: a base character plus every dependent mark that follows. Good enough for Latin, Devanagari and Gujarati. */
export function fallbackSegments(text: string): string[] {
  const out: string[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (out.length && isDependent(cp)) out[out.length - 1] += ch;
    else if (ch === '\n' && out.length && out[out.length - 1].endsWith('\r')) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/**
 * Split text into grapheme clusters. Conjuncts (virama joins consonants: क्ष ज्ञ त्र श्र ક્ષ જ્ઞ ત્ર શ્ર), reph, matras before and after the base, anusvara and nukta
 * all stay inside one cluster. `consonant + virama + ZWNJ` and the consonant after it are two clusters (the writer asked for a visible virama).
 * `consonant + virama + ZWJ + consonant` is one cluster (half-form request). Concatenating the result always gives the input back.
 */
export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  return joinIndicClusters(baseSegments(text));
}

/** Second pass of the splitter, exported so it can be tested against the fallback segmenter. */
export function joinIndicClusters(base: string[]): string[] {
  const out: string[] = [];
  for (const seg of base) {
    const prev = out[out.length - 1];
    if (prev !== undefined) {
      const pc = cps(prev);
      // virama (optionally followed by ZWJ) at the end of the previous cluster joins the next consonant
      let end = pc.length - 1;
      if (pc[end] === ZWJ) end--;
      const endsInJoin = end >= 0 && VIRAMA.has(pc[end]) && pc[pc.length - 1] !== ZWNJ;
      if (endsInJoin && isConsonant(firstCp(seg))) { out[out.length - 1] = prev + seg; continue; }
    }
    out.push(seg);
  }
  return out;
}

/** UTF-16 offsets at which a cluster starts (plus the text length at the end). */
export function graphemeOffsets(text: string): number[] {
  const offs: number[] = [];
  let n = 0;
  for (const g of splitGraphemes(text)) { offs.push(n); n += g.length; }
  offs.push(n);
  return offs;
}

/** Number of clusters: the length a viewer would count, and the unit of every reveal. */
export const graphemeCount = (text: string) => splitGraphemes(text).length;

/** True when an offset into `text` falls between two clusters (a legal place to cut). */
export const isClusterBoundary = (text: string, offset: number) => graphemeOffsets(text).includes(offset);

export type WordToken = {text: string; start: number; end: number; space: boolean};
/** Split into words and the whitespace between them. `start`/`end` are UTF-16 offsets. Word text never contains whitespace; a cluster is never split. */
export function splitWords(text: string): WordToken[] {
  const out: WordToken[] = [];
  const gs = splitGraphemes(text);
  let pos = 0, cur: WordToken | null = null;
  for (const g of gs) {
    const space = /^\s+$/.test(g);
    if (cur && cur.space === space) { cur.text += g; cur.end += g.length; }
    else { cur = {text: g, start: pos, end: pos + g.length, space}; out.push(cur); }
    pos += g.length;
  }
  return out;
}

export {isConsonant as isIndicConsonant, isDependent as isIndicDependent};
export const lastCodePoint = lastCp;
