// Renders a manifest to MP4 (or stills for visual QA). Laravel runs this and reads "PROGRESS <n>" lines; the last line of a failed run is a
// short reason. Before anything is bundled, every scene's template is checked against the registry: an unsupported template stops the
// render with the list of scenes, it is never drawn as a placeholder.
//
//   node scripts/render.mjs --manifest m.json --public <dir with audio/> --out video.mp4 [--concurrency 3]
//        [--frames-dir <dir> --scope <json>] [--chunk 600]
//   node scripts/render.mjs --manifest m.json --public <dir> --stills <outdir> [--at 0.65]   (one still per scene, at a fraction of its length)
//
// Video renders are RESUMABLE. Every frame is saved as a JPEG under <frames-dir>/<key>/ (key = hash of the manifest, the engine source and the
// job's pictures). A run first validates the frames already there and renders only the missing ones, in chunks, then encodes the MP4 from the
// frame files and the scenes' audio. Without --frames-dir the frames live in a temporary folder and nothing is kept.
//
// Safety (render-guard.mjs): every scene WAV is checked first (exit 4), the file server uses a reserved port of its own (--port /
// VIDEO_ENGINE_PORT, exit 5 when the range is busy), and temporary errors are retried per chunk. Lines: PROGRESS <n>, STAGE <text>, RESUME,
// RETRY, PORT, DONE; the last line of a failed run is "ERROR <reason>".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderStill, selectComposition} from '@remotion/renderer';
import {PermanentError, checkAssets, reservePort, sweepStaleTemp} from './render-guard.mjs';
import {renderResumable} from './render-loop.mjs';
import {hasV2Scenes, runPrepareHooks} from './v2-prepare.mjs';
import {ensureV2Fonts, v2Problems} from './v2-gate.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const fail = (msg, code = 1) => { console.error(`ERROR ${msg}`); process.exit(code); };

const manifestPath = flag('--manifest');
if (!manifestPath) fail('--manifest is required');
let manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// ---- gate: template support ----------------------------------------------------------------------------------------------------------
const registry = ['registry.ts', 'offline-registry.ts'].map((f) => fs.readFileSync(path.join(root, 'src/templates', f), 'utf8')).join('\n');
const supported = new Set([...registry.matchAll(/^\s{2}([a-z][a-z0-9_]*):\s/gm)].map((m) => m[1]));
const unsupported = manifest.scenes.filter((s) => !supported.has(s.template));
if (unsupported.length) fail(`UNSUPPORTED_VISUALS ${unsupported.map((s) => `${s.id}:${s.template}`).join(', ')}`, 3);
// Universal visual engine (v2): only a manifest with a `scene_v2` scene reaches this; every other manifest renders exactly as before.
const v2 = hasV2Scenes(manifest);
if (v2) {
  const problems = await v2Problems(manifest, root, (l) => console.log(l));
  if (problems.length) fail(`UNSUPPORTED_VISUALS ${problems.join('; ')}`, 3);
}

const outPath = flag('--out');
const stillsDir = flag('--stills');
if (!outPath && !stillsDir) fail('--out or --stills is required');
const concurrency = Number(flag('--concurrency', String(Math.max(1, Math.min(3, os.cpus().length - 1)))));
const publicSrc = flag('--public');
const framesBase = flag('--frames-dir');
const chunkSize = Math.max(30, Number(flag('--chunk', '600')));

// A private public dir per run: the engine's fonts plus this job's audio, so parallel renders never share files.
// Leftovers of renders that were killed (no cleanup ran) are removed first; only folders idle for 24 h, never a running render's.
sweepStaleTemp();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'video-engine-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
if (publicSrc && fs.existsSync(publicSrc)) {
  // The frame store can sit inside the job folder: never copy it (or the voice cache) into the bundle's public dir.
  fs.cpSync(publicSrc, publicDir, {recursive: true, filter: (src) => !['frames', 'voice'].includes(path.basename(src)) || path.dirname(src) !== path.resolve(publicSrc)});
}

const log = (line) => console.log(line);

