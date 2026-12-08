// Compiler input: what the approved plan + cached narration timings already contain. Nothing here is chapter-specific.
export type WordT = {word: string; start: number; end: number};
export type SentenceIn = {text: string; start: number; end: number; words: WordT[]; intent: string};
export type ConceptIn = {id: string | number; name: string; definition?: string; evidence: string[]; examples: string[]; misconception?: string};
/**
 * Choices made by the director stage (one batched, schema-checked model call per chapter, Laravel side). Judgement only: names from the
 * renderer's own lists, never text, coordinates or code. `props` maps a content unit (unitKey of its text) to "prop", "prop:variant" or "none".
 */
export type DirectHints = {env?: string; props?: Record<string, string>};
export type SceneIn = {
  id: string; title: string; template: string; params: Record<string, unknown>; description: string;
  actions: {at_sentence: number; action: string}[]; onScreenText: string[]; sentences: SentenceIn[];
  emphasis: string[]; pauses: {after_sentence: number; ms: number}[]; durationSec: number;
  concepts: ConceptIn[]; sourceQuotes: string[]; keyPoints: string[]; timingEstimated: boolean;
  direct?: DirectHints;
};

// ---- text utilities (shared by lexicon, binding, evidence) ----------------------------------------------------------------------------------
const STOP = new Set('a an the of to in on at and or is are was were be been being it its this that these those with for as by from into than then so but not no can will how what why which who when where do does did has have had you we they he she i your our their there here also more most very such per each any all one two'.split(' '));
export const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w.replace(/s$/, ''));
export const tokens = (t: string): string[] => (t.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w)).map(stem);
export const contentWords = (t: string): string[] => (t.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []).filter((w) => !STOP.has(w.toLowerCase()));
export const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Stable key of a content unit, shared by the compiler report, the director table and the hints (case, stop words and plurals ignored). */
export const unitKey = (t: string) => tokens(t).join(' ').slice(0, 80);

/** Shortens a source phrase to a label by dropping brackets and trailing words, never by adding words (so the label stays inside its source). */
export function shorten(text: string, max = 28, maxWords = 99): string {
  let t = text.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const colon = t.indexOf(':');
  if (t.length > max && colon > 2) t = t.slice(0, colon).trim();
  t = t.replace(/^(the|a|an)\s+/i, '');
  const words = t.split(' ');
  let out = '';
  for (const w of words.slice(0, maxWords)) { if ((out + ' ' + w).trim().length > max) break; out = (out + ' ' + w).trim(); }
  return out.replace(/[,;:.\-–—]+$/, '').trim() || t.slice(0, max);
}

/** Two adjacent content words with the most letters: a compact key term from a long point. */
export function keyPhrase(text: string, max = 28): string {
  const cw = contentWords(text);
  if (cw.length <= 2) return shorten(cw.join(' ') || text, max);
  let best = 0, bi = 0;
  for (let i = 0; i < cw.length - 1; i++) { const l = cw[i].length + cw[i + 1].length; if (l > best) { best = l; bi = i; } }
  return shorten(`${cw[bi]} ${cw[bi + 1]}`, max);
}

export const overlapScore = (a: string[], b: Set<string>) => { let n = 0; for (const x of new Set(a)) if (b.has(x)) n++; return n / Math.sqrt(Math.max(1, new Set(a).size)); };

/** Words per second of the local voice at its default pace; used only when no cached timings exist yet. */
const WPS = 2.35;

export function estimateTimings(texts: string[], pauses: {after_sentence: number; ms: number}[]): SentenceIn[] {
  let t = 0.3;
  return texts.map((text, i) => {
    const ws = text.split(/\s+/).filter(Boolean);
    const dur = Math.max(1.2, ws.length / WPS);
    const start = t;
    const words: WordT[] = ws.map((w, k) => ({word: w, start: start + (k / ws.length) * dur, end: start + ((k + 1) / ws.length) * dur - 0.04}));
    t = start + dur + 0.45 + (pauses.find((p) => p.after_sentence === i + 1)?.ms ?? 0) / 1000;
    return {text, start, end: start + dur, words, intent: guessIntent(text, i, texts.length)};
  });
}

