// Strict, allowlist-only validation of a scene spec. Unknown keys, unknown names, non-finite numbers, out-of-range values and over-long
// strings are all errors. Returns a list of problems (empty = valid); the render refuses to start on any problem.
import {EMOTES, LOOKS, MODULES, POSES, type SceneSpec} from './types';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function onlyKeys(o: Record<string, unknown>, allowed: string[], where: string, out: string[]) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) out.push(`${where}: unknown key "${k}"`);
}
function vec3(v: unknown, where: string, out: string[], lim = 500) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(num)) return void out.push(`${where}: must be [x,y,z] numbers`);
  if (v.some((x) => Math.abs(x as number) > lim)) out.push(`${where}: coordinate beyond ±${lim}`);
}
function anchor(v: unknown, where: string, sentences: number, maxSeconds: number, out: string[]) {
  if (!isObj(v)) return void out.push(`${where}: anchor must be {s, dt?}`);
  onlyKeys(v, ['s', 'dt'], where, out);
  if (!Number.isInteger(v.s) || (v.s as number) < 0 || (v.s as number) > sentences) out.push(`${where}: sentence ${String(v.s)} outside 0..${sentences}`);
  if (v.dt !== undefined && (!num(v.dt) || Math.abs(v.dt) > maxSeconds)) out.push(`${where}: dt must be a number within ±${maxSeconds}s`);
}

export function validateSpec(spec: unknown, ctx: {sentences: number; durationSeconds: number}): string[] {
  const out: string[] = [];
  if (!isObj(spec)) return ['spec must be an object'];
  onlyKeys(spec, ['version', 'module', 'params', 'guidePlacement', 'camera', 'guide', 'events'], 'spec', out);
  if (spec.version !== 1) out.push('spec.version must be 1');
  const mod = typeof spec.module === 'string' ? MODULES[spec.module as keyof typeof MODULES] : undefined;
  if (!mod) { out.push(`spec.module "${String(spec.module)}" is not an approved module`); return out; }

  if (!isObj(spec.params)) out.push('params must be an object');
  else for (const [k, v] of Object.entries(spec.params)) {
    const r = mod.params[k];
    if (!r) out.push(`params.${k}: not a parameter of ${spec.module}`);
    else if (!num(v) || v < r[0] || v > r[1]) out.push(`params.${k}: ${String(v)} outside ${r[0]}..${r[1]}`);
  }
  if (!isObj(spec.guidePlacement)) out.push('guidePlacement missing');
  else { onlyKeys(spec.guidePlacement, ['pos', 'yaw'], 'guidePlacement', out); vec3(spec.guidePlacement.pos, 'guidePlacement.pos', out); if (!num(spec.guidePlacement.yaw)) out.push('guidePlacement.yaw must be a number'); }

  const maxDt = ctx.durationSeconds + 5;
  if (!Array.isArray(spec.camera) || spec.camera.length < 2 || spec.camera.length > 40) out.push('camera: 2..40 keys required');
  else spec.camera.forEach((k, i) => {
    const w = `camera[${i}]`;
    if (!isObj(k)) return void out.push(`${w}: must be an object`);
    onlyKeys(k, ['at', 'pos', 'look', 'fov'], w, out);
    anchor(k.at, `${w}.at`, ctx.sentences, maxDt, out);
    if (!isObj(k.pos)) out.push(`${w}.pos missing`);
    else if ('abs' in k.pos) { onlyKeys(k.pos, ['abs'], `${w}.pos`, out); vec3(k.pos.abs, `${w}.pos.abs`, out); }
    else { onlyKeys(k.pos, ['rel', 'off'], `${w}.pos`, out); if (!['ball', 'guide', 'car'].includes(String(k.pos.rel))) out.push(`${w}.pos.rel invalid`); vec3(k.pos.off, `${w}.pos.off`, out); }
    if (typeof k.look === 'string') { if (!['ball', 'guide', 'car'].includes(k.look)) out.push(`${w}.look "${k.look}" invalid`); } else vec3(k.look, `${w}.look`, out);
    if (k.fov !== undefined && (!num(k.fov) || k.fov < 15 || k.fov > 90)) out.push(`${w}.fov must be 15..90`);
  });

  if (!Array.isArray(spec.guide) || spec.guide.length > 40) out.push('guide: at most 40 keys');
  else spec.guide.forEach((k, i) => {
    const w = `guide[${i}]`;
    if (!isObj(k)) return void out.push(`${w}: must be an object`);
    onlyKeys(k, ['at', 'pose', 'look', 'target', 'emote'], w, out);
    anchor(k.at, `${w}.at`, ctx.sentences, maxDt, out);
    if (!POSES.includes(k.pose as never)) out.push(`${w}.pose "${String(k.pose)}" not in allowlist`);
    if (k.look !== undefined && !LOOKS.includes(k.look as never)) out.push(`${w}.look "${String(k.look)}" not in allowlist`);
    if (k.emote !== undefined && !EMOTES.includes(k.emote as never)) out.push(`${w}.emote "${String(k.emote)}" not in allowlist`);
    if (k.target !== undefined) vec3(k.target, `${w}.target`, out);
  });

  if (!Array.isArray(spec.events) || spec.events.length > 60) out.push('events: at most 60');
  else spec.events.forEach((k, i) => {
    const w = `events[${i}]`;
    if (!isObj(k)) return void out.push(`${w}: must be an object`);
    onlyKeys(k, ['at', 'kind', 'value'], w, out);
    anchor(k.at, `${w}.at`, ctx.sentences, maxDt, out);
    if (typeof k.kind !== 'string' || !mod.events.includes(k.kind)) out.push(`${w}.kind "${String(k.kind)}" not an event of ${spec.module}`);
    if (k.value !== undefined && (!num(k.value) || Math.abs(k.value) > 1000)) out.push(`${w}.value must be a number within ±1000`);
  });
  return out;
}
