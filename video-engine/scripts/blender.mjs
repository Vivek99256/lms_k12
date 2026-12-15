// Blender adapter for Cinematic 3D (optional). Blender pre-renders the background pictures ("plates") of the few scenes where its lighting and
// materials help (real objects on a stage); every other scene, and any scene Blender fails on, is drawn by Three.js as before. The guide,
// labels, captions and audio are always added by Remotion, so they are identical in both renderers.
//
// Nothing here is generated code: the scene is compiled and validated first, sampled into a data-only track with the same solvers Three.js
// uses, and played back by the fixed, reviewed scripts/blender_plate.py. Blender is started ONCE per video (its shader compile costs 30-60 s).
//
// Settings (from Laravel, config/video_generation.php -> engine.blender*): VIDEO_BLENDER_PATH (empty = off), VIDEO_BLENDER_MAX_SECONDS (cap of
// scene time rendered by Blender per video; measured on this machine: ~0.7 s per 1280x720 lean frame at 12 pictures per second).
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {solveCamera, solveObjects} from '../src/cinematic3d/solve.ts';
import {radiusOf} from '../src/cinematic3d/validate2.ts';
import {PROPS} from '../src/cinematic3d/types.ts';

export const PLATE_FPS = 12;
export const PLATE_SIZE = [1280, 720];
const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'blender_plate.py');
// Objects Blender draws. Simulations and charts compute per frame in Three.js and stay there.
const DRAWN = new Set(['prop', 'shape', 'arrow']);
// Big or airborne props cast no contact shadow (same rule as Three.js).
const NO_SHADOW = new Set(['cloud', 'sun', 'plane', 'planet', 'atom', 'dam', 'house', 'tree', 'book']);
// Seconds Blender needs per picture, used only for the run's time limit (measured: lean 0.7 s, mid 2.8 s; doubled for safety).
const SECONDS_PER_PICTURE = {lean: 1.5, mid: 6};

export function settings(env = process.env) {
  const max = Number(env.VIDEO_BLENDER_MAX_SECONDS ?? 90);
  return {exe: String(env.VIDEO_BLENDER_PATH ?? '').trim(), maxSeconds: Number.isFinite(max) ? Math.max(0, max) : 90};
}

/**
 * Would Blender make this scene meaningfully better than Three.js? Only for scenes of real objects: lighting, materials and soft contact
 * shadows show on props, not on labelled abstract shapes, arrows and diagrams. Pure; the reason is reported either way.
 */
export function judge(scene) {
  const sp = scene.scene3d?.spec;
  if (!sp) return {ok: false, reason: 'not a compiled 3D scene'};
  const other = sp.objects.find((o) => !DRAWN.has(o.type));
  if (other) return {ok: false, reason: `contains a ${other.type}, which Three.js computes live`};
  if (sp.objects.some((o) => o.type === 'prop' && !PROPS[o.prop])) return {ok: false, reason: 'contains a prop the Blender script does not model'};
  const props = sp.objects.filter((o) => o.type === 'prop').length, shapes = sp.objects.filter((o) => o.type === 'shape').length;
  if (props < 2) return {ok: false, reason: 'fewer than two real objects: Blender lighting adds little to abstract shapes'};
  if (props / Math.max(1, props + shapes) < 0.6) return {ok: false, reason: 'mostly abstract shapes (a diagram): no visible gain over Three.js'};
  if (sp.env === 'blueprint') return {ok: false, reason: 'a blueprint diagram setting: no visible gain over Three.js'};
  return {ok: true, score: props + (['daylight', 'lab', 'studio'].includes(sp.env) ? 1 : 0), reason: `${props} real objects in a ${sp.env} setting`};
}

