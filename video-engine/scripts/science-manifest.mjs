// Builds a "cinematic_science" manifest from science specs (data) and the scene audio made by the local voice engine (WAV + word times).
// Validates every spec against the REAL spoken words first, so a sync anchor can never silently miss. Writes:
//   <out>/manifest.json, <out>/public/audio/<scene>.wav, <out>/subtitles.vtt, <out>/subtitles.srt
// Usage: node scripts/science-manifest.mjs --specs <dir> --audio <dir> --scenes s21,s18 --out <dir>
import fs from 'node:fs';
import path from 'node:path';
import {validateSpec} from '../src/science/validate.ts';

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const specs = flag('--specs'), audio = flag('--audio'), out = flag('--out');
const scenes = String(flag('--scenes', '')).split(',').map((s) => s.trim()).filter(Boolean);
if (!specs || !audio || !out || !scenes.length) { console.error('ERROR --specs, --audio, --scenes and --out are required'); process.exit(1); }
const FPS = 30, TAIL = 0.45; // seconds of picture kept after the last word of a scene

fs.mkdirSync(path.join(out, 'public', 'audio'), {recursive: true});
// captions only: the voice spells acronyms ("L P G"); show them as written ("LPG")
const joinSpelled = (t) => t.replace(/\b[A-Z](?: [A-Z])+\b/g, (m) => m.replace(/ /g, ''));
const manifest = {fps: FPS, width: 1920, height: 1080, visualStyle: 'cinematic_science', captions: true, cues: [], scenes: []};
const subs = [];
let offset = 0, bad = 0;
for (const id of scenes) {
  const spec = JSON.parse(fs.readFileSync(path.join(specs, `${id}.json`), 'utf8'));
  const a = JSON.parse(fs.readFileSync(path.join(audio, `${id}.json`), 'utf8'));
  const spoken = a.sentences.map((s) => ({text: s.text, start: s.start, end: s.end, words: s.words}));
  const errs = validateSpec(spec, spoken);
  if (errs.length) { bad++; console.error(`SPEC ${id}:\n  ` + errs.join('\n  ')); continue; }
  fs.copyFileSync(path.join(audio, `${id}.wav`), path.join(out, 'public', 'audio', `${id}.wav`));
  const seconds = Math.max(a.seconds, spoken[spoken.length - 1].end + TAIL);
  const frames = Math.ceil(seconds * FPS);
  manifest.scenes.push({id, title: id, durationInFrames: frames, audio: `audio/${id}.wav`, spoken, spec});
  // captions: whole words, at most ~9 words or 3.2 s per cue, never across a sentence; timed to the words themselves
  for (const s of spoken) {
    let cur = [];
    const flush = () => { if (!cur.length) return; subs.push({start: offset + cur[0].start, end: offset + cur[cur.length - 1].end + 0.15, text: joinSpelled(cur.map((w) => w.word).join(' '))}); cur = []; };
    for (const w of s.words) { if (cur.length && (cur.length >= 9 || w.end - cur[0].start > 3.2)) flush(); cur.push(w); }
    flush();
  }
  offset += frames / FPS;
}
if (bad) process.exit(2);
// a cue ends where the next begins at the latest (no overlap)
for (let i = 0; i + 1 < subs.length; i++) subs[i].end = Math.min(subs[i].end, subs[i + 1].start);
manifest.cues = subs.map((c) => ({startFrame: Math.round(c.start * FPS), endFrame: Math.round(c.end * FPS), text: c.text}));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest));
const ts = (x, sep) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms % 1000).padStart(3, '0')}`; };
fs.writeFileSync(path.join(out, 'subtitles.vtt'), 'WEBVTT\n\n' + subs.map((c) => `${ts(c.start, '.')} --> ${ts(c.end, '.')}\n${c.text}\n`).join('\n'));
fs.writeFileSync(path.join(out, 'subtitles.srt'), subs.map((c, i) => `${i + 1}\n${ts(c.start, ',')} --> ${ts(c.end, ',')}\n${c.text}\n`).join('\n'));
console.log(`OK ${manifest.scenes.map((s) => `${s.id}=${(s.durationInFrames / FPS).toFixed(1)}s`).join(' ')} cues=${manifest.cues.length}`);