export function guessIntent(text: string, i: number, n: number): string {
  const t = text.toLowerCase();
  if (/\?\s*$/.test(text)) return 'question';
  if (/\b(for example|for instance|such as|imagine|think of|consider)\b/.test(t)) return 'example';
  if (/\b(many people think|common mistake|myth|not true|actually|wrong|misconception)\b/.test(t)) return 'misconception';
  if (/\b(first|next|then|finally|step)\b/.test(t)) return 'step';
  if (i === n - 1 && /\b(so|remember|in short|overall|together)\b/.test(t)) return 'summary';
  return /\b(because|so that|which means|this is why|therefore)\b/.test(t) ? 'explain' : 'fact';
}

// ---- adapter: approved plan scene (+ cached timings + brief concepts) -> SceneIn ---------------------------------------------------------------
type Dict = Record<string, unknown>;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
export type TimedScene = {sentences: {start: number; end: number; intent?: string; words?: WordT[]}[]; durationInFrames?: number; fps?: number};

export function sceneFromPlan(planScene: Dict, concepts: ConceptIn[], timing?: TimedScene, direct?: DirectHints): SceneIn {
  const visual = (planScene.visual ?? {}) as Dict;
  const texts = arr(planScene.sentences).map(str).filter(Boolean);
  const vd = (planScene.voice_direction ?? {}) as Dict;
  const pauses = arr(vd.pauses).map((p) => ({after_sentence: Number((p as Dict).after_sentence), ms: Number((p as Dict).ms)})).filter((p) => p.after_sentence > 0);
  const estimated = !timing || timing.sentences.length !== texts.length;
  const sentences: SentenceIn[] = estimated
    ? estimateTimings(texts, pauses)
    : texts.map((text, i) => {
        const ts = timing!.sentences[i];
        const ws = ts.words?.length ? ts.words : text.split(/\s+/).filter(Boolean).map((w, k, a) => ({word: w, start: ts.start + (k / a.length) * (ts.end - ts.start), end: ts.start + ((k + 1) / a.length) * (ts.end - ts.start)}));
        return {text, start: ts.start, end: ts.end, words: ws, intent: ts.intent || guessIntent(text, i, texts.length)};
      });
  const last = sentences[sentences.length - 1];
  const durationSec = timing?.durationInFrames ? timing.durationInFrames / (timing.fps ?? 30) : (last?.end ?? 5) + 0.9;
  const ids = new Set(arr(planScene.concept_ids).map(String));
  return {
    id: str(planScene.id) || 's', title: str(planScene.title), template: str(visual.template), params: (visual.params ?? {}) as Dict,
    description: str(visual.description),
    actions: arr(visual.animation_sequence).map((a) => ({at_sentence: Number((a as Dict).at_sentence), action: str((a as Dict).action)})).filter((a) => a.at_sentence > 0 && a.action),
    onScreenText: arr(planScene.on_screen_text).map(str).filter(Boolean), sentences,
    emphasis: arr(vd.emphasis).map(str).filter(Boolean), pauses, durationSec,
    concepts: concepts.filter((c) => ids.has(String(c.id))),
    sourceQuotes: arr(planScene.source_refs).map((r) => str((r as Dict).quote)).filter(Boolean),
    keyPoints: arr(planScene.key_points).map(str).filter(Boolean), timingEstimated: estimated,
    ...(direct ? {direct} : {}),
  };
}

export function conceptsFromBrief(brief: Dict): ConceptIn[] {
  return arr(brief.concepts).map((c) => {
    const d = c as Dict;
    return {id: String(d.id), name: str(d.name), definition: str(d.definition) || undefined, evidence: arr(d.evidence).map(str).filter(Boolean), examples: arr(d.examples).map(str).filter(Boolean), misconception: str(d.misconception) || undefined};
  });
}

/** Flattens every string in the scene's params (any template) so evidence, lexicon and unit binding see the same text. */
export function flatStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => flatStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v as Dict).forEach((x) => flatStrings(x, out));
  return out;
}
