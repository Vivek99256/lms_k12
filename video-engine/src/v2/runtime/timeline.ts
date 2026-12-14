// Pure timeline for v2 scenes: the manifest scene's real narration timings (sentence frames, optional word tokens, `{{cue:id}}` markers, plan beats)
// become a `SceneTimeline` (panel-time.ts), and every panel gets its enter/exit frame and the frame at which it has finished entering, resolved in
// dependency order so `{after: panelId}` works. No React, no Remotion: importable by plain Node.
import type {SceneManifest} from '../../schema.ts';
import type {At, PanelSpec, SceneV2} from '../types.ts';
import {resolveAt} from '../panel-time.ts';
import type {SceneTimeline, TimelineSentence, TimelineToken} from '../panel-time.ts';
import {enterFrames} from './transitions.ts';

const toFrame = (seconds: number, fps: number) => Math.round(seconds * fps);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const WS = /\s+/;

type RawSentence = SceneManifest['sentences'][number];

/** Display tokens of a sentence in frames: the voice engine's `tokens`, else the legacy `words` when they line up one-to-one with the text. */
export function sentenceTokens(s: RawSentence, fps: number): TimelineToken[] | undefined {
  if (Array.isArray(s.tokens) && s.tokens.length) {
    const out = s.tokens.filter((t) => t && num(t.start) && num(t.end) && typeof t.text === 'string')
      .map((t, k) => ({i: num(t.i) ? t.i : k, text: t.text, startFrame: toFrame(t.start, fps), endFrame: Math.max(toFrame(t.start, fps), toFrame(t.end, fps))}));
    return out.length ? out.sort((a, b) => a.i - b.i) : undefined;
  }
  const parts = (s.text ?? '').trim().split(WS).filter(Boolean);
  if (Array.isArray(s.words) && s.words.length > 1 && s.words.length === parts.length && s.words.every((w) => w && num(w.start) && num(w.end))) {
    return s.words.map((w, i) => ({i, text: parts[i], startFrame: toFrame(w.start, fps), endFrame: Math.max(toFrame(w.start, fps), toFrame(w.end, fps))}));
  }
  return undefined;
}

/** Cue markers of a scene in frames. A cue repeated in a later sentence keeps its first occurrence. */
export function sceneCues(sentences: RawSentence[], fps: number): Record<string, number> {
  const cues: Record<string, number> = {};
  for (const s of sentences) for (const c of s.cues ?? []) if (c && typeof c.id === 'string' && num(c.time) && !(c.id in cues)) cues[c.id] = Math.max(0, toFrame(c.time, fps));
  return cues;
}

export type PanelNatural = (panel: PanelSpec) => number | undefined;
export type Schedule = {
  /** Scene frame at which each panel enters (0 when its reference cannot be resolved). */
  enter: Record<string, number>;
  /** Scene frame at which a panel starts leaving; null = stays to the end. */
  exit: Record<string, number | null>;
  /** Scene frame at which each panel has finished entering. */
  end: Record<string, number>;
  /** Panels in the order they were resolved (dependencies first). */
  order: string[];
  /** Panels left in an `after` cycle (resolved with their reference ignored). */
  cyclic: string[];
};

const afterTarget = (at: At | undefined): string | null => (at && typeof at === 'object' && 'after' in at && typeof at.after === 'string' ? at.after : null);

/**
 * Resolve every panel's enter/exit frame. `tl.panelEnds` is filled in as panels are placed (a panel waits for the panels its `enter` points to).
 * `naturalMs` lets a component's own duration count toward "finished entering" for `{after}` (the later of the transition and the component).
 */
export function schedulePanels(panels: PanelSpec[], timeline: SceneTimeline, speed = 1, naturalMs?: PanelNatural): Schedule {
  const tl: SceneTimeline = {...timeline, panelEnds: {}}; // never mutate the caller's timeline
  const ids = new Set(panels.map((p) => p.id));
  const placed = new Set<string>();
  const order: string[] = [];
  const enter: Record<string, number> = {}, exit: Record<string, number | null> = {}, end: Record<string, number> = {};
  const sp = speed > 0 ? speed : 1;
  const place = (p: PanelSpec) => {
    const f = resolveAt(tl, p.enter);
    const start = f === null ? 0 : f;
    enter[p.id] = start;
    const x = p.exit ? resolveAt(tl, p.exit) : null;
    exit[p.id] = x;
    let nat = 0;
    try { const ms = naturalMs?.(p); if (num(ms) && ms > 0) nat = Math.round(((ms / 1000) * tl.fps) / sp); } catch { nat = 0; }
    end[p.id] = start + Math.max(enterFrames(p.transition, tl.fps, sp), nat);
    tl.panelEnds[p.id] = end[p.id];
    placed.add(p.id);
    order.push(p.id);
  };
  let left = panels.filter((p) => typeof p.id === 'string');
  while (left.length) {
    const ready = left.filter((p) => { const a = afterTarget(p.enter); return a === null || !ids.has(a) || placed.has(a); });
    if (ready.length === 0) break;
    for (const p of ready) place(p);
    left = left.filter((p) => !placed.has(p.id));
  }
  const cyclic = left.map((p) => p.id);
  for (const p of left) place(p); // a cycle is a planner error (scene-validate reports it); the panel still appears rather than vanishing
  return {enter, exit, end, order, cyclic};
}

export const panelsOf = (params: unknown): PanelSpec[] => {
  const raw = params && typeof params === 'object' ? (params as Partial<SceneV2>).panels : undefined;
  return Array.isArray(raw) ? raw.filter((p): p is PanelSpec => !!p && typeof p === 'object' && typeof (p as PanelSpec).id === 'string') : [];
};

/** Scene speed: the scene's own multiplier times the manifest-level `visualSpeed`. */
export function effectiveSpeed(params: unknown, visualSpeed?: number): number {
  const own = params && typeof params === 'object' ? (params as Partial<SceneV2>).speed : undefined;
  const a = num(own) && own > 0 ? own : 1, b = num(visualSpeed) && visualSpeed > 0 ? visualSpeed : 1;
  return Math.min(4, Math.max(0.25, a * b));
}

export type PreparedScene = {timeline: SceneTimeline; schedule: Schedule; speed: number};

/** Timeline, panel schedule and effective speed of a manifest scene, computed once per scene. `opts.naturalMs` gives each panel's component duration for `{after}` chaining. */
export function prepareScene(scene: SceneManifest, fps: number, opts: {visualSpeed?: number; naturalMs?: PanelNatural} = {}): PreparedScene {
  const sentences: TimelineSentence[] = (scene.sentences ?? []).map((s) => {
    const tokens = sentenceTokens(s, fps);
    return {startFrame: s.startFrame, endFrame: Math.max(s.startFrame, s.endFrame), text: s.text, ...(tokens ? {tokens} : {})};
  });
  const timeline: SceneTimeline = {
    fps, durationInFrames: Math.max(1, scene.durationInFrames), sentences,
    cues: sceneCues(scene.sentences ?? [], fps),
    beats: (scene.beats ?? []).map((b) => b.frame),
    panelEnds: {},
  };
  const speed = effectiveSpeed(scene.params, opts.visualSpeed);
  const schedule = schedulePanels(panelsOf(scene.params), timeline, speed, opts.naturalMs);
  timeline.panelEnds = schedule.end;
  return {timeline, schedule, speed};
}

/** Build the SceneTimeline of a manifest scene (`panelEnds` included). */
export const buildTimeline = (scene: SceneManifest, fps: number, opts: {visualSpeed?: number; naturalMs?: PanelNatural} = {}): SceneTimeline => prepareScene(scene, fps, opts).timeline;
