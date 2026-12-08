// Gemini client (disk cache, retry/backoff, per-call metering) and the prompt builders. The vocabulary shown to the model is generated from
// src/v2/types.ts, so the prompt, the validator and the renderer can never drift apart.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ACTIONS, ANGLES, CHARTS, COLORS, DISTS, EMOTES, ENVS, LAYOUTS, LIMITS, LOOKS, MOVES, POSES, PROPS, SHAPES, SIMS, SLOTS, TRANSITIONS} from '../src/v2/types.ts';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, '.work/gemini-cache');
fs.mkdirSync(cacheDir, {recursive: true});
const envText = fs.readFileSync('c:/vivek work/next_lms_erp/.env', 'utf8');
const KEY = (envText.match(/^VIDEO_GENERATION_GEMINI_API_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '');
if (!KEY) throw new Error('video-only Gemini key not found');

export const metrics = [];
/** One model call. Returns {text, usage, ms, cached}. `purpose` labels the call in the metrics log. */
export async function gemini({model, system, user, history = [], purpose, temperature = 0.8, maxOutputTokens = 12000, useCache = true}) {
  const contents = [...history, {role: 'user', parts: [{text: user}]}];
  const body = {
    systemInstruction: {parts: [{text: system}]}, contents,
    generationConfig: {responseMimeType: 'application/json', temperature, maxOutputTokens, ...(model.includes('2.5') ? {thinkingConfig: {thinkingBudget: 256}} : {thinkingConfig: {thinkingLevel: 'low'}})},
  };
  const hash = crypto.createHash('sha256').update(JSON.stringify({model, body})).digest('hex').slice(0, 24);
  const file = path.join(cacheDir, `${hash}.json`);
  if (useCache && fs.existsSync(file)) {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    metrics.push({purpose, model, cached: true, ms: 0, originalMs: c.ms, ...c.usage});
    return {...c, model, cached: true};
  }
  let lastErr = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const t0 = Date.now();
    let r, j;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {method: 'POST', headers: {'content-type': 'application/json', 'x-goog-api-key': KEY}, body: JSON.stringify(body)});
      j = await r.json();
    } catch (e) { lastErr = String(e.message); await sleep(2000 * (attempt + 1)); continue; }
    const ms = Date.now() - t0;
    if (r.ok) {
      const text = (j.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      const u = j.usageMetadata ?? {};
      const usage = {promptTokens: u.promptTokenCount ?? 0, outputTokens: u.candidatesTokenCount ?? 0, thoughtTokens: u.thoughtsTokenCount ?? 0, totalTokens: u.totalTokenCount ?? 0};
      const rec = {text, usage, ms, finish: j.candidates?.[0]?.finishReason};
      fs.writeFileSync(file, JSON.stringify(rec));
      metrics.push({purpose, model, cached: false, ms, attempt, ...usage});
      return {...rec, model, cached: false};
    }
    lastErr = `${r.status} ${String(j.error?.message ?? '').slice(0, 140)}`;
    if (r.status === 429 && /PerDay/.test(JSON.stringify(j))) { metrics.push({purpose, model, cached: false, ms, error: 'daily quota'}); const e = new Error(`daily quota exhausted for ${model}`); e.code = 'DAILY_QUOTA'; throw e; }
    if (r.status === 429 || r.status >= 500) { metrics.push({purpose, model, cached: false, ms, attempt, error: lastErr}); await sleep(4000 * (attempt + 1) ** 2); continue; }
    break;
  }
  throw new Error(`Gemini ${model} failed: ${lastErr}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  return JSON.parse(t);
}

// ---------------- vocabulary text (generated from the tables) -----------------------------------------------------------------------------------
const list = (o) => Object.entries(o).map(([k, v]) => `  - ${k}${v.variants?.length ? ` [variants: ${v.variants.join(', ')}]` : ''}: ${v.about ?? v}`).join('\n');
const vocab = () => `
PROPS (type "prop"; origin at the base, about 1 unit = 1 metre, "size" multiplies):
${list(PROPS)}
SHAPES (type "shape"): ${SHAPES.join(', ')}
COLORS (names only): ${Object.keys(COLORS).join(', ')}
ENVIRONMENTS ("env"):
${list(ENVS)}
SIMULATIONS (type "sim"; each computes REAL physics/maths every frame; params are [min,max,default]):
${Object.entries(SIMS).map(([k, v]) => `  - ${k}: ${v.about}. params: ${Object.entries(v.params).map(([p, r]) => `${p} [${r[0]},${r[1]}]`).join(', ')}`).join('\n')}
  A sim may name a "body" prop (default cricket_ball; ensemble draws coloured dots). Use a sim ONLY when the real mechanism is the concept being explained.
CHARTS (type "chart"): ${CHARTS.join(', ')}. series = 1..${LIMITS.series} arrays of 2..${LIMITS.seriesPts} numbers 0..100. "curve" draws lines; "bars" uses series[0] as bars; "band" shades between series[0] (lower) and series[1] (upper). seriesColors optional.
ARRAYS (type "array"): layout ${LAYOUTS.join('|')}, items [{prop|shape, variant?, label?, color?, at?}] (2..${LIMITS.items}), spacing 1..8, connectors true draws arrows between items. Use for sequences, comparisons, cycles.
ARROWS (type "arrow"): {from:[x,y,z], to:[x,y,z], color, label?}. Arrows do not move.
EVENTS ("do"): ${ACTIONS.join(', ')}. move needs "to":[x,y,z]; color needs "color"; spin "value" = turns; scale "value" = multiplier; bounce "value" = height; start begins a sim/chart that was shown earlier; highlight draws a glowing halo.
CAMERA keys: {at, focus:[ids | "all" | "guide"], angle: ${ANGLES.join('|')}, dist: ${DISTS.join('|')}, move: ${MOVES.join('|')} (ease default; cut = hard cut; orbit = slow sweep around), fov 25..70}. The camera frames the focus objects automatically.
GUIDE keys (the cartoon science buddy): {at, pose: ${POSES.join('|')}, look: ${LOOKS.join('|')}, lookAt: id, target: id (required for point/present), emote: ${EMOTES.join('|')}, slot: ${SLOTS.join('|')}}. The guide stands beside the framed objects (slot left/right = side of the picture, "off" = walks away) and walks when the slot changes.
TRANSITIONS ("transition", how this scene opens): ${TRANSITIONS.join(', ')}.
LIMITS: ${LIMITS.objects} objects max, ${LIMITS.events} events, ${LIMITS.camera} camera keys, ${LIMITS.guide} guide keys, ${LIMITS.labels} labels total (each ≤${LIMITS.labelChars} chars, ≤26 words on the whole screen), stage x ±${LIMITS.x}, y 0..${LIMITS.yMax}, z ${LIMITS.zMin}..${LIMITS.zMax} (z+ is toward the camera).`;

const FORMAT_EXAMPLE = {
  version: 2, idea: 'one sentence naming the visual metaphor', env: 'lab', transition: 'iris',
  objects: [{id: 'a', type: 'shape', shape: 'sphere', pos: [-3, 1, 0], size: 1.2, color: 'amber', label: 'short', show: {s: 1, dt: 0.3}}, {id: 'b', type: 'prop', prop: 'book', pos: [3, 0, 0], show: {s: 2}}, {id: 'arr', type: 'arrow', from: [-2, 1, 0], to: [2, 1, 0], color: 'sky', show: {s: 3}}],
  camera: [{at: {s: 0}, focus: ['all'], angle: 'three_quarter', dist: 'wide'}, {at: {s: 2}, focus: ['a'], angle: 'front', dist: 'close', move: 'ease'}],
  guide: [{at: {s: 0}, pose: 'wave', emote: 'happy', slot: 'right'}, {at: {s: 2, dt: 0.2}, pose: 'point', target: 'a', look: 'object', slot: 'right'}],
  events: [{at: {s: 3}, target: 'a', do: 'move', to: [3, 1, 0], dur: 1.5}, {at: {s: 3, dt: 1.6}, target: 'b', do: 'pulse'}],
  covers: [{concept: '<exact concept name from the list>', objects: ['a', 'b'], at: {s: 2}}],
};

export const SYSTEM = `You are the visual director for a school science video (Indian classroom, ages 13-15). For ONE scene you output ONLY a JSON "scene spec": a plan that a fixed 3D renderer draws while an approved narration plays. You never write code; only the vocabulary below exists, and any other field or value is rejected.

WHAT MAKES A GOOD SCENE
1. The picture must EXPLAIN the concept. Show the mechanism, the comparison, the change over time or the data: objects that move, grow, split, connect, race or fail. Never use a scene to display sentences; text is only for short labels (nouns/quantities), at most ${LIMITS.labels} labels and 26 words in total.
2. Tie every reveal to the narration: anchors are {"s": sentence number (1 = first sentence, 0 = scene start), "dt": seconds after that sentence starts}. Show an object just as the sentence names it; make the thing the sentence describes HAPPEN (event) while it is spoken.
3. Use real physical/size relationships (a ball, a car, an atom are not the same size), a clear left-to-right or cause-to-effect order, and no overlapping objects (keep centres at least 2.5 units apart for size-1 props).
4. Something must change at least every 8 seconds (a reveal, an event, a camera move, a guide gesture). Vary camera angle/distance; start wide, move in on the important object, end on the takeaway. Camera key at s:0 is required, then at least one every ~12 s.
5. The guide is a character, not a label: use pose + emote to match the narration (a question → think/surprised, a surprising fact → surprised/wonder, a conclusion → nod/proud/cheer), point at the object being discussed, look at the camera when addressing the learner. Keep the guide off (slot "off") when the objects alone are enough.
6. "covers" must list EVERY concept of the scene, copied exactly, with the object ids that visualise it.
7. Be specific to THIS scene's idea. Do not fall back on a generic arrangement; follow the storyboard direction you are given (idea, environment, structure, hero props).
8. Facts must follow the supplied concept definitions, objectives and textbook evidence. Do not add facts, numbers or names that are not supported by them. Use the narration's own examples.

OUTPUT: one JSON object, keys exactly: version (2), idea, env, transition, objects, camera, guide, events, covers. Coordinates are [x, y, z].
${vocab()}

FORMAT EXAMPLE (structure only; the content is meaningless, never reuse it):
${JSON.stringify(FORMAT_EXAMPLE)}`;

export const STORYBOARD_SYSTEM = `You are the head of visuals for a school science video made of many short scenes. Given all scenes (narration, concepts), assign each scene a DIFFERENT visual treatment so the video never feels repetitive, while every treatment explains that scene's concepts visually.
Output ONLY JSON: {"scenes":[{"id","idea","env","structure","hero_props":[prop names],"shapes":[shape names],"sim":null|name,"guide":"narrator"|"demonstrator"|"absent","camera_style":"short phrase"}]}.
- idea: ONE concrete sentence describing what the viewer SEES that teaches the concept (objects, what moves/changes, what is compared). Not "a slide", not a list of words.
- env: one of ${Object.keys(ENVS).join(', ')}. Never the same env in two consecutive scenes; no env in more than 6 scenes.
- structure: one of comparison, process, cause_effect, timeline, chart, simulation, analogy, zoom_in, build_up, sorting, before_after.
- hero_props: 0..3 names from this list: ${Object.keys(PROPS).join(', ')}. Choose props that really belong to the concept or its narration example; across the whole chapter no prop more than 3 times as a hero and use at least 12 different props overall.
- sim: use one of ${Object.keys(SIMS).join(', ')} ONLY where that exact mechanism is the concept (e.g. uncertainty/chaos → ensemble, a thrown ball → projectile, free fall → fall); at most 2 scenes per sim kind, null elsewhere.
- Vary structures: no structure more than 4 times overall and never the same in two consecutive scenes.
- EVERYTHING must be something that exists in a 3D world: real objects, models, diagrams built from shapes/arrows/arrays/charts, or characters. NEVER propose screens, dashboards, displays, documents, notepads, ledgers, split screens, collages, icons, panels or any UI. If the narration mentions a report or a screen, show what it is ABOUT instead.
- Choose env by what the scene shows (read each env description), not for variety alone; "night" is only for space, deep time or big-picture ideas.
- Read each simulation's description: when a scene's concept IS that mechanism, you should use it (it is real physics and far more convincing than a drawing).
- Stay faithful to the narration and the concept definitions supplied; do not invent facts.`;

export function sceneContext(chapter, scene, outcomes) {
  const sents = scene.sentences.map((s, i) => `  ${i + 1}. [${s.start.toFixed(1)}-${s.end.toFixed(1)}s, ${s.intent}] ${s.text}`).join('\n');
  const concepts = scene.concepts.length
    ? scene.concepts.map((c) => `- "${c.name}" (topic: ${c.topic})\n    definition: ${c.definition}\n    objectives: ${c.objectives.slice(0, 2).join(' | ')}\n    textbook evidence: ${(c.evidence[0] ?? '').slice(0, 300)}\n    real-world examples: ${c.examples.join(' | ').slice(0, 300)}${c.misconception ? `\n    common misconception: ${c.misconception.slice(0, 260)}` : ''}`).join('\n')
    : '(no individual concept: this is a chapter-level scene; "covers" may be an empty array)';
  const lo = outcomes.length ? `\nLEARNING OUTCOMES linked to this scene:\n${outcomes.map((o) => `- ${o.code}: ${o.text.slice(0, 220)}`).join('\n')}` : '';
  return `CHAPTER: ${chapter.title} (${chapter.subject}, standard ${chapter.standard})
SCENE ${scene.id}: "${scene.title}", length ${(scene.durationInFrames / 30).toFixed(1)} s, ${scene.sentences.length} sentences
NARRATION (approved; sentence number, time window, intent):
${sents}
CONCEPTS TO VISUALISE (copy the names exactly in "covers"):
${concepts}${lo}`;
}

/** Learning outcomes whose words overlap the scene's concepts most (outcomes are chapter-level, so this just picks the most relevant few). */
export function pickOutcomes(scene, outcomes, n = 3) {
  const words = new Set(scene.concepts.flatMap((c) => `${c.name} ${c.definition}`.toLowerCase().match(/[a-z]{5,}/g) ?? []));
  return outcomes.map((o) => ({o, s: (o.text.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => words.has(w)).length})).filter((x) => x.s > 1).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.o);
}
