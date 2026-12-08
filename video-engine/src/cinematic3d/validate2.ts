// Strict validation + normalisation of a v2 scene spec. Errors are specific and actionable because they are fed back to the model for repair.
import {
  ACTIONS, ANGLES, CHARTS, COLORS, DISTS, EMOTES, ENVS, LAYOUTS, LIMITS, LOOKS, MOVES, POSES, PROPS, SHAPES, SIMS, SLOTS, TRANSITIONS,
  type Anchor, type CamKey, type Cover, type Ev, type GuideKey, type Obj, type SceneSpec2, type V3,
} from './types.ts';

export type Ctx = {sentenceStarts: number[]; durationSeconds: number; concepts: string[]};
export type Result = {errors: string[]; warnings: string[]; spec: SceneSpec2 | null};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Suggests an anchor for a time, so repair messages can say exactly where to add something. */
export function anchorFor(t: number, starts: number[]): string {
  let s = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= t) s = i + 1;
  const base = s === 0 ? 0 : starts[s - 1];
  return `{"s":${s},"dt":${(t - base).toFixed(1)}}`;
}
export const timeOf = (a: Anchor, starts: number[]) => (a.s === 0 ? 0 : starts[a.s - 1] ?? 0) + (a.dt ?? 0);

const KEYS: Record<string, string[]> = {
  top: ['version', 'idea', 'env', 'transition', 'objects', 'camera', 'guide', 'events', 'covers'],
  prop: ['id', 'type', 'prop', 'variant', 'pos', 'size', 'color', 'opacity', 'label', 'show', 'hide'],
  shape: ['id', 'type', 'shape', 'pos', 'size', 'color', 'opacity', 'label', 'show', 'hide'],
  arrow: ['id', 'type', 'from', 'to', 'color', 'label', 'show', 'hide'],
  array: ['id', 'type', 'layout', 'items', 'pos', 'spacing', 'size', 'connectors', 'show', 'hide'],
  chart: ['id', 'type', 'chart', 'series', 'seriesColors', 'xLabel', 'yLabel', 'pos', 'size', 'show', 'hide'],
  sim: ['id', 'type', 'sim', 'params', 'body', 'pos', 'color', 'label', 'show', 'hide'],
  item: ['prop', 'shape', 'variant', 'label', 'color', 'at'],
  ev: ['at', 'target', 'do', 'to', 'value', 'dur', 'color'],
  cam: ['at', 'focus', 'angle', 'dist', 'move', 'fov'],
  guide: ['at', 'pose', 'look', 'lookAt', 'target', 'emote', 'slot'],
  cover: ['concept', 'objects', 'at'],
};
function only(o: Record<string, unknown>, keys: string[], where: string, e: string[]) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) e.push(`${where}: unknown field "${k}" (allowed: ${keys.join(', ')})${k === 'dt' || k === 's' ? '; timing goes INSIDE the anchor: "at": {"s": 2, "dt": 0.5}' : ''}`);
}
function vec(v: unknown, where: string, e: string[]): v is V3 {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(num)) { e.push(`${where}: must be [x,y,z] numbers`); return false; }
  const [x, y, z] = v as V3;
  if (Math.abs(x) > LIMITS.x || y < -0.01 || y > LIMITS.yMax || z < LIMITS.zMin || z > LIMITS.zMax) e.push(`${where}: [${x},${y},${z}] outside the stage (x ±${LIMITS.x}, y 0..${LIMITS.yMax}, z ${LIMITS.zMin}..${LIMITS.zMax})`);
  return true;
}
function anchor(a: unknown, where: string, ctx: Ctx, e: string[]) {
  if (!isObj(a)) return void e.push(`${where}: must be {"s": sentenceNumber, "dt": seconds}`);
  only(a, ['s', 'dt'], where, e);
  if (!Number.isInteger(a.s) || (a.s as number) < 0 || (a.s as number) > ctx.sentenceStarts.length) e.push(`${where}: s must be 0..${ctx.sentenceStarts.length} (sentence number; 0 = scene start)`);
  else if (a.dt !== undefined && (!num(a.dt) || Math.abs(a.dt) > 30)) e.push(`${where}: dt must be a number of seconds within ±30`);
  else if (timeOf(a as Anchor, ctx.sentenceStarts) > ctx.durationSeconds + 0.5) e.push(`${where}: time ${timeOf(a as Anchor, ctx.sentenceStarts).toFixed(1)}s is after the scene ends (${ctx.durationSeconds.toFixed(1)}s)`);
}
const enumCheck = (v: unknown, list: readonly string[], where: string, e: string[]) => {
  if (typeof v !== 'string' || !list.includes(v)) e.push(`${where}: "${String(v)}" is not allowed (use one of: ${list.join(', ')})`);
};