/** The scenes Blender renders: best first, until the per-video cap of scene seconds is used. The others keep Three.js, with the reason. */
export function selectScenes(manifest, maxSeconds) {
  const fps = manifest.fps;
  const cands = [];
  const skipped = [];
  manifest.scenes.forEach((s, index) => {
    const j = judge(s);
    if (j.ok) cands.push({id: s.id, index, seconds: s.durationInFrames / fps, score: j.score, reason: j.reason}); else if (s.scene3d) skipped.push({id: s.id, reason: j.reason});
  });
  cands.sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = [];
  let used = 0;
  for (const c of cands) {
    if (used + c.seconds > maxSeconds) { skipped.push({id: c.id, reason: `over the ${maxSeconds} s Blender limit for one video`}); continue; }
    used += c.seconds;
    // A short chapter opener is the one "hero shot" worth real shadows (mid quality); everything else is lean.
    chosen.push({...c, quality: c.index === 0 && c.seconds <= 20 ? 'mid' : 'lean'});
  }
  return {chosen: chosen.sort((a, b) => a.index - b.index), skipped, seconds: Math.round(used)};
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** Data-only track: static object descriptions + per picture the solved state of every object and the camera. No guide (Remotion draws it). */
export function buildTrack(scene, fps, quality) {
  const {spec, starts} = scene.scene3d;
  const dur = scene.durationInFrames / fps;
  const count = Math.max(1, Math.ceil(dur * PLATE_FPS));
  const objects = spec.objects.map((o) => ({
    // hasColor: the spec coloured this prop, so its main part follows the solved colour (as in Three.js); shapes always do.
    id: o.id, type: o.type, prop: o.prop ?? null, variant: o.variant ?? null, shape: o.shape ?? null, size: o.size ?? 1,
    hasColor: !!o.color, alpha: r4(Math.min(1, Math.max(0.05, o.opacity ?? 1))), from: o.from ?? null, to: o.to ?? null, r: r4(radiusOf(o)),
    shadow: o.type !== 'arrow' && !(o.type === 'prop' && NO_SHADOW.has(o.prop)),
  }));
  const frames = [];
  for (let k = 0; k < count; k++) {
    const t = k / PLATE_FPS;
    const sol = solveObjects(spec, t, starts);
    const cam = solveCamera(spec, t, starts, dur);
    frames.push({
      t: r4(t),
      o: spec.objects.map((o) => { const s = sol.objs.get(o.id); return [r4(s.opacity), r4(s.pos[0]), r4(s.pos[1]), r4(s.pos[2]), r4(s.scale), r4(s.spin), r4(s.glow), r4(s.hop), r4(s.shake), s.color]; }),
      c: [...cam.pos.map(r4), ...cam.look.map(r4), r4(cam.fov)],
    });
  }
  return {version: 1, scene: scene.id, env: spec.env, quality, width: PLATE_SIZE[0], height: PLATE_SIZE[1], fps: PLATE_FPS, objects, frames};
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const plateCount = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^p-\d{4}\.jpg$/.test(f) && fs.statSync(path.join(dir, f)).size > 2000).length : 0);

/** Runs Blender once for all jobs; resolves with the exit code. Progress lines: "PLATE <job> <done>/<count>". */
function runBlender(exe, jobFile, timeoutMs, onPlate, log) {
  return new Promise((resolve) => {
    const p = spawn(exe, ['-b', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1', '-P', SCRIPT, '--', jobFile], {stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
    let buf = '', err = '';
    const timer = setTimeout(() => { log(`NOTE Blender stopped after ${Math.round(timeoutMs / 1000)} s`); p.kill(); }, timeoutMs);
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        const m = /^PLATE (\d+) (\d+)\/(\d+)/.exec(line);
        if (m) onPlate(Number(m[1]), Number(m[2]), Number(m[3]));
        else if (line.startsWith('PLATE_ERROR ')) err = line.slice(12);
      }
    });
    p.stderr.on('data', (d) => { err = err || String(d).trim().split('\n').pop(); });
    p.on('error', (e) => { clearTimeout(timer); resolve({code: -1, err: e.message}); });
    p.on('close', (code) => { clearTimeout(timer); resolve({code, err}); });
  });
}

/**
 * Renders the plates of the selected scenes (cached by content in `cacheDir`) and points those scenes at them. Returns the manifest (scenes
 * without plates untouched) and whether Blender did any work in this run. Never throws: a problem only means fewer Blender scenes.
 */
