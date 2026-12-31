import { z } from 'zod';

export const VideoTypeSchema = z.enum(['full_chapter', 'concept_deep_dive', 'quick_revision']);
export type VideoType = z.infer<typeof VideoTypeSchema>;

export const VideoLanguageSchema = z.enum(['en-IN']);
export type VideoLanguage = z.infer<typeof VideoLanguageSchema>;

export const VideoDurationModeSchema = z.enum(['auto', 'concise', 'standard', 'detailed']);
export type VideoDurationMode = z.infer<typeof VideoDurationModeSchema>;

export const VideoVisualStyleSchema = z.enum([
  'animated_visual_explanation',
  'diagram_whiteboard',
  'hybrid_2d_3d',
  'cinematic_video_explanation',
  'cinematic_3d_experimental',
]);
export type VideoVisualStyle = z.infer<typeof VideoVisualStyleSchema>;

export const VideoVoiceProfileSchema = z.enum(['en-IN-female', 'en-IN-male']);
export type VideoVoiceProfile = z.infer<typeof VideoVoiceProfileSchema>;

export const VideoNarrationToneSchema = z.enum(['dynamic', 'calm_clear', 'storytelling']);
export type VideoNarrationTone = z.infer<typeof VideoNarrationToneSchema>;

export const VideoGenerationConfigSchema = z.object({
  videoType: VideoTypeSchema,
  language: VideoLanguageSchema,
  durationMode: VideoDurationModeSchema,
  visualStyle: VideoVisualStyleSchema,
  voice: VideoVoiceProfileSchema,
  narrationTone: VideoNarrationToneSchema,
  subtitlesEnabled: z.boolean(),
  realLifeExamplesEnabled: z.boolean(),
  /** Only the new visual engine reads these two; absent means on. */
  solvedExamplesEnabled: z.boolean().optional(),
  practiceQuestionsEnabled: z.boolean().optional(),
  teacherNotes: z.string().max(1000).optional(),
});

export type VideoGenerationConfig = z.infer<typeof VideoGenerationConfigSchema>;

export const DEFAULT_VIDEO_CONFIG: VideoGenerationConfig = {
  videoType: 'full_chapter',
  language: 'en-IN',
  durationMode: 'auto',
  visualStyle: 'animated_visual_explanation',
  voice: 'en-IN-female',
  narrationTone: 'dynamic',
  subtitlesEnabled: true,
  realLifeExamplesEnabled: true,
  solvedExamplesEnabled: true,
  practiceQuestionsEnabled: true,
  teacherNotes: '',
};

export const VIDEO_TYPE_OPTIONS: ReadonlyArray<{ value: VideoType; label: string; description: string }> = [
  {
    value: 'full_chapter',
    label: 'Full Chapter Explanation',
    description: 'Covers the complete chapter concept learning sequence end to end.',
  },
  {
    value: 'concept_deep_dive',
    label: 'Concept Deep-Dive',
    description: 'Focused breakdown for complex concepts and prerequisite bridges.',
  },
  {
    value: 'quick_revision',
    label: 'Quick Revision',
    description: 'Concise summary of key definitions, formulas, and common misconceptions.',
  },
];

export const VIDEO_LANGUAGE_OPTIONS: ReadonlyArray<{ value: VideoLanguage; label: string }> = [
  { value: 'en-IN', label: 'Indian English (en-IN)' },
];

export const VIDEO_DURATION_OPTIONS: ReadonlyArray<{ value: VideoDurationMode; label: string }> = [
  { value: 'auto', label: 'Automatic (based on chapter complexity)' },
  { value: 'concise', label: 'Concise (6–10 min target)' },
  { value: 'standard', label: 'Standard (10–16 min target)' },
  { value: 'detailed', label: 'Detailed (16–24 min target)' },
];

export const VIDEO_VISUAL_STYLE_OPTIONS: ReadonlyArray<{ value: VideoVisualStyle; label: string }> = [
  { value: 'animated_visual_explanation', label: 'Animated Visual Explanation' },
  { value: 'diagram_whiteboard', label: 'Diagram & Whiteboard' },
  { value: 'hybrid_2d_3d', label: '2D + 3D Hybrid Explanation' },
  { value: 'cinematic_video_explanation', label: 'Cinematic Video Explanation' },
];

/** Offered only while the server reports its feature flag on (history.cinematic3dEnabled); the API rejects it otherwise. */
export const VIDEO_CINEMATIC_3D_OPTION: { value: VideoVisualStyle; label: string } = {
  value: 'cinematic_3d_experimental',
  label: 'Cinematic 3D (Experimental)',
};

export const VIDEO_VOICE_OPTIONS: ReadonlyArray<{ value: VideoVoiceProfile; label: string }> = [
  { value: 'en-IN-female', label: 'Indian Female Teacher' },
  { value: 'en-IN-male', label: 'Indian Male Teacher' },
];

export const VIDEO_TONE_OPTIONS: ReadonlyArray<{ value: VideoNarrationTone; label: string }> = [
  { value: 'dynamic', label: 'Dynamic (natural emphasis & pacing)' },
  { value: 'calm_clear', label: 'Calm & Clear' },
  { value: 'storytelling', label: 'Storytelling' },
];

export type SourceReadinessStatus = 'ready' | 'partial' | 'missing' | 'unavailable';

export interface SourceReadinessItem {
  key:
    | 'curriculum'
    | 'textbook'
    | 'conceptIntelligence'
    | 'learningOutcomes'
    | 'prerequisites'
    | 'classroomResources';
  label: string;
  status: SourceReadinessStatus;
  detail: string;
  count: number | null;
}

