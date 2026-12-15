// Builds data/poc.manifest.json for the POC: scenes taken from the already-approved production plan (same narration, same timings), the CACHED
// narration audio copied as-is (no TTS call), mouth-loudness envelopes computed from that audio, captions from the real word timings, specs validated.
// usage: node --import tsx scripts/prep.mjs --prod <dir of production render with manifest.json + audio/> --scenes s1,s3
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateSpec} from '../src/spec/validate.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const prod = flag('--prod');
const ids = flag('--scenes', 's1,s3').split(',');
const FPS = 30;
const pm = JSON.parse(fs.readFileSync(path.join(prod, 'manifest.json'), 'utf8'));
fs.mkdirSync(path.join(root, 'public/audio'), {recursive: true});
fs.mkdirSync(path.join(root, 'out'), {recursive: true});

function envelope(wavPath, frames) {
  const b = fs.readFileSync(wavPath);
  const rate = b.readUInt32LE(24);
  const dataAt = b.indexOf('data') + 8;
  const n = (b.length - dataAt) >> 1;
  const win = Math.round(rate / FPS);
  const raw = [];
  for (let f = 0; f < frames; f++) {
    const s0 = f * win, s1 = Math.min(n, s0 + win);
    let acc = 0, c = 0;
    for (let i = s0; i < s1; i++) { const v = b.readInt16LE(dataAt + i * 2) / 32768; acc += v * v; c++; }
    raw.push(c ? Math.sqrt(acc / c) : 0);
  }
  const sorted = [...raw].sort((a, b2) => a - b2);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const gate = p95 * 0.08;
  return raw.map((v) => (v < gate ? 0 : Math.min(1, v / p95))).map((v) => Math.round(v * 100) / 100);
}

const scenes = [];
let offset = 0;
const cues = [];
for (const id of ids) {
  const ps = pm.scenes.find((s) => s.id === id);
  if (!ps) throw new Error(`scene ${id} not in production manifest`);
  const audio = JSON.parse(fs.readFileSync(path.join(prod, 'audio', `${id}.json`), 'utf8'));
  fs.copyFileSync(path.join(prod, 'audio', `${id}.wav`), path.join(root, 'public/audio', `${id}.wav`));
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'data', `${id}.spec.json`), 'utf8'));
  const sentences = audio.sentences.map((s) => ({id: s.id, text: s.text, start: s.start, end: s.end, intent: s.intent, words: s.words}));
  const problems = validateSpec(spec, {sentences: sentences.length, durationSeconds: ps.durationInFrames / FPS});
  if (problems.length) throw new Error(`spec ${id} invalid:\n - ${problems.join('\n - ')}`);
  scenes.push({id, title: ps.title, durationInFrames: ps.durationInFrames, audio: `audio/${id}.wav`, sentences, env: envelope(path.join(root, 'public/audio', `${id}.wav`), ps.durationInFrames), spec});

  // captions: split each sentence at commas/semicolons or after ~8 words, timed from the real word timings
  for (const s of sentences) {
    const groups = [];
    let cur = [];
    for (const w of s.words) {
      cur.push(w);
      if (/[,;:]$/.test(w.word) || cur.length >= 9) { groups.push(cur); cur = []; }
    }
    if (cur.length) groups.push(cur);
    groups.forEach((g, i) => {
      const startS = i === 0 ? Math.max(0, g[0].start - 0.05) : g[0].start - 0.02;
      const next = groups[i + 1];
      const endS = next ? next[0].start - 0.02 : Math.min(g[g.length - 1].end + 0.3, ps.durationInFrames / FPS);
      cues.push({startFrame: offset + Math.round(startS * FPS), endFrame: offset + Math.round(endS * FPS), text: g.map((w) => w.word).join(' ')});
    });
  }
  offset += ps.durationInFrames;
}

const manifest = {fps: FPS, width: 1920, height: 1080, meta: pm.meta, scenes, cues};
fs.writeFileSync(path.join(root, 'data/poc.manifest.json'), JSON.stringify(manifest));
const ts = (f, sep) => { const s = f / FPS; const h = String(Math.floor(s / 3600)).padStart(2, '0'), m = String(Math.floor((s % 3600) / 60)).padStart(2, '0'), x = (s % 60).toFixed(3).padStart(6, '0'); return `${h}:${m}:${x}`.replace('.', sep); };
fs.writeFileSync(path.join(root, 'out/subtitles.vtt'), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.startFrame, '.')} --> ${ts(c.endFrame, '.')}\n${c.text}\n`).join('\n'));
fs.writeFileSync(path.join(root, 'out/subtitles.srt'), cues.map((c, i) => `${i + 1}\n${ts(c.startFrame, ',')} --> ${ts(c.endFrame, ',')}\n${c.text}\n`).join('\n'));
console.log(`scenes ${scenes.length}, frames ${offset} (${(offset / FPS).toFixed(1)} s), cues ${cues.length}`);
