// Language-aware narration analyser: the same delivery decisions as analyze.mjs, driven by an edu-core language adapter and by
// prepared sentences (display text, spoken text, display->spoken token map). Used ONLY when a feature flag is on or the language is not en-IN.
// analyze.mjs imports this file lazily, so a deployment without edu-core keeps working with the features off.
//
// Differences from the legacy analyser (everything else is the same code path, moved behind the adapter):
//   - sentences come from prepareNarration (language-aware splitting; cue markers and `$` removed; maths spoken as words)
//   - `text` is the DISPLAY sentence; `tokens` are the SPOKEN tokens (emphasis wordIndex and phrases index them); render.py synthesises `spoken`
//   - word classes (stop words, number words, units, contrast words, stemming, intent cues) come from the adapter
//   - languages without a full rule set (hi, gu) skip the English-only negated-noun and defined-term rules instead of borrowing them
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * @param {{scenes:any[]}} script
 * @param {any} source
 * @param {any} P profiles.json
 * @param {{wordTiming:boolean,intensity:number}} engine
 * @param {{adapter:import('../edu-core/lang/index.mjs').LanguageAdapter, prepared:Map<string, any[]>}} lang
 */
export function analyzeLang(script, source, P, engine, lang) {
  const {adapter, prepared} = lang;
  const R = adapter.intentRules, E = adapter.emphasisRules;
  const STOP = adapter.stopwords, clean = adapter.cleanToken, stem = adapter.stem;
  const len = (s) => [...s].length;
  const I = engine.intensity ?? 1;

  // ---- concept and scene difficulty (relative within the chapter, so it works for any chapter)
  const rows = source.concept_difficulty ?? [];
  const vals = rows.map((r) => r.score).filter((x) => typeof x === 'number');
  const lo = Math.min(...vals, Infinity), hi = Math.max(...vals, -Infinity);
  const norm = (v) => (typeof v === 'number' && hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const conceptScore = new Map(rows.map((r) => [r.concept_id, norm(r.score)]));
  const sceneDiff = script.scenes.map((s) => {
    const v = (s.concepts ?? []).map((c) => conceptScore.get(c)).filter((x) => typeof x === 'number');
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0.5;
  });
  const sorted = [...sceneDiff].sort((a, b) => a - b);
  const q70 = sorted[Math.floor(sorted.length * 0.7)];
  const median = sorted[Math.floor(sorted.length / 2)];
  const difficultScene = sceneDiff.map((d) => d >= q70 && d > median);

  const conceptName = new Map((source.concepts ?? []).map((c) => [c.id, c.name]));
  const out = [];
  const lastScene = script.scenes[script.scenes.length - 1];

  script.scenes.forEach((scene, si) => {
    const sents = prepared.get(scene.id) ?? [];
    const dir = scene.direction ?? {};
    const keyStems = new Set();
    for (const w of (scene.concepts ?? []).flatMap((c) => String(conceptName.get(c) ?? '').split(/\s+/))) {
      const c = clean(w);
      if (len(c) >= E.minKeyTermLength && !STOP.has(c)) keyStems.add(stem(c));
    }
    for (const w of String(scene.title ?? '').split(/\s+/)) {
      const c = clean(w);
      if (len(c) >= E.minTitleTermLength && !STOP.has(c)) keyStems.add(stem(c));
    }
    // words the plan itself asked to stress
    const planStress = new Set((dir.emphasis ?? []).flatMap((e) => String(e).split(/\s+/)).map(clean).filter(Boolean).map(stem));
    const seenStems = new Set();
    // The scene's role comes from its visual template first (a recap, a quiz, an opening, a correction), the title only as a fallback.
    const tpl = scene.template ?? '';
    const title = String(scene.title ?? '');
    const titleQuiz = tpl === 'knowledge_check' || R.sceneTitle.quiz.test(title);
    const titleSummary = tpl === 'recap' || R.sceneTitle.summary.test(title);
    const titleMix = tpl === 'misconception_fix' || R.sceneTitle.misconception.test(title);
    const isOpening = tpl === 'concept_intro' || scene.n === 1;
    const runCount = {};
    const paceMul = {slow: 0.94, steady: 1, brisk: 1.05}[dir.pace] ?? 1;
    const plannedPause = new Map((dir.pauses ?? []).map((p) => [Number(p.after_sentence), Number(p.ms)]));

    sents.forEach((ps, k) => {
      const text = ps.display;
      const tokens = ps.spokenTokens;
      const displayCount = ps.displayTokens.length;
      const why = [];
      const isQ = /\?["'”’)\]]*$/.test(text);
      const isLastScene = scene.id === lastScene.id;
      const closingCue = R.closing.test(text);
      let intent = 'explain';
      if (isLastScene && closingCue) { intent = 'closing'; why.push('closing cue in final scene'); }
      else if (titleSummary) { intent = 'summary'; why.push('recap scene'); }
      else if (titleQuiz) { intent = 'quiz'; why.push('quiz scene'); }
      else if (titleMix || R.misconception.some((r) => r.test(text))) { intent = 'misconception'; why.push('correction wording'); }
      else if (isQ) { intent = 'question'; why.push('ends with ?'); }
      else if (isOpening) { intent = 'intro'; why.push('opening scene'); }
      else if (R.example.some((r) => r.test(text))) { intent = 'example'; why.push('example cue'); }
      else if (R.step.some((r) => r.test(text))) { intent = 'step'; why.push('sequence cue'); }
      else if (displayCount <= R.transition.maxTokens && R.transition.cues.some((r) => r.test(text))) { intent = 'transition'; why.push('short bridging sentence'); }
      else if (R.fact.some((r) => r.test(text)) || (R.factFromDigits && /\p{Nd}/u.test(text))) { intent = 'fact'; why.push('definition / statement of fact'); }
      else { why.push('default explanation'); }
      if (!adapter.fullRuleSet) why.push(`${adapter.code} uses the starter rule set (${adapter.review?.status ?? 'unreviewed'})`);

      const modifiers = [];
      const profile = P.intents[intent];
      if (difficultScene[si] && !['question', 'quiz', 'closing', 'summary', 'intro', 'misconception'].includes(intent)) { modifiers.push('difficult'); why.push(`difficult concept (scene difficulty ${sceneDiff[si].toFixed(2)})`); }
      if (k === 0 && !isOpening) modifiers.push('newConcept');
      if (dir.pace && dir.pace !== 'steady') why.push(`plan asks for a ${dir.pace} pace`);

      // deterministic rhythm variation so consecutive same-intent sentences are not delivered identically
      const run = (runCount[intent] = (runCount[intent] ?? -1) + 1);
      const rv = P.rhythm.rateCycle[run % 3], pv = P.rhythm.pitchCycleSt[run % 3];
      for (const key of Object.keys(runCount)) if (key !== intent) runCount[key] = -1;

      let rate = profile.rate * (1 + rv) * paceMul;
      let pitch = profile.pitchOffsetSt + pv;
      let range_ = profile.rangeScale;
      let gain = profile.gainDb;
      if (modifiers.includes('difficult')) { rate *= P.modifiers.difficult.rateMul; range_ *= P.modifiers.difficult.rangeMul; }
      if (modifiers.includes('newConcept')) { pitch += P.modifiers.newConcept.pitchAddSt; gain += P.modifiers.newConcept.gainAddDb; }
      const L = P.limits;
      rate = 1 + (rate - 1) * I; pitch *= I; range_ = 1 + (range_ - 1) * I; gain *= I;
      rate = clamp(rate, L.minRate, L.maxRate); pitch = clamp(pitch, -L.maxPitchOffsetSt, L.maxPitchOffsetSt);
      range_ = clamp(range_, L.minRangeScale, L.maxRangeScale); gain = clamp(gain, L.minGainDb, L.maxGainDb);

      // emphasis: contrast / negated nouns / numbers / defined terms / concept key terms / words the plan asked to stress (on SPOKEN tokens)
      const cand = [];
      tokens.forEach((tok, i) => {
        const c = clean(tok); if (!c) return;
        let score = 0, reason = '';
        if (has(adapter.contrastWords, c) && !STOP.has(c)) { score = adapter.contrastWords[c]; reason = 'contrast word'; }
        else if (adapter.numberWords.has(c) || /^\p{Nd}/u.test(c)) { score = 0.8; reason = 'number'; }
        else if (adapter.units.test(c)) { score = 0.6; reason = 'unit'; }
        else if (!STOP.has(c) && len(c) >= E.minKeyTermLength && keyStems.has(stem(c))) { score = 0.7; reason = 'concept key term'; }
        if (!STOP.has(c) && len(c) >= E.minKeyTermLength && planStress.has(stem(c))) { score = Math.max(score, 0.85); reason = 'stressed in the plan'; }
        const prev = clean(tokens[i - 1] ?? ''), prev2 = clean(tokens[i - 2] ?? ''), prev3 = clean(tokens[i - 3] ?? '');
        if (E.negation && E.article && E.justWord) {
          if ((E.negation.test(prev2) || (prev2 === E.justWord && E.negation.test(prev3))) && E.article.test(prev) && !STOP.has(c)) { score = Math.max(score, 0.9); reason = 'negated noun'; }
        }
        if (E.definedTermCue && prev === E.definedTermCue && !STOP.has(c)) { score = Math.max(score, 0.85); reason = 'defined term'; }
        if (score > 0) {
          if (!seenStems.has(stem(c))) score += 0.1;
          if (i >= tokens.length * 0.66) score += 0.05;
          cand.push({word: c, wordIndex: i, strength: Math.min(1, score), reason});
        }
      });
      for (const t of tokens) seenStems.add(stem(clean(t)));
      const K = ['question', 'quiz', 'closing'].includes(intent) ? 1 : P.limits.maxEmphasisPerSentence;
      const picked = [];
      for (const c of cand.filter((x) => x.strength >= P.emphasis.minScore).sort((a, b) => b.strength - a.strength)) {
        if (picked.length >= K) break;
        if (picked.every((p) => Math.abs(p.wordIndex - c.wordIndex) >= 3)) picked.push(c);
      }
      picked.sort((a, b) => a.wordIndex - b.wordIndex);

      // prosodic phrases with pause lengths (spoken tokens, so a spoken fraction can be phrased like any other words)
      const boundaries = [];
      tokens.forEach((tok, i) => {
        if (i >= tokens.length - 1) return;
        const last = tok[tok.length - 1];
        const mul = modifiers.includes('difficult') ? P.modifiers.difficult.phrasePauseMul : 1;
        if (last === ',') boundaries.push({after: i, ms: Math.round(P.pauses.commaMs * mul)});
        else if (last === ':') boundaries.push({after: i, ms: Math.round(P.pauses.colonMs * mul)});
        else if (last === ';') boundaries.push({after: i, ms: Math.round(P.pauses.semicolonMs * mul)});
      });
      if (!boundaries.length && tokens.length > 15) {
        const j = tokens.findIndex((t, i) => i >= 6 && i <= tokens.length - 4 && R.conjunction.test(t));
        if (j > 0) boundaries.push({after: j - 1, ms: P.pauses.conjunctionMs});
      }
      const phrases = [];
      let start = 0;
      for (const b of boundaries) { phrases.push({text: tokens.slice(start, b.after + 1).join(' '), startWord: start, endWord: b.after, pauseAfterMs: b.ms}); start = b.after + 1; }
      phrases.push({text: tokens.slice(start).join(' '), startWord: start, endWord: tokens.length - 1, pauseAfterMs: 0});

      // pause after the sentence: the profile's, or the plan's own pause for this sentence
      const next = sents[k + 1], nextScene = script.scenes[si + 1];
      let pauseAfter = profile.pauseAfterMs * (modifiers.includes('difficult') ? P.modifiers.difficult.sentencePauseMul : 1);
      let thinkMs = 0;
      if (R.thinking.test(text)) { thinkMs = P.pauses.thinkMs; why.push('explicit thinking cue'); }
      else if (intent === 'quiz' && isQ) { thinkMs = 2500; why.push('quiz question: thinking time'); }
      if (plannedPause.has(k + 1)) { pauseAfter = clamp(plannedPause.get(k + 1), 150, Number(scene.maxPauseMs) > 1500 ? Number(scene.maxPauseMs) : 1500); why.push(`plan pause ${pauseAfter} ms`); }
      if (!next) pauseAfter = nextScene ? P.pauses.conceptChangeMs : 0;

      out.push({
        id: `${scene.id}.${k + 1}`, sceneId: scene.id, lang: adapter.code, text, spoken: ps.spoken, tokens,
        displayTokens: ps.displayTokens, cues: ps.cues, mathSpans: ps.mathSpans, warnings: ps.warnings,
        intent, modifiers, tone: profile.tone, energy: profile.energy,
        rate: +rate.toFixed(3), pitchOffsetSt: +pitch.toFixed(2), rangeScale: +range_.toFixed(2), gainDb: +gain.toFixed(2),
        // a question always ends with at least a soft rise (the model never rises by itself)
        finalRiseSt: Math.min(isQ ? Math.max(profile.finalRiseSt, 0.8) : profile.finalRiseSt, L.maxFinalRiseSt), finalLengthen: profile.finalLengthen,
        phrases, emphasis: engine.wordTiming ? picked : [], emphasisSkipped: engine.wordTiming ? [] : picked,
        pauseBeforeMs: 0, pauseAfterMs: Math.round(pauseAfter), thinkMs, why,
      });
    });
  });
  return {sentences: out, sceneDifficulty: script.scenes.map((s, i) => ({scene: s.id, difficulty: +sceneDiff[i].toFixed(2), difficult: difficultScene[i]}))};
}

// ---------------------------------------------------------------------------------------------- plan builder (new path)
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** edu-core lives next to voice-engine; EDU_CORE_DIR overrides it (tests, unusual deployments). Loaded only when the new path is used. */
export async function loadEduCore() {
  const base = process.env.EDU_CORE_DIR ? pathToFileURL(path.resolve(process.env.EDU_CORE_DIR) + path.sep) : pathToFileURL(path.resolve(HERE, '..', 'edu-core') + path.sep);
  try {
    const [lang, prep] = await Promise.all([import(new URL('lang/index.mjs', base).href), import(new URL('narration/prepare.mjs', base).href)]);
    return {lang, prepareNarration: prep.prepareNarration, MathUnavailableError: prep.MathUnavailableError};
  } catch (e) {
    const err = new Error(`edu-core could not be loaded from ${base.pathname} (${/** @type {Error} */ (e).message}). It is required when features.multilingual / features.mathSpeech is on or the language is not en-IN.`);
    err.code = 'edu_core_unavailable';
    throw err;
  }
}

/**
 * Build the plan for the new path.
 * @param {any} input analyze input (scenes, source, language, features, mathStyle?)
 * @param {any} profiles profiles.json
 * @param {any} capsAll capabilities.json
 * @param {any} [edu] result of loadEduCore() (injected by tests)
 */
export async function buildNewPlan(input, profiles, capsAll, edu) {
  edu ??= await loadEduCore();
  const f = input.features ?? {};
  const code = edu.lang.normaliseLanguageCode(input.language);
  const adapter = edu.lang.getLanguage(code);
  const caps = capsAll[`tiny-tts-${code}`];
  if (!caps) {
    const err = new Error(`No capabilities entry "tiny-tts-${code}" in capabilities.json: add one before using ${code}.`);
    err.code = 'no_capabilities';
    throw err;
  }
  const prepared = new Map();
  for (const scene of input.scenes) {
    prepared.set(scene.id, edu.prepareNarration(String(scene.narration ?? ''), {lang: code, mathSpeech: f.mathSpeech === true, mathStyle: input.mathStyle}).sentences);
  }
  const result = analyzeLang({scenes: input.scenes}, input.source ?? {}, profiles, {wordTiming: !!caps.wordTiming, intensity: caps.expressionIntensity ?? 1}, {adapter, prepared});
  return {engine: `tiny-tts-${code}`, lang: code, languageReview: adapter.review ?? null, mathSpeech: f.mathSpeech === true, profilesVersion: profiles.version, ...result};
}
