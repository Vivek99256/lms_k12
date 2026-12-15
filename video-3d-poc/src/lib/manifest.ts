import type {SceneSpec, Anchor} from '../spec/types';

export type Word = {word: string; start: number; end: number};
export type Sent = {id: string; text: string; start: number; end: number; intent: string; words: Word[]};
export type Cue = {startFrame: number; endFrame: number; text: string}; // GLOBAL frames
export type SceneData = {
  id: string;
  title: string;
  durationInFrames: number;
  audio: string; // under public/
  sentences: Sent[];
  env: number[]; // per-frame speech loudness 0..1 (drives the guide's mouth), computed from the cached WAV
  spec: SceneSpec;
};
export type PocManifest = {
  fps: number; width: number; height: number;
  meta: {title: string; chapter: string; subject: string; standard: string};
  scenes: SceneData[];
  cues: Cue[];
};

/** Seconds from scene start for an anchor: start of narration sentence `s` (0 = scene start) plus dt. */
export const at = (a: Anchor, sentences: Sent[]): number => (a.s === 0 ? 0 : (sentences[a.s - 1]?.start ?? 0)) + (a.dt ?? 0);
