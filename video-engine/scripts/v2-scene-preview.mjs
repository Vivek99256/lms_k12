// Render stills (and optionally a clip) of a v2 SCENE through the real ChapterVideo composition: layout, panels, camera, transitions, emphasis and captions.
// Development and QA tool; outputs go to a scratch directory.
//   node scripts/v2-scene-preview.mjs --fixture scripts/v2-fixtures/composite-en.json --frames 30,120,240 --out <dir> [--media clip.mp4] [--concurrency 2]
//   node scripts/v2-scene-preview.mjs --manifest m.json --frames ...   (a full manifest instead of a fixture)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {fixtureToManifest} from './v2-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const outDir = flag('--out');
if (!outDir) { console.error('--out <scratch dir> is required'); process.exit(2); }
const fixture = flag('--fixture'), manifestFile = flag('--manifest');
if (!fixture && !manifestFile) { console.error('--fixture <file> or --manifest <file> is required'); process.exit(2); }
const manifest = manifestFile ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : fixtureToManifest(JSON.parse(fs.readFileSync(fixture, 'utf8')));
const frames = (flag('--frames', '30') || '').split(',').filter(Boolean).map(Number);
const media = flag('--media');
const concurrency = Number(flag('--concurrency', '2'));
const tag = flag('--tag', path.basename(fixture ?? manifestFile, '.json'));

const shellRoot = path.join(root, 'node_modules', '.remotion', 'chrome-headless-shell');
const findShell = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = findShell(f); if (r) return r; } else if (e.name === 'chrome-headless-shell.exe' || e.name === 'chrome-headless-shell') return f; } return null; };
const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || (fs.existsSync(shellRoot) ? findShell(shellRoot) : null) || undefined;
const chromiumOptions = {gl: 'angle'};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-scene-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
try {
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
  const inputProps = {manifest};
  const comp = await selectComposition({serveUrl, id: 'ChapterVideo', inputProps, browserExecutable, chromiumOptions});
  console.log(`ChapterVideo ${comp.width}x${comp.height}@${comp.fps} ${comp.durationInFrames}f`);
  fs.mkdirSync(outDir, {recursive: true});
  for (const f of frames) {
    const out = path.join(outDir, `${tag}_f${String(f).padStart(4, '0')}.png`);
    await renderStill({composition: comp, serveUrl, frame: Math.min(f, comp.durationInFrames - 1), output: out, inputProps, browserExecutable, chromiumOptions});
    console.log(`still f${f} -> ${out}`);
  }
  if (media) {
    await renderMedia({composition: comp, serveUrl, codec: 'h264', crf: 20, outputLocation: path.resolve(media), inputProps, browserExecutable, chromiumOptions, concurrency, logLevel: 'error'});
    console.log(`media -> ${path.resolve(media)}`);
  }
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}
setTimeout(() => process.exit(0), 300).unref();
