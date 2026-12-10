// Context-aware narration analyser (chapter-, subject- and standard-agnostic), carried over from the chapter-video proof of concept.
// Input : { scenes:[{id,n,title,template,narration,concepts:[id],direction?}], source:{concepts:[{id,name}], concept_difficulty:[{concept_id,score}]}, engine:{wordTiming,intensity} }
// Output: per-sentence delivery (intent, tone, rate, pitch, range, gain, emphasis words, phrases, pauses) with the reason for every decision.
// The scene's own voice direction from the approved plan (pace, words to stress, pauses) is applied on top of the rules.
//   node analyze.mjs input.json plan.json
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const STOP = new Set("a an the and or but so of to in on at by for with from as is are was were be been it its it's this that these those you your we our they their i me my he she his her not no do does did can could will would should may might have has had than then there here what which who whom how why when where while if into out up down over under about just also very more most some any each every".split(' '));
const NUMBER_WORDS = new Set('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million'.split(' '));
const UNITS = /^(kilograms?|grams?|litres?|liters?|metres?|meters?|minutes?|seconds?|hours?|days?|per|cent|percent|kilocalories?|newtons?|joules?|watts?)$/i;
const CONTRAST = {never: 1.0, only: 0.9, exactly: 0.9, clearly: 0.8, instead: 0.8, always: 0.8, impossible: 0.8, nothing: 0.9, none: 0.9, far: 0.7, tiny: 0.6};
const stem = (w) => w.toLowerCase().replace(/['’]s$/, '').replace(/(ing|ed|es|s)$/, (m) => (w.length - m.length >= 4 ? '' : m));
const clean = (t) => t.replace(/[^A-Za-z0-9'’-]/g, '').toLowerCase();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const splitSentences = (t) => t.trim().split(/(?<=[.?!])\s+/).filter(Boolean);

export function analyze(script, source, P, engine) {
  const I = engine.intensity ?? 1; // how far delivery may deviate from the voice's neutral style (engine-specific, from measured quality margin)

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
    const sents = splitSentences(scene.narration);
    const dir = scene.direction ?? {};
    const keyStems = new Set();
    for (const w of (scene.concepts ?? []).flatMap((c) => (conceptName.get(c) ?? '').split(/\s+/))) {
      const c = clean(w);
      if (c.length >= 3 && !STOP.has(c)) keyStems.add(stem(c));
    }
    for (const w of scene.title.split(/\s+/)) {
      const c = clean(w);
      if (c.length >= 5 && !STOP.has(c)) keyStems.add(stem(c));
    }
    // words the plan itself asked to stress
    const planStress = new Set((dir.emphasis ?? []).flatMap((e) => String(e).split(/\s+/)).map(clean).filter(Boolean).map(stem));
    const seenStems = new Set();
    // The scene's role comes from its visual template first (a recap, a quiz, an opening, a correction), the title only as a fallback.
    const tpl = scene.template ?? '';
    const titleQuiz = tpl === 'knowledge_check' || /quick check|quiz/i.test(scene.title);
    const titleSummary = tpl === 'recap' || /summary|recap|put it all together/i.test(scene.title);
    const titleMix = tpl === 'misconception_fix' || /mix-?ups|misconception/i.test(scene.title);
    const isOpening = tpl === 'concept_intro' || scene.n === 1;
    const runCount = {};
    const paceMul = {slow: 0.94, steady: 1, brisk: 1.05}[dir.pace] ?? 1;
    const plannedPause = new Map((dir.pauses ?? []).map((p) => [Number(p.after_sentence), Number(p.ms)]));

    sents.forEach((text, k) => {
      const tokens = text.split(/\s+/);
      const why = [];
      const isQ = /\?$/.test(text);
      const isLastScene = scene.id === lastScene.id;
      const closingCue = /well done|keep exploring|happy exploring|keep asking|thank you for watching/i.test(text);
      let intent = 'explain';
      if (isLastScene && closingCue) { intent = 'closing'; why.push('closing cue in final scene'); }
      else if (titleSummary) { intent = 'summary'; why.push('recap scene'); }
      else if (titleQuiz) { intent = 'quiz'; why.push('quiz scene'); }
      else if (titleMix || /\bsome (people )?think\b/i.test(text) || /\b(it )?isn'?t\b|\bis not (a|an)\b|\bis never just\b|\bnot a mistake\b/i.test(text)) { intent = 'misconception'; why.push('correction wording'); }
      else if (isQ) { intent = 'question'; why.push('ends with ?'); }
      else if (isOpening) { intent = 'intro'; why.push('opening scene'); }
      else if (/^(for example|for instance|imagine|think of|suppose|take |here's an example|let's try|let us try|consider)/i.test(text) || /\bfor example\b/i.test(text)) { intent = 'example'; why.push('example cue'); }
      else if (/^(step (one|two|three|four)|first,|second,|third,|next,|then )/i.test(text)) { intent = 'step'; why.push('sequence cue'); }
      else if (tokens.length <= 8 && /^(now|next|so|and now|here's|let's|where do|why do)/i.test(text)) { intent = 'transition'; why.push('short bridging sentence'); }
      else if (/\b(is|are|means|called|describes|explains|goes further|tells us)\b/i.test(text) || /\d/.test(text)) { intent = 'fact'; why.push('definition / statement of fact'); }
      else { why.push('default explanation'); }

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

      // emphasis: contrast / negated nouns / numbers / defined terms / concept key terms / words the plan asked to stress
      const cand = [];
      tokens.forEach((tok, i) => {
        const c = clean(tok); if (!c) return;
        let score = 0, reason = '';
        if (CONTRAST[c] && !STOP.has(c)) { score = CONTRAST[c]; reason = 'contrast word'; }
        else if (NUMBER_WORDS.has(c) || /^\d/.test(c)) { score = 0.8; reason = 'number'; }
        else if (UNITS.test(c)) { score = 0.6; reason = 'unit'; }
        else if (!STOP.has(c) && c.length >= 3 && keyStems.has(stem(c))) { score = 0.7; reason = 'concept key term'; }
        if (!STOP.has(c) && c.length >= 3 && planStress.has(stem(c))) { score = Math.max(score, 0.85); reason = 'stressed in the plan'; }
        const prev = clean(tokens[i - 1] ?? ''), prev2 = clean(tokens[i - 2] ?? ''), prev3 = clean(tokens[i - 3] ?? '');
        const neg = /^(not|never|isn't|aren't)$/;
        if ((neg.test(prev2) || (prev2 === 'just' && neg.test(prev3))) && /^(a|an)$/.test(prev) && !STOP.has(c)) { score = Math.max(score, 0.9); reason = 'negated noun'; }
        if (prev === 'called' && !STOP.has(c)) { score = Math.max(score, 0.85); reason = 'defined term'; }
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

      // prosodic phrases with pause lengths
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
        const j = tokens.findIndex((t, i) => i >= 6 && i <= tokens.length - 4 && /^(and|but|which|because)$/i.test(t));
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
      if (/pause the video|take a moment|think about it/i.test(text)) { thinkMs = P.pauses.thinkMs; why.push('explicit thinking cue'); }
      else if (intent === 'quiz' && isQ) { thinkMs = 2500; why.push('quiz question: thinking time'); }
      if (plannedPause.has(k + 1)) { pauseAfter = clamp(plannedPause.get(k + 1), 150, 1500); why.push(`plan pause ${pauseAfter} ms`); }
      if (!next) pauseAfter = nextScene ? P.pauses.conceptChangeMs : 0;

      out.push({
        id: `${scene.id}.${k + 1}`, sceneId: scene.id, text, tokens, intent, modifiers, tone: profile.tone, energy: profile.energy,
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

// ---------------------------------------------------------------------------------------------- CLI
// Two paths. LEGACY (features.multilingual and features.mathSpeech off or absent, language absent or en-IN): the code below the marker, byte-identical output.
// NEW (a feature is on, or the language is not en-IN): ./analyze-lang.mjs is imported lazily; it needs edu-core next to this folder.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [inFile, outFile] = process.argv.slice(2);
  const input = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const profiles = JSON.parse(fs.readFileSync(path.join(HERE, 'profiles.json'), 'utf8'));
  const capsAll = JSON.parse(fs.readFileSync(path.join(HERE, 'capabilities.json'), 'utf8'));
  let newPath = false, nl = null;
  try {
    nl = (input.features?.multilingual === true || input.features?.mathSpeech === true || !(input.language == null || input.language === '' || input.language === 'en-IN')) ? await import('./analyze-lang.mjs') : null;
    newPath = nl !== null;
    // a non-canonical spelling of English ('en', 'English') with both features off is still the legacy path
    if (nl && !(input.features?.multilingual === true || input.features?.mathSpeech === true)) {
      const edu = await nl.loadEduCore();
      if (edu.lang.normaliseLanguageCode(input.language) === 'en-IN') newPath = false;
    }
  } catch (e) {
    console.error(`error[${e.code ?? 'analyze'}]: ${e.message}`);
    process.exit(1);
  }
  if (!newPath) {
    const caps = capsAll['tiny-tts-en-IN'];
    const result = analyze({scenes: input.scenes}, input.source ?? {}, profiles, {wordTiming: !!caps.wordTiming, intensity: caps.expressionIntensity ?? 1});
    fs.writeFileSync(outFile, JSON.stringify({engine: 'tiny-tts-en-IN', profilesVersion: profiles.version, ...result}, null, 1));
    const counts = {};
    for (const s of result.sentences) counts[s.intent] = (counts[s.intent] ?? 0) + 1;
    console.log(`plan: ${result.sentences.length} sentences`, JSON.stringify(counts));
  } else {
    let plan;
    try { plan = await nl.buildNewPlan(input, profiles, capsAll); } catch (e) {
      console.error(`error[${e.code ?? 'analyze'}]: ${e.message}`);
      process.exit(1);
    }
    fs.writeFileSync(outFile, JSON.stringify(plan, null, 1));
    const counts = {};
    for (const s of plan.sentences) counts[s.intent] = (counts[s.intent] ?? 0) + 1;
    console.log(`plan (${plan.lang}): ${plan.sentences.length} sentences`, JSON.stringify(counts));
  }
}
