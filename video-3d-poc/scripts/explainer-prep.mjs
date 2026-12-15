// Builds the narration track and timing file the explainer engine needs from the EXISTING voice stage output (video:voice writes
// audio/<scene>.wav + <scene>.json with sentence and word timings). No TTS call is made here.
//   node scripts/explainer-prep.mjs --audio <project audio dir> --select data/explainer/poc.selection.json --out poc
// selection: {"scenes":[{"id":"s4","sentences":[1,3,4]}], "sceneGapMs":700, "sentenceGapMs":350}
// Output: public/explainer/<out>/narration.wav, data/explainer/<out>.timeline.json, data/explainer/<out>.srt, data/explainer/<out>.vtt
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const audioDir = flag('--audio');
const sel = JSON.parse(fs.readFileSync(path.resolve(root, flag('--select')), 'utf8'));
const out = flag('--out', 'poc');
const FPS = 30, PAD_BEFORE = 0.06, PAD_AFTER = 0.18;

function readWav(file) {
  const b = fs.readFileSync(file);
  const rate = b.readUInt32LE(24);
  const at = b.indexOf('data') + 8;
  const n = (b.length - at) >> 1;
  const s = new Int16Array(n);
  for (let i = 0; i < n; i++) s[i] = b.readInt16LE(at + i * 2);
  return {rate, s};
}

const pieces = []; // Int16Array chunks at 24 kHz
let rate = 0;
let t = 0.3; // seconds into the output track
const timeline = {fps: FPS, scenes: []};
const srt = [];
for (const sc of sel.scenes) {
  const meta = JSON.parse(fs.readFileSync(path.join(audioDir, `${sc.id}.json`), 'utf8'));
  const wav = readWav(path.join(audioDir, `${sc.id}.wav`));
  rate = wav.rate;
  const scene = {id: sc.id, startFrame: Math.round(t * FPS), sentences: []};
  for (const n of sc.sentences) {
    const sen = meta.sentences[n - 1];
    if (!sen) throw new Error(`${sc.id} has no sentence ${n}`);
    const a = Math.max(0, sen.start - PAD_BEFORE), b = Math.min(wav.s.length / rate, sen.end + PAD_AFTER);
    const chunk = wav.s.slice(Math.round(a * rate), Math.round(b * rate));
    const offset = t - a; // output time = source time + offset
    pieces.push({at: t, chunk});
    const words = (sen.words || []).map((w) => ({w: w.word, start: +(w.start + offset).toFixed(3), end: +(w.end + offset).toFixed(3)}));
    scene.sentences.push({n, text: sen.text, start: +(sen.start + offset).toFixed(3), end: +(sen.end + offset).toFixed(3), startFrame: Math.round((sen.start + offset) * FPS), endFrame: Math.round((sen.end + offset) * FPS), words});
    t += chunk.length / rate + (sel.sentenceGapMs ?? 350) / 1000;
  }
  t += ((sel.sceneGapMs ?? 700) - (sel.sentenceGapMs ?? 350)) / 1000;
  scene.endFrame = Math.round((t - (sel.sceneGapMs ?? 700) / 1000 + 0.35) * FPS);
  timeline.scenes.push(scene);
}
const total = Math.ceil((t + 0.4) * rate);
const mix = new Int16Array(total);
for (const p of pieces) mix.set(p.chunk, Math.round(p.at * rate));
const header = Buffer.alloc(44);
header.write('RIFF', 0); header.writeUInt32LE(36 + total * 2, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(total * 2, 40);
fs.mkdirSync(path.join(root, 'public/explainer', out), {recursive: true});
fs.writeFileSync(path.join(root, 'public/explainer', out, 'narration.wav'), Buffer.concat([header, Buffer.from(mix.buffer)]));

timeline.totalFrames = Math.ceil((total / rate) * FPS) + 6;
// Loudness envelope per frame (drives the characters' mouths), gated at 8% of the 95th percentile.
const win = Math.round(rate / FPS), rms = [];
for (let f = 0; f < timeline.totalFrames; f++) {
  let acc = 0, c = 0;
  for (let i = f * win; i < Math.min(total, (f + 1) * win); i++) { const v = mix[i] / 32768; acc += v * v; c++; }
  rms.push(c ? Math.sqrt(acc / c) : 0);
}
const sorted = [...rms].sort((a, b) => a - b), p95 = sorted[Math.floor(sorted.length * 0.95)] || 1, gate = p95 * 0.08;
timeline.amp = rms.map((v) => (v < gate ? 0 : Math.round(Math.min(1, v / p95) * 100) / 100));

// Subtitles: split each sentence into short phrases at commas / conjunctions, timed by its words.
const phrases = [];
for (const sc of timeline.scenes) for (const s of sc.sentences) {
  let cur = [];
  const flush = () => { if (cur.length) { phrases.push({text: cur.map((w) => w.w).join(' '), start: cur[0].start, end: cur[cur.length - 1].end}); cur = []; } };
  for (const w of s.words) { cur.push(w); if (/[,;:]$/.test(w.w) && cur.length >= 4) flush(); else if (cur.length >= 9) flush(); }
  flush();
}
timeline.cues = phrases.map((p) => ({text: p.text, startFrame: Math.round(p.start * FPS), endFrame: Math.round(p.end * FPS) + 8}));
const ts = (s, comma) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(3).padStart(6, '0')}`.replace('.', comma ? ',' : '.'); };
fs.writeFileSync(path.join(root, 'data/explainer', `${out}.srt`), phrases.map((p, i) => `${i + 1}\n${ts(p.start, true)} --> ${ts(p.end + 0.25, true)}\n${p.text}\n`).join('\n'));
fs.writeFileSync(path.join(root, 'data/explainer', `${out}.vtt`), 'WEBVTT\n\n' + phrases.map((p) => `${ts(p.start, false)} --> ${ts(p.end + 0.25, false)}\n${p.text}\n`).join('\n'));
fs.writeFileSync(path.join(root, 'data/explainer', `${out}.timeline.json`), JSON.stringify(timeline));
console.log(`narration ${(total / rate).toFixed(1)} s, ${timeline.totalFrames} frames, ${timeline.cues.length} subtitle phrases`);
for (const sc of timeline.scenes) console.log(sc.id, `frames ${sc.startFrame}-${sc.endFrame}`, sc.sentences.map((s) => `${s.n}@${s.startFrame}-${s.endFrame}`).join(' '));
