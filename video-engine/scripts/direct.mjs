// Cinematic 3D compiler (deterministic, no model call, no network). Used two ways:
//
// 1. By Laravel's director stage (CLI):
//   node scripts/direct.mjs --vocab                 the names the director may choose from (props with variants, settings), as JSON
//   node scripts/direct.mjs --in <input.json>       compiles every scene (with the director's hints when given) and prints a JSON report
//   input.json: {scenes: [approved plan scene], concepts: [ChapterBrief concept], hints?: {sceneId: {env?, props?}}, timings?: {sceneId: timings}}
//
// 2. By scripts/render.mjs (prepareManifest): before bundling, every scene of a Cinematic 3D manifest is compiled with its REAL sentence and word
//    timings into `scene3d`. A scene the compiler cannot build keeps its catalogue template and is reported on a "FALLBACK" line.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ENVS, PROPS} from '../src/cinematic3d/types.ts';
import {compileChapter} from '../src/cinematic3d/compile/compile.ts';
import {conceptsFromBrief, sceneFromPlan} from '../src/cinematic3d/compile/input.ts';

export const STYLE_3D = 'cinematic_3d_experimental';

/** Per frame loudness (0..1) and a zero-crossing hint (0..1) of a 16-bit PCM WAV: they drive the guide's mouth. Silence when unreadable. */
export function analyseWav(file, frames, fps) {
  const zero = {amp: new Array(frames).fill(0), zcr: new Array(frames).fill(0)};
  if (!file || !fs.existsSync(file)) return zero;
  const b = fs.readFileSync(file);
  const fmt = b.indexOf('fmt '), data = b.indexOf('data');
  if (fmt < 0 || data < 0 || b.readUInt16LE(fmt + 22) !== 16) return zero;
  const ch = b.readUInt16LE(fmt + 10), rate = b.readUInt32LE(fmt + 12), at = data + 8, n = Math.floor((b.length - at) / (2 * ch)), win = Math.round(rate / fps);
  const rms = [], zc = [];
  for (let f = 0; f < frames; f++) {
    const s0 = f * win, s1 = Math.min(n, s0 + win);
    let acc = 0, c = 0, z = 0, prev = 0;
    for (let i = s0; i < s1; i++) { const v = b.readInt16LE(at + i * 2 * ch) / 32768; acc += v * v; c++; if (i > s0 && (v >= 0) !== (prev >= 0)) z++; prev = v; }
    rms.push(c ? Math.sqrt(acc / c) : 0); zc.push(c > 1 ? z / (c - 1) : 0);
  }
  const sorted = [...rms].sort((a, c) => a - c);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1, gate = p95 * 0.08;
  const r2 = (x) => Math.round(x * 100) / 100;
  return {amp: rms.map((v) => (v < gate ? 0 : r2(Math.min(1, v / p95)))), zcr: zc.map((z, i) => (rms[i] < gate ? 0 : r2(Math.min(1, z / 0.2))))};
}

/** Compiles the Cinematic 3D scenes of a manifest in place of nothing else; any other style is returned untouched. */
export function prepareManifest(manifest, publicDir, log = () => {}) {
  if (manifest.visualStyle !== STYLE_3D) return manifest;
  const fps = manifest.fps;
  const concepts = conceptsFromBrief({concepts: manifest.concepts3d ?? []});
  const usable = manifest.scenes.filter((s) => s.plan3d);
  const ins = usable.map((s) => sceneFromPlan(s.plan3d, concepts, {
    sentences: s.sentences.map((x) => ({start: x.startFrame / fps, end: x.endFrame / fps, words: x.words ?? []})), durationInFrames: s.durationInFrames, fps,
  }, manifest.hints3d?.[s.id]));
  const results = new Map(compileChapter(ins).map((r) => [r.report.id, r]));
  const scenes = manifest.scenes.map((s) => {
    const r = results.get(s.id);
    if (!r || !r.spec) {
      log(`FALLBACK ${s.id}: ${!s.plan3d ? 'no plan data for the 3D compiler' : `the 3D compiler could not build it (${(r?.errors ?? []).slice(0, 2).join('; ').slice(0, 160)})`}; drawn with the ${s.template} template`);
      return s;
    }
    const {amp, zcr} = analyseWav(s.audio ? path.join(publicDir, s.audio) : null, s.durationInFrames, fps);
    const intents = ins.find((x) => x.id === s.id).sentences.map((x) => x.intent);
    return {...s, scene3d: {spec: r.spec, starts: r.starts, amp, zcr, intents, renderer: 'three'}};
  });
  return {...manifest, scenes};
}

function cli(args) {
  const out = (v) => process.stdout.write(JSON.stringify(v));
  if (args.includes('--vocab')) {
    const props = Object.entries(PROPS).flatMap(([name, d]) => (d.variants.length ? d.variants.map((v) => ({name: `${name}:${v}`, about: d.about})) : [{name, about: d.about}]));
    out({props, envs: ENVS});
    return;
  }
  const i = args.indexOf('--in');
  if (i < 0) { console.error('ERROR --in or --vocab is required'); process.exit(1); }
  const input = JSON.parse(fs.readFileSync(args[i + 1], 'utf8'));
  const concepts = conceptsFromBrief({concepts: input.concepts ?? []});
  const scenes = (input.scenes ?? []).map((p) => sceneFromPlan(p, concepts, input.timings?.[p.id], input.hints?.[p.id]));
  out({
    scenes: compileChapter(scenes).map((r) => ({
      id: r.report.id, template: r.report.template, ok: !!r.spec, errors: r.errors.slice(0, 5), motif: r.report.motif, env: r.report.env,
      units: r.report.units, fallbacks: r.report.fallbacks, violations: r.report.violations,
      props: r.spec ? r.spec.objects.filter((o) => o.type === 'prop').length : 0, shapes: r.spec ? r.spec.objects.filter((o) => o.type === 'shape').length : 0,
      claims: r.claims.map((c) => c.depicts),
    })),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) cli(process.argv.slice(2));
