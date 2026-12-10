// Universal visual engine (v2): the contract shared by the registry, the scene runtime and every component pack.
// Rules for this folder: erasable TypeScript only (no enums, no namespaces, no parameter properties) and explicit `.ts`/`.tsx` import paths, so the
// metadata modules can be imported by plain Node (tests, catalogue generation). Nothing here names a subject, chapter, concept or standard.
import type React from 'react';
import type {ParamSchema} from './params.ts';

// ------------------------------------------------------------------------------------------------ vocabulary

/** What a visual is FOR (a teaching intent), not what subject it belongs to. A planner picks components by intent, mode and script. Extend with `registerIntent`. */
export const BASE_INTENTS = [
  'define',      // introduce or name a thing
  'locate',      // show where something sits (a point on a line, a place, a position in a sequence)
  'compare',     // set two or more things side by side
  'combine',     // put parts together (add, merge, assemble)
  'partition',   // split a whole into parts
  'transform',   // change one form into another, step by step (equation steps, unit changes, cycles)
  'derive',      // reason from facts to a conclusion with visible justification
  'sequence',    // order in time or in a process
  'classify',    // sort into groups
  'measure',     // quantities, scales, units
  'relate',      // show connections or dependencies
  'construct',   // build a figure or a model piece by piece
  'plot',        // data or a function on axes
  'represent',   // a concrete picture or model of an abstract idea
  'practice',    // a question for the learner to try, then the answer
  'emphasise',   // draw attention to one thing already on screen
] as const;
export type BaseIntent = typeof BASE_INTENTS[number];
export type Intent = BaseIntent | (string & {});

/** How a component is drawn. A scene can mix modes (composite). */
export type Mode = 'whiteboard' | '2d' | '3d';
/** Writing systems a component can set correctly. `any` = independent of script (pure graphics). */
export type Script = 'latin' | 'devanagari' | 'gujarati' | 'any';
/** Relative render cost: 1 cheap (SVG/HTML), 2 heavy 2D, 3 WebGL. A planner trades cost against fit. */
export type Cost = 1 | 2 | 3;

// ------------------------------------------------------------------------------------------------ timing references

/**
 * Where on the scene's timeline something happens. Every reference resolves to a scene-relative frame from the REAL narration timings, so animation
 * follows the voice. `offsetMs` shifts the result (negative = earlier). `after` chains to the end of another panel's entrance animation.
 */
export type At =
  | {cue: string; offsetMs?: number}                           // a `{{cue:id}}` marker written in the narration
  | {sentence: number; token?: number; offsetMs?: number}     // sentence k (0-based); with `token`: the display token i of that sentence
  | {beat: number; offsetMs?: number}                          // the plan's k-th animation beat
  | {ms: number}                                               // scene-relative milliseconds
  | {fraction: number}                                         // 0..1 of the scene length
  | {after: string; offsetMs?: number};                        // after the panel with this id has finished entering

export type Easing = 'linear' | 'out' | 'inOut' | 'back' | 'spring';

// ------------------------------------------------------------------------------------------------ scene schema v2

/** A rectangle in canvas pixels (1920 x 1080 unless the manifest says otherwise). */
export type Rect = {x: number; y: number; w: number; h: number};

/** Layout: a preset that produces named regions, or explicit regions in percent of the stage. A panel names the region it sits in. */
export type LayoutSpec =
  | {preset: 'full' | 'split' | 'split-wide-left' | 'split-wide-right' | 'stack' | 'board-side' | 'triptych' | 'stage-strip'; gap?: number}
  | {regions: Record<string, {x: number; y: number; w: number; h: number}>}; // percent of the stage (0..100)

