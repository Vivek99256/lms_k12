// Prepares everything the automatic generator and the v2 renderer need for ALL scenes of the approved production plan:
// narration + sentence timings (as approved), the CACHED narration audio copied as-is (no TTS call), per-frame loudness + spectral hint for the mouth,
// word-timed captions, and each scene's concepts WITH definitions/objectives/evidence from the read-only chapter brief.
// usage: node scripts/prep2.mjs --prod <production dir> --brief data/v2/brief.json
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const prod = flag('--prod');
const brief = JSON.parse(fs.readFileSync(path.resolve(root, flag('--brief', 'data/v2/brief.json')), 'utf8'));
const FPS = 30;
const pm = JSON.parse(fs.readFileSync(path.join(prod, 'manifest.json'), 'utf8'));
const pin = JSON.parse(fs.readFileSync(path.join(prod, 'voice/input.json'), 'utf8'));
fs.mkdirSync(path.join(root, 'public/audio'), {recursive: true});
fs.mkdirSync(path.join(root, 'data/v2'), {recursive: true});

function analyse(wavPath, frames) {
  const b = fs.readFileSync(wavPath);
  const rate = b.readUInt32LE(24), dataAt = b.indexOf('data') + 8, n = (b.length - dataAt) >> 1, win = Math.round(rate / FPS);
  const rms = [], zc = [];
  for (let f = 0; f < frames; f++) {
    const s0 = f * win, s1 = Math.min(n, s0 + win);
    let acc = 0, c = 0, z = 0, prev = 0;
    for (let i = s0; i < s1; i++) { const v = b.readInt16LE(dataAt + i * 2) / 32768; acc += v * v; c++; if (i > s0 && (v >= 0) !== (prev >= 0)) z++; prev = v; }
    rms.push(c ? Math.sqrt(acc / c) : 0); zc.push(c > 1 ? z / (c - 1) : 0);
  }
  const sorted = [...rms].sort((a, b2) => a - b2);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1, gate = p95 * 0.08;
  const r2 = (x) => Math.round(x * 100) / 100;
  return {amp: rms.map((v) => (v < gate ? 0 : r2(Math.min(1, v / p95)))), zcr: zc.map((z, i) => (rms[i] < gate ? 0 : r2(Math.min(1, z / 0.2))))};
}

const byId = new Map(brief.concepts.map((c) => [String(c.id), c]));
const scenes = [];
for (const ps of pm.scenes) {
  const id = ps.id;
  const audio = JSON.parse(fs.readFileSync(path.join(prod, 'audio', `${id}.json`), 'utf8'));
  fs.copyFileSync(path.join(prod, 'audio', `${id}.wav`), path.join(root, 'public/audio', `${id}.wav`));
  const pi = pin.scenes.find((s) => s.id === id);
  const sentences = audio.sentences.map((s) => ({id: s.id, text: s.text, start: s.start, end: s.end, intent: s.intent, words: s.words}));
  const an = analyse(path.join(root, 'public/audio', `${id}.wav`), ps.durationInFrames);
  const cues = [];
  for (const s of sentences) {
    const groups = []; let cur = [];
    for (const w of s.words) { cur.push(w); if (/[,;:]$/.test(w.word) || cur.length >= 9) { groups.push(cur); cur = []; } }
    if (cur.length) groups.push(cur);
    groups.forEach((g, i) => {
      const a = i === 0 ? Math.max(0, g[0].start - 0.05) : g[0].start - 0.02;
      const nx = groups[i + 1];
      const e = nx ? nx[0].start - 0.02 : Math.min(g[g.length - 1].end + 0.3, ps.durationInFrames / FPS);
      cues.push({startFrame: Math.round(a * FPS), endFrame: Math.round(e * FPS), text: g.map((w) => w.word).join(' ')});
    });
  }
  const concepts = (ps.concepts ?? []).map((cid) => byId.get(String(cid))).filter(Boolean).map((c) => ({id: c.id, name: c.name, topic: c.topic, definition: c.definition, objectives: c.objectives, evidence: c.evidence.slice(0, 1), examples: c.examples.slice(0, 2), misconception: c.misconception}));
  scenes.push({
    id, title: ps.title, productionTemplate: ps.template, narration: pi?.narration ?? sentences.map((s) => s.text).join(' '), direction: pi?.direction ?? null,
    durationInFrames: ps.durationInFrames, sentences, concepts, amp: an.amp, zcr: an.zcr, cues,
  });
}
const out = {fps: FPS, meta: pm.meta, outcomes: brief.outcomes, scenes};
fs.writeFileSync(path.join(root, 'data/v2/scenes.json'), JSON.stringify(out));
console.log(`scenes ${scenes.length}, total ${(scenes.reduce((a, s) => a + s.durationInFrames, 0) / FPS).toFixed(0)} s, concepts mapped ${scenes.reduce((a, s) => a + s.concepts.length, 0)}`);
for (const s of scenes) console.log(s.id.padEnd(4), String((s.durationInFrames / FPS).toFixed(0)).padStart(3) + 's', String(s.sentences.length).padStart(2) + ' sent', s.concepts.map((c) => c.name).join(' | ') || '(chapter-level scene)', '/', s.productionTemplate);