export async function renderPlates(manifest, {publicDir, cacheDir, log = () => {}, progress = () => {}, env = process.env}) {
  const cfg = settings(env);
  const has3d = manifest.scenes.some((s) => s.scene3d);
  if (!has3d) return {manifest, rendered: false, report: {used: false, reason: 'no 3D scenes'}};
  if (!cfg.exe) return {manifest, rendered: false, report: {used: false, reason: 'Blender is not configured (VIDEO_BLENDER_PATH); Three.js draws every scene'}};
  if (!fs.existsSync(cfg.exe)) {
    log('FALLBACK blender: the configured Blender executable was not found; Three.js draws every scene');
    return {manifest, rendered: false, report: {used: false, reason: 'Blender executable not found'}};
  }
  if (cfg.maxSeconds <= 0) return {manifest, rendered: false, report: {used: false, reason: 'Blender limit is 0 s'}};

  const sel = selectScenes(manifest, cfg.maxSeconds);
  for (const s of sel.skipped) log(`NOTE blender ${s.id}: Three.js (${s.reason})`);
  if (!sel.chosen.length) return {manifest, rendered: false, report: {used: false, reason: 'no scene where Blender helps', skipped: sel.skipped}};

  const script = fs.readFileSync(SCRIPT, 'utf8');
  const jobs = [];
  const ready = new Map();
  for (const c of sel.chosen) {
    const scene = manifest.scenes.find((s) => s.id === c.id);
    const track = buildTrack(scene, manifest.fps, c.quality);
    const dir = path.join(cacheDir, `${c.id.replace(/[^a-zA-Z0-9_-]/g, '_')}-${sha(JSON.stringify(track) + script + cfg.exe)}`);
    const count = track.frames.length;
    if (plateCount(dir) === count) ready.set(c.id, {dir, count});
    else { fs.mkdirSync(dir, {recursive: true}); jobs.push({id: c.id, dir, count, track}); }
  }

  let rendered = false;
  if (jobs.length) {
    rendered = true;
    const total = jobs.reduce((n, j) => n + j.count, 0);
    const jobFile = path.join(cacheDir, `job-${process.pid}.json`);
    fs.writeFileSync(jobFile, JSON.stringify({version: 1, jobs: jobs.map((j) => ({out: j.dir, track: j.track}))}));
    const done = new Array(jobs.length).fill(0);
    const limit = 180_000 + jobs.reduce((n, j) => n + j.count * SECONDS_PER_PICTURE[j.track.quality] * 1000, 0);
    log(`NOTE blender: rendering ${jobs.length} scene(s), ${total} pictures`);
    const t0 = Date.now();
    const res = await runBlender(cfg.exe, jobFile, limit, (i, k) => { done[i] = k; progress(done.reduce((a, b) => a + b, 0) / total); }, log);
    fs.rmSync(jobFile, {force: true});
    log(`NOTE blender: finished in ${Math.round((Date.now() - t0) / 1000)} s (exit ${res.code})`);
    for (const j of jobs) {
      if (plateCount(j.dir) === j.count) ready.set(j.id, {dir: j.dir, count: j.count});
      else log(`FALLBACK ${j.id}: Blender did not finish this scene${res.err ? ` (${String(res.err).slice(0, 160)})` : ''}; drawn with Three.js`);
    }
  }

  // Remotion serves pictures from its public dir: link them in (copy when links are not possible).
  const scenes = manifest.scenes.map((s) => {
    const r = ready.get(s.id);
    if (!r) return s;
    // the folder name carries the content hash, so new pictures always change the manifest (and with it the resumable frame key)
    const rel = `plates/${path.basename(r.dir)}`;
    const dst = path.join(publicDir, rel);
    fs.mkdirSync(dst, {recursive: true});
    for (const f of fs.readdirSync(r.dir).filter((x) => x.endsWith('.jpg'))) {
      try { fs.linkSync(path.join(r.dir, f), path.join(dst, f)); } catch { fs.copyFileSync(path.join(r.dir, f), path.join(dst, f)); }
    }
    return {...s, scene3d: {...s.scene3d, renderer: 'blender', plate: {dir: rel, step: manifest.fps / PLATE_FPS, count: r.count}}};
  });
  return {manifest: {...manifest, scenes}, rendered, report: {used: true, scenes: sel.chosen.map((c) => ({id: c.id, quality: c.quality, reason: c.reason})), skipped: sel.skipped, seconds: sel.seconds}};
}
