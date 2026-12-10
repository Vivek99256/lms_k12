// Build an analysed plan (new path) for a list of narration lines, for the Python render tests and the sample generator.
//   node make_plan.mjs <lang> <math: real|fake|off> <lines.json> <plan.json>
// lines.json: {"<lang>": [{"id":"L01","text":"..."}, ...]} or a bare array. Each line becomes one scene (one WAV).
// math=fake uses the test double in edu-core/narration/test-support (for development before the maths module exists).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..');
const EDU = path.resolve(ENGINE, '..', 'edu-core');

export async function makePlan(lang, mathMode, lines) {
  const {buildNewPlan, loadEduCore} = await import(pathToFileURL(path.join(ENGINE, 'analyze-lang.mjs')).href);
  const profiles = JSON.parse(fs.readFileSync(path.join(ENGINE, 'profiles.json'), 'utf8'));
  const caps = JSON.parse(fs.readFileSync(path.join(ENGINE, 'capabilities.json'), 'utf8'));
  let edu = await loadEduCore();
  if (mathMode === 'fake') {
    const fake = await import(pathToFileURL(path.join(EDU, 'narration', 'test-support', 'fake-math.mjs')).href);
    const prep = edu.prepareNarration;
    edu = {...edu, prepareNarration: (t, o) => prep(t, {...o, deps: fake})};
  }
  const input = {
    language: lang, features: {multilingual: true, mathSpeech: mathMode !== 'off'},
    scenes: lines.map((l, i) => ({id: l.id ?? `L${String(i + 1).padStart(2, '0')}`, n: i + 2, title: 'Narration', template: 'worked_example', narration: l.text, concepts: [], direction: {}})),
    source: {},
  };
  return buildNewPlan(input, profiles, caps, edu);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [lang, mathMode, linesFile, outFile] = process.argv.slice(2);
  const raw = JSON.parse(fs.readFileSync(linesFile, 'utf8'));
  const lines = Array.isArray(raw) ? raw : raw[lang] ?? raw[lang.split('-')[0]];
  const plan = await makePlan(lang, mathMode, lines);
  fs.writeFileSync(outFile, JSON.stringify(plan, null, 1));
  console.log(`plan ${plan.lang}: ${plan.sentences.length} sentences, math=${mathMode}`);
}
