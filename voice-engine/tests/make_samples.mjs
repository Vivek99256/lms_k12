// Generates the Phase 1 listening samples for a human to judge. Uses ONLY the synthetic generic-maths lines below (no chapter or subject content).
//   node tests/make_samples.mjs <outDir> --python <python.exe> --models-root <dir with indic-tiny-tts-{english,hindi,gujarati}> [--math real|fake] [--threads 4]
// Env fallbacks: VOICE_PYTHON, VOICE_MODELS_ROOT. Writes <outDir>/<clip>.wav and <outDir>/manifest.json (display text, spoken text, expected phrase, a verdict slot).
// Nothing here can tell you how a clip SOUNDS: a person must listen and fill in "verdict".
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {makePlan} from './make_plan.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..');

const argv = process.argv.slice(2);
const flag = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const outDir = argv.find((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
const python = flag('--python', process.env.VOICE_PYTHON);
const modelsRoot = flag('--models-root', process.env.VOICE_MODELS_ROOT);
const mathMode = flag('--math', 'real');
const threads = flag('--threads', '4');
if (!outDir || !python || !modelsRoot) {
  console.error('usage: node make_samples.mjs <outDir> --python <python> --models-root <dir> [--math real|fake]');
  process.exit(2);
}

const MODEL_DIRS = {'en-IN': 'indic-tiny-tts-english', 'hi-IN': 'indic-tiny-tts-hindi', 'gu-IN': 'indic-tiny-tts-gujarati'};
// A lone variable in prose is wrapped in $...$ (the maths module leaves a bare letter in a sentence as prose, by design).
// Prose in Hindi and Gujarati was drafted by the engineer, not a native speaker: every hi/gu clip carries review.status = needs-native-review.
const LINES = {
  'en-IN': [
    ['fraction', 'The fraction 3/4 is the same as 0.75.', 'the fraction three fourths (three quarters) is the same as zero point seven five'],
    ['negative', 'Subtracting a negative gives 5 - (-3) = 8.', 'five minus negative three equals eight (the two signs are different words)'],
    ['equation', 'Solve 2x + 3 = 11, so x = 4.', 'solve two ex plus three equals eleven, so ex equals four'],
    ['divide', 'Dividing by a fraction: 1/2 ÷ 3/4 = 2/3.', 'dividing by a fraction: one half divided by three fourths equals two thirds'],
    ['decimal', 'Multiply 2.5 × 4 = 10.', 'multiply two point five times four equals ten'],
    ['power', 'Squaring gives x^2, and 2^3 = 8.', 'squaring gives ex squared, and two cubed (two to the power three) equals eight'],
    ['root', 'The square root of 49 is √49 = 7.', 'the square root of forty nine is the square root of forty nine equals seven'],
    ['variable', 'Let the number be $x$, then x + x = 2x.', 'let the number be ex, then ex plus ex equals two ex'],
    ['worked', 'Let us add -3/4 and 2/3. First make the denominators equal: -9/12 + 8/12. Now add the numerators: -9 + 8 = -1. So -3/4 + 2/3 = -1/12.', 'minus three fourths and two thirds; minus nine twelfths plus eight twelfths; minus nine plus eight equals minus one; so minus three fourths plus two thirds equals minus one twelfth'],
  ],
  'hi-IN': [
    ['fraction', 'भिन्न 3/4 दशमलव में 0.75 के बराबर है।', 'bhinn teen bata chaar (three over four) dashamlav mein shoonya point saat paanch ... equals 0.75'],
    ['negative', 'ऋणात्मक संख्या घटाने पर 5 - (-3) = 8 होता है।', 'paanch minus (rin) teen barabar aath: both minus signs audible'],
    ['equation', 'समीकरण 2x + 3 = 11 हल कीजिए, तो x = 4 आता है।', 'do ex plus teen barabar gyarah; ex barabar chaar'],
    ['decimal', '2.5 × 4 = 10 होता है।', 'do point paanch guna chaar barabar das'],
    ['power', 'x^2 का अर्थ $x$ गुणा $x$ है, और 2^3 = 8 होता है।', 'ex squared (ex ka varg) ...; do ghan (do ki ghaat teen) barabar aath'],
    ['root', '49 का वर्गमूल √49 = 7 है।', '49 ka vargmool = 7; the root sign is spoken as a word'],
    ['variable', 'मान लीजिए संख्या $x$ है, तब x + x = 2x होगा।', 'maan lijiye sankhya ex hai, tab ex plus ex barabar do ex'],
    ['worked', 'आइए -3/4 और 2/3 को जोड़ें। पहले हर बराबर करें: -9/12 + 8/12। अब अंश जोड़ें: -9 + 8 = -1। इसलिए -3/4 + 2/3 = -1/12।', 'minus 3/4 + 2/3; make denominators equal -9/12 + 8/12; add numerators -9 + 8 = -1; so the sum is -1/12'],
  ],
  'gu-IN': [
    ['fraction', 'અપૂર્ણાંક 3/4 દશાંશમાં 0.75 બરાબર છે.', 'apoornank 3 upar 4 (three over four) equals 0.75'],
    ['negative', 'ઋણ સંખ્યા બાદ કરવાથી 5 - (-3) = 8 થાય છે.', '5 minus (rin) 3 equals 8: both minus signs audible'],
    ['equation', 'સમીકરણ 2x + 3 = 11 ઉકેલો, તો x = 4 મળે છે.', '2 ex plus 3 equals 11; ex equals 4'],
    ['decimal', '2.5 × 4 = 10 થાય છે.', '2 point 5 times 4 equals 10'],
    ['power', 'x^2 એટલે $x$ ગુણ્યા $x$, અને 2^3 = 8 થાય છે.', 'ex squared means ex times ex; 2 cubed equals 8'],
    ['root', '49 નું વર્ગમૂળ √49 = 7 છે.', '49 nu vargmool = 7; the root sign is spoken as a word'],
    ['variable', 'ધારો કે સંખ્યા $x$ છે, તો x + x = 2x થાય.', 'dharo ke sankhya ex chhe, to ex plus ex equals 2 ex'],
    ['worked', 'ચાલો -3/4 અને 2/3 ઉમેરીએ. પહેલા છેદ સરખા કરો: -9/12 + 8/12. હવે અંશ ઉમેરો: -9 + 8 = -1. તેથી -3/4 + 2/3 = -1/12.', 'add -3/4 and 2/3; equal denominators -9/12 + 8/12; add numerators -9 + 8 = -1; so the sum is -1/12'],
  ],
};

// group = one render run: language, voice, mode ('expanded' = maths spoken as words, 'raw' = the symbols are handed to the TTS as written)
const GROUPS = [
  {lang: 'en-IN', voice: 'female', mode: 'expanded', speed: 0.91},
  {lang: 'en-IN', voice: 'female', mode: 'raw', speed: 0.91},
  {lang: 'en-IN', voice: 'male', mode: 'expanded', speed: 0.835},
  {lang: 'en-IN', voice: 'male', mode: 'raw', speed: 0.835},
  {lang: 'hi-IN', voice: 'female', mode: 'expanded', speed: 0.95},
  {lang: 'gu-IN', voice: 'female', mode: 'expanded', speed: 0.95},
];

fs.mkdirSync(outDir, {recursive: true});
const work = path.join(outDir, '_work');
const registry = JSON.parse(fs.readFileSync(path.join(ENGINE, 'models.json'), 'utf8'));
const clips = [], problems = [];

for (const g of GROUPS) {
  const model = path.join(modelsRoot, MODEL_DIRS[g.lang]);
  if (!fs.existsSync(path.join(model, 'onnx', 'text_encoder.onnx'))) { problems.push(`${g.lang}: model not found at ${model}`); continue; }
  const tag = `${g.lang}-${g.voice}-${g.mode}`;
  const gdir = path.join(work, tag);
  fs.mkdirSync(gdir, {recursive: true});
  const lines = LINES[g.lang].map(([key, text]) => ({id: `${tag}-${key}`, text}));
  const plan = await makePlan(g.lang, g.mode === 'raw' ? 'off' : mathMode, lines);
  fs.writeFileSync(path.join(gdir, 'plan.json'), JSON.stringify(plan, null, 1));
  const r = spawnSync(python, ['-I', path.join(ENGINE, 'render.py'), path.join(gdir, 'plan.json'), path.join(gdir, 'audio'), '--voice', g.voice, '--base-speed', String(g.speed), '--threads', threads],
    {encoding: 'utf8', env: {...process.env, VOICE_MODEL_DIR: model}});
  if (r.status !== 0) { problems.push(`${tag}: render failed\n${r.stdout}\n${r.stderr}`); continue; }
  const man = JSON.parse(fs.readFileSync(path.join(gdir, 'audio', 'manifest.json'), 'utf8'));
  for (const sc of man.scenes) {
    const key = sc.id.slice(tag.length + 1);
    const [, , expected] = LINES[g.lang].find((l) => l[0] === key);
    fs.copyFileSync(path.join(gdir, 'audio', sc.file), path.join(outDir, sc.file));
    clips.push({
      file: sc.file, clip: sc.id, language: g.lang, voice: g.voice, mode: g.mode, topic: key, seconds: sc.seconds,
      display: sc.sentences.map((s) => s.text).join(' '),
      spoken: sc.sentences.map((s) => s.spoken).join(' '),
      expected,
      mapping: sc.sentences.map((s) => s.mapping),
      review: g.lang === 'en-IN' ? {status: 'engineer-written'} : {status: 'needs-native-review', note: 'Prose and maths wording drafted without a native speaker.'},
      verdict: null, // listener: 'ok' | 'wrong-words' | 'garbled' | 'unnatural' ... plus notes
      notes: '',
    });
  }
}

const credits = registry.models.filter((m) => GROUPS.some((g) => g.lang === m.language)).map((m) => ({language: m.language, lines: m.attribution.lines}));
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({
  generated: new Date().toISOString(),
  purpose: 'Phase 1 listening check: does maths narration say the right words, in each language, in a natural voice? The generator cannot judge sound; every clip needs a human verdict.',
  contrast: 'For en-IN each topic exists as "expanded" (maths spoken as words by the new path) and "raw" (the symbols handed to the voice as written, as the old path did).',
  mathModule: mathMode,
  credits,
  clips,
  problems,
}, null, 1));

console.log(`clips: ${clips.length}  problems: ${problems.length}`);
for (const c of clips) console.log(`${c.file.padEnd(40)} ${String(c.seconds).padStart(6)}s  ${c.mapping.join(',')}`);
for (const p of problems) console.error(p);
process.exit(problems.length ? 1 : 0);
