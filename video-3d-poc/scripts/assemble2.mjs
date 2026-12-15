// Joins the cached muted scene segments in order, builds the audio from the CACHED narration WAVs (each padded to its scene length), muxes, and writes VTT/SRT.
//   node scripts/assemble2.mjs --scenes s5,s11,s15,s18 --quality high --out out/v2/sample.mp4
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const ids = flag('--scenes').split(','), quality = flag('--quality', 'high'), out = path.resolve(root, flag('--out', 'out/v2/sample.mp4'));
const index = JSON.parse(fs.readFileSync(path.join(root, 'out/v2/seg/index.json'), 'utf8'));
const tmp = path.join(root, '.work/assemble'); fs.mkdirSync(tmp, {recursive: true});
const ff = (a) => { const r = spawnSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', ...a.map((x) => (/[ ]/.test(String(x)) ? '"' + x + '"' : x))], {shell: true, encoding: 'utf8', cwd: root}); if (r.status !== 0) throw new Error(`ffmpeg ${a.slice(0, 6).join(' ')} failed: ${r.stderr}`); };
const t0 = Date.now();
const vlist = [], alist = [], cues = [];
let offset = 0;
for (const id of ids) {
  const data = JSON.parse(fs.readFileSync(path.join(root, `data/v2/scene.${id}.json`), 'utf8'));
  const seg = path.join(root, 'out/v2/seg', index[`${id}.${quality}`]);
  const dur = data.durationInFrames / 30;
  const wav = path.join(tmp, `${id}.wav`);
  ff(['-i', path.join(root, 'public/audio', `${id}.wav`), '-af', `apad=whole_dur=${dur}`, '-t', String(dur), '-ar', '24000', '-ac', '1', wav]);
  const fwd = (p) => p.split(path.sep).join('/');
  vlist.push(`file '${fwd(seg)}'`); alist.push(`file '${fwd(wav)}'`);
  for (const c of data.cues) cues.push({s: offset + c.startFrame / 30, e: offset + c.endFrame / 30, text: c.text});
  offset += dur;
}
fs.writeFileSync(path.join(tmp, 'v.txt'), vlist.join('\n')); fs.writeFileSync(path.join(tmp, 'a.txt'), alist.join('\n'));
ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'v.txt'), '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'a.txt'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', out]);
const ts = (s, sep) => { const h = String(Math.floor(s / 3600)).padStart(2, '0'), m = String(Math.floor((s % 3600) / 60)).padStart(2, '0'), x = (s % 60).toFixed(3).padStart(6, '0'); return `${h}:${m}:${x}`.replace('.', sep); };
fs.writeFileSync(out.replace(/\.mp4$/, '.vtt'), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.s, '.')} --> ${ts(c.e, '.')}\n${c.text}\n`).join('\n'));
fs.writeFileSync(out.replace(/\.mp4$/, '.srt'), cues.map((c, i) => `${i + 1}\n${ts(c.s, ',')} --> ${ts(c.e, ',')}\n${c.text}\n`).join('\n'));
console.log(`assembled ${out} ${(fs.statSync(out).size / 1e6).toFixed(1)} MB, ${offset.toFixed(1)} s, ${cues.length} cues, assembly ${((Date.now() - t0) / 1000).toFixed(1)} s`);
