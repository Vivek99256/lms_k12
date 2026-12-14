// Phase 0 spike renderer. Own entry (spikes/phase0/index.ts), own bundle, stills + short media + timings.
//   node spikes/phase0/render-spike.mjs --id S2Board --frames 0,30,60 [--out <dir>] [--gl angle] [--media file.mp4] [--concurrency 3] [--range 0-179] [--props '{}']
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';

const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const SCRATCH = 'C:/Users/vivek/AppData/Local/Temp/claude/s/077517966706/scratchpad/spikes';

const id = flag('--id');
const outDir = flag('--out', path.join(SCRATCH, 'stills'));
const gl = flag('--gl', 'angle');
const frames = (flag('--frames', '') || '').split(',').filter(Boolean).map(Number);
const media = flag('--media');
const concurrency = Number(flag('--concurrency', '3'));
const inputProps = JSON.parse(flag('--props', '{}'));
const tag = flag('--tag', '');
const scale = Number(flag('--scale', '1'));

// Browser: the headless shell Remotion already downloaded into video-engine (same one check.mjs reports).
const shellRoot = path.join(engine, 'node_modules', '.remotion', 'chrome-headless-shell');
const findShell = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = findShell(f); if (r) return r; } else if (e.name === 'chrome-headless-shell.exe') return f; } return null; };
const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || findShell(shellRoot);

// Private public dir: engine fonts + spike fonts, kept out of the repo.
const work = path.join(SCRATCH, 'work');
const publicDir = path.join(work, 'public');
fs.rmSync(publicDir, {recursive: true, force: true});
fs.mkdirSync(path.join(publicDir, 'fonts'), {recursive: true});
fs.cpSync(path.join(engine, 'public', 'fonts'), path.join(publicDir, 'fonts'), {recursive: true});
for (const f of fs.readdirSync(path.join(here, 'fonts-spike'))) if (f.endsWith('.ttf')) fs.copyFileSync(path.join(here, 'fonts-spike', f), path.join(publicDir, 'fonts', f));

const t0 = Date.now();
const serveUrl = await bundle({entryPoint: path.join(here, 'index.ts'), publicDir, outDir: path.join(work, 'bundle-' + process.pid)});
const tBundle = Date.now() - t0;
console.log(`bundle ${tBundle} ms`);
const chromiumOptions = gl === 'default' ? {} : {gl};
const mem = () => Math.round(process.memoryUsage().rss / 1048576);
// total working set of every headless-chrome process (the real renderer memory), sampled while the render runs
let chromePeak = 0;
const sampleChrome = () => new Promise((res) => execFile('powershell', ['-NoProfile', '-Command', '(Get-Process chrome-headless-shell -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum / 1MB'], (e, out) => { const v = Math.round(parseFloat(out) || 0); if (v > chromePeak) chromePeak = v; res(); }));
try {
  if (!id) { console.log('no --id; bundle ok'); process.exit(0); }
  const comp = await selectComposition({serveUrl, id, inputProps, browserExecutable, chromiumOptions});
  console.log(`composition ${id} ${comp.width}x${comp.height}@${comp.fps} ${comp.durationInFrames}f`);
  fs.mkdirSync(outDir, {recursive: true});
  for (const f of frames) {
    const t = Date.now();
    const out = path.join(outDir, `${id}${tag}_f${String(f).padStart(4, '0')}.png`);
    await renderStill({composition: comp, serveUrl, frame: f, output: out, inputProps, browserExecutable, chromiumOptions, scale});
    console.log(`still f${f} ${Date.now() - t} ms -> ${out}`);
  }
  if (media) {
    const [a, b] = (flag('--range', `0-${comp.durationInFrames - 1}`)).split('-').map(Number);
    const t = Date.now();
    let peak = 0;
    const iv = setInterval(() => { peak = Math.max(peak, mem()); sampleChrome(); }, 1500);
    await renderMedia({composition: comp, serveUrl, codec: 'h264', crf: 20, outputLocation: media, inputProps, browserExecutable, chromiumOptions, concurrency, frameRange: [a, b], logLevel: 'error'});
    clearInterval(iv);
    const ms = Date.now() - t, n = b - a + 1, secs = n / comp.fps;
    console.log(`media ${n} frames ${ms} ms, ${(ms / n).toFixed(0)} ms/frame wall (concurrency ${concurrency}), real-time factor ${(ms / 1000 / secs).toFixed(2)}x (render secs per video sec), node rss peak ${peak} MB, headless-chrome total peak ${chromePeak} MB -> ${media}`);
  }
} finally {
  fs.rmSync(path.join(work, 'bundle-' + process.pid), {recursive: true, force: true});
}
setTimeout(() => process.exit(0), 500).unref();
