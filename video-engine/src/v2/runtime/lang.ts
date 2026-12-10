// Language helpers for the v2 runtime (pure). The font stacks come from fonts.ts; this only chooses which one leads for a language tag.
import {STACKS} from '../fonts.ts';

export type ScriptName = 'latin' | 'devanagari' | 'gujarati';
const LANG_SCRIPT: Record<string, ScriptName> = {gu: 'gujarati', hi: 'devanagari', mr: 'devanagari', ne: 'devanagari', sa: 'devanagari'};

export function scriptOfLang(lang: string | undefined): ScriptName {
  const base = (lang ?? 'en').toLowerCase().split(/[-_]/)[0];
  return LANG_SCRIPT[base] ?? 'latin';
}

/** CSS font stack for body text in a language: its own script first, the shared UI stack as the fallback for Latin words and digits. */
export function stackForLang(lang: string | undefined): string {
  const s = scriptOfLang(lang);
  return s === 'gujarati' ? STACKS.gujarati : s === 'devanagari' ? STACKS.devanagari : STACKS.ui;
}

/** Indic scripts stack vowel signs above and below the line: they need more line height than Latin text. */
export const lineHeightForLang = (lang: string | undefined): number => (scriptOfLang(lang) === 'latin' ? 1.35 : 1.6);
