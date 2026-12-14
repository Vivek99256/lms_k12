// Measures the finished sample MP4s (not the renderer's intentions):
//  1. synchronisation: for every narration cue, how many ms after the spoken cue time does the picture first change (content area, captions excluded)?
//  2. frame quality: sampled frames must not be blank, and must keep a clear margin (no content touching the frame edge).
//   node scripts/v2-samples/measure.mjs --root <phase2-samples dir> [--ids 01-number-line,...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = path.resolve(flag('--root'));
const ids = (flag('--ids', '') || '').split(',').filter(Boolean);
const FF = path.join(engine, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe');
const {decodePng} = await import(pathToFileURL(path.join(engine, 'src/v2/runtime/qa-scan.ts')).href);
const FPS = 30, W = 480, H = 270;

const frames = (mp4, t0, dur, dir) => {
  fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
  execFileSync(FF, ['-v', 'error', '-ss', t0.toFixed(3), '-i', mp4, '-t', dur.toFixed(3), '-vf', `scale=${W}:${H}`, '-r', String(FPS), path.join(dir, '%04d.png')]);
  return fs.readdirSync(dir).sort().map((f) => decodePng(fs.readFileSync(path.join(dir, f))));
};
// share of pixels in the content area (above the caption band) that differ from the reference frame
const changed = (a, b) => {
  const y1 = Math.round(H * 0.84); let n = 0;
  for (let y = 0; y < y1; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 36) n++; }
  return n / (W * y1);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-measure-'));
const report = [];
for (const d of fs.readdirSync(root).filter((x) => /^\d\d-/.test(x) && (!ids.length || ids.includes(x)))) {
  const mp4 = path.join(root, d, `${d}.mp4`), mf = path.join(root, d, 'manifest.json');
  if (!fs.existsSync(mp4) || !fs.existsSync(mf)) continue;
  const man = JSON.parse(fs.readFileSync(mf, 'utf8'));
  let offset = 0; const cues = [];
  for (const sc of man.scenes) {
    for (const s of sc.sentences) for (const c of s.cues ?? []) cues.push({id: c.id, scene: sc.id, t: offset / FPS + c.time});
    offset += sc.durationInFrames;
  }
  const rows = [];
  for (const c of cues) {
    const start = Math.max(0, c.t - 0.35);
    const fr = frames(mp4, start, 2.4, path.join(tmp, 'w'));
    // consecutive-frame change: the picture 'reacts' at the first frame at/after the cue whose change exceeds what the pre-cue frames were already doing
    const d = fr.map((f, i) => (i === 0 ? 0 : changed(f, fr[i - 1])));
    const cueIdx = Math.round((c.t - start) * FPS);
    const base = Math.max(0, ...d.slice(1, Math.max(2, cueIdx)));
    let onset = null;
    for (let i = Math.max(1, cueIdx); i < fr.length; i++) if (d[i] > Math.max(base * 1.5, 0.0008)) { onset = start + i / FPS; break; }
    rows.push({cue: c.id, spokenAt: +c.t.toFixed(2), onset: onset === null ? null : +onset.toFixed(2), latencyMs: onset === null ? null : Math.round((onset - c.t) * 1000)});
  }
  // frame quality on 8 evenly spaced frames
  const total = offset / FPS, quality = [];
  for (let k = 1; k <= 8; k++) {
    const [f] = frames(mp4, (total * k) / 9, 0.05, path.join(tmp, 'q'));
    const bg = [f.data[0], f.data[1], f.data[2]];
    let ink = 0, edge = 0;
    const M = Math.round(W * 0.02);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; const diff = Math.abs(f.data[i] - bg[0]) + Math.abs(f.data[i + 1] - bg[1]) + Math.abs(f.data[i + 2] - bg[2]);
      if (diff > 60) { ink++; if (x < M || x >= W - M || y < M) edge++; } // bottom excluded: the caption box sits 36 px above the edge by design
    }
    quality.push({t: +((total * k) / 9).toFixed(1), inkPct: +((ink / (W * H)) * 100).toFixed(2), edgePixels: edge});
  }
  const lat = rows.filter((r) => r.latencyMs !== null).map((r) => r.latencyMs).sort((a, b) => a - b);
  report.push({id: d, cues: rows, latencyMs: lat.length ? {min: lat[0], median: lat[Math.floor(lat.length / 2)], max: lat[lat.length - 1]} : null, noVisibleChange: rows.filter((r) => r.latencyMs === null).map((r) => r.cue), quality,
    blankFrames: quality.filter((q) => q.inkPct < 0.2).length, edgeTouching: quality.filter((q) => q.edgePixels > 0).length});
  console.log(d, JSON.stringify(report[report.length - 1].latencyMs), 'no-change:', report[report.length - 1].noVisibleChange.join(',') || '-', 'blank:', report[report.length - 1].blankFrames, 'edge:', report[report.length - 1].edgeTouching);
}
fs.writeFileSync(path.join(root, 'measure.json'), JSON.stringify(report, null, 1));
fs.rmSync(tmp, {recursive: true, force: true});
