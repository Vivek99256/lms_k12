// Automatic scene-spec generation for the whole chapter. Nothing here is written per chapter: it reads the approved narration, concepts,
// definitions, objectives and outcomes, asks the model for a validated JSON spec per scene, and repairs it from validator feedback.
//   node --import tsx gen/generate.mjs storyboard [--model m]
//   node --import tsx gen/generate.mjs scenes [--ids s1,s2] [--model m] [--parallel 3] [--tag run1]
import fs from 'node:fs';
import path from 'node:path';
import {gemini, metrics, parseJson, pickOutcomes, root, sceneContext, STORYBOARD_SYSTEM, SYSTEM} from './lib.mjs';
import {validate} from '../src/v2/validate2.ts';

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const models = flag('--models', flag('--model', 'gemini-3.5-flash')).split(',');
let model = models[0];
const fallbacks = [];
// the same single-active-model-with-fallback idea as production: a daily-quota error moves everything to the next model
async function ask(o) {
  for (;;) {
    const used = model;
    try { return await gemini({...o, model: used}); }
    catch (e) {
      if (e.code !== 'DAILY_QUOTA') throw e;
      if (model !== used) continue; // another worker already moved to the next model
      const i = models.indexOf(model);
      if (i + 1 >= models.length) throw e;
      fallbacks.push({from: model, to: models[i + 1], at: new Date().toISOString()});
      console.log(`!! ${model} daily quota exhausted -> falling back to ${models[i + 1]}`);
      model = models[i + 1];
    }
  }
}
const tries = Number(flag('--tries', '4'));
const parallel = Number(flag('--parallel', '3'));
const tag = flag('--tag', 'run');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/v2/scenes.json'), 'utf8'));
const chapter = {title: data.meta.chapter, subject: data.meta.subject, standard: data.meta.standard};
const dir = path.join(root, 'data/v2');
fs.mkdirSync(path.join(dir, 'specs'), {recursive: true});

const classify = (m) => (/unknown field/.test(m) ? 'unknown-field' : /outside the stage|outside \d/.test(m) ? 'out-of-stage' : /overlap/.test(m) ? 'overlap' : /not covered|concept ".*" must/.test(m) ? 'concept-coverage' : /nothing changes/.test(m) ? 'motion-density'
  : /camera/.test(m) ? 'camera' : /label|words|on-screen text/.test(m) ? 'text-budget' : /not an object id|not a prop|not allowed|invalid/.test(m) ? 'bad-reference-or-enum' : /required|must be/.test(m) ? 'shape-or-range' : 'other');

async function storyboard() {
  const user = `${chapter.title} — ${chapter.subject}, standard ${chapter.standard}\n\n` + data.scenes.map((s) => `SCENE ${s.id} "${s.title}" (${(s.durationInFrames / 30).toFixed(0)} s)\nconcepts: ${s.concepts.map((c) => c.name).join('; ') || '(chapter-level)'}\nnarration: ${s.narration}`).join('\n\n');
  const t0 = Date.now();
  let r, sb, history = [], prompt = user, parseFailures = 0;
  for (let a = 0; a < 3; a++) {
    r = await ask({system: STORYBOARD_SYSTEM, user: prompt, history, purpose: 'storyboard:try' + a, temperature: a ? 0.4 : 0.9, maxOutputTokens: 16000});
    try { sb = parseJson(r.text); if (!Array.isArray(sb.scenes) || sb.scenes.length !== data.scenes.length) throw new Error('scenes array must have exactly ' + data.scenes.length + ' entries'); break; }
    catch (e) { parseFailures++; history.push({role: 'user', parts: [{text: prompt}]}, {role: 'model', parts: [{text: r.text.trim()}]}); prompt = 'Your JSON was rejected: ' + e.message + '. Return the complete corrected JSON object only.'; sb = null; }
  }
  if (!sb) throw new Error('storyboard failed after retries');
  console.log('storyboard parse/shape failures before success:', parseFailures);
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 1));
  fs.writeFileSync(path.join(dir, 'metrics.storyboard.json'), JSON.stringify(metrics, null, 1));
  console.log(`storyboard ${sb.scenes.length} scenes in ${((Date.now() - t0) / 1000).toFixed(1)} s, tokens in ${r.usage.promptTokens} out ${r.usage.outputTokens} thought ${r.usage.thoughtTokens}${r.cached ? ' (cached)' : ''}`);
  for (const s of sb.scenes) console.log(s.id.padEnd(4), s.env.padEnd(9), s.structure.padEnd(11), String(s.sim).padEnd(10), (s.hero_props ?? []).join(',').padEnd(34), s.guide, '|', s.idea.slice(0, 90));
}