export type Transition = {type: 'fade' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down' | 'scale' | 'draw' | 'none'; ms?: number; easing?: Easing};

export type PanelSpec = {
  /** Unique within the scene; other panels, cues and camera keys refer to it. */
  id: string;
  /** A registered component id, for example `maths.number_line`. */
  component: string;
  /** Region name from the layout. Default `main`. */
  region?: string;
  /** Component parameters; validated against the component's schema before a render. */
  params: Record<string, unknown>;
  /** When the panel appears. Default: the scene start. */
  enter?: At;
  /** When it leaves. Default: stays until the scene ends. */
  exit?: At;
  transition?: Transition;
  /** Stacking order inside the region (higher on top). */
  z?: number;
  /** Visual emphasis moments on this panel (pulse, highlight, underline) tied to the narration. */
  emphasis?: {at: At; kind: 'pulse' | 'glow' | 'underline' | 'shake'; ms?: number}[];
};

export type CameraKey = {
  at: At;
  /** A panel id to frame, or an explicit rectangle in canvas pixels. Omit to return to the full stage. */
  focus?: string | Rect;
  /** 1 = no zoom. */
  zoom?: number;
  /** Duration of the move. */
  ms?: number;
  easing?: Easing;
};

export type SceneV2 = {
  version: 2;
  layout: LayoutSpec;
  background?: 'paper' | 'board' | 'dark' | 'plain';
  panels: PanelSpec[];
  camera?: CameraKey[];
  /** Animation speed multiplier for entrances and tweens (not for the narration): 0.5 slower .. 2 faster. Default 1. */
  speed?: number;
  /** Subtitles for this scene. Default `word` when the manifest has word timings, else `sentence`. */
  captions?: 'none' | 'sentence' | 'word';
  /** Language of the narration and on-screen text (BCP 47), for font and shaping choices. Default `en-IN`. */
  lang?: string;
  /** Free text the planner can keep with the scene (why these components were chosen). Never drawn. */
  rationale?: string;
};

// ------------------------------------------------------------------------------------------------ components and packs

export type Issue = {path: string; message: string; level: 'error' | 'warning'};

/**
 * Everything about a component that does not need React. This is what the catalogue (and later the planner) reads, and it is importable by plain Node.
 * A component is registered once; any subject can use it. Subject packs only group components and add guidance.
 */
export type ComponentMeta<P = Record<string, unknown>> = {
  /** `<pack>.<name>`, lowercase, underscores: `maths.number_line`. */
  id: string;
  version: number;
  /** Sentence case. */
  title: string;
  /** One or two sentences a planner can read to decide whether this component fits a concept. */
  summary: string;
  intents: Intent[];
  modes: Mode[];
  scripts: Script[];
  cost: Cost;
  params: ParamSchema;
  /** Runnable examples: used by tests, the catalogue and the sample renders. */
  examples: {name: string; params: P; ms?: number; narration?: string}[];
  /** Deterministic checks of the parameters beyond the schema (for example exact arithmetic). Return errors for provably wrong content. */
  verify?: (params: P) => Issue[];
  /** How long the component's own animation naturally takes, in ms, so a planner can budget scene time. */
  naturalMs?: (params: P) => number;
};

export type PanelRenderProps<P = Record<string, unknown>> = {
  params: P;
  time: import('./panel-context.tsx').PanelTime;
  /** Pixel size of the panel's rectangle. The component draws inside (0,0,width,height) and must not exceed it. */
  width: number;
  height: number;
  lang: string;
};

export type ComponentDef<P = Record<string, unknown>> = ComponentMeta<P> & {render: React.FC<PanelRenderProps<P>>};

/**
 * A pack groups components and tells a planner when to reach for them. Packs are NOT subjects: `maths` is simply the first pack, and a component from
 * any pack can be used in any scene. New packs register themselves without changing the core.
 */
export type PackMeta = {
  id: string;
  title: string;
  summary: string;
  /** Prompt-ready guidance for a planner: what the pack is good at and when not to use it. */
  guidance: string;
  components: ComponentMeta<any>[];
};
export type Pack = Omit<PackMeta, 'components'> & {components: ComponentDef<any>[]};
