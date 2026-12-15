// Explainer storyboard schema. This is what a planner (AI or human) emits and what the renderer executes.
// Nothing here knows about any chapter, subject or asset: assets are looked up by id in the registry.

export type ParamValue = number | string | boolean | number[] | string[];
export type Params = Record<string, ParamValue>;

/** Where something happens on the narration: a sentence of the scene's narration (its original number), optionally a word of it. */
export type Anchor = {sentence: number; word?: number; offsetMs?: number};
export type EaseName = 'linear' | 'in' | 'out' | 'inout' | 'back';

/** One timed change of an actor: `do` is an action the actor's asset declares in the registry. */
export type ActionSpec = {at: Anchor; dur?: number; actor: string; do: string; params?: Params; ease?: EaseName; note?: string};

export type Placement = {x: number; y: number; z?: number; scale?: number; rot?: number; flip?: boolean};
export type ActorSpec = {
  id: string;
  asset: string; // registry id, e.g. "common.character"
  props?: Params; // fixed configuration of the asset (colours, role, label ...)
  at: Placement;
  depth?: number; // parallax factor: <1 far, 1 focal plane, >1 near
  layer?: number; // paint order, low first
  appear?: Anchor; // actor is hidden until this anchor (fades in)
  disappear?: Anchor;
  speaks?: boolean; // its mouth follows the narration loudness
};

/** SVG scenes use x/y/zoom (+rot). 3D scenes use azimuth/elevation/distance/target. */
export type CamState = {x?: number; y?: number; zoom?: number; rot?: number; az?: number; el?: number; dist?: number; tx?: number; ty?: number; tz?: number};
export type CameraMove = {at: Anchor; dur: number; to: CamState; ease?: EaseName};

export type TransitionIn = {type: 'cut' | 'fade' | 'iris' | 'wipe' | 'push'; dur?: number; origin?: [number, number]};

export type SceneSpec = {
  id: string;
  /** Which narration scene (as spoken by the existing voice stage) and which of its sentences this storyboard scene covers. */
  narration: {scene: string; sentences: number[]};
  renderer: 'svg' | 'r3f';
  concepts?: string[]; // concept ids / names this scene teaches (for the planner and for missing-asset reports)
  mood?: 'warm' | 'cool' | 'neutral';
  actors: ActorSpec[];
  actions: ActionSpec[];
  camera: {start: CamState; moves?: CameraMove[]};
  transitionIn?: TransitionIn;
  background?: string; // CSS colour behind everything
};

export type ExplainerSpec = {
  version: 1;
  title: string;
  fps: number;
  width: number;
  height: number;
  scenes: SceneSpec[];
};

/** Narration timing from the voice stage (see scripts/explainer-prep.mjs). */
export type WordT = {w: string; start: number; end: number};
export type SentenceT = {n: number; text: string; start: number; end: number; startFrame: number; endFrame: number; words: WordT[]};
export type NarrationScene = {id: string; startFrame: number; endFrame: number; sentences: SentenceT[]};
export type Timeline = {fps: number; totalFrames: number; scenes: NarrationScene[]; amp: number[]; cues: {text: string; startFrame: number; endFrame: number}[]};

// ---- registry ----

export type ParamKind = 'number' | 'string' | 'boolean' | 'number[]' | 'string[]';
export type ActionDef = {description: string; params: Record<string, {kind: ParamKind; min?: number; max?: number; options?: string[]}>};

/** What an asset component receives. Everything is a pure function of the frame. */
export type AssetCtx = {
  frame: number; // frame within the scene
  fps: number;
  amp: number; // narration loudness 0..1 at this frame
  speaking: boolean;
  props: Params;
  /** Value of numeric/str param `key` of action `name`, interpolated through the action keys; `fallback` before the first key. */
  num: (name: string, key: string, fallback: number) => number;
  str: (name: string, key: string, fallback: string) => string;
  /** Eased 0..1 progress of the most recent `name` action (0 before it starts, 1 after it ends). */
  p: (name: string) => number;
  /** 0..1 progress of the (possibly overlapping) first action of that name that has started, useful for one-shot effects. */
  started: (name: string) => boolean;
  /** Raw keys, for assets that need custom logic. */
  keys: (name: string) => {start: number; end: number; params: Params; ease: EaseName}[];
};

export type AssetKind = 'character' | 'model' | 'environment' | 'prop' | 'image' | 'clip' | 'model3d';
export type AssetDef = {
  id: string;
  kind: AssetKind;
  subject: string; // library the asset belongs to ("common", "biology", ...)
  title: string;
  concepts: string[]; // words a planner can match to choose this asset
  description: string;
  props: Record<string, {kind: ParamKind; options?: string[]; default?: ParamValue}>;
  actions: Record<string, ActionDef>;
  renderer: 'svg' | 'r3f';
  /** Licence/provenance of the artwork (own work, or external with credit). */
  licence: {type: 'own' | 'cc0' | 'cc-by' | 'other'; credit?: string};
  /** Native size in scene pixels (SVG assets) so a planner can lay out without rendering. */
  size?: {w: number; h: number};
  component: React.ComponentType<{ctx: AssetCtx}>;
};