async function oneScene(scene, sb, prevSb) {
  const t0 = Date.now();
  const entry = sb.scenes.find((x) => x.id === scene.id);
  const ctx = {sentenceStarts: scene.sentences.map((s) => s.start), durationSeconds: scene.durationInFrames / 30, concepts: scene.concepts.map((c) => c.name)};
  const outcomes = pickOutcomes(scene, data.outcomes);
  const direction = `STORYBOARD DIRECTION for this scene (follow it; it is chosen so the chapter's scenes look different from each other):\n${JSON.stringify(entry)}${prevSb ? `\nPrevious scene looked like: env ${prevSb.env}, structure ${prevSb.structure}. Do not repeat that look.` : ''}`;
  const user = `${sceneContext(chapter, scene, outcomes)}\n\n${direction}\n\nReturn the scene spec JSON.`;
  const history = [];
  const attempts = [];
  let spec = null, norm = null, lastText = '';
  const modelsUsed = [];
  for (let a = 0; a < tries; a++) {
    const prompt = a === 0 ? user : `The validator rejected your spec:\n- ${attempts[a - 1].errors.slice(0, 14).join('\n- ')}\nFix ONLY these problems and return the complete corrected JSON.`;
    const r = await ask({system: SYSTEM, user: prompt, history, purpose: `scene:${scene.id}:try${a}`, temperature: a === 0 ? 0.85 : 0.4, maxOutputTokens: 14000});
    history.push({role: 'user', parts: [{text: prompt}]}, {role: 'model', parts: [{text: r.text}]});
    lastText = r.text; modelsUsed.push(r.model);
    let raw;
    try { raw = parseJson(r.text); } catch (e) { attempts.push({errors: [`not valid JSON (${String(e.message).slice(0, 60)}); return one complete JSON object`], usage: r.usage, ms: r.ms}); continue; }
    const res = validate(raw, ctx);
    attempts.push({errors: res.errors, warnings: res.warnings, usage: r.usage, ms: r.ms, cached: r.cached});
    if (res.errors.length === 0) { spec = raw; norm = res.spec; break; }
  }
  const out = {id: scene.id, ok: !!norm, models: [...new Set(modelsUsed)], finalModel: modelsUsed[modelsUsed.length - 1], attempts: attempts.length, firstTryOk: attempts[0]?.errors.length === 0, errorsByType: {}, ms: Date.now() - t0, tokens: {prompt: 0, output: 0, thought: 0}};
  for (const at of attempts) { for (const e of at.errors) out.errorsByType[classify(e)] = (out.errorsByType[classify(e)] ?? 0) + 1; out.tokens.prompt += at.usage?.promptTokens ?? 0; out.tokens.output += at.usage?.outputTokens ?? 0; out.tokens.thought += at.usage?.thoughtTokens ?? 0; }
  out.lastErrors = attempts[attempts.length - 1]?.errors ?? [];
  fs.writeFileSync(path.join(dir, 'specs', `${scene.id}.raw.json`), lastText);
  if (norm) fs.writeFileSync(path.join(dir, 'specs', `${scene.id}.spec.json`), JSON.stringify(norm));
  console.log(`${scene.id.padEnd(4)} ${out.ok ? 'OK ' : 'FAIL'} tries ${attempts.length} ${(out.ms / 1000).toFixed(1)}s tok ${out.tokens.prompt}/${out.tokens.output}/${out.tokens.thought}${out.ok ? '' : ' :: ' + out.lastErrors.slice(0, 2).join(' ; ')}`);
  return out;
}

async function scenes() {
  const sb = JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'), 'utf8'));
  const ids = flag('--ids') ? flag('--ids').split(',') : data.scenes.map((s) => s.id);
  const todo = data.scenes.filter((s) => ids.includes(s.id));
  const results = [];
  const t0 = Date.now();
  let next = 0;
  await Promise.all(Array.from({length: parallel}, async () => {
    while (next < todo.length) {
      const s = todo[next++];
      const idx = data.scenes.findIndex((x) => x.id === s.id);
      try { results.push(await oneScene(s, sb, idx > 0 ? sb.scenes.find((x) => x.id === data.scenes[idx - 1].id) : null)); } catch (e) { console.log(s.id, 'ERROR', e.message); results.push({id: s.id, ok: false, error: e.message}); }
    }
  }));
  const wall = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(dir, `metrics.${tag}.json`), JSON.stringify({models, fallbacks, parallel, wallSeconds: wall, results, calls: metrics}, null, 1));
  console.log(`done ${results.filter((r) => r.ok).length}/${results.length} ok in ${wall.toFixed(0)} s wall`);
}

if (cmd === 'storyboard') await storyboard(); else if (cmd === 'scenes') await scenes(); else console.log('usage: storyboard | scenes');
