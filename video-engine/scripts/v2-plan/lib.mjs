// Planner-side services of the universal visual engine (v2), for the backend planner to call through scripts/v2-plan.mjs:
//   digest  the component catalogue as text a planner can read (only components allowed for the chosen style)
//   check   deterministic validation of planned scenes (component ids, parameters, exact maths, time references, style limits)
//   bind    resolve `{sentence, say: "phrase"}` time references to the display token the voice engine spoke, so a panel appears on the word
// Nothing here names a subject, chapter, concept or standard. It reads component METADATA only (no React, no Remotion) and runs on plain Node.
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

export const MODES = ['whiteboard', '2d', '3d'];
/** Time-reference forms a planner may use. `say` is bound to a spoken word after the voice is made (see bindScene). */
export const AT_HELP = [
  '{"sentence": k}                      the start of narration sentence k (0 = the first sentence)',
  '{"sentence": k, "say": "words"}      the moment the voice says "words" inside sentence k (best for syncing a reveal to a spoken word)',
  '{"after": "panelId"}                 when another panel has finished appearing',
  '{"ms": n}                            n milliseconds into the scene',
  'any of these may add "offsetMs": n   (negative = earlier)',
].join('\n');

// ------------------------------------------------------------------------------------------------ text helpers

const MINUS = /[−‒–—]/g;
/** One spelling for comparing a spoken/written word: lower case, letters, digits and the maths marks / . - kept. */
export const normWord = (w) => String(w).toLowerCase().replace(MINUS, '-').replace(/[^\p{L}\p{N}/.\-]+/gu, '');
const words = (text) => String(text).trim().split(/\s+/).map(normWord).filter(Boolean);

