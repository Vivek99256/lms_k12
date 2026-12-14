// Script detection for the text service. Pure functions, importable by plain Node. A "script" here is the writing system a component must set
// (see `Script` in ../types.ts); digits, punctuation and spaces belong to no script and never decide the font on their own.
import type {Script} from '../types.ts';

export type TextScript = Exclude<Script, 'any'>;

const inRange = (cp: number, a: number, b: number) => cp >= a && cp <= b;

/** Script of one code point, or null for neutral characters (digits, punctuation, symbols, spaces, danda). */
export function scriptOfCodePoint(cp: number): TextScript | null {
  if (inRange(cp, 0x0900, 0x0963) || inRange(cp, 0x0966, 0x097f) || inRange(cp, 0xa8e0, 0xa8ff)) return 'devanagari';
  if (inRange(cp, 0x0a80, 0x0aff)) return 'gujarati';
  if (inRange(cp, 0x41, 0x5a) || inRange(cp, 0x61, 0x7a) || inRange(cp, 0xc0, 0x24f) && cp !== 0xd7 && cp !== 0xf7 || inRange(cp, 0x1e00, 0x1eff)) return 'latin';
  return null;
}

/** Danda and double danda are shared by Indic scripts: they take the script of their neighbours. */
export const isSharedIndicPunct = (cp: number) => cp === 0x0964 || cp === 0x0965;
export const isZeroWidthJoiner = (cp: number) => cp === 0x200d || cp === 0x200c;

/** Count of letters per script (combining marks count for the script of the block they live in). */
export function scriptCounts(text: string): Record<TextScript, number> {
  const out: Record<TextScript, number> = {latin: 0, devanagari: 0, gujarati: 0};
  for (const ch of text) {
    const s = scriptOfCodePoint(ch.codePointAt(0)!);
    if (s) out[s]++;
  }
  return out;
}

/** The dominant script of the text; `any` when it holds no letters at all (numbers, symbols). Ties resolve to Devanagari, Gujarati, then Latin. */
export function scriptOf(text: string): Script {
  const c = scriptCounts(text);
  const order: TextScript[] = ['devanagari', 'gujarati', 'latin'];
  let best: Script = 'any', n = 0;
  for (const k of order) if (c[k] > n) { n = c[k]; best = k; }
  return best;
}

/** Every script present, in order of first appearance. */
export function scriptsIn(text: string): TextScript[] {
  const seen: TextScript[] = [];
  for (const ch of text) {
    const s = scriptOfCodePoint(ch.codePointAt(0)!);
    if (s && !seen.includes(s)) seen.push(s);
  }
  return seen;
}

export const isIndic = (s: Script | string) => s === 'devanagari' || s === 'gujarati';

/** Split into runs of one script; neutral characters join the run before them (or the one after, at the start). */
export function scriptRuns(text: string): {text: string; script: Script}[] {
  const runs: {text: string; script: Script}[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const s: Script = scriptOfCodePoint(cp) ?? 'any';
    const last = runs[runs.length - 1];
    if (!last) runs.push({text: ch, script: s});
    else if (s === 'any' || last.script === 'any' || s === last.script) {
      last.text += ch;
      if (last.script === 'any') last.script = s;
    } else runs.push({text: ch, script: s});
  }
  return runs;
}

/** Default language tag for a script, used to pick shaping rules when the scene gives none. */
export const langOfScript = (s: Script): string => (s === 'devanagari' ? 'hi-IN' : s === 'gujarati' ? 'gu-IN' : 'en-IN');
