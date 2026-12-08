// node scripts/render.mjs --manifest data/poc.manifest.json --stills out/stills --at 1,3.5,9   (global seconds)
// node scripts/render.mjs --manifest data/poc.manifest.json --out out/poc.mp4 [--gl angle|swangle] [--concurrency 3] [--frames 0-299]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const manifest = JSON.parse(fs.readFileSync(path.resolve(flag('--manifest', 'data/poc.manifest.json')), 'utf8'));
const gl = flag('--gl', 'angle');
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const t0 = Date.now();
const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

await ensureBrowser();
const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public')});
lap('bundled');
const chromiumOptions = {gl};
const composition = await selectComposition({serveUrl, id: 'Poc3D', inputProps: {manifest}, chromiumOptions});
lap(`composition ${composition.durationInFrames} frames`);

const stills = flag('--stills');
if (stills) {
  fs.mkdirSync(stills, {recursive: true});
  for (const s of flag('--at', '1').split(',')) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(Number(s) * manifest.fps));
    const ts = Date.now();
    await renderStill({composition, serveUrl, frame, output: path.join(stills, `t${String(s).replace('.', '_')}.png`), inputProps: {manifest}, chromiumOptions, timeoutInMilliseconds: 120000});
    lap(`still @${s}s took ${((Date.now() - ts) / 1000).toFixed(1)}s`);
  }
} else {
  const out = path.resolve(flag('--out', 'out/poc.mp4'));
  fs.mkdirSync(path.dirname(out), {recursive: true});
  const fr = flag('--frames');
  const frameRange = fr ? fr.split('-').map(Number) : null;
  let last = -1;
  const rs = Date.now();
  await renderMedia({
    composition, serveUrl, codec: 'h264', imageFormat: 'png', crf: 18, pixelFormat: 'yuv420p', audioCodec: 'aac', audioBitrate: '192k',
    outputLocation: out, inputProps: {manifest}, chromiumOptions, concurrency, timeoutInMilliseconds: 240000, frameRange: frameRange ?? undefined,
    onProgress: ({progress}) => { const p = Math.floor(progress * 20) * 5; if (p !== last) { last = p; lap(`render ${p}%`); } },
  });
  const frames = frameRange ? frameRange[1] - frameRange[0] + 1 : composition.durationInFrames;
  const secs = (Date.now() - rs) / 1000;
  lap(`DONE ${out} ${(fs.statSync(out).size / 1e6).toFixed(1)} MB; render phase ${secs.toFixed(0)}s for ${(frames / manifest.fps).toFixed(1)}s of video = ${(secs / (frames / manifest.fps)).toFixed(2)}x real time; gl=${gl}; concurrency=${concurrency}`);
}
