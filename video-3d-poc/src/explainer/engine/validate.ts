// Validates a storyboard against the registry and the narration timeline BEFORE any frame is rendered.
// A planner (or human) gets a precise list of problems, including assets that do not exist yet (missing-asset report).
import type {AssetRegistry} from './registry';
import type {ExplainerSpec, ParamKind, Timeline} from './types';
import {anchorFrame, narrationOf, sceneWindows} from './timing';

export type Issue = {severity: 'error' | 'warning'; scene: string; where: string; message: string};
export type MissingAsset = {scene: string; actor: string; asset: string; suggestions: string[]; concepts: string[]};
export type Report = {ok: boolean; issues: Issue[]; missing: MissingAsset[]; stats: {scenes: number; actors: number; actions: number; assets: Record<string, number>; seconds: number}};

const kindOk = (k: ParamKind, v: unknown) =>
  k === 'number' ? typeof v === 'number' && Number.isFinite(v)
    : k === 'string' ? typeof v === 'string'
      : k === 'boolean' ? typeof v === 'boolean'
        : k === 'number[]' ? Array.isArray(v) && v.every((x) => typeof x === 'number')
          : Array.isArray(v) && v.every((x) => typeof x === 'string');

export function validateSpec(spec: ExplainerSpec, tl: Timeline, reg: AssetRegistry): Report {
  const issues: Issue[] = [];
  const missing: MissingAsset[] = [];
  const err = (scene: string, where: string, message: string) => issues.push({severity: 'error', scene, where, message});
  const warn = (scene: string, where: string, message: string) => issues.push({severity: 'warning', scene, where, message});
  const assets: Record<string, number> = {};
  let actors = 0, actions = 0;
  const ids = new Set<string>();
  for (const sc of spec.scenes) {
    if (ids.has(sc.id)) err(sc.id, 'scene', 'duplicate scene id');
    ids.add(sc.id);
    let narr;
    try { narr = narrationOf(tl, sc); } catch (e) { err(sc.id, 'narration', (e as Error).message); continue; }
    for (const n of sc.narration.sentences) if (!narr.sentences.some((s) => s.n === n)) err(sc.id, 'narration', `sentence ${n} is not in the spoken audio of ${narr.id}`);
    const byId = new Map<string, (typeof sc.actors)[number]>();
    for (const a of sc.actors) {
      actors++;
      if (byId.has(a.id)) err(sc.id, `actor ${a.id}`, 'duplicate actor id');
      byId.set(a.id, a);
      const def = reg.get(a.asset);
      if (!def) {
        missing.push({scene: sc.id, actor: a.id, asset: a.asset, suggestions: reg.find((sc.concepts ?? []).concat(a.asset.split('.').pop() ?? '')).map((d) => d.id), concepts: sc.concepts ?? []});
        err(sc.id, `actor ${a.id}`, `asset "${a.asset}" is not in the registry (missing asset)`);
        continue;
      }
      assets[def.id] = (assets[def.id] ?? 0) + 1;
      if (def.renderer !== sc.renderer && !(sc.renderer === 'r3f' && def.renderer === 'svg' && def.kind !== 'environment')) err(sc.id, `actor ${a.id}`, `asset ${def.id} renders with ${def.renderer} but the scene uses ${sc.renderer}`);
      for (const [k, v] of Object.entries(a.props ?? {})) {
        const pd = def.props[k];
        if (!pd) warn(sc.id, `actor ${a.id}`, `unknown prop "${k}" for ${def.id}`);
        else if (!kindOk(pd.kind, v)) err(sc.id, `actor ${a.id}`, `prop "${k}" must be ${pd.kind}`);
        else if (pd.options && typeof v === 'string' && !pd.options.includes(v)) err(sc.id, `actor ${a.id}`, `prop "${k}" must be one of ${pd.options.join(', ')}`);
      }
      for (const anchor of [a.appear, a.disappear]) if (anchor && !narr.sentences.some((s) => s.n === anchor.sentence)) err(sc.id, `actor ${a.id}`, `anchor sentence ${anchor.sentence} not found`);
    }
    const win = sceneWindows({...spec, scenes: [sc]}, {...tl})[0];
    for (const [i, act] of sc.actions.entries()) {
      actions++;
      const where = `action ${i} (${act.actor}.${act.do})`;
      const actor = byId.get(act.actor);
      if (!actor) { err(sc.id, where, `unknown actor "${act.actor}"`); continue; }
      const def = reg.get(actor.asset);
      if (!def) continue;
      const ad = def.actions[act.do];
      if (!ad) { err(sc.id, where, `${def.id} has no action "${act.do}" (supported: ${Object.keys(def.actions).join(', ') || 'none'})`); continue; }
      for (const [k, v] of Object.entries(act.params ?? {})) {
        const pd = ad.params[k];
        if (!pd) err(sc.id, where, `unknown param "${k}" (supported: ${Object.keys(ad.params).join(', ')})`);
        else if (!kindOk(pd.kind, v)) err(sc.id, where, `param "${k}" must be ${pd.kind}`);
        else if (typeof v === 'number' && ((pd.min !== undefined && v < pd.min) || (pd.max !== undefined && v > pd.max))) err(sc.id, where, `param "${k}"=${v} outside ${pd.min ?? '-inf'}..${pd.max ?? 'inf'}`);
        else if (pd.options && typeof v === 'string' && !pd.options.includes(v)) err(sc.id, where, `param "${k}" must be one of ${pd.options.join(', ')}`);
      }
      try {
        const f = anchorFrame(act.at, narr, spec.fps);
        if (act.at.sentence !== undefined && !sc.narration.sentences.includes(act.at.sentence)) warn(sc.id, where, `anchored to sentence ${act.at.sentence}, which this scene does not cover`);
        if (f > win.end + 60) warn(sc.id, where, 'happens after the scene has ended');
      } catch (e) { err(sc.id, where, (e as Error).message); }
    }
    for (const [i, m] of (sc.camera.moves ?? []).entries()) {
      try { anchorFrame(m.at, narr, spec.fps); } catch (e) { err(sc.id, `camera move ${i}`, (e as Error).message); }
    }
    // Every spoken sentence of the scene should have at least one visual action or camera move anchored to it (sentence-level sync).
    for (const n of sc.narration.sentences) {
      const hit = sc.actions.some((a) => a.at.sentence === n) || (sc.camera.moves ?? []).some((m) => m.at.sentence === n) || sc.actors.some((a) => a.appear?.sentence === n);
      if (!hit) warn(sc.id, `sentence ${n}`, 'no visual action is anchored to this sentence');
    }
  }
  const w = sceneWindows(spec, tl);
  return {ok: !issues.some((i) => i.severity === 'error'), issues, missing, stats: {scenes: spec.scenes.length, actors, actions, assets, seconds: Math.round((w[w.length - 1]?.end ?? 0) / spec.fps)}};
}
