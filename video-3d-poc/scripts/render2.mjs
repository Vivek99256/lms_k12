// v2 renderer. Stills:    node scripts/render2.mjs stills --scene s2 --at 1,5,9 [--quality high] [--gl angle]
//                Segment: node scripts/render2.mjs segment --scene s2 [--quality high] [--gl angle] [--concurrency 3]   (cached by content hash)
import crypto from 'node:crypto';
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
const quality = flag('--quality', 'high'), gl = flag('--gl', 'angle');
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const scale = {high: 1, medium: 1, low: 2 / 3}[quality];
const t0 = Date.now();
const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

/** Hash of every source file that can change a picture: the cache key must change when the engine changes. */
function engineHash() {
  const h = crypto.createHash('sha256');
  for (const dir of ['src/v2', 'src/three', 'src/lib']) for (const f of fs.readdirSync(path.join(root, dir)).sort()) h.update(fs.readFileSync(path.join(root, dir, f)));
  return h.digest('hex').slice(0, 12);
}
const sceneIds = (flag('--scene', '') || '').split(',').filter(Boolean);
await ensureBrowser();
const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public')});
lap('bundled');
const chromiumOptions = {gl};
const outDir = path.join(root, 'out/v2');
fs.mkdirSync(path.join(outDir, 'seg'), {recursive: true});

for (const id of sceneIds) {
  const data = JSON.parse(fs.readFileSync(path.join(root, `data/v2/scene.${id}.json`), 'utf8'));
  const inputProps = {data, quality, captions: true};
  const composition = await selectComposition({serveUrl, id: 'SceneV2', inputProps, chromiumOptions});
  if (cmd === 'stills') {
    const dir = path.join(outDir, 'stills', id);
    fs.mkdirSync(dir, {recursive: true});
    const times = flag('--frac') ? flag('--frac').split(',').map((f) => ((Number(f) * composition.durationInFrames) / 30).toFixed(1)) : flag('--at', '1').split(',');
    for (const s of times) {
      const ts = Date.now();
      await renderStill({composition, serveUrl, frame: Math.min(composition.durationInFrames - 1, Math.round(Number(s) * 30)), output: path.join(dir, `${id}_t${s.replace('.', '_')}.png`), inputProps, chromiumOptions, scale, timeoutInMilliseconds: 120000});
      lap(`${id} still @${s}s ${((Date.now() - ts) / 1000).toFixed(1)}s`);
    }
  } else if (cmd === 'segment') {
    const fr = flag('--frames');
    if (fr) {
      // benchmark slice: not cached, written to out/v2/bench
      fs.mkdirSync(path.join(outDir, 'bench'), {recursive: true});
      const file = path.join(outDir, 'bench', `${id}.${quality}.${gl}.${fr}.mp4`);
      const rs = Date.now(), range = fr.split('-').map(Number);
      await renderMedia({composition, serveUrl, codec: 'h264', imageFormat: 'jpeg', jpegQuality: 92, crf: 19, pixelFormat: 'yuv420p', muted: true, outputLocation: file, inputProps, chromiumOptions, concurrency, scale, frameRange: range, timeoutInMilliseconds: 240000});
      const secs = (Date.now() - rs) / 1000, vs = (range[1] - range[0] + 1) / 30;
      lap(`${id} SLICE ${secs.toFixed(1)}s for ${vs.toFixed(1)}s video = ${(secs / vs).toFixed(2)}x real time (${quality}, gl=${gl}, concurrency ${concurrency})`);
      continue;
    }
    const key = crypto.createHash('sha256').update(JSON.stringify({spec: data.spec, s: data.sentences.map((x) => [x.start, x.intent]), amp: data.amp, cues: data.cues, d: data.durationInFrames, quality, e: engineHash()})).digest('hex').slice(0, 16);
    const file = path.join(outDir, 'seg', `${id}.${quality}.${key}.mp4`);
    const indexFile = path.join(outDir, 'seg', 'index.json');
    const idx = () => (fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {});
    if (fs.existsSync(file)) { lap(`${id} CACHE HIT ${path.basename(file)}`); fs.writeFileSync(indexFile, JSON.stringify({...idx(), [`${id}.${quality}`]: path.basename(file)}, null, 1)); continue; }
    const rs = Date.now();
    await renderMedia({composition, serveUrl, codec: 'h264', imageFormat: 'jpeg', jpegQuality: 92, crf: 19, pixelFormat: 'yuv420p', muted: true, outputLocation: file, inputProps, chromiumOptions, concurrency, scale, timeoutInMilliseconds: 240000});
    const secs = (Date.now() - rs) / 1000, vs = composition.durationInFrames / 30;
    fs.writeFileSync(indexFile, JSON.stringify({...idx(), [`${id}.${quality}`]: path.basename(file)}, null, 1));
    lap(`${id} RENDER ${secs.toFixed(0)}s for ${vs.toFixed(1)}s video = ${(secs / vs).toFixed(2)}x real time (${quality}, gl=${gl}, concurrency ${concurrency}) -> ${path.basename(file)}`);
  }
}
