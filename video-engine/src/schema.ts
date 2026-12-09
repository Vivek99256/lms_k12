// The manifest Laravel writes for one render: the approved plan's scenes with the REAL audio timings. Nothing here names a chapter.
/** Scene-relative start frame of an animation step. `items` (optional) names the 1-based items of the template's main list this step reveals; `reveal` (optional, knowledge checks) marks the step where the answer is shown. */
export type Beat = {frame: number; action: string; items?: number[]; reveal?: boolean};
export type Sentence = {text: string; startFrame: number; endFrame: number; words?: {word: string; start: number; end: number}[]}; // scene-relative, from the real audio (word times in seconds, Cinematic 3D only)

/**
 * Cinematic 3D only. Laravel sends the approved plan scene (`plan3d`); scripts/render.mjs compiles it into `scene3d` before bundling. A scene
 * without `scene3d` (the compiler could not build it) is drawn with its catalogue template and reported, never left blank.
 */
export type Scene3D = {
  spec: import('./cinematic3d/types.ts').SceneSpec2; starts: number[]; amp: number[]; zcr: number[]; intents: string[];
  renderer: 'three' | 'blender';
  /** Blender only: pre-rendered background pictures under the render's public dir, one per `step` frames. */
  plate?: {dir: string; step: number; count: number};
};
export type Cue = {startFrame: number; endFrame: number; text: string}; // GLOBAL frames, for burned-in subtitles

export type SceneManifest = {
  id: string;
  title: string;
  template: string;
  params: Record<string, unknown>;
  onScreenText: string[];
  /** Optional. false hides the live callout ribbon (a scene that has no on-screen text of its own); absent keeps the previous behaviour. */
  ribbon?: boolean;
  beats: Beat[];
  sentences: Sentence[];
  durationInFrames: number;
  /** Path under the render's public dir (for example "audio/scene-3.wav"); null renders silent (QA stills only). */
  audio: string | null;
  concepts: string[];
  plan3d?: Record<string, unknown>;
  scene3d?: Scene3D;
};

export type Manifest = {
  fps: number;
  width: number;
  height: number;
  visualStyle?: 'animated_visual_explanation' | 'diagram_whiteboard' | 'hybrid_2d_3d' | 'cinematic_video_explanation' | 'cinematic_3d_experimental';
  meta: {title: string; chapter: string; subject: string; standard: string; /** Optional: learning objectives and concept names the introduction reads when the backend sends them. */ objectives?: string[]; concepts?: string[]};
  captions: boolean;
  cues: Cue[];
  scenes: SceneManifest[];
  /** Cinematic 3D only: the chapter's Concept Intelligence (names, definitions, evidence) and the director's checked choices per scene. */
  concepts3d?: Record<string, unknown>[];
  hints3d?: Record<string, {env?: string; props?: Record<string, string>}>;
};

export const FADE = 8; // frames of fade at each scene edge
