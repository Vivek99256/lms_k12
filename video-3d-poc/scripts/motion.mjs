// Measures how much the picture actually moves. Extracts frames at 2 fps (small grayscale PNG, using Remotion's bundled ffmpeg), then reports
// the share of frame pairs that are visually static (mean abs difference below a threshold) and the longest static stretch in seconds.
//   node scripts/motion.mjs out/poc.mp4 out/baseline.mp4
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

function frames(video) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-'));
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-i', video, '-r', '2', '-vf', 'scale=192:108', '-pix_fmt', 'gray', path.join(dir, 'f_%04d.png')], {shell: true, encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
  return {dir, files: fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort()};
}
// minimal decoder for 8-bit grayscale, non-interlaced PNG (what ffmpeg writes for -pix_fmt gray)
function readPgm(file) {
  const b = fs.readFileSync(file);
  let p = 8, w = 0, h = 0; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8);
    if (type === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); }
    if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)];
    for (let x = 0; x < w; x++) {
      const v = raw[y * (w + 1) + 1 + x];
      const left = x ? out[y * w + x - 1] : 0, up = y ? out[(y - 1) * w + x] : 0, ul = x && y ? out[(y - 1) * w + x - 1] : 0;
      let r = v;
      if (f === 1) r = v + left; else if (f === 2) r = v + up; else if (f === 3) r = v + ((left + up) >> 1);
      else if (f === 4) { const pa = Math.abs(up - ul), pb = Math.abs(left - ul), pc = Math.abs(left + up - 2 * ul); r = v + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul); }
      out[y * w + x] = r & 255;
    }
  }
  return out;
}

for (const video of process.argv.slice(2)) {
  const {dir, files} = frames(video);
  const diffs = [];
  let prev = null;
  for (const f of files) {
    const cur = readPgm(path.join(dir, f));
    if (prev) { let s = 0; for (let i = 0; i < cur.length; i++) s += Math.abs(cur[i] - prev[i]); diffs.push(s / cur.length); }
    prev = cur;
  }
  const THRESH = 1.0; // mean grey-level change per pixel between frames 0.5 s apart; below this the picture is effectively still
  const still = diffs.map((d) => d < THRESH);
  let run = 0, longest = 0;
  for (const s of still) { run = s ? run + 1 : 0; longest = Math.max(longest, run); }
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  console.log(`${path.basename(video)}: ${files.length} samples, static pairs ${(100 * still.filter(Boolean).length / still.length).toFixed(1)}%, longest static stretch ${(longest * 0.5).toFixed(1)} s, mean change ${mean.toFixed(2)}`);
  fs.rmSync(dir, {recursive: true, force: true});
}
