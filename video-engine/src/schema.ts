// The manifest Laravel writes for one render: the approved plan's scenes with the REAL audio timings. Nothing here names a chapter.
export type Beat = {frame: number; action: string}; // scene-relative start frame of an animation step
export type Sentence = {text: string; startFrame: number; endFrame: number}; // scene-relative, from the real audio
export type Cue = {startFrame: number; endFrame: number; text: string}; // GLOBAL frames, for burned-in subtitles

export type SceneManifest = {
  id: string;
  title: string;
  template: string;
  params: Record<string, unknown>;
  onScreenText: string[];
  beats: Beat[];
  sentences: Sentence[];
  durationInFrames: number;
  /** Path under the render's public dir (for example "audio/scene-3.wav"); null renders silent (QA stills only). */
  audio: string | null;
  concepts: string[];
};

export type Manifest = {
  fps: number;
  width: number;
  height: number;
  visualStyle?: 'animated_visual_explanation' | 'diagram_whiteboard' | 'hybrid_2d_3d' | 'cinematic_video_explanation';
  meta: {title: string; chapter: string; subject: string; standard: string};
  captions: boolean;
  cues: Cue[];
  scenes: SceneManifest[];
};

export const FADE = 8; // frames of fade at each scene edge
