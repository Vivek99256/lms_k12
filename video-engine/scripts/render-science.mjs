// Renders a "cinematic_science" manifest (isolated, feature-flagged style). It has its own Remotion entry (src/science/index.ts), so the
// chapter video entry and the Hybrid / Cinematic styles are untouched. Refuses to run unless VIDEO_SCIENCE_STYLE=1.
// Usage:
//   node scripts/render-science.mjs --manifest m.json --public <dir> --out video.mp4 [--frames-dir <dir>] [--concurrency 3] [--chunk 600] [--port 3410]
//   node scripts/render-science.mjs --manifest m.json --public <dir> --stills <dir> --at 2.5,8,14   (seconds, for QA)
//
// RESUMABLE (same machinery as render.mjs, see render-loop.mjs): every frame is kept as a JPEG under <frames-dir>/<key>/ (default
// <out>.frames/), a re-run draws only the missing or damaged frames, then ffmpeg encodes the MP4 from the frames and the scene WAVs on disk
// (no audio goes through the browser). Quality is unchanged from the old one-shot renderMedia: JPEG 94, x264 crf 18 medium, AAC 192k.
// The frames are removed after a verified MP4 exists unless --keep-frames is given.
// Exit codes: 2 render failed (frames kept, re-run resumes), 3 wrong style/manifest, 4 assets missing, 5 no free port.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderStill, selectComposition} from '@remotion/renderer';
import {PermanentError, checkAssets, reservePort, sweepStaleTemp} from './render-guard.mjs';
import {renderResumable} from './render-loop.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.lastIndexOf(n); return i >= 0 ? args[i + 1] : d; };
const fail = (m, c = 1) => { console.error(`ERROR ${m}`); process.exit(c); };
if (process.env.VIDEO_SCIENCE_STYLE !== '1') fail('the cinematic_science style is off (set VIDEO_SCIENCE_STYLE=1)', 3);
const manifestPath = flag('--manifest');
if (!manifestPath) fail('--manifest is required');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.visualStyle !== 'cinematic_science') fail('manifest is not cinematic_science', 3);
const out = flag('--out'), stills = flag('--stills');
if (!out && !stills) fail('--out or --stills is required');
if (args.includes('--port')) process.env.VIDEO_ENGINE_PORT = flag('--port');
const concurrency = Number(flag('--concurrency', '3'));
const chunkSize = Math.max(30, Number(flag('--chunk', '600')));
const T0 = Date.now();
const log = (line) => console.log(line);
const phase = (name) => log(`PHASE ${name} ${((Date.now() - T0) / 1000).toFixed(1)}s`);

// Leftovers of renders that were killed (no cleanup ran) are removed first; only folders idle for 24 h, never a running render's.
sweepStaleTemp();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'science-engine-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
const pub = flag('--public');
if (pub && fs.existsSync(pub)) fs.cpSync(pub, publicDir, {recursive: true});
try {
  await ensureBrowser();
  phase('start');
  log('STAGE Validating assets');
  const problems = checkAssets(manifest, publicDir);
  if (problems.length) throw new PermanentError(`ASSETS_MISSING ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ''}`, 4);
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/science/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
  phase('bundled');
  const chromiumOptions = {gl: 'angle'};
  if (stills) {
    const {port, release} = await reservePort();
    const composition = await selectComposition({serveUrl, id: 'ScienceVideo', inputProps: {manifest}, chromiumOptions, port});
    fs.mkdirSync(stills, {recursive: true});
    const ats = String(flag('--at', '1')).split(',').map(Number);
    for (const at of ats) {
      const frame = Math.min(composition.durationInFrames - 1, Math.round(at * composition.fps));
      await renderStill({composition, serveUrl, frame, output: path.join(stills, `t${String(at).replace('.', '_')}.png`), inputProps: {manifest}, chromiumOptions, port});
      phase(`still ${at}`);
    }
    release();
  } else {
    const framesBase = flag('--frames-dir', `${out}.frames`);
    const res = await renderResumable({
      root, work, serveUrl, compositionId: 'ScienceVideo', inputProps: {manifest}, manifest, publicDir, publicSrc: pub,
      framesBase, scope: path.resolve(out), outPath: out, chunkSize, concurrency, jpegQuality: 94, keyExtra: 'science',
      encodeOpts: {crf: 18, preset: 'medium', audioBitrate: '192k'}, chromiumOptions, log, framesFrom: 2,
    });
    if (!args.includes('--keep-frames')) fs.rmSync(framesBase, {recursive: true, force: true});
    phase('done');
    log(`DONE ${out} ${fs.statSync(out).size} frames=${res.total}`);
  }
} catch (e) {
  fs.rmSync(work, {recursive: true, force: true});
  fail(String(e?.message ?? e).split('\n')[0].slice(0, 600), e?.exitCode ?? 2);
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}

// An abandoned Remotion call (see render-loop.mjs) can keep a 240 s timer or a spare browser alive after the work is done; the caller
// (Laravel) waits for this process to exit, so leave at most 3 s after the end. Unref: a clean exit happens earlier.
setTimeout(() => process.exit(process.exitCode ?? 0), 3000).unref();