/** Approximate bounding radius, used for overlap checks and camera framing. */
export function radiusOf(o: Obj): number {
  const s = o.size ?? 1;
  switch (o.type) {
    case 'prop': return s * (({cloud: 1.2, house: 1.3, dam: 2.2, plane: 1.5, tree: 1.2, atom: 0.9, planet: 1, sun: 1.1, ruler: 1.0, balance: 0.85, cell: 0.85} as Record<string, number>)[o.prop ?? ''] ?? 0.75);
    case 'shape': return s * 0.6;
    case 'arrow': return 0.3;
    case 'chart': return s * 1.0;
    case 'sim': {
      const p = o.params ?? {};
      switch (o.sim) {
        case 'projectile': return 4.2;
        case 'fall': return ((p.height ?? 4.5) * 0.5) / 2 + 0.8;
        case 'pendulum': return (p.length ?? 3) * 0.45 + 0.6;
        case 'orbit': return (p.radius ?? 5) * 0.5 + 0.8;
        default: return 3.2;
      }
    }
    default: return 1;
  }
}

export function normalise(spec: SceneSpec2): SceneSpec2 {
  const objects: Obj[] = [];
  for (const o of spec.objects) {
    if (o.type !== 'array' || !Array.isArray(o.items)) { objects.push(o); continue; }
    const n = o.items.length, sp = o.spacing ?? 3, c = o.pos ?? [0, 1, 0], size = o.size ?? 1;
    o.items.forEach((it, i) => {
      const k = i - (n - 1) / 2;
      let pos: V3 = [c[0] + k * sp, c[1], c[2]];
      if (o.layout === 'stack') pos = [c[0], c[1] + i * sp, c[2]];
      if (o.layout === 'ring') { const R = Math.max(1.5, (sp * n) / (2 * Math.PI)); const a = (i / n) * Math.PI * 2; pos = [c[0] + Math.cos(a) * R, c[1], c[2] + Math.sin(a) * R]; }
      objects.push({id: `${o.id}.${i + 1}`, type: it.prop ? 'prop' : 'shape', prop: it.prop, shape: it.shape ?? (it.prop ? undefined : 'sphere'), variant: it.variant, pos, size, color: it.color, label: it.label, show: it.at ?? o.show, hide: o.hide});
      if (o.connectors && o.layout !== 'ring' && i < n - 1) {
        const from: V3 = o.layout === 'stack' ? [pos[0], pos[1] + sp * 0.3, pos[2]] : [pos[0] + sp * 0.3, pos[1], pos[2]];
        const to: V3 = o.layout === 'stack' ? [pos[0], pos[1] + sp * 0.7, pos[2]] : [pos[0] + sp * 0.7, pos[1], pos[2]];
        objects.push({id: `${o.id}.c${i + 1}`, type: 'arrow', from, to, color: 'grey', show: o.items![i + 1].at ?? o.show, hide: o.hide});
      }
    });
  }
  return {...spec, objects};
}

