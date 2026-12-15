import type {SceneSpec2} from './types';
import type {Sent} from '../lib/manifest';

export type Quality = 'high' | 'medium' | 'low';
export type CueLocal = {startFrame: number; endFrame: number; text: string}; // frames within the scene
export type SceneData2 = {
  id: string; title: string; durationInFrames: number; sentences: Sent[];
  amp: number[]; zcr: number[]; // per frame: loudness 0..1 and zero-crossing hint 0..1, from the cached WAV
  cues: CueLocal[]; spec: SceneSpec2;
};
export const QUALITY: Record<Quality, {outline: boolean; seg: number; scale: number}> = {
  high: {outline: true, seg: 1, scale: 1},
  medium: {outline: true, seg: 0.75, scale: 1},
  low: {outline: false, seg: 0.55, scale: 2 / 3},
};
