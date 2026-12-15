// Builds a one-scene Hybrid sample of a chapter's introduction from a finished chapter manifest (real narration timings, plan beats, cached voice-over),
// and optionally renders review stills of it. The video itself is then rendered with scripts/render.mjs. Nothing here is chapter specific.
//   node scripts/intro-sample.mjs --manifest <chapter manifest.json> --scene s1 --public <dir holding the manifest's audio/> --out <dir> [--stills 8]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const [manifestPath, sceneId, pub, out] = [flag('--manifest'), flag('--scene') ?? 's1', flag('--public'), flag('--out')];
const stills = Number(flag('--stills') ?? 0);
if (!manifestPath || !pub || !out) { console.error('ERROR --manifest, --public and --out are required'); process.exit(1); }

const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
let offset = 0, scene = null;
for (const s of m.scenes) { if (s.id === sceneId) { scene = s; break; } offset += s.durationInFrames; }
if (!scene) { console.error(`ERROR scene ${sceneId} not found`); process.exit(1); }
const cues = m.cues.filter((c) => c.startFrame >= offset && c.endFrame <= offset + scene.durationInFrames + 2).map((c) => ({...c, startFrame: c.startFrame - offset, endFrame: c.endFrame - offset}));
const {visualStyle: _ignored, ...rest} = m;
const manifest = {...rest, visualStyle: 'animated_visual_explanation', captions: true, cues, scenes: [{...scene, plan3d: undefined, scene3d: undefined}]};
fs.mkdirSync(path.join(out, 'audio'), {recursive: true});
if (scene.audio) fs.copyFileSync(path.join(pub, scene.audio), path.join(out, scene.audio));
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest));
console.log(`OK ${scene.id} frames=${scene.durationInFrames} cues=${cues.length}`);

if (stills > 0) {
  const {bundle} = await import('@remotion/bundler');
  const {ensureBrowser, renderStill, selectComposition} = await import('@remotion/renderer');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'intro-stills-'));
  try {
    const publicDir = path.join(work, 'public');
    fs.cpSync(path.join(root, 'public'), publicDir, {recursive: true});
    fs.cpSync(path.join(out, 'audio'), path.join(publicDir, 'audio'), {recursive: true});
    await ensureBrowser();
    // outDir inside `work` so the finally below removes the bundle; without it Remotion leaves ~50 MB in %TEMP% per run.
    const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir, outDir: path.join(work, 'bundle')});
    const composition = await selectComposition({serveUrl, id: 'ChapterVideo', inputProps: {manifest}});
    const dir = path.join(out, 'stills');
    fs.mkdirSync(dir, {recursive: true});
    for (let i = 0; i < stills; i++) {
      const frame = Math.min(composition.durationInFrames - 1, Math.round(((i + 0.5) / stills) * composition.durationInFrames));
      await renderStill({composition, serveUrl, frame, output: path.join(dir, `f${String(frame).padStart(5, '0')}.png`), inputProps: {manifest}});
    }
    console.log(`STILLS ${stills} in ${dir}`);
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }
}
