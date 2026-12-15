// Render one v2 component on its own: stills and/or a short clip, with optional overflow QA. Development and QA tool; never part of a chapter render.
//   node scripts/preview-panel.mjs --component maths.numberLine [--example name | --params '{...}' | --params-file f.json]
//        [--frames 0,60,120] [--media out.mp4] [--out dir] [--w 1600 --h 800] [--duration-ms 8000] [--lang en-IN]
//        [--surface paper|board|dark|plain] [--cues '{"a":1200}'] [--speed 1] [--qa] [--concurrency 3] [--tag x]
// --qa draws the panel on a green margin; the script then reports whether any green was overpainted outside the magenta frame's inside (content that overflows the panel).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';

const here = path.dirname(fileURLToPath(import.meta.url));
const engine = path.resolve(here, '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const has = (n) => args.includes(n);

const component = flag('--component');
if (!component) { console.error('--component <pack.name> is required'); process.exit(2); }
const outDir = path.resolve(flag('--out', path.join(os.tmpdir(), 'v2-preview')));
const media = flag('--media');
const frames = (flag('--frames', '') || '').split(',').filter(Boolean).map(Number);
const concurrency = Number(flag('--concurrency', '3'));
const gl = flag('--gl', 'angle');
const tag = flag('--tag', '');
const paramsFile = flag('--params-file');
const params = paramsFile ? JSON.parse(fs.readFileSync(paramsFile, 'utf8')) : JSON.parse(flag('--params', '{}'));
const inputProps = {
  component, params, example: flag('--example'), lang: flag('--lang', 'en-IN'), surface: flag('--surface', 'paper'),
  width: Number(flag('--w', '1600')), height: Number(flag('--h', '800')), durationMs: Number(flag('--duration-ms', '8000')),
  cues: JSON.parse(flag('--cues', '{}')), speed: Number(flag('--speed', '1')), qa: has('--qa'),
};

const shellRoot = path.join(engine, 'node_modules', '.remotion', 'chrome-headless-shell');
const findShell = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = findShell(f); if (r) return r; } else if (e.name === 'chrome-headless-shell.exe' || e.name === 'chrome-headless-shell') return f; } return null; };
const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || (fs.existsSync(shellRoot) ? findShell(shellRoot) : null) || undefined;

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-preview-work-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(engine, 'public'), publicDir, {recursive: true});
const bundleDir = path.join(work, 'bundle');
const chromiumOptions = gl === 'default' ? {} : {gl};
try {
  const t0 = Date.now();
  const serveUrl = await bundle({entryPoint: path.join(engine, 'src', 'index.ts'), publicDir, outDir: bundleDir});
  console.log(`bundle ${Date.now() - t0} ms`);
  const comp = await selectComposition({serveUrl, id: 'PanelPreview', inputProps, browserExecutable, chromiumOptions});
  console.log(`PanelPreview ${comp.width}x${comp.height}@${comp.fps} ${comp.durationInFrames}f component=${component}`);
  fs.mkdirSync(outDir, {recursive: true});
  const slug = component.replace(/[^\w.-]+/g, '_');
  for (const f of frames) {
    const t = Date.now();
    const out = path.join(outDir, `${slug}${tag}_f${String(f).padStart(4, '0')}.png`);
    await renderStill({composition: comp, serveUrl, frame: f, output: out, inputProps, browserExecutable, chromiumOptions});
    console.log(`still f${f} ${Date.now() - t} ms -> ${out}`);
  }
  if (media) {
    const t = Date.now();
    await renderMedia({composition: comp, serveUrl, codec: 'h264', crf: 20, outputLocation: path.resolve(media), inputProps, browserExecutable, chromiumOptions, concurrency, logLevel: 'error'});
    const ms = Date.now() - t;
    console.log(`media ${comp.durationInFrames} frames ${ms} ms (${(ms / comp.durationInFrames).toFixed(0)} ms/frame) -> ${path.resolve(media)}`);
  }
} finally {
  fs.rmSync(work, {recursive: true, force: true});
}
setTimeout(() => process.exit(0), 300).unref();
