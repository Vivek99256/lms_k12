// Pure logic of the v2 subtitles: which sentence is on screen, which page of it (a long sentence is split at word boundaries so it never needs more than
// two lines), and which token is being spoken. Words are never split inside a grapheme cluster (vowel signs, conjuncts), so Gujarati and Devanagari
// stay intact. No React, no Remotion.
import {activeSpeech} from '../panel-time.ts';
import type {SceneTimeline} from '../panel-time.ts';

export type CaptionMode = 'sentence' | 'word';
export type CaptionToken = {i: number; text: string; state: 'plain' | 'past' | 'active' | 'future'};
export type CaptionView = {sentence: number; page: number; pages: number; tokens: CaptionToken[]; /** 0..1 fade for the whole line. */ alpha: number};

const seg: {segment: (s: string) => Iterable<{segment: string}>} | null = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('und', {granularity: 'grapheme'}) : null;
const graphemes = (s: string): string[] => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s]);
const INDIC = /[\u0900-\u097F\u0A80-\u0AFF]/;

/** Estimated width of a text in em (a generous upper bound, so a "two line" page really fits two lines). */
export function estimateEm(text: string): number {
  let w = 0;
  for (const g of graphemes(text)) {
    if (g === ' ') w += 0.3;
    else if (INDIC.test(g)) w += 0.72; // a cluster (consonant + vowel sign, conjunct) is wider than a Latin letter
    else if (/^[\x21-\x7E]$/.test(g)) w += /[.,;:'"!|il]/.test(g) ? 0.32 : /[A-Zmw@%]/.test(g) ? 0.75 : 0.58;
    else w += 1; // other scripts and symbols
  }
  return w;
}

/** Split tokens into pages of about equal width, each at most `budgetEm`. Order is kept; a single over-long token gets its own page. */
export function paginate(widthsEm: number[], budgetEm: number): number[][] {
  const space = 0.3;
  const total = widthsEm.reduce((a, w) => a + w + space, 0);
  const n = Math.max(1, Math.ceil(total / Math.max(1, budgetEm)));
  const target = total / n;
  const pages: number[][] = [[]];
  let acc = 0;
  widthsEm.forEach((w, i) => {
    const cur = pages[pages.length - 1];
    const wouldBe = acc + w + space;
    // start a new page when this word would overflow the budget, or when the page already holds its fair share and more pages are still due
    if (cur.length && (wouldBe > budgetEm || (acc >= target * 0.98 && pages.length < n))) { pages.push([]); acc = 0; }
    pages[pages.length - 1].push(i);
    acc += w + space;
  });
  return pages;
}

export type CaptionLayout = {
  /** Largest line width in em the box can hold (box width / font size, minus padding). */
  lineEm: number;
  /** Lines per page. Default 2. */
  maxLines?: number;
  /** How long a sentence stays after its audio ends, in seconds. */
  holdSeconds?: number;
};

/**
 * What to show at a scene frame, or null when no sentence is being spoken. `mode: 'word'` highlights the spoken token when the sentence carries token
 * times and falls back to plain sentence text otherwise.
 */
export function captionAt(tl: SceneTimeline, frame: number, mode: CaptionMode, layout: CaptionLayout): CaptionView | null {
  const hold = Math.round((layout.holdSeconds ?? 0.35) * tl.fps);
  let k = -1;
  for (let j = 0; j < tl.sentences.length; j++) if (frame >= tl.sentences[j].startFrame) k = j;
  if (k < 0) return null;
  const s = tl.sentences[k];
  if (frame > s.endFrame + hold) return null;
  const hasTokens = !!s.tokens && s.tokens.length > 0;
  const words = hasTokens && mode === 'word' ? s.tokens!.map((t) => ({i: t.i, text: t.text})) : (s.text ?? '').trim().split(/\s+/).filter(Boolean).map((text, i) => ({i, text}));
  if (words.length === 0) return null;
  const pages = paginate(words.map((w) => estimateEm(w.text)), layout.lineEm * (layout.maxLines ?? 2) * 0.94);
  const speech = mode === 'word' && hasTokens ? activeSpeech(tl, frame) : null;
  const activeI = speech && speech.sentence === k ? speech.token : null;
  const ended = frame > s.endFrame;
  let page = 0;
  if (pages.length > 1) {
    if (mode === 'word' && hasTokens) {
      const target = activeI !== null ? words.findIndex((w) => w.i === activeI) : ended ? words.length - 1 : 0;
      page = Math.max(0, pages.findIndex((p) => p.includes(Math.max(0, target))));
    } else {
      const span = Math.max(1, s.endFrame - s.startFrame);
      page = Math.min(pages.length - 1, Math.max(0, Math.floor(((frame - s.startFrame) / span) * pages.length)));
    }
  }
  const activeIdx = activeI === null ? -1 : words.findIndex((w) => w.i === activeI);
  const tokens: CaptionToken[] = pages[page].map((wi) => {
    const w = words[wi];
    let state: CaptionToken['state'] = 'plain';
    if (mode === 'word' && hasTokens) state = activeIdx === wi ? 'active' : ended || (activeIdx >= 0 && wi < activeIdx) ? 'past' : 'future';
    return {i: w.i, text: w.text, state};
  });
  const fadeIn = Math.min(1, (frame - s.startFrame + 1) / 4);
  const fadeOut = Math.min(1, (s.endFrame + hold - frame + 1) / 5);
  return {sentence: k, page, pages: pages.length, tokens, alpha: Math.max(0, Math.min(fadeIn, fadeOut))};
}