if (args.includes('--port')) process.env.VIDEO_ENGINE_PORT = flag('--port');
try {
  const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || undefined;
  if (!browserExecutable) await ensureBrowser();
  log('PROGRESS 1');
  log('STAGE Validating assets');
  const assetProblems = checkAssets(manifest, publicDir);
  if (assetProblems.length) throw new PermanentError(`ASSETS_MISSING ${assetProblems.slice(0, 5).join('; ')}${assetProblems.length > 5 ? ` (+${assetProblems.length - 5} more)` : ''}`, 4);
  // Cinematic 3D only (any other style passes through untouched): compile the scenes with their real timings, then let Blender pre-render the
  // backgrounds of the few scenes where it helps (stills only with --plates). Neither step can fail the render: problems fall back per scene.
  let framesFrom = 5;
  if (manifest.visualStyle === 'cinematic_3d_experimental') {
    // loaded only here (they import the TypeScript compiler sources), so every other style runs exactly as before
    const {prepareManifest} = await import('./direct.mjs');
    const {renderPlates} = await import('./blender.mjs');
    manifest = prepareManifest(manifest, publicDir, log);
    if (!stillsDir || args.includes('--plates')) {
      const cacheDir = framesBase ? path.join(framesBase, 'plates') : path.join(work, 'plates');
      let shown = 1;
      const res = await renderPlates(manifest, {publicDir, cacheDir, log, progress: (f) => { const p = 1 + Math.floor(f * 34); if (p !== shown) { shown = p; log(`PROGRESS ${p}`); } }});
      manifest = res.manifest;
      if (res.rendered) framesFrom = 36;
    }
  }
  if (v2) {
    // v2 only: the fonts must be in the bundle, then each prepare hook (scripts/v2-prepare/*.mjs) may add assets and extend the manifest
    const missing = await ensureV2Fonts(root, publicDir, log);
    if (missing.length) throw new PermanentError(`ASSETS_MISSING v2 fonts: ${missing.join(', ')}`, 4);
    manifest = await runPrepareHooks(manifest, {root, publicDir, work, log, framesBase, stillsOnly: !!stillsDir});
  }
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
  log(`PROGRESS ${framesFrom}`);
  const chromiumOptions = {gl: 'angle'};

  if (stillsDir) {
    const {port, release} = await reservePort();
    const composition = await selectComposition({serveUrl, id: 'ChapterVideo', inputProps: {manifest}, browserExecutable, chromiumOptions, port});
    fs.mkdirSync(stillsDir, {recursive: true});
    const at = Number(flag('--at', '0.65'));
    let start = 0;
    for (const s of manifest.scenes) {
      const frame = Math.min(composition.durationInFrames - 1, start + Math.round(s.durationInFrames * at));
      await renderStill({composition, serveUrl, frame, output: path.join(stillsDir, `${s.id}-${s.template}.png`), inputProps: {manifest}, browserExecutable, chromiumOptions, port});
      start += s.durationInFrames;
    }
    release();
    log('PROGRESS 100');
  } else {
    await renderResumable({
      root, work, serveUrl, compositionId: 'ChapterVideo', inputProps: {manifest}, manifest, publicDir, publicSrc,
      framesBase, scope: flag('--scope', ''), outPath, chunkSize, concurrency, jpegQuality: 92, encodeOpts: {crf: 20},
      browserExecutable, chromiumOptions, log, framesFrom,
    });
    log('PROGRESS 100');
    log(`DONE ${outPath} ${fs.statSync(outPath).size}`);
  }
} catch (e) {
  fs.rmSync(work, {recursive: true, force: true});
  fail(String(e && e.message ? e.message : e).split('\n')[0].slice(0, 300), e?.exitCode ?? 2);
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}

// An abandoned Remotion call (see render-loop.mjs) can keep a 240 s timer or a spare browser alive after the work is done; the caller
// (Laravel) waits for this process to exit, so leave at most 3 s after the end. Unref: a clean exit happens earlier.
setTimeout(() => process.exit(process.exitCode ?? 0), 3000).unref();
