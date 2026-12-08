// Renders a "cartoon_motion_experimental" manifest (isolated, feature-flagged style). It has its own Remotion entry (src/motion/index.ts), so the
// chapter video entry and the Hybrid / Cinematic styles are untouched. Refuses to run unless VIDEO_MOTION_SAMPLES=1.
// Usage:
//   node scripts/render-motion.mjs --manifest m.json --public <dir> --out video.mp4 [--concurrency 3] [--frames-dir <dir> --scope <text>] [--chunk 600]
//   Video renders are RESUMABLE like render.mjs (same frame store and checkpoint, scripts/render-loop.mjs): every frame is kept under <frames-dir>/<key>/, a rerun renders only
//   the missing frames, then encodes. Without --frames-dir the frames are temporary and nothing is kept.
//   node scripts/render-motion.mjs --manifest m.json --public <dir> --stills <dir> --at 2.5,8,14   (seconds, for QA)
// Prints PHASE lines with wall-clock seconds so the render time can be recorded.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {ensureBrowser, renderStill, selectComposition} from '@remotion/renderer';
import {renderResumable} from './render-loop.mjs';
import {reservePort, sweepStaleTemp} from './render-guard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const fail = (m, c = 1) => { console.error(`ERROR ${m}`); process.exit(c); };
if (process.env.VIDEO_MOTION_SAMPLES !== '1') fail('the cartoon_motion_experimental style is off (set VIDEO_MOTION_SAMPLES=1)', 4);
const manifestPath = flag('--manifest');
if (!manifestPath) fail('--manifest is required');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.visualStyle !== 'cartoon_motion_experimental') fail('manifest is not cartoon_motion_experimental', 3);
const out = flag('--out'), stills = flag('--stills');
if (!out && !stills) fail('--out or --stills is required');
const concurrency = Number(flag('--concurrency', '3'));
const T0 = Date.now();
const phase = (name) => console.log(`PHASE ${name} ${((Date.now() - T0) / 1000).toFixed(1)}s`);

// Leftovers of renders that were killed (no cleanup ran) are removed first; only folders idle for 24 h, never a running render's.
sweepStaleTemp();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-engine-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
const pub = flag('--public');
if (pub && fs.existsSync(pub)) fs.cpSync(pub, publicDir, {recursive: true});
try {
  await ensureBrowser();
  phase('start');
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/motion/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
  phase('bundled');
  const chromiumOptions = {gl: 'angle'};
  // a reserved port of its own (render-guard.mjs), never Remotion's 3000 default that a dev server can take over; released on exit
  const {port, release} = await reservePort();
  const composition = await selectComposition({serveUrl, id: 'MotionVideo', inputProps: {manifest}, chromiumOptions, port});
  if (stills) {
    fs.mkdirSync(stills, {recursive: true});
    const ats = String(flag('--at', '1')).split(',').map(Number);
    for (const at of ats) {
      const frame = Math.min(composition.durationInFrames - 1, Math.round(at * composition.fps));
      await renderStill({composition, serveUrl, frame, output: path.join(stills, `t${String(at).replace('.', '_')}.png`), inputProps: {manifest}, chromiumOptions, port});
      phase(`still ${at}`);
    }
  } else {
    // the resumable loop owns its own reserved port, so the one reserved above is released first
    await release();
    await renderResumable({
      root, work, serveUrl, compositionId: 'MotionVideo', inputProps: {manifest}, manifest, publicDir, publicSrc: pub,
      framesBase: flag('--frames-dir'), scope: flag('--scope', ''), outPath: out, chunkSize: Math.max(30, Number(flag('--chunk', '600'))), concurrency,
      jpegQuality: 94, encodeOpts: {crf: 18}, chromiumOptions, log: (line) => console.log(line), framesFrom: 5,
    });
    phase('done');
    console.log(`DONE ${out} ${fs.statSync(out).size} frames=${composition.durationInFrames}`);
  }
} catch (e) {
  fail(String(e?.stack ?? e).split('\n').slice(0, 4).join(' | ').slice(0, 600), 2);
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}
