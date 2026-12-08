// HQ (GLB) renderer. Stills: node scripts/render-hq.mjs stills --id HqTest --at 10,40 [--props '{"clip":"Idle_Loop"}']
//                  Video: node scripts/render-hq.mjs render --id HqTest --out out/hq/x.mp4 [--frames a-b] [--concurrency 3]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler'; import {ensureBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = process.argv.slice(2); const cmd = a[0];
const flag = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
const id = flag('--id', 'HqTest'); const inputProps = JSON.parse(flag('--props', '{}'));
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const scale = Number(flag('--scale', '1'));
const t0 = Date.now(); const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
await ensureBrowser();
const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public')}); lap('bundled');
const chromiumOptions = {gl: 'angle'}; const logLevel = a.includes('--verbose') ? 'verbose' : 'info';
const composition = await selectComposition({serveUrl, id, inputProps, chromiumOptions}); lap(`composition ${id} ${composition.durationInFrames} frames`);
fs.mkdirSync(path.join(root, 'out/hq'), {recursive: true});
if (cmd === 'stills') {
  for (const f of flag('--at', '10').split(',').map(Number)) { const ts = Date.now();
    await renderStill({composition, serveUrl, frame: f, output: path.join(root, `out/hq/${id}_f${f}.png`), inputProps, chromiumOptions, scale, logLevel, timeoutInMilliseconds: 180000});
    lap(`still ${f} ${((Date.now() - ts) / 1000).toFixed(1)}s`); }
} else if (cmd === 'render') {
  const out = path.resolve(root, flag('--out', `out/hq/${id}.mp4`)); const fr = flag('--frames'); const rs = Date.now(); let last = 0;
  await renderMedia({composition, serveUrl, codec: 'h264', imageFormat: 'jpeg', jpegQuality: 92, crf: 18, pixelFormat: 'yuv420p', outputLocation: out, inputProps, chromiumOptions, concurrency, scale, timeoutInMilliseconds: 300000,
    ...(fr ? {frameRange: fr.split('-').map(Number)} : {}), onProgress: ({progress}) => { const p = Math.floor(progress * 20) * 5; if (p !== last) { last = p; lap(`render ${p}%`); } }});
  const secs = (Date.now() - rs) / 1000, vs = (fr ? fr.split('-').map(Number).reduce((x, y) => y - x + 1) : composition.durationInFrames) / composition.fps;
  lap(`RENDER ${secs.toFixed(0)} s for ${vs.toFixed(1)} s of video = ${(secs / vs).toFixed(2)}x real time -> ${out}`);
}
