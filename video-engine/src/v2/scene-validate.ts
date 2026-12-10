// Deterministic validation of a v2 scene before it is rendered (and before a planner's output is accepted). Importable by plain Node: it reads component
// METADATA only (registry.ts falls back to meta-index.ts when no renderer is registered), never React or Remotion. Returns every problem found; a scene is
// renderable when there is no issue with level `error`. Nothing here names a subject.
import type {At, Issue, SceneV2} from './types.ts';
import type {ParamSchema} from './params.ts';
import {validateParams} from './params.ts';
import {getMeta} from './registry.ts';
import {layoutRegionNames, LAYOUT_REGIONS} from './runtime/layout.ts';

export type ValidateOptions = {
  /** Cue names written in the narration. When given, an `At` that names any other cue is an error (the animation would not know when to start). */
  knownCues?: string[];
  /** Number of narration sentences / plan beats. When given, `{sentence: k}` and `{beat: k}` beyond them are errors. */
  sentenceCount?: number;
  beatCount?: number;
  /** Skip the components' own `verify` hooks (schema checks still run). */
  skipVerify?: boolean;
};

const TRANSITIONS = ['fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'scale', 'draw', 'none'];
const EASINGS = ['linear', 'out', 'inOut', 'back', 'spring'];
const KINDS = ['pulse', 'glow', 'underline', 'shake'];
const BACKGROUNDS = ['paper', 'board', 'dark', 'plain'];
const CAPTIONS = ['none', 'sentence', 'word'];
const AT_KEYS = ['cue', 'sentence', 'beat', 'ms', 'fraction', 'after'];
const TOP_KEYS = ['version', 'layout', 'background', 'panels', 'camera', 'speed', 'captions', 'lang', 'rationale'];

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Every `At` found inside a parameter value, following the component's schema (`kind: 'at'`). */
function atsInParams(schema: ParamSchema, value: unknown, path: string, out: {path: string; at: unknown}[]) {
  if (value === undefined || value === null) return;
  if (schema.kind === 'at') out.push({path, at: value});
  else if (schema.kind === 'array' && Array.isArray(value)) value.forEach((v, i) => atsInParams(schema.item, v, `${path}[${i}]`, out));
  else if (schema.kind === 'object' && isObj(value)) for (const [k, s] of Object.entries(schema.shape)) atsInParams(s, value[k], `${path}.${k}`, out);
}

export function validateScene(scene: SceneV2 | Record<string, unknown>, opts: ValidateOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const add = (path: string, message: string, level: Issue['level'] = 'error') => issues.push({path, message, level});
  if (!isObj(scene)) return [{path: '(scene)', message: 'must be an object', level: 'error'}];
  const s = scene as Record<string, any>;

  if (s.version !== 2) add('version', `must be 2 (found ${JSON.stringify(s.version)})`);
  for (const k of Object.keys(s)) if (!TOP_KEYS.includes(k)) add(k, 'is not a known scene field', 'warning');

  // ---- simple scalars
  if (s.speed !== undefined && !(isNum(s.speed) && s.speed >= 0.25 && s.speed <= 4)) add('speed', 'must be a number from 0.25 to 4');
  if (s.captions !== undefined && !CAPTIONS.includes(s.captions)) add('captions', `must be one of: ${CAPTIONS.join(', ')}`);
  if (s.background !== undefined && !BACKGROUNDS.includes(s.background)) add('background', `must be one of: ${BACKGROUNDS.join(', ')}`);
  if (s.lang !== undefined && (typeof s.lang !== 'string' || !/^[A-Za-z]{2,3}([-_][A-Za-z0-9]+)*$/.test(s.lang))) add('lang', 'must be a language tag such as en-IN, gu-IN or hi-IN');

  // ---- layout
  let regionNames: string[] = ['main'];
  const lay = s.layout;
  if (!isObj(lay)) add('layout', 'is required');
  else if ('regions' in lay) {
    if (!isObj(lay.regions) || Object.keys(lay.regions).length === 0) add('layout.regions', 'must name at least one region');
    else {
      for (const [name, g] of Object.entries<any>(lay.regions)) {
        const p = `layout.regions.${name}`;
        if (!isObj(g) || !['x', 'y', 'w', 'h'].every((k) => isNum(g[k]))) { add(p, 'needs numbers x, y, w and h (percent of the content area)'); continue; }
        if (g.w <= 0 || g.h <= 0 || g.x < 0 || g.y < 0 || g.x + g.w > 100.0001 || g.y + g.h > 100.0001) add(p, 'must lie inside 0..100 percent with a positive size');
      }
      regionNames = layoutRegionNames({regions: lay.regions});
    }
  } else if (typeof lay.preset !== 'string' || !(lay.preset in LAYOUT_REGIONS)) add('layout.preset', `must be one of: ${Object.keys(LAYOUT_REGIONS).join(', ')}`);
  else {
    regionNames = LAYOUT_REGIONS[lay.preset];
    if (lay.gap !== undefined && !(isNum(lay.gap) && lay.gap >= 0 && lay.gap <= 200)) add('layout.gap', 'must be a number from 0 to 200');
  }

  // ---- panels
  const panels: any[] = Array.isArray(s.panels) ? s.panels : [];
  if (!Array.isArray(s.panels) || panels.length === 0) add('panels', 'needs at least one panel');
  const ids = new Set<string>();
  const dup = new Set<string>();
  panels.forEach((p, i) => {
    if (isObj(p) && typeof p.id === 'string' && p.id !== '') { if (ids.has(p.id)) dup.add(p.id); ids.add(p.id); }
  });

  const cues = opts.knownCues ? new Set(opts.knownCues) : null;
  const checkAt = (path: string, at: unknown, panelIds = ids) => {
    if (!isObj(at) || !AT_KEYS.some((k) => k in at)) { add(path, 'must be a time reference such as {"cue":"name"}, {"sentence":0}, {"beat":1}, {"ms":2000}, {"fraction":0.5} or {"after":"panelId"}'); return; }
    if ('cue' in at) {
      if (typeof at.cue !== 'string' || at.cue === '') add(`${path}.cue`, 'must be a cue name');
      else if (cues && !cues.has(at.cue)) add(`${path}.cue`, `cue "${at.cue}" is not written in the narration${cues.size ? ` (known cues: ${[...cues].join(', ')})` : ' (the narration has no cue markers)'}`);
    } else if ('sentence' in at) {
      if (!(isNum(at.sentence) && Number.isInteger(at.sentence) && at.sentence >= 0)) add(`${path}.sentence`, 'must be a whole number from 0');
      else if (opts.sentenceCount !== undefined && at.sentence >= opts.sentenceCount) add(`${path}.sentence`, `sentence ${at.sentence} does not exist (the scene has ${opts.sentenceCount})`);
      if (at.token !== undefined && !(isNum(at.token) && Number.isInteger(at.token) && at.token >= 0)) add(`${path}.token`, 'must be a whole number from 0');
    } else if ('beat' in at) {
      if (!(isNum(at.beat) && Number.isInteger(at.beat) && at.beat >= 0)) add(`${path}.beat`, 'must be a whole number from 0');
      else if (opts.beatCount !== undefined && at.beat >= opts.beatCount) add(`${path}.beat`, `beat ${at.beat} does not exist (the plan has ${opts.beatCount})`);
    } else if ('ms' in at) { if (!(isNum(at.ms) && at.ms >= 0)) add(`${path}.ms`, 'must be a number of milliseconds from 0'); }
    else if ('fraction' in at) { if (!(isNum(at.fraction) && at.fraction >= 0 && at.fraction <= 1)) add(`${path}.fraction`, 'must be between 0 and 1'); }
    else if ('after' in at) { if (typeof at.after !== 'string' || !panelIds.has(at.after)) add(`${path}.after`, `no panel with id "${String(at.after)}"`); }
    if ('offsetMs' in at && !isNum(at.offsetMs)) add(`${path}.offsetMs`, 'must be a number of milliseconds');
  };

  const enterEdges = new Map<string, string>(); // panel id -> the panel its `enter` waits for
  panels.forEach((p, i) => {
    const base = `panels[${i}]`;
    if (!isObj(p)) { add(base, 'must be an object'); return; }
    if (typeof p.id !== 'string' || p.id === '') add(`${base}.id`, 'is required (unique text)');
    else if (dup.has(p.id)) add(`${base}.id`, `duplicate panel id "${p.id}"`);
    if (typeof p.component !== 'string' || p.component === '') add(`${base}.component`, 'is required');
    const meta = typeof p.component === 'string' ? getMeta(p.component) : undefined;
    if (typeof p.component === 'string' && p.component !== '' && !meta) add(`${base}.component`, `unknown component "${p.component}"`);
    const region = p.region === undefined ? 'main' : p.region;
    if (typeof region !== 'string' || !regionNames.includes(region)) add(`${base}.region`, `region "${String(region)}" is not in this layout (available: ${regionNames.join(', ')})`);
    if (p.params !== undefined && !isObj(p.params)) add(`${base}.params`, 'must be an object');
    if (meta) {
      const params = isObj(p.params) ? p.params : {};
      issues.push(...validateParams(meta.params, params, `${base}.params`));
      const ats: {path: string; at: unknown}[] = [];
      atsInParams(meta.params, params, `${base}.params`, ats);
      for (const a of ats) checkAt(a.path, a.at);
      if (!opts.skipVerify && meta.verify && !issues.some((x) => x.level === 'error' && x.path.startsWith(`${base}.params`))) {
        try { for (const v of meta.verify(params)) { const rel = v.path.replace(/^\(params\)\.?|^params\.?/, ''); issues.push({...v, path: rel ? `${base}.params.${rel}` : `${base}.params`}); } }
        catch { add(`${base}.params`, 'the component check could not run on these parameters', 'warning'); }
      }
    }
    if (p.enter !== undefined) { checkAt(`${base}.enter`, p.enter); if (isObj(p.enter) && typeof p.enter.after === 'string' && typeof p.id === 'string') enterEdges.set(p.id, p.enter.after); }
    if (p.exit !== undefined) checkAt(`${base}.exit`, p.exit);
    if (p.z !== undefined && !isNum(p.z)) add(`${base}.z`, 'must be a number');
    if (p.transition !== undefined) {
      const t = p.transition;
      if (!isObj(t) || !TRANSITIONS.includes(t.type)) add(`${base}.transition.type`, `must be one of: ${TRANSITIONS.join(', ')}`);
      else {
        if (t.ms !== undefined && !(isNum(t.ms) && t.ms >= 0 && t.ms <= 5000)) add(`${base}.transition.ms`, 'must be a number from 0 to 5000');
        if (t.easing !== undefined && !EASINGS.includes(t.easing)) add(`${base}.transition.easing`, `must be one of: ${EASINGS.join(', ')}`);
      }
    }
    if (p.emphasis !== undefined) {
      if (!Array.isArray(p.emphasis)) add(`${base}.emphasis`, 'must be a list');
      else p.emphasis.forEach((e: any, j: number) => {
        const ep = `${base}.emphasis[${j}]`;
        if (!isObj(e)) { add(ep, 'must be an object'); return; }
        if (!KINDS.includes(e.kind)) add(`${ep}.kind`, `must be one of: ${KINDS.join(', ')}`);
        checkAt(`${ep}.at`, e.at);
        if (e.ms !== undefined && !(isNum(e.ms) && e.ms > 0 && e.ms <= 10000)) add(`${ep}.ms`, 'must be a number from 1 to 10000');
      });
    }
  });

  // ---- `enter: {after}` must not form a cycle (a panel would wait for itself)
  for (const start of enterEdges.keys()) {
    const seen = new Set<string>([start]);
    let cur = enterEdges.get(start);
    while (cur !== undefined && ids.has(cur)) {
      if (cur === start) { add(`panels(${start}).enter`, `circular "after" chain through "${start}"`); break; }
      if (seen.has(cur)) break; // a cycle that does not include `start` is reported from its own members
      seen.add(cur);
      cur = enterEdges.get(cur);
    }
  }

  // ---- camera
  if (s.camera !== undefined) {
    if (!Array.isArray(s.camera)) add('camera', 'must be a list');
    else s.camera.forEach((k: any, i: number) => {
      const base = `camera[${i}]`;
      if (!isObj(k)) { add(base, 'must be an object'); return; }
      checkAt(`${base}.at`, k.at);
      if (typeof k.focus === 'string') { if (!ids.has(k.focus)) add(`${base}.focus`, `no panel with id "${k.focus}"`); }
      else if (k.focus !== undefined) {
        if (!isObj(k.focus) || !['x', 'y', 'w', 'h'].every((n) => isNum(k.focus[n])) || k.focus.w <= 0 || k.focus.h <= 0) add(`${base}.focus`, 'must be a panel id or a rectangle {x, y, w, h} in canvas pixels');
      }
      if (k.zoom !== undefined) {
        if (!isNum(k.zoom) || k.zoom <= 0) add(`${base}.zoom`, 'must be a positive number');
        else if (k.zoom < 1 || k.zoom > 2.5) add(`${base}.zoom`, 'is limited to 1..2.5 and will be clamped', 'warning');
      }
      if (k.ms !== undefined && !(isNum(k.ms) && k.ms >= 0 && k.ms <= 10000)) add(`${base}.ms`, 'must be a number from 0 to 10000');
      if (k.easing !== undefined && !EASINGS.includes(k.easing)) add(`${base}.easing`, `must be one of: ${EASINGS.join(', ')}`);
    });
  }
  return issues;
}

/** True when no issue is an error. */
export const isRenderable = (issues: Issue[]): boolean => !issues.some((i) => i.level === 'error');

export type {At};