/** Index of the first run of `phrase` words inside `tokenWords`, or -1. A phrase that is only a prefix of a longer token ("3/8," vs "3/8") still matches. */
export function findPhrase(tokenWords, phrase) {
  const want = words(phrase);
  if (!want.length) return -1;
  for (let i = 0; i + want.length <= tokenWords.length; i++) {
    if (want.every((w, k) => tokenWords[i + k] === w)) return i;
  }
  for (let i = 0; i + want.length <= tokenWords.length; i++) {
    if (want.every((w, k) => tokenWords[i + k].startsWith(w) || w.startsWith(tokenWords[i + k]))) return i;
  }
  return -1;
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Visit every object that looks like a time reference carrying `say` (anywhere in a scene) and call fn(at, path). */
function eachSay(node, fn, pth = '') {
  if (Array.isArray(node)) node.forEach((v, i) => eachSay(v, fn, `${pth}[${i}]`));
  else if (isObj(node)) {
    if ('say' in node && 'sentence' in node) fn(node, pth);
    for (const [k, v] of Object.entries(node)) if (k !== 'say') eachSay(v, fn, pth ? `${pth}.${k}` : k);
  }
}

// ------------------------------------------------------------------------------------------------ digest

function fmtSchema(s, depth = 0) {
  if (!s) return 'any';
  const opt = s.optional || (s.default !== undefined) ? '?' : '';
  switch (s.kind) {
    case 'string': return s.oneOf ? s.oneOf.join('|') : 'text';
    case 'math': return 'math';
    case 'number': return `${s.integer ? 'int' : 'number'}${s.min !== undefined || s.max !== undefined ? `(${s.min ?? ''}..${s.max ?? ''})` : ''}`;
    case 'boolean': return 'true|false';
    case 'at': return 'At';
    case 'any': return 'any';
    case 'array': return `[${fmtSchema(s.item, depth + 1)}${s.maxItems ? `, max ${s.maxItems}` : ''}]`;
    case 'object': {
      if (depth > 2) return '{...}';
      return `{${Object.entries(s.shape).map(([k, v]) => `${k}${v.optional || v.default !== undefined ? '?' : ''}: ${fmtSchema(v, depth + 1)}`).join(', ')}}`;
    }
    default: return opt ? 'any' : 'any';
  }
}

/**
 * The catalogue as prompt text. `modes` limits the components to those that can draw in one of the given modes; `script` to those that set that script.
 * Returns {text, components} (the ids included).
 */
export async function digest({modes = MODES, script = 'latin', maxCost = 3, examples = 1, brief = false} = {}) {
  const reg = await load('src/v2/registry.ts');
  const types = await load('src/v2/types.ts');
  const layout = await load('src/v2/runtime/layout.ts');
  void types;
  const allow = new Set(modes);
  const packs = reg.packMetas();
  const out = [];
  const ids = [];
  for (const p of packs) {
    const comps = p.components.filter((c) => c.modes.some((m) => allow.has(m)) && (c.scripts.includes(script) || c.scripts.includes('any')) && c.cost <= maxCost && c.id !== 'legacy.scene');
    if (!comps.length) continue;
    out.push(brief ? `### Pack ${p.id}: ${p.title}. ${p.summary}` : `### Pack ${p.id}: ${p.title}\n${p.guidance}`);
    for (const c of comps) {
      ids.push(c.id);
      if (brief) { out.push(`- ${c.id} [${c.modes.join('/')}; cost ${c.cost}; intents: ${c.intents.join(', ')}] ${c.summary}`); continue; }
      const ex = (c.examples ?? []).slice(0, examples).map((e) => `Example "${e.name}": ${JSON.stringify(e.params)}`).join('\n');
      out.push(`- ${c.id} [${c.modes.join('/')}; cost ${c.cost}; intents: ${c.intents.join(', ')}]\n  ${c.summary}\n  params: ${fmtSchema(c.params)}\n  ${ex}`);
    }
  }
  const presets = Object.entries(layout.LAYOUT_REGIONS).map(([k, v]) => `${k}: ${v.filter((r) => r !== 'main').join(', ') || 'main'}`).join('; ');
  return {text: out.join('\n'), components: ids, layouts: presets};
}

// ------------------------------------------------------------------------------------------------ check

/**
 * The narration's sentences exactly as the voice counts them (edu-core's language-aware splitter, the one the voice path uses when it speaks maths), or null
 * when edu-core is not available next to this engine. EDU_CORE_DIR overrides the sibling folder.
 */
let eduCore;
async function spokenSentences(narration) {
  try {
    eduCore ??= await import(pathToFileURL(path.join(process.env.EDU_CORE_DIR || path.resolve(ROOT, '..', 'edu-core'), 'narration', 'prepare.mjs')).href);
    return eduCore.prepareNarration(narration, {lang: 'en-IN'}).sentences.map((s) => s.display);
  } catch {
    return null;
  }
}

/**
 * Validate planned scenes.
 * items: [{id, sentences: string[], scene}]. opts: {modes?: allowed modes, maxPanels?: number, script?: string}.
 * Returns [{id, issues: [{path, message, level}]}] in the same order. A scene is renderable when none of its issues has level "error".
 */
export async function checkScenes(items, opts = {}) {
  const {validateScene} = await load('src/v2/scene-validate.ts');
  const reg = await load('src/v2/registry.ts');
  const allow = new Set(opts.modes ?? MODES);
  const maxPanels = opts.maxPanels ?? 4;
  return Promise.all(items.map(async (item) => {
    const issues = [];
    const add = (p, message, level = 'error') => issues.push({path: p, message, level});
    const scene = JSON.parse(JSON.stringify(item.scene ?? null));
    // The voice splits narration with edu-core ("Quadrant I. To" and "sign of y. Next" stay ONE spoken sentence), so a cue is judged against that count when the narration is given;
    // the plan's own sentence list is only the fallback when edu-core is not next to this engine.
    const sentences = (typeof item.narration === 'string' ? await spokenSentences(item.narration) : null) ?? (Array.isArray(item.sentences) ? item.sentences : []);
    if (!isObj(scene)) return {id: item.id, issues: [{path: '(scene)', message: 'must be an object', level: 'error'}]};
    // `say` references: the phrase must really be in the sentence it points at; the engine itself is given the plain sentence reference.
    eachSay(scene, (at, p) => {
      const k = at.sentence;
      if (!Number.isInteger(k) || k < 0 || k >= sentences.length) { add(p, `sentence ${k} does not exist (the scene has ${sentences.length})`); }
      else if (typeof at.say !== 'string' || !at.say.trim()) add(p, '"say" must be the words to wait for');
      else if (findPhrase(words(sentences[k]), at.say) < 0) add(p, `"${at.say}" is not spoken in sentence ${k}; copy the words exactly from that sentence`, 'warning');
      delete at.say;
    });
    issues.push(...validateScene(scene, {knownCues: [], sentenceCount: sentences.length, beatCount: 0}));
    const panels = Array.isArray(scene.panels) ? scene.panels : [];
    if (panels.length > maxPanels) add('panels', `has ${panels.length} panels; use at most ${maxPanels} so each stays large enough to read`);
    let heavy = 0;
    panels.forEach((p, i) => {
      const meta = typeof p?.component === 'string' ? reg.getMeta(p.component) : undefined;
      if (!meta) return;
      if (!meta.modes.some((m) => allow.has(m))) add(`panels[${i}].component`, `${p.component} draws in ${meta.modes.join('/')} only, which this video style does not use`);
      if (meta.cost >= 3) heavy++;
      if (i > 0 && p.enter === undefined) add(`panels[${i}].enter`, 'needs a time: give {"sentence": k} (optionally with "say") for the sentence where the teacher introduces it, or {"sentence": 0} if it really belongs on screen from the start', 'error');
    });
    if (heavy > 1) add('panels', 'has more than one 3D panel; keep one 3D panel per scene so it stays large and the render stays fast');
    return {id: item.id, issues};
  }));
}

// ------------------------------------------------------------------------------------------------ bind

/**
 * Resolve `say` references against the voice's display tokens. sentences: [{text, tokens: [{i, text, start, end}]}] in scene order.
 * Returns {scene, report}: the scene with every `{sentence, say}` rewritten to `{sentence, token}` (or just `{sentence}` when the phrase was not found).
 */
export function bindScene(sceneIn, sentences) {
  const scene = JSON.parse(JSON.stringify(sceneIn));
  const report = [];
  eachSay(scene, (at, p) => {
    const k = at.sentence;
    const s = sentences[k];
    const say = at.say;
    delete at.say;
    const entry = {path: p, sentence: k, say, token: null, resolved: false};
    if (s && Array.isArray(s.tokens) && s.tokens.length) {
      const idx = findPhrase(s.tokens.map((t) => normWord(t.text)), say);
      if (idx >= 0) { at.token = s.tokens[idx].i ?? idx; entry.token = at.token; entry.resolved = true; }
    }
    report.push(entry);
  });
  return {scene, report};
}
