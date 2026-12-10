// QA for every v2 component example: bundle once, render stills at three moments (start, half and the end of the component's natural duration, or 8 s) on the
// green QA margin, then check the pixels in Node: content outside the panel's magenta outline is OVERFLOW, a panel with nothing drawn at the end is BLANK.
// Prints a table and exits 1 on any failure. Output goes to a scratch directory you pass with --out (never into the repo).
//   node scripts/v2-qa.mjs --out <dir> [--only maths.,diagrams.bar_chart] [--sizes 1600x800,780x800] [--surface paper] [--lang en-IN]
//        [--threshold 12] [--keep]   (--keep keeps the PNGs of passing stills too; failing ones are always kept)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {bundle} from '@remotion/bundler';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const outDir = flag('--out');
if (!outDir) { console.error('--out <scratch dir> is required (do not write renders into the repo)'); process.exit(2); }
const only = (flag('--only', '') || '').split(',').filter(Boolean);
const sizes = (flag('--sizes', '1600x800') || '').split(',').filter(Boolean).map((s) => { const [w, h] = s.split('x').map(Number); return {w, h}; });
const surface = flag('--surface', 'paper'), lang = flag('--lang', 'en-IN');
const threshold = Number(flag('--threshold', '12'));
const keep = args.includes('--keep');
const FPS = 30;

const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const {PACK_METAS} = await imp('src/v2/meta-index.ts');
const {decodePng, scanOverflow, scanBlank, panelRectOnCanvas, previewCanvas} = await imp('src/v2/runtime/qa-scan.ts');

const jobs = [];
for (const pack of PACK_METAS) for (const c of pack.components) {
  if (only.length && !only.some((o) => c.id === o || c.id.startsWith(o))) continue;
  for (const ex of c.examples) jobs.push({id: c.id, example: ex.name, params: ex.params, ms: ex.ms, meta: c});
}
if (!jobs.length) { console.log('no component examples to check'); process.exit(0); }

const shellRoot = path.join(root, 'node_modules', '.remotion', 'chrome-headless-shell');
const findShell = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = findShell(f); if (r) return r; } else if (e.name === 'chrome-headless-shell.exe' || e.name === 'chrome-headless-shell') return f; } return null; };
const browserExecutable = process.env.VIDEO_ENGINE_BROWSER || (fs.existsSync(shellRoot) ? findShell(shellRoot) : null) || undefined;
const chromiumOptions = {gl: 'angle'};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-qa-work-'));
const publicDir = path.join(work, 'public');
fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
fs.mkdirSync(outDir, {recursive: true});
const rows = [];
let browser;
try {
  const t0 = Date.now();
  const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
  console.log(`bundle ${Date.now() - t0} ms; ${jobs.length} example(s) x ${sizes.length} size(s) x 3 moments`);
  browser = await openBrowser('chrome', {browserExecutable, chromiumOptions, logLevel: 'error'});
  for (const j of jobs) for (const size of sizes) {
    let natural = 8000;
    try { const v = j.meta.naturalMs ? j.meta.naturalMs(j.params) : undefined; if (typeof v === 'number' && Number.isFinite(v) && v > 0) natural = v; } catch { /* keep 8 s */ }
    const durationMs = Math.max(j.ms ?? 0, natural + 600);
    const total = Math.round((durationMs / 1000) * FPS);
    const frames = [0, Math.round((natural / 2000) * FPS), Math.min(total - 1, Math.round(((natural + 300) / 1000) * FPS))];
    const inputProps = {component: j.id, params: j.params, lang, surface, width: size.w, height: size.h, durationMs, cues: {}, speed: 1, qa: true};
    const canvas = previewCanvas(size), panel = panelRectOnCanvas(canvas, size);
    let comp;
    try { comp = await selectComposition({serveUrl, id: 'PanelPreview', inputProps, puppeteerInstance: browser, chromiumOptions}); }
    catch (e) { rows.push({id: j.id, example: j.example, size, frame: '-', status: 'ERROR', note: `composition: ${String(e.message || e).split('\n')[0].slice(0, 120)}`}); continue; }
    for (const [k, f] of frames.entries()) {
      const label = ['start', 'half', 'end'][k];
      const file = path.join(outDir, `${j.id.replace(/[^\w.-]+/g, '_')}__${j.example}__${size.w}x${size.h}__${label}.png`);
      try {
        await renderStill({composition: comp, serveUrl, frame: f, output: file, inputProps, puppeteerInstance: browser, chromiumOptions});
        const img = decodePng(fs.readFileSync(file));
        const ov = scanOverflow(img, panel), bl = scanBlank(img, panel);
        const overflow = ov.pixels > threshold, blank = k === 2 && bl.blank;
        const status = overflow ? 'OVERFLOW' : blank ? 'BLANK' : 'ok';
        rows.push({id: j.id, example: j.example, size, frame: `${label} f${f}`, status, note: overflow ? `${ov.pixels} px outside, box ${JSON.stringify(ov.bbox)}` : `${(bl.fraction * 100).toFixed(1)}% drawn`});
        if (status === 'ok' && !keep) fs.rmSync(file, {force: true});
      } catch (e) {
        rows.push({id: j.id, example: j.example, size, frame: `${label} f${f}`, status: 'ERROR', note: String(e.message || e).split('\n')[0].slice(0, 140)});
      }
    }
  }
} finally {
  try { await browser?.close({silent: true}); } catch { /* already closed */ }
  fs.rmSync(work, {recursive: true, force: true});
}

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('component', 30)}${pad('example', 18)}${pad('size', 10)}${pad('moment', 14)}${pad('status', 10)}note`);
for (const r of rows) console.log(`${pad(r.id, 30)}${pad(r.example, 18)}${pad(`${r.size.w}x${r.size.h}`, 10)}${pad(r.frame, 14)}${pad(r.status, 10)}${r.note ?? ''}`);
const bad = rows.filter((r) => r.status !== 'ok');
console.log(`\n${rows.length - bad.length}/${rows.length} checks ok${bad.length ? `, ${bad.length} FAILED (stills of failures kept in ${outDir})` : ''}`);
process.exitCode = bad.length ? 1 : 0;
setTimeout(() => process.exit(process.exitCode ?? 0), 500).unref();
