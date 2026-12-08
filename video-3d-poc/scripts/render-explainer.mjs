// Explainer renderer (Remotion, local, free).
//   Stills : node scripts/render-explainer.mjs stills --name poc --at 120,300,900
//   Full   : node scripts/render-explainer.mjs render --name poc [--out out/explainer/poc.mp4] [--frames 0-600] [--concurrency 3]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const cmd = args[0];
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const name = flag('--name', 'poc');
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const scale = Number(flag('--scale', '1'));
const t0 = Date.now();
const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

const spec = JSON.parse(fs.readFileSync(path.join(root, `data/explainer/${name}.spec.json`), 'utf8'));
const timeline = JSON.parse(fs.readFileSync(path.join(root, `data/explainer/${name}.timeline.json`), 'utf8'));
const inputProps = {spec, timeline, audio: `explainer/${name}/narration.wav`, captions: true};
await ensureBrowser();
const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public')});
lap('bundled');
const chromiumOptions = {gl: 'angle'};
const composition = await selectComposition({serveUrl, id: 'Explainer', inputProps, chromiumOptions});
lap(`composition ${composition.durationInFrames} frames`);
fs.mkdirSync(path.join(root, 'out/explainer'), {recursive: true});
if (cmd === 'stills') {
  for (const f of flag('--at', '30').split(',').map(Number)) {
    const ts = Date.now();
    await renderStill({composition, serveUrl, frame: f, output: path.join(root, `out/explainer/${name}_f${f}.png`), inputProps, chromiumOptions, scale, timeoutInMilliseconds: 120000});
    lap(`still ${f} ${((Date.now() - ts) / 1000).toFixed(1)}s`);
  }
} else if (cmd === 'render') {
  const out = path.resolve(root, flag('--out', `out/explainer/${name}.mp4`));
  const fr = flag('--frames');
  const rs = Date.now();
  let last = 0;
  await renderMedia({composition, serveUrl, codec: 'h264', imageFormat: 'jpeg', jpegQuality: 92, crf: 18, pixelFormat: 'yuv420p', outputLocation: out, inputProps, chromiumOptions, concurrency, scale, timeoutInMilliseconds: 240000,
    ...(fr ? {frameRange: fr.split('-').map(Number)} : {}),
    onProgress: ({progress}) => { const p = Math.floor(progress * 20) * 5; if (p !== last) { last = p; lap(`render ${p}%`); } }});
  const secs = (Date.now() - rs) / 1000, vs = (fr ? fr.split('-').map(Number).reduce((a, b) => b - a + 1) : composition.durationInFrames) / 30;
  lap(`RENDER ${secs.toFixed(0)} s for ${vs.toFixed(1)} s of video = ${(secs / vs).toFixed(2)}x real time (concurrency ${concurrency}) -> ${out}`);
}