export function validate(raw: unknown, ctx: Ctx): Result {
  const e: string[] = [], w: string[] = [];
  if (!isObj(raw)) return {errors: ['spec must be a JSON object'], warnings: [], spec: null};
  only(raw, KEYS.top, 'spec', e);
  if (raw.version !== 2) e.push('version must be 2');
  if (typeof raw.idea !== 'string' || raw.idea.length < 5 || raw.idea.length > LIMITS.ideaChars) e.push(`idea: a short sentence (5..${LIMITS.ideaChars} chars) naming the visual metaphor`);
  enumCheck(raw.env, Object.keys(ENVS), 'env', e);
  enumCheck(raw.transition, TRANSITIONS, 'transition', e);

  const rawObjs = Array.isArray(raw.objects) ? raw.objects : [];
  if (!Array.isArray(raw.objects) || rawObjs.length < 1 || rawObjs.length > LIMITS.objects) e.push(`objects: 1..${LIMITS.objects} required`);
  const ids = new Set<string>();
  rawObjs.forEach((o, i) => {
    const wh = `objects[${i}]`;
    if (!isObj(o)) return void e.push(`${wh}: must be an object`);
    const t = o.type as string;
    if (!['prop', 'shape', 'arrow', 'array', 'chart', 'sim'].includes(t)) return void e.push(`${wh}: type "${t}" invalid (prop, shape, arrow, array, chart, sim)`);
    only(o, KEYS[t], `${wh}(${String(o.id)})`, e);
    if (typeof o.id !== 'string' || !/^[a-z][a-z0-9_]{0,23}$/.test(o.id)) e.push(`${wh}: id must be lowercase letters, digits, underscore (max 24)`);
    else if (ids.has(o.id)) e.push(`${wh}: duplicate id "${o.id}"`); else ids.add(o.id);
    const id = String(o.id);
    if (o.pos !== undefined) vec(o.pos, `${id}.pos`, e); else if (t !== 'arrow') e.push(`${id}: pos required`);
    if (o.size !== undefined && (!num(o.size) || o.size < 0.2 || o.size > 6)) e.push(`${id}.size must be 0.2..6`);
    if (o.opacity !== undefined && (!num(o.opacity) || o.opacity < 0 || o.opacity > 1)) e.push(`${id}.opacity must be 0..1`);
    if (o.color !== undefined) enumCheck(o.color, Object.keys(COLORS), `${id}.color`, e);
    if (o.label !== undefined && (typeof o.label !== 'string' || o.label.length > LIMITS.labelChars)) e.push(`${id}.label: text up to ${LIMITS.labelChars} chars`);
    if (o.show !== undefined) anchor(o.show, `${id}.show`, ctx, e);
    if (o.hide !== undefined) anchor(o.hide, `${id}.hide`, ctx, e);
    if (t === 'prop') {
      const p = PROPS[o.prop as string];
      if (!p) e.push(`${id}.prop: "${String(o.prop)}" is not a prop (use: ${Object.keys(PROPS).join(', ')})`);
      else if (o.variant !== undefined && !p.variants.includes(o.variant as string)) e.push(`${id}.variant: "${String(o.variant)}" invalid for ${String(o.prop)} (${p.variants.join(', ') || 'none'})`);
    }
    if (t === 'shape') enumCheck(o.shape, SHAPES, `${id}.shape`, e);
    if (t === 'arrow') { vec(o.from, `${id}.from`, e); vec(o.to, `${id}.to`, e); }
    if (t === 'array') {
      enumCheck(o.layout, LAYOUTS, `${id}.layout`, e);
      if (!Array.isArray(o.items) || o.items.length < 2 || o.items.length > LIMITS.items) e.push(`${id}.items: 2..${LIMITS.items} items`);
      else o.items.forEach((it: unknown, j: number) => {
        const iw = `${id}.items[${j}]`;
        if (!isObj(it)) return void e.push(`${iw}: must be an object`);
        only(it, KEYS.item, iw, e);
        if (it.prop !== undefined && !PROPS[it.prop as string]) e.push(`${iw}.prop invalid`);
        if (it.prop !== undefined && it.variant !== undefined && !PROPS[it.prop as string]?.variants.includes(it.variant as string)) e.push(`${iw}.variant invalid`);
        if (it.shape !== undefined) enumCheck(it.shape, SHAPES, `${iw}.shape`, e);
        if (it.prop === undefined && it.shape === undefined) e.push(`${iw}: needs prop or shape`);
        if (it.color !== undefined) enumCheck(it.color, Object.keys(COLORS), `${iw}.color`, e);
        if (it.label !== undefined && (typeof it.label !== 'string' || it.label.length > LIMITS.labelChars)) e.push(`${iw}.label too long`);
        if (it.at !== undefined) anchor(it.at, `${iw}.at`, ctx, e);
      });
      if (o.spacing !== undefined && (!num(o.spacing) || o.spacing < 1 || o.spacing > 8)) e.push(`${id}.spacing must be 1..8`);
    }
    if (t === 'chart') {
      enumCheck(o.chart, CHARTS, `${id}.chart`, e);
      if (!Array.isArray(o.series) || o.series.length < 1 || o.series.length > LIMITS.series) e.push(`${id}.series: 1..${LIMITS.series} number arrays`);
      else o.series.forEach((s: unknown, j: number) => {
        if (!Array.isArray(s) || s.length < 2 || s.length > LIMITS.seriesPts || !s.every((x) => num(x) && x >= 0 && x <= 100)) e.push(`${id}.series[${j}]: 2..${LIMITS.seriesPts} numbers between 0 and 100`);
      });
      for (const k of ['xLabel', 'yLabel']) if (o[k] !== undefined && (typeof o[k] !== 'string' || (o[k] as string).length > 20)) e.push(`${id}.${k}: up to 20 chars`);
      if (o.seriesColors !== undefined) (Array.isArray(o.seriesColors) ? o.seriesColors : []).forEach((c: unknown) => enumCheck(c, Object.keys(COLORS), `${id}.seriesColors`, e));
    }
    if (t === 'sim') {
      const sd = SIMS[o.sim as string];
      if (!sd) e.push(`${id}.sim: "${String(o.sim)}" invalid (use: ${Object.keys(SIMS).join(', ')})`);
      else if (o.params !== undefined) {
        if (!isObj(o.params)) e.push(`${id}.params must be an object`);
        else for (const [k, v] of Object.entries(o.params)) {
          const r = sd.params[k];
          if (!r) e.push(`${id}.params.${k}: not a parameter of ${String(o.sim)} (${Object.keys(sd.params).join(', ')})`);
          else if (!num(v) || v < r[0] || v > r[1]) e.push(`${id}.params.${k}=${String(v)} outside ${r[0]}..${r[1]}`);
        }
      }
      if (o.body !== undefined && !PROPS[o.body as string]) e.push(`${id}.body: "${String(o.body)}" is not a prop`);
    }
  });

  const spec = raw as unknown as SceneSpec2;
  const norm = e.length === 0 ? normalise(spec) : null;
  const all = norm ? norm.objects : [];
  const idAll = new Set(all.map((o) => o.id));
  if (norm && all.length > 40) e.push(`too many objects after expanding arrays (${all.length}, max 40)`);

  // labels / text budget
  if (norm) {
    const labels = all.flatMap((o) => [o.label, (o as Obj).xLabel, (o as Obj).yLabel]).filter(Boolean) as string[];
    if (labels.length > LIMITS.labels) e.push(`too many on-screen labels (${labels.length}); the picture must carry the idea, keep at most ${LIMITS.labels}`);
    const words = labels.join(' ').split(/\s+/).filter(Boolean).length;
    if (words > 26) e.push(`on-screen text is ${words} words; keep it under 26 (explain visually, not with text)`);
  }

  // events
  const evs = Array.isArray(raw.events) ? raw.events : [];
  if (!Array.isArray(raw.events) || evs.length > LIMITS.events) e.push(`events: array of at most ${LIMITS.events}`);
  evs.forEach((v: unknown, i: number) => {
    const wh = `events[${i}]`;
    if (!isObj(v)) return void e.push(`${wh}: must be an object`);
    only(v, KEYS.ev, wh, e);
    anchor(v.at, `${wh}.at`, ctx, e);
    if (typeof v.target !== 'string' || (!idAll.has(v.target) && norm)) e.push(`${wh}.target "${String(v.target)}" is not an object id${norm ? ` (ids: ${[...idAll].join(', ')})` : ''}`);
    enumCheck(v.do, ACTIONS, `${wh}.do`, e);
    if (v.do === 'move') vec(v.to, `${wh}.to`, e);
    if (v.do === 'color') enumCheck(v.color, Object.keys(COLORS), `${wh}.color`, e);
    if (v.value !== undefined && (!num(v.value) || Math.abs(v.value) > 20)) e.push(`${wh}.value must be a number within ±20`);
    if (v.dur !== undefined && (!num(v.dur) || v.dur < 0.1 || v.dur > 12)) e.push(`${wh}.dur must be 0.1..12`);
    if (v.do === 'start' && norm) { const t = all.find((o) => o.id === v.target); if (t && t.type !== 'sim' && t.type !== 'chart') e.push(`${wh}: "start" only applies to sim or chart objects`); }
  });

  // camera
  const cams = Array.isArray(raw.camera) ? raw.camera : [];
  if (!Array.isArray(raw.camera) || cams.length < 2 || cams.length > LIMITS.camera) e.push(`camera: 2..${LIMITS.camera} keys`);
  let lastT = -1;
  const camTimes: number[] = [];
  cams.forEach((v: unknown, i: number) => {
    const wh = `camera[${i}]`;
    if (!isObj(v)) return void e.push(`${wh}: must be an object`);
    only(v, KEYS.cam, wh, e);
    anchor(v.at, `${wh}.at`, ctx, e);
    if (isObj(v.at) && num(v.at.s)) { const t = timeOf(v.at as Anchor, ctx.sentenceStarts); if (t < lastT - 1e-6) e.push(`${wh}: camera keys must be in time order`); lastT = t; camTimes.push(t); }
    if (!Array.isArray(v.focus) || v.focus.length < 1 || v.focus.length > 4) e.push(`${wh}.focus: 1..4 ids (or "all" / "guide")`);
    else v.focus.forEach((f: unknown) => { if (f !== 'all' && f !== 'guide' && !(typeof f === 'string' && (idAll.has(f) || !norm))) e.push(`${wh}.focus "${String(f)}" is not an object id`); });
    enumCheck(v.angle, ANGLES, `${wh}.angle`, e);
    enumCheck(v.dist, DISTS, `${wh}.dist`, e);
    if (v.move !== undefined) enumCheck(v.move, MOVES, `${wh}.move`, e);
    if (v.fov !== undefined && (!num(v.fov) || v.fov < 25 || v.fov > 70)) e.push(`${wh}.fov must be 25..70`);
  });
  if (camTimes.length) {
    if (camTimes[0] > 0.6) e.push('camera[0] must start at the beginning of the scene ({"s":0})');
    const pts = [...camTimes, ctx.durationSeconds];
    for (let i = 1; i < pts.length; i++) if (pts[i] - pts[i - 1] > 14) e.push(`camera is static for ${(pts[i] - pts[i - 1]).toFixed(0)} s before ${pts[i].toFixed(0)} s; add a camera key at ${anchorFor((pts[i - 1] + pts[i]) / 2, ctx.sentenceStarts)} (keys at least every 14 s)`);
  }

  // guide
  const gk = Array.isArray(raw.guide) ? raw.guide : [];
  if (!Array.isArray(raw.guide) || gk.length > LIMITS.guide) e.push(`guide: array of at most ${LIMITS.guide}`);
  gk.forEach((v: unknown, i: number) => {
    const wh = `guide[${i}]`;
    if (!isObj(v)) return void e.push(`${wh}: must be an object`);
    only(v, KEYS.guide, wh, e);
    anchor(v.at, `${wh}.at`, ctx, e);
    enumCheck(v.pose, POSES, `${wh}.pose`, e);
    if (v.look !== undefined) enumCheck(v.look, LOOKS, `${wh}.look`, e);
    if (v.emote !== undefined) enumCheck(v.emote, EMOTES, `${wh}.emote`, e);
    if (v.slot !== undefined) enumCheck(v.slot, SLOTS, `${wh}.slot`, e);
    for (const k of ['lookAt', 'target']) if (v[k] !== undefined && norm && !idAll.has(v[k] as string)) e.push(`${wh}.${k} "${String(v[k])}" is not an object id`);
    if ((v.pose === 'point' || v.pose === 'present') && v.target === undefined) e.push(`${wh}: pose ${String(v.pose)} needs "target" (an object id)`);
  });

  // covers: every concept of the scene must be shown by named objects
  const cov = Array.isArray(raw.covers) ? raw.covers : [];
  if (!Array.isArray(raw.covers)) e.push('covers: array required');
  const covered = new Set<string>();
  cov.forEach((v: unknown, i: number) => {
    const wh = `covers[${i}]`;
    if (!isObj(v)) return void e.push(`${wh}: must be an object`);
    only(v, KEYS.cover, wh, e);
    if (typeof v.concept !== 'string' || !ctx.concepts.includes(v.concept)) e.push(`${wh}.concept "${String(v.concept)}" must be copied exactly from the scene's concept list`);
    else covered.add(v.concept);
    if (!Array.isArray(v.objects) || v.objects.length < 1) e.push(`${wh}.objects: ids of the objects that show this concept`);
    else v.objects.forEach((id: unknown) => { if (norm && !(typeof id === 'string' && (idAll.has(id) || all.some((o) => o.id.startsWith(`${id}.`))))) e.push(`${wh}.objects "${String(id)}" is not an object id`); });
    anchor(v.at, `${wh}.at`, ctx, e);
  });
  for (const c of ctx.concepts) if (!covered.has(c)) e.push(`concept "${c}" is not covered: add a covers entry naming the objects that visualise it`);

  if (norm && e.length === 0) {
    // overlap lint: static positions of simultaneously visible props/shapes
    const visible = (o: Obj, t: number) => (o.show ? timeOf(o.show, ctx.sentenceStarts) <= t : true) && (o.hide ? timeOf(o.hide, ctx.sentenceStarts) > t : true);
    const movers = new Set(norm.events.filter((x) => x.do === 'move').map((x) => x.target));
    const body = all.filter((o) => (o.type === 'prop' || o.type === 'shape') && !(o.type === 'shape' && (o.size ?? 1) >= 3) && !movers.has(o.id));
    const reported = new Set<string>();
    for (let a = 0; a < body.length; a++) for (let b = a + 1; b < body.length; b++) {
      const A = body[a], B = body[b];
      const d = Math.hypot(A.pos![0] - B.pos![0], A.pos![1] - B.pos![1], A.pos![2] - B.pos![2]);
      if (d < (radiusOf(A) + radiusOf(B)) * 0.55) {
        const overlap = [0.5, 3, 8, 15, 25, 40].some((t) => t < ctx.durationSeconds && visible(A, t) && visible(B, t));
        const key = `${A.id}/${B.id}`;
        if (overlap && !reported.has(key)) { reported.add(key); e.push(`objects "${A.id}" and "${B.id}" overlap on stage (distance ${d.toFixed(1)}); move them apart or show them at different times`); }
      }
    }
    // an empty stage teaches nothing: something must be on screen from the first seconds
    const firstShown = Math.min(...all.map((o) => (o.show ? timeOf(o.show, ctx.sentenceStarts) : 0)));
    if (firstShown > 3) e.push(`the stage is empty until ${firstShown.toFixed(1)} s; show the first object within the first 3 s (for example at ${anchorFor(0.5, ctx.sentenceStarts)}) and reveal the rest later`);
    // motion density: something must change in every 9 s window
    const marks: number[] = [];
    for (const o of all) if (o.show) marks.push(timeOf(o.show, ctx.sentenceStarts));
    for (const x of norm.events as Ev[]) marks.push(timeOf(x.at, ctx.sentenceStarts));
    for (const g of norm.guide as GuideKey[]) marks.push(timeOf(g.at, ctx.sentenceStarts));
    for (const c of norm.camera as CamKey[]) marks.push(timeOf(c.at, ctx.sentenceStarts));
    const ongoing = all.some((o) => o.type === 'sim');
    marks.sort((p, q) => p - q);
    if (!ongoing) {
      const pts = [0, ...marks.filter((m) => m >= 0), ctx.durationSeconds];
      const gaps: string[] = [];
      for (let i = 1; i < pts.length; i++) if (pts[i] - pts[i - 1] > 9) gaps.push(`${pts[i - 1].toFixed(0)} s to ${pts[i].toFixed(0)} s (add an event, a guide key or a camera key at ${anchorFor((pts[i - 1] + pts[i]) / 2, ctx.sentenceStarts)})`);
      if (gaps.length) e.push(`nothing changes for more than 9 s in: ${gaps.join('; ')}; events such as highlight, pulse, move, bounce, spin or a new reveal keep the picture explaining`);
    }
    if (!(norm.events as Ev[]).length && !all.some((o) => o.show)) w.push('no events and no staged reveals');
  }
  return {errors: e, warnings: w, spec: e.length === 0 ? norm : null};
}
