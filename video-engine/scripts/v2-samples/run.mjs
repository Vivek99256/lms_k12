// Phase 2 sample pipeline: narration (local voice engine, new multilingual path) -> real word/cue timings -> v2 manifest -> MP4, with render metrics.
//   node scripts/v2-samples/run.mjs --spec 01-number-line|all --out <dir> --python <python.exe> --models-root <dir with indic-tiny-tts-*>
//        [--stills 30,120] [--no-render] [--concurrency 3] [--voice-only]
// Local only: no network, no database, no AI service. The narration in the specs is generic teaching text (no chapter or concept ids);
// Hindi and Gujarati wording is drafted without a native speaker and stays "pending native review".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawn, spawnSync, execFile} from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '..', '..');
const voiceEngine = path.resolve(engine, '..', 'voice-engine');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const has = (n) => args.includes(n);

const outRoot = path.resolve(flag('--out', path.join(os.tmpdir(), 'v2-samples')));
const python = flag('--python', process.env.VOICE_PYTHON);
const modelsRoot = flag('--models-root', process.env.VOICE_MODELS_ROOT);
const concurrency = Number(flag('--concurrency', '3'));
const stills = (flag('--stills', '') || '').split(',').filter(Boolean).map(Number);
const stillFracs = (flag('--stills-frac', '') || '').split(',').filter(Boolean).map(Number);
const FPS = 30, TAIL_S = 1.6;
const MODEL_DIRS = {'en-IN': 'indic-tiny-tts-english', 'hi-IN': 'indic-tiny-tts-hindi', 'gu-IN': 'indic-tiny-tts-gujarati'};
const SPEED = {'en-IN': {female: 0.91, male: 0.835}, 'hi-IN': {female: 0.95, male: 0.95}, 'gu-IN': {female: 0.95, male: 0.95}};

const rawManifest = flag('--raw-manifest'); // render an existing manifest (for example the Science regression sample) with the same metrics
const specDir = path.join(here, 'specs');
const want = flag('--spec', 'all');
const specs = fs.readdirSync(specDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(specDir, f), 'utf8')))
  .filter((s) => want === 'all' || s.id === want || s.id.startsWith(want));
if (!rawManifest && !specs.length) { console.error(`no spec matches "${want}"`); process.exit(2); }
if (!rawManifest && (!python || !modelsRoot)) { console.error('--python and --models-root (or VOICE_PYTHON / VOICE_MODELS_ROOT) are required'); process.exit(2); }

const {makePlan} = rawManifest ? {makePlan: null} : await import(pathToFileURL(path.join(voiceEngine, 'tests', 'make_plan.mjs')).href);

