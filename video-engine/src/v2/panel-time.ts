// Pure timing logic for the v2 runtime: resolve a time reference (`At`) against the scene's REAL narration timings, and give every panel a
// small helper object (`PanelTime`) so components animate in step with the voice. No React, no Remotion: importable by plain Node and unit tests.
import type {At, Easing} from './types.ts';
import {clamp} from '../lib/anim.ts';

/** One spoken token of the display text (what the viewer reads), with scene-relative frames from the voice engine's word times. */
export type TimelineToken = {i: number; text: string; startFrame: number; endFrame: number};
export type TimelineSentence = {startFrame: number; endFrame: number; text?: string; tokens?: TimelineToken[]};

/** Everything a time reference can point at, in scene-relative frames. */
export type SceneTimeline = {
  fps: number;
  durationInFrames: number;
  sentences: TimelineSentence[];
  /** `{{cue:id}}` markers: id -> frame the next spoken token starts. */
  cues: Record<string, number>;
  /** The plan's animation beats (frames). */
  beats: number[];
  /** Frame at which each panel has finished entering (filled by the runtime in dependency order). */
  panelEnds: Record<string, number>;
};

const msToFrames = (ms: number, fps: number) => Math.round((ms / 1000) * fps);

/** Scene-relative frame of a time reference, or null when it cannot be resolved (unknown cue, sentence out of range, panel not placed yet). */
export function resolveAt(tl: SceneTimeline, at: At | undefined | null): number | null {
  if (!at) return null;
  const off = 'offsetMs' in at && typeof at.offsetMs === 'number' ? msToFrames(at.offsetMs, tl.fps) : 0;
  const done = (f: number | null | undefined) => (f === null || f === undefined || !Number.isFinite(f) ? null : Math.max(0, Math.round(f + off)));
  if ('cue' in at) return done(tl.cues[at.cue]);
  if ('sentence' in at) {
    const s = tl.sentences[at.sentence];
    if (!s) return null;
    if (at.token === undefined) return done(s.startFrame);
    const t = s.tokens?.find((x) => x.i === at.token);
    return done(t ? t.startFrame : s.startFrame);
  }
  if ('beat' in at) return done(tl.beats[at.beat]);
  if ('ms' in at) return Math.max(0, msToFrames(at.ms, tl.fps));
  if ('fraction' in at) return Math.round(clamp(at.fraction, 0, 1) * tl.durationInFrames);
  if ('after' in at) return done(tl.panelEnds[at.after]);
  return null;
}

/** The sentence and display token being spoken at a scene frame (null before the first word and after the last). */
export function activeSpeech(tl: SceneTimeline, sceneFrame: number): {sentence: number; token: number | null} | null {
  let sentence = -1;
  for (let k = 0; k < tl.sentences.length; k++) if (sceneFrame >= tl.sentences[k].startFrame) sentence = k;
  if (sentence < 0) return null;
  const s = tl.sentences[sentence];
  if (sceneFrame >= s.endFrame + Math.round(tl.fps * 0.25)) return {sentence, token: null};
  let token: number | null = null;
  for (const t of s.tokens ?? []) if (sceneFrame >= t.startFrame) token = t.i;
  return {sentence, token};
}

export const EASINGS: Record<Easing, (t: number) => number> = {
  linear: (t) => t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  spring: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(10 * t)),
};

/**
 * What a component sees. All frames are panel-local (0 = the frame the panel enters) unless the name says scene. `speed` scales every animation
 * duration (2 = twice as fast) but never the narration, so a slower or faster style changes the motion, not the timing of the voice.
 */
export type PanelTime = {
  frame: number;
  sceneFrame: number;
  fps: number;
  speed: number;
  /** Panel-local frame of a time reference; null if it cannot be resolved. May be negative (reference lies before the panel entered). */
  at(spec: At | undefined | null): number | null;
  /** Milliseconds to frames, divided by `speed`. */
  dur(ms: number): number;
  /** Eased 0..1 progress of an animation that starts at `spec` and lasts `ms` (before speed scaling). If `spec` is missing or unresolved it starts at `fallbackMs` (default 0). */
  progress(spec: At | undefined | null, ms: number, opts?: {easing?: Easing; fallbackMs?: number}): number;
  /** Like `progress` for item `i` of a group that appears one after another, `gapMs` apart. */
  stagger(spec: At | undefined | null, i: number, gapMs: number, ms: number, opts?: {easing?: Easing; fallbackMs?: number}): number;
  /** Sentence index being spoken now (-1 before the first). */
  activeSentence: number;
  /** Display token being spoken now: `{sentence, token}` or null. */
  activeToken: {sentence: number; token: number} | null;
};

export function makePanelTime(args: {timeline: SceneTimeline; sceneFrame: number; enterFrame: number; speed?: number}): PanelTime {
  const {timeline: tl, sceneFrame, enterFrame} = args;
  const speed = args.speed && args.speed > 0 ? args.speed : 1;
  const frame = sceneFrame - enterFrame;
  const at = (spec: At | undefined | null) => { const f = resolveAt(tl, spec); return f === null ? null : f - enterFrame; };
  const dur = (ms: number) => Math.max(1, msToFrames(ms, tl.fps) / speed);
  const progress: PanelTime['progress'] = (spec, ms, opts) => {
    const start = at(spec) ?? Math.round(msToFrames(opts?.fallbackMs ?? 0, tl.fps));
    return EASINGS[opts?.easing ?? 'out'](clamp((frame - start) / dur(ms)));
  };
  const stagger: PanelTime['stagger'] = (spec, i, gapMs, ms, opts) => {
    const start = (at(spec) ?? Math.round(msToFrames(opts?.fallbackMs ?? 0, tl.fps))) + (i * msToFrames(gapMs, tl.fps)) / speed;
    return EASINGS[opts?.easing ?? 'out'](clamp((frame - start) / dur(ms)));
  };
  const speech = activeSpeech(tl, sceneFrame);
  return {
    frame, sceneFrame, fps: tl.fps, speed, at, dur, progress, stagger,
    activeSentence: speech ? speech.sentence : -1,
    activeToken: speech && speech.token !== null ? {sentence: speech.sentence, token: speech.token} : null,
  };
}

/** A timeline made only of milliseconds (no narration): previews, tests and component examples. */
export function plainTimeline(fps: number, durationMs: number, cues: Record<string, number> = {}): SceneTimeline {
  const c: Record<string, number> = {};
  for (const [k, ms] of Object.entries(cues)) c[k] = msToFrames(ms, fps);
  return {fps, durationInFrames: Math.max(1, msToFrames(durationMs, fps)), sentences: [], cues: c, beats: [], panelEnds: {}};
}
