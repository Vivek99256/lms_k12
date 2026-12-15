// Prepare hooks for v2 scenes. Every file in scripts/v2-prepare/ (except those starting with "_" or ".") exports
//     export async function prepare(manifest, ctx) -> manifest
// and runs once per render, in file-name order, only when the manifest contains a `scene_v2` scene. A hook may add files to `ctx.publicDir` (shaped text
// paths, images) and return a manifest with extra data for the scenes' components; it must be deterministic (same input, same output) because the
// resumable frame store keys on the manifest. A hook that throws stops the render with its message.
//   ctx = {root, publicDir, work, log, framesBase, stillsOnly}
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const hasV2Scenes = (manifest) => Array.isArray(manifest?.scenes) && manifest.scenes.some((s) => s.template === 'scene_v2');

export function listHooks(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.startsWith('_') && !f.startsWith('.')).sort().map((f) => path.join(dir, f));
}

export async function runPrepareHooks(manifest, ctx, dir = path.join(ctx.root, 'scripts', 'v2-prepare')) {
  let m = manifest;
  for (const file of listHooks(dir)) {
    const mod = await import(pathToFileURL(file).href);
    if (typeof mod.prepare !== 'function') throw new Error(`v2 prepare hook ${path.basename(file)} must export async function prepare(manifest, ctx)`);
    ctx.log?.(`STAGE v2 prepare ${path.basename(file)}`);
    const out = await mod.prepare(m, ctx);
    if (!out || !Array.isArray(out.scenes)) throw new Error(`v2 prepare hook ${path.basename(file)} must return the manifest`);
    m = out;
  }
  return m;
}