export interface ChapterSourceReadiness {
  chapterId: string;
  chapterTitle: string;
  boardLabel: string;
  overallStatus: 'ready' | 'partial' | 'insufficient';
  summaryText: string;
  items: SourceReadinessItem[];
  conceptCount: number;
  topicCount: number;
  existingClassroomVideoCount: number;
  complexityDurationLabel: string;
  fetchedAt: string;
}

export type VideoProjectStatus =
  | 'plan_queued'
  | 'plan_ready'
  | 'plan_approved'
  | 'render_queued'
  | 'rendering'
  | 'ready'
  | 'published'
  | 'unpublished'
  | 'failed';

export interface VideoProjectSummary {
  id: number;
  chapterId: number;
  versionNumber: number;
  title: string;
  status: VideoProjectStatus;
  config: VideoGenerationConfig;
  durationSeconds: number | null;
  sceneCount: number | null;
  progressPercent: number | null;
  progressStage: string | null;
  errorMessage: string | null;
  /** Which stage failed ('plan' | 'render'), so Retry returns to the right step. */
  failedStage?: 'plan' | 'voice' | 'render' | 'store' | null;
  hasVideo?: boolean;
  hasSubtitles?: boolean;
  contentMasterId: number | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export type VideoPlanLayout = 'title' | 'bullets' | 'flow' | 'summary';

export interface VideoPlanScene {
  id: string;
  title: string;
  narration: string;
  key_points: string[];
  layout: VideoPlanLayout;
  steps?: string[];
  seconds?: number;
  /** The narration was changed after it was approved: the teacher approves the revised text before it is voiced again. */
  narration_revised?: boolean;
  /** Concept ids (chapter concepts) and curriculum outcome codes this scene teaches. */
  concept_ids?: number[];
  outcome_codes?: string[];
  /** Textbook sentences the scene rests on. */
  source_refs?: { quote: string }[];
  sentences?: string[];
  visual?: {
    template: string;
    description: string;
    animation_sequence: { at_sentence: number; action: string }[];
    params?: Record<string, unknown>;
  };
  on_screen_text?: string[];
  voice_direction?: { pace: string; tone: string; emphasis: string[]; pauses: { after_sentence: number; ms: number }[] };
}

/** What the narration claims, checked against the textbook and Concept Intelligence (a model check; a teacher still reads the script). */
export interface VideoPlanVerification {
  summary: { claims: number; supported: number; extension: number; unverified: number; unsupported: number; scenes_with_issues: number; scenes_unchecked?: number };
  scenes: Record<string, { claims: { claim: string; verdict: 'supported' | 'extension' | 'unverified' | 'unsupported'; source: string | null; note: string }[]; unsupported: number; unverified: number }>;
  limitations: string[];
}

export interface VideoPlanIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  scene: string | null;
  message: string;
}

/** What the server checked before showing the plan (duplicates, coverage, grounding, order, reading level, visuals). */
export interface VideoPlanValidation {
  report: {
    scenes: number;
    concepts_total: number;
    concepts_covered: number;
    outcomes_total: number;
    outcomes_covered: number;
    duplicate_concepts: number;
    ungrounded_scenes: number;
    out_of_order_scenes: number;
    templates_used: Record<string, number>;
    renderer_pending: Record<string, number>;
    estimated_seconds: number;
    errors: number;
    warnings: number;
  };
  issues: VideoPlanIssue[];
  /** Problems that stop approval; absent on plans written before the check existed. */
  blocking?: VideoPlanIssue[];
  rounds: { round: number; errors: number; warnings: number }[];
}

export interface VideoPlan {
  title: string;
  summary?: string;
  estimated_seconds?: number;
  /** The curriculum the script was aligned to; absent when the chapter has none linked. */
  curriculum?: { name: string; outcome_count: number; document_used: boolean } | null;
  level?: { grade: number; avg_sentence_words: number };
  concepts?: Record<string, string>;
  outcomes?: Record<string, string>;
  validation?: VideoPlanValidation;
  verification?: VideoPlanVerification;
  /** Scenes whose narration was edited since it was last approved, with the approved text ("from"). */
  revision?: { scenes: Record<string, { from: string; at: string }>; at: string };
  scenes: VideoPlanScene[];
}

/** Signed, expiring paths (relative to the API origin) for playing a rendered video. */
export interface VideoMediaLinks {
  video: string | null;
  /** The same MP4 as an attachment (browser saves it instead of playing it). */
  download?: string | null;
  subtitles: string | null;
  srt: string | null;
  poster: string | null;
}

export interface VideoProjectDetail extends VideoProjectSummary {
  plan: VideoPlan | null;
  media: VideoMediaLinks;
}

export interface VideoHistoryResult {
  backendReady: boolean;
  /** Whether the server has ffmpeg, i.e. can render the MP4 at all. */
  renderAvailable?: boolean;
  /** Whether the experimental Cinematic 3D style is enabled on the server. */
  cinematic3dEnabled?: boolean;
  /** Visual styles the server renders with the new scene engine (empty while its flag is off). */
  visualEngineV2Styles?: string[];
  notice: string | null;
  projects: VideoProjectSummary[];
}

export type VideoWorkflowStep = 1 | 2 | 3 | 4 | 5 | 6;

export const VIDEO_WORKFLOW_STEPS: ReadonlyArray<{ step: VideoWorkflowStep; label: string; shortLabel: string }> = [
  { step: 1, label: 'Configure', shortLabel: 'Configure' },
  { step: 2, label: 'Generate Plan', shortLabel: 'Plan' },
  { step: 3, label: 'Review & Approve', shortLabel: 'Approve Plan' },
  { step: 4, label: 'Generate Video', shortLabel: 'Render' },
  { step: 5, label: 'Preview & Scenes', shortLabel: 'Preview' },
  { step: 6, label: 'Approve & Publish', shortLabel: 'Publish' },
];