// ---- 1. voice ---------------------------------------------------------------------------------------------------------------------------
async function synthesise(spec, dir) {
  const voiceDir = path.join(dir, 'voice');
  fs.mkdirSync(voiceDir, {recursive: true});
  const byKey = new Map(); // `${lang}|${voice}` -> scene indices
  spec.scenes.forEach((s, i) => { const k = `${s.lang}|${s.voice ?? 'female'}`; byKey.set(k, [...(byKey.get(k) ?? []), i]); });
  const results = new Array(spec.scenes.length);
  for (const [key, idxs] of byKey) {
    const [lang, voice] = key.split('|');
    const lines = idxs.map((i) => ({id: `${spec.id}-s${i + 1}`, text: spec.scenes[i].narration}));
    const stamp = crypto.createHash('sha1').update(JSON.stringify([lines, lang, voice, SPEED[lang][voice]])).digest('hex').slice(0, 12);
    const gdir = path.join(voiceDir, `${lang}-${voice}`);
    const man = path.join(gdir, 'audio', 'manifest.json');
    const stampFile = path.join(gdir, 'stamp');
    if (!(fs.existsSync(man) && fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stamp)) {
      fs.rmSync(gdir, {recursive: true, force: true});
      fs.mkdirSync(gdir, {recursive: true});
      const plan = await makePlan(lang, 'real', lines);
      fs.writeFileSync(path.join(gdir, 'plan.json'), JSON.stringify(plan, null, 1));
      const t = Date.now();
      const r = spawnSync(python, ['-I', path.join(voiceEngine, 'render.py'), path.join(gdir, 'plan.json'), path.join(gdir, 'audio'), '--voice', voice, '--base-speed', String(SPEED[lang][voice]), '--threads', '4'],
        {encoding: 'utf8', env: {...process.env, VOICE_MODEL_DIR: path.join(modelsRoot, MODEL_DIRS[lang])}});
      if (r.status !== 0) throw new Error(`voice render failed for ${key}: ${(r.stderr || r.stdout).slice(-600)}`);
      fs.writeFileSync(stampFile, stamp);
      console.log(`  voice ${key}: ${lines.length} scene(s) in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    }
    const vm = JSON.parse(fs.readFileSync(man, 'utf8'));
    for (const i of idxs) {
      const sc = vm.scenes.find((x) => x.id === `${spec.id}-s${i + 1}`);
      if (!sc) throw new Error(`voice manifest has no scene ${spec.id}-s${i + 1}`);
      results[i] = {sc, wav: path.join(gdir, 'audio', sc.file)};
    }
  }
  return results;
}

// ---- 2. manifest ------------------------------------------------------------------------------------------------------------------------
function buildManifest(spec, voice, publicDir) {
  fs.mkdirSync(path.join(publicDir, 'audio'), {recursive: true});
  const scenes = spec.scenes.map((s, i) => {
    const {sc, wav} = voice[i];
    const file = `${spec.id}-s${i + 1}.wav`;
    fs.copyFileSync(wav, path.join(publicDir, 'audio', file));
    const sentences = sc.sentences.map((x) => ({
      text: x.text, startFrame: Math.round(x.start * FPS), endFrame: Math.round(x.end * FPS),
      tokens: (x.tokens ?? []).map((t) => ({i: t.i, text: t.text, start: t.start, end: t.end})),
      cues: (x.cues ?? []).map((c) => ({id: c.id, tokenIndex: c.tokenIndex, time: c.time})),
    }));
    return {id: `${spec.id}-s${i + 1}`, title: spec.title, template: 'scene_v2', params: s.scene, onScreenText: [], beats: [], sentences,
      durationInFrames: Math.ceil((sc.seconds + TAIL_S) * FPS), audio: `audio/${file}`, concepts: []};
  });
  return {fps: FPS, width: 1920, height: 1080, captions: true, cues: [], meta: {title: spec.title, chapter: spec.title, subject: '', standard: ''}, scenes};
}

// ---- 3. render with metrics ---------------------------------------------------------------------------------------------------------------
const ps = (cmd) => new Promise((res) => execFile('powershell', ['-NoProfile', '-Command', cmd], {maxBuffer: 1 << 24}, (e, out) => res(out ?? '')));
// working set (MB) and cumulative CPU seconds of a process and all its descendants
const treeSample = (pid) => ps(`$all=Get-CimInstance Win32_Process|Select ProcessId,ParentProcessId; $ids=@(${pid}); do{$n=$all|?{$ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId}|%{$_.ProcessId}; $ids+=$n}while($n); $p=Get-Process -Id $ids -ErrorAction SilentlyContinue; "{0} {1}" -f ([math]::Round(($p|Measure WorkingSet64 -Sum).Sum/1MB)),([math]::Round(($p|Measure CPU -Sum).Sum,1))`)
  .then((o) => { const [m, c] = o.trim().split(/\s+/).map(Number); return {mem: m || 0, cpu: c || 0}; });

async function render(manifestFile, publicDir, mp4, dir) {
  const t0 = Date.now();
  const child = spawn(process.execPath, [path.join(engine, 'scripts', 'render.mjs'), '--manifest', manifestFile, '--public', publicDir, '--out', mp4, '--concurrency', String(concurrency)], {cwd: engine, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  let peakMem = 0, lastCpu = 0, samples = 0, stop = false;
  const loop = (async () => { while (!stop) { const s = await treeSample(child.pid); peakMem = Math.max(peakMem, s.mem); lastCpu = Math.max(lastCpu, s.cpu); samples++; await new Promise((r) => setTimeout(r, 2500)); } })();
  const code = await new Promise((r) => child.on('close', r));
  stop = true; await loop;
  fs.writeFileSync(path.join(dir, 'render.log'), log);
  const wall = (Date.now() - t0) / 1000;
  return {code, wallSeconds: +wall.toFixed(1), peakMemMB: peakMem, cpuSeconds: lastCpu, avgCores: +(lastCpu / wall).toFixed(2), samples, tail: log.trim().split('\n').slice(-3)};
}

// ---- main ---------------------------------------------------------------------------------------------------------------------------------
fs.mkdirSync(outRoot, {recursive: true});
const summary = [];
if (rawManifest) {
  const id = flag('--raw-id', 'raw');
  const dir = path.join(outRoot, id);
  fs.mkdirSync(dir, {recursive: true});
  const man = JSON.parse(fs.readFileSync(rawManifest, 'utf8'));
  const frames = man.scenes.reduce((a, s) => a + s.durationInFrames, 0);
  const mp4 = path.join(dir, id + '.mp4');
  const m = await render(rawManifest, path.resolve(flag('--raw-public', dir)), mp4, dir);
  const entry = {id, frames, seconds: +(frames / FPS).toFixed(1), render: m, mp4, mp4MB: +(fs.statSync(mp4).size / 1048576).toFixed(2), msPerFrame: +((m.wallSeconds * 1000) / frames).toFixed(0), realtimeFactor: +(m.wallSeconds / (frames / FPS)).toFixed(2)};
  fs.writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify(entry, null, 1));
  console.log(JSON.stringify(entry));
  process.exit(m.code);
}
for (const spec of specs) {
  console.log(`== ${spec.id}: ${spec.title}`);
  const dir = path.join(outRoot, spec.id);
  fs.mkdirSync(dir, {recursive: true});
  const voice = await synthesise(spec, dir);
  const publicDir = path.join(dir, 'public');
  const manifest = buildManifest(spec, voice, publicDir);
  const manifestFile = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
  const frames = manifest.scenes.reduce((a, s) => a + s.durationInFrames, 0);
  const entry = {id: spec.id, title: spec.title, frames, seconds: +(frames / FPS).toFixed(1), languages: [...new Set(spec.scenes.map((s) => s.lang))], mapping: voice.flatMap((v) => v.sc.sentences.map((x) => x.mapping))};
  if (has('--voice-only')) { summary.push(entry); continue; }
  const stillFrames = [...stills, ...stillFracs.map((f) => Math.min(frames - 1, Math.round(frames * f)))];
  if (stillFrames.length) {
    const r = spawnSync(process.execPath, [path.join(engine, 'scripts', 'v2-scene-preview.mjs'), '--manifest', manifestFile, '--frames', stillFrames.join(','), '--out', path.join(dir, 'stills'), '--concurrency', '2'], {cwd: engine, encoding: 'utf8'});
    if (r.status !== 0) console.error(`  stills failed: ${(r.stderr || r.stdout).slice(-400)}`);
  }
  if (!has('--no-render')) {
    const mp4 = path.join(dir, `${spec.id}.mp4`);
    const m = await render(manifestFile, publicDir, mp4, dir);
    Object.assign(entry, {render: m, mp4: fs.existsSync(mp4) ? mp4 : null, mp4MB: fs.existsSync(mp4) ? +(fs.statSync(mp4).size / 1048576).toFixed(2) : 0,
      msPerFrame: +((m.wallSeconds * 1000) / frames).toFixed(0), realtimeFactor: +(m.wallSeconds / (frames / FPS)).toFixed(2)});
    console.log(`  render exit ${m.code}: ${m.wallSeconds} s wall (${entry.msPerFrame} ms/frame, ${entry.realtimeFactor}x real time), peak ${m.peakMemMB} MB, avg ${m.avgCores} cores${m.code ? '\n  ' + m.tail.join('\n  ') : ''}`);
  }
  fs.writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify(entry, null, 1));
  summary.push(entry);
}
fs.writeFileSync(path.join(outRoot, `summary-${Date.now()}.json`), JSON.stringify(summary, null, 1));
console.log('done');
setTimeout(() => process.exit(0), 300).unref();
