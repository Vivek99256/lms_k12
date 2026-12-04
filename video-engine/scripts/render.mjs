// Renders a manifest to MP4 (or stills for visual QA). Laravel runs this and reads "PROGRESS <n>" lines; the last line of a failed run is a
// short reason. Before anything is bundled, every scene's template is checked against the registry: an unsupported template stops the
// render with the list of scenes, it is never drawn as a placeholder.
//
//   node scripts/render.mjs --manifest m.json --public <dir with audio/> --out video.mp4 [--concurrency 3]
//   node scripts/render.mjs --manifest m.json --public <dir> --stills <outdir> [--at 0.65]   (one still per scene, at a fraction of its length)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const fail = (msg, code = 1) => { console.error(`ERROR ${msg}`); process.exit(code); };

const manifestPath = flag('--manifest');
if (!manifestPath) fail('--manifest is required');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// ---- gate: template support ----------------------------------------------------------------------------------------------------------
const registry = fs.readFileSync(path.join(root, 'src/templates/registry.ts'), 'utf8');
const supported = new Set([...registry.matchAll(/^\s{2}([a-z_]+):\s/gm)].map((m) => m[1]));
const unsupported = manifest.scenes.filter((s) => !supported.has(s.template));
if (unsupported.length) fail(`UNSUPPORTED_VISUALS ${unsupported.map((s) => `${s.id}:${s.template}`).join(', ')}`, 3);

const outPath = flag('--out');
const stillsDir = flag('--stills');
if (!outPath && !stillsDir) fail('--out or --stills is required');
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const publicSrc = flag('--public');

// A private public dir per run: the engine's fonts plus this job's audio, so parallel renders never share files.
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'video-engine-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
if (publicSrc && fs.existsSync(publicSrc)) fs.cpSync(publicSrc, publicDir, {recursive: true});

try {
  const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || undefined;
  if (!browserExecutable) await ensureBrowser();
  console.log('PROGRESS 1');
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir});
  console.log('PROGRESS 5');
  const chromiumOptions = {gl: 'angle'};
  const composition = await selectComposition({serveUrl, id: 'ChapterVideo', inputProps: {manifest}, browserExecutable, chromiumOptions});

  if (stillsDir) {
    fs.mkdirSync(stillsDir, {recursive: true});
    const at = Number(flag('--at', '0.65'));
    let start = 0;
    for (const s of manifest.scenes) {
      const frame = Math.min(composition.durationInFrames - 1, start + Math.round(s.durationInFrames * at));
      await renderStill({composition, serveUrl, frame, output: path.join(stillsDir, `${s.id}-${s.template}.png`), inputProps: {manifest}, browserExecutable, chromiumOptions});
      start += s.durationInFrames;
    }
    console.log('PROGRESS 100');
  } else {
    fs.mkdirSync(path.dirname(outPath), {recursive: true});
    let last = -1;
    await renderMedia({
      composition, serveUrl, codec: 'h264', imageFormat: 'png', crf: 20, pixelFormat: 'yuv420p', audioCodec: 'aac', audioBitrate: '192k',
      outputLocation: outPath, inputProps: {manifest}, browserExecutable, chromiumOptions, concurrency, timeoutInMilliseconds: 240000,
      onProgress: ({progress}) => { const p = 5 + Math.floor(progress * 94); if (p !== last) { last = p; console.log(`PROGRESS ${p}`); } },
    });
    console.log('PROGRESS 100');
    console.log(`DONE ${outPath} ${fs.statSync(outPath).size}`);
  }
} catch (e) {
  fail(String(e && e.message ? e.message : e).split('\n')[0].slice(0, 300), 2);
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}
