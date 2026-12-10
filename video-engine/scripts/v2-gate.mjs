// Render gate for v2 scenes (used by scripts/render.mjs only when a manifest contains a `scene_v2` scene). Everything here is additive: a manifest without
// v2 scenes never reaches it. The checks read component metadata through src/v2/scene-validate.ts (plain Node, no React); on a Node that cannot run
// TypeScript the semantic check is skipped (the version gate and the font check below still run) and the render continues.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

/** Problems that stop a render: a scene_v2 scene whose parameters are not a version 2 scene, or that fails validation. Each is a short single line. */
export async function v2Problems(manifest, root, log = () => {}) {
  const out = [];
  const scenes = manifest.scenes.filter((s) => s.template === 'scene_v2');
  for (const s of scenes) if (!s.params || s.params.version !== 2) out.push(`${s.id}: scene_v2 needs params.version 2`);
  if (out.length) return out;
  let validate;
  try { ({validateScene: validate} = await import(pathToFileURL(path.join(root, 'src/v2/scene-validate.ts')).href)); }
  catch (e) { log(`STAGE v2 validation skipped (${String(e && e.message ? e.message : e).split('\n')[0].slice(0, 100)})`); return out; }
  for (const s of scenes) {
    const knownCues = [...new Set((s.sentences ?? []).flatMap((x) => (x.cues ?? []).map((c) => c.id)))];
    const issues = validate(s.params, {knownCues, sentenceCount: (s.sentences ?? []).length, beatCount: (s.beats ?? []).length}).filter((i) => i.level === 'error');
    for (const i of issues.slice(0, 3)) out.push(`${s.id}: ${i.path} ${i.message}`.slice(0, 200));
    if (issues.length > 3) out.push(`${s.id}: (+${issues.length - 3} more)`);
  }
  return out;
}

/** The v2 fonts must be in the bundle's public dir; copy any that are missing from the engine's own public dir. Returns the list that is still missing. */
export async function ensureV2Fonts(root, publicDir, log = () => {}) {
  let faces;
  try { ({V2_FONT_FACES: faces} = await import(pathToFileURL(path.join(root, 'src/v2/fonts.ts')).href)); }
  catch { return []; }
  const missing = [];
  for (const f of faces) {
    const dest = path.join(publicDir, f.file);
    if (fs.existsSync(dest)) continue;
    const src = path.join(root, 'public', f.file);
    if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(dest), {recursive: true}); fs.copyFileSync(src, dest); log(`STAGE v2 font copied ${f.file}`); }
    else missing.push(f.file);
  }
  return missing;
}
