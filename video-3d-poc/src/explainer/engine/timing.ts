// Turns anchors (sentence / word / offset) into frames and builds the per-actor context. Pure functions of (spec, timeline, frame).
import {ease, clamp} from '../../lib/anim';
import type {ActionSpec, ActorSpec, Anchor, AssetCtx, EaseName, ExplainerSpec, NarrationScene, Params, SceneSpec, Timeline} from './types';

export const LEAD = 14; // frames a scene starts before its first spoken word
export const TAIL = 24; // frames it lingers after its last spoken word

export type SceneWindow = {spec: SceneSpec; narr: NarrationScene; start: number; end: number; transFrames: number};

export function narrationOf(tl: Timeline, spec: SceneSpec): NarrationScene {
  const n = tl.scenes.find((s) => s.id === spec.narration.scene);
  if (!n) throw new Error(`Timeline has no narration scene ${spec.narration.scene}`);
  return n;
}

/** Absolute frame of an anchor. A word index counts words of the sentence from 0; offsetMs shifts it. */
export function anchorFrame(a: Anchor, narr: NarrationScene, fps: number): number {
  const s = narr.sentences.find((x) => x.n === a.sentence);
  if (!s) throw new Error(`Narration ${narr.id} has no sentence ${a.sentence}`);
  let t = s.start;
  if (a.word !== undefined) {
    const w = s.words[Math.min(Math.max(0, a.word), s.words.length - 1)];
    if (w) t = w.start;
  }
  return Math.round((t + (a.offsetMs ?? 0) / 1000) * fps);
}

export function sceneWindows(spec: ExplainerSpec, tl: Timeline): SceneWindow[] {
  const raw = spec.scenes.map((sc) => {
    const narr = narrationOf(tl, sc);
    const sens = sc.narration.sentences.map((n) => narr.sentences.find((x) => x.n === n)).filter(Boolean) as NonNullable<ReturnType<NarrationScene['sentences']['find']>>[];
    return {spec: sc, narr, first: Math.min(...sens.map((s) => s.startFrame)), last: Math.max(...sens.map((s) => s.endFrame))};
  });
  return raw.map((r, i) => {
    const start = i === 0 ? 0 : raw[i - 1].last + Math.round((r.first - raw[i - 1].last) / 2);
    const nextFirst = raw[i + 1]?.first;
    const end = i === raw.length - 1 ? tl.totalFrames : raw[i].last + Math.round(((nextFirst as number) - raw[i].last) / 2);
    const t = r.spec.transitionIn;
    return {spec: r.spec, narr: r.narr, start, end, transFrames: i === 0 ? 0 : t?.type === 'cut' ? 0 : t?.dur ?? 18};
  });
}

const easeFn = (e: EaseName | undefined) => ({linear: ease.linear, in: ease.inQuad, out: ease.outCubic, inout: ease.inOutCubic, back: ease.outBack}[e ?? 'inout']);

type Key = {start: number; end: number; params: Params; ease: EaseName};

/** Keys of one actor, in scene-local frames. */
export function actorKeys(actions: ActionSpec[], actorId: string, narr: NarrationScene, fps: number, sceneStart: number): Record<string, Key[]> {
  const out: Record<string, Key[]> = {};
  for (const a of actions) {
    if (a.actor !== actorId) continue;
    const start = anchorFrame(a.at, narr, fps) - sceneStart;
    (out[a.do] ??= []).push({start, end: start + Math.max(1, Math.round((a.dur ?? 0.6) * fps)), params: a.params ?? {}, ease: a.ease ?? 'inout'});
  }
  for (const k of Object.values(out)) k.sort((x, y) => x.start - y.start);
  return out;
}

export function makeCtx(actor: ActorSpec, keys: Record<string, Key[]>, frame: number, fps: number, amp: number): AssetCtx {
  const list = (n: string) => keys[n] ?? [];
  const interp = (name: string, key: string, fallback: number): number => {
    const ks = list(name).filter((k) => typeof k.params[key] === 'number');
    let v = fallback;
    for (const k of ks) {
      const target = k.params[key] as number;
      if (frame >= k.end) v = target;
      else if (frame > k.start) { v = v + (target - v) * easeFn(k.ease)(clamp((frame - k.start) / Math.max(1, k.end - k.start))); break; } else break;
    }
    return v;
  };
  return {
    frame, fps, amp, speaking: !!actor.speaks, props: actor.props ?? {},
    num: interp,
    str: (name, key, fallback) => {
      let v = fallback;
      for (const k of list(name)) if (frame >= k.start && typeof k.params[key] === 'string') v = k.params[key] as string;
      return v;
    },
    p: (name) => {
      let v = 0;
      for (const k of list(name)) { if (frame >= k.end) v = 1; else if (frame > k.start) { v = easeFn(k.ease)(clamp((frame - k.start) / Math.max(1, k.end - k.start))); break; } else break; }
      return v;
    },
    started: (name) => list(name).some((k) => frame >= k.start),
    keys: list,
  };
}
