// The scene spec is DATA, never code. A model (or a person) may only choose from the names and numeric ranges below; validate.ts rejects anything else
// before a render starts, and the renderer has no eval / Function / dynamic import path. New visual ideas = new reviewed modules, not generated code.
export type V3 = [number, number, number];
/** A moment inside a scene: the start of narration sentence `s` (1-based; 0 = scene start) plus `dt` seconds. Ties visuals to the real audio. */
export type Anchor = {s: number; dt?: number};
export type CamPos = {abs: V3} | {rel: 'ball' | 'guide' | 'car'; off: V3};
export type CamLook = V3 | 'ball' | 'guide' | 'car';
export type CamKey = {at: Anchor; pos: CamPos; look: CamLook; fov?: number};
export type PoseName = 'idle' | 'ready' | 'explain' | 'point' | 'think' | 'wave' | 'cheer' | 'present';
export type LookName = 'camera' | 'ball' | 'forward' | 'down' | 'object';
export type Emote = 'neutral' | 'wonder' | 'happy' | 'think';
export type GuideKey = {at: Anchor; pose: PoseName; look?: LookName; target?: V3; emote?: Emote};
export type EventKey = {at: Anchor; kind: string; value?: number};
export type ModuleName = 'projectile_model' | 'model_simplification';

export type SceneSpec = {
  version: 1;
  module: ModuleName;
  params: Record<string, number>;
  guidePlacement: {pos: V3; yaw: number};
  camera: CamKey[];
  guide: GuideKey[];
  events: EventKey[];
};

export const POSES: PoseName[] = ['idle', 'ready', 'explain', 'point', 'think', 'wave', 'cheer', 'present'];
export const LOOKS: LookName[] = ['camera', 'ball', 'forward', 'down', 'object'];
export const EMOTES: Emote[] = ['neutral', 'wonder', 'happy', 'think'];

/** Per module: the events it implements and the numeric parameters it accepts, with hard bounds. */
export const MODULES: Record<ModuleName, {events: string[]; params: Record<string, [number, number]>}> = {
  projectile_model: {
    events: ['hit', 'replay_freeze', 'model_morph', 'show_complexity', 'hide_complexity', 'show_forces', 'show_angle', 'spotlight_ball', 'loop_model'],
    params: {speed: [12, 45], angle: [15, 70], rope: [30, 90], flightSeconds: [2, 9]},
  },
  model_simplification: {
    events: ['strip_texture', 'strip_spin', 'strip_air', 'drop', 'air_off', 'show_tick', 'car_in', 'car_to_point', 'ball_out'],
    params: {dropHeight: [2, 8], carSpeed: [2, 14]},
  },
};
