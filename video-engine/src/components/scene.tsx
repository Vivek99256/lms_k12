// What every template reads: the scene's real timing (sentence frames from the audio, animation beats from the plan) and a few helpers
// that turn "n items to show over these beats" into start frames. Templates are pure functions of the frame: no Date.now, no Math.random,
// no CSS transitions/animations.
import React, {createContext, useContext} from 'react';
import {useCurrentFrame} from 'remotion';
import type {Manifest, SceneManifest} from '../schema';
import {ease, prog} from '../lib/anim';
import {deriveLineMotion} from '../motion/line';
import {explicitStart} from '../lib/beat-items';

type Ctx = {scene: SceneManifest; fps: number; meta?: Manifest['meta']};
const SceneContext = createContext<Ctx | null>(null);

export const SceneProvider: React.FC<{scene: SceneManifest; fps: number; meta?: Manifest['meta']; children: React.ReactNode}> = ({scene, fps, meta, children}) => (
  <SceneContext.Provider value={{scene, fps, meta}}>{children}</SceneContext.Provider>
);

export function useScene() {
  const ctx = useContext(SceneContext);
  if (!ctx) throw new Error('useScene outside a scene');
  const frame = useCurrentFrame();
  const {scene, fps, meta} = ctx;
  const dur = scene.durationInFrames;

  /**
   * Start frame of item i of n. Items are spread over the plan's animation beats (each beat is tied to the sentence being spoken), so an
   * item appears while the narration talks about it. Items that share a beat are staggered a little. With no beats they spread over the scene.
   */
  const startOf = (i: number, n: number): number => {
    const beats = scene.beats;
    // A beat that names this item (plan animation_sequence `items`) wins; everything else keeps the even spread below.
    const named = explicitStart(scene.template, beats, i, fps);
    if (named !== null) return named;
    if (beats.length === 0) return Math.round(dur * 0.08 + (dur * 0.6 * i) / Math.max(1, n));
    const b = Math.min(beats.length - 1, Math.floor((i * beats.length) / Math.max(1, n)));
    const first = Math.ceil((b * n) / beats.length);
    return Math.max(6, beats[b].frame + (i - first) * Math.round(fps * 0.3));
  };
  /** Start frame of the k-th animation beat (clamped), or a fraction of the scene when the plan has none. */
  const beat = (k: number): number => {
    const beats = scene.beats;
    if (beats.length === 0) return Math.round(dur * (0.1 + 0.15 * k));
    return Math.max(6, beats[Math.min(beats.length - 1, Math.max(0, k))].frame);
  };
  /** Start frame of sentence k. */
  const sentence = (k: number): number => {
    const s = scene.sentences;
    return s.length === 0 ? beat(k) : s[Math.min(s.length - 1, Math.max(0, k))].startFrame;
  };
  /** Eased 0..1 progress of an element that starts at `start` and takes `d` frames. */
  const appear = (start: number, d = Math.round(fps * 0.45), fn: (t: number) => number = ease.outCubic) => fn(prog(frame, start, d));

  /** Index of the sentence currently being spoken (or latest started). */
  const activeSentence = scene.sentences.reduce((acc, s, i) => (frame >= s.startFrame ? i : acc), 0);
  /** Index of the latest visual beat whose start frame has been reached. */
  const activeBeat = scene.beats.reduce((acc, b, i) => (frame >= b.frame ? i : acc), 0);
  const currentBeatAction = scene.beats[activeBeat]?.action ?? '';
  /**
   * What the narration is explaining RIGHT NOW when the plan names items: the latest beat that has started and names items, as 0-based slots of the
   * template's main list (offset 1 for cause_effect, whose slot 0 is the cause), with that beat's own action text. Null when the plan names none, so
   * a template then keeps its previous focus rule. Focus changes on the beat frame itself, not after the item's stagger.
   */
  const focus = ((): {slots: number[]; items: number[]; action: string} | null => {
    for (let i = scene.beats.length - 1; i >= 0; i--) {
      const b = scene.beats[i];
      if (b.items && b.items.length > 0 && frame >= b.frame) {
        const off = scene.template === 'cause_effect' ? 1 : 0;
        return {slots: b.items.map((it) => it - 1 + off), items: b.items, action: b.action};
      }
    }
    return null;
  })();
  const isDark = ['equation_walkthrough', 'model_simplification', 'animated_illustration', 'experiment_demo'].includes(scene.template)
    && !(scene.template === 'experiment_demo' && deriveLineMotion(list(scene.params.setup)) !== null); // a line-motion demo is drawn on the light paper look

  return {
    scene,
    meta,
    fps,
    frame,
    dur,
    startOf,
    beat,
    sentence,
    appear,
    activeSentence,
    activeBeat,
    currentBeatAction,
    focus,
    isDark,
    onScreenText: scene.onScreenText ?? [],
    params: scene.params,
  };
}

// ---- tolerant readers for params (the validator checks shapes before a render, these only avoid crashes) -----------------------------

export const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : v == null ? d : String(v));
export const list = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x == null ? '' : String(x))).filter((x) => x.trim() !== '') : []);
export const pairs = (v: unknown): {label: string; note: string}[] =>
  Array.isArray(v)
    ? v
        .map((p) => (p && typeof p === 'object' ? {label: str((p as Record<string, unknown>).label), note: str((p as Record<string, unknown>).note)} : {label: str(p), note: ''}))
        .filter((p) => p.label.trim() !== '')
    : [];
export const side = (v: unknown): {heading: string; items: string[]} => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {heading: str(o.heading), items: list(o.items)};
};

/** A font size that keeps `text` inside a box: shrinks with length so long labels never overflow. */
export const fitSize = (text: string, base: number, min: number, charsAtBase: number): number => {
  const over = text.length / Math.max(1, charsAtBase);
  return Math.max(min, Math.round(over <= 1 ? base : base / Math.sqrt(over)));
};
