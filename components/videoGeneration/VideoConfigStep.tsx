'use client';

import { ArrowLeft, Check, Info, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  DEFAULT_VIDEO_CONFIG,
  VIDEO_DURATION_OPTIONS,
  VIDEO_LANGUAGE_OPTIONS,
  VIDEO_TONE_OPTIONS,
  VIDEO_TYPE_OPTIONS,
  VIDEO_VISUAL_STYLE_OPTIONS,
  VIDEO_CINEMATIC_3D_OPTION,
  VIDEO_VOICE_OPTIONS,
  VIDEO_WORKFLOW_STEPS,
  type ChapterSourceReadiness,
  type VideoDurationMode,
  type VideoGenerationConfig,
  type VideoLanguage,
  type VideoNarrationTone,
  type VideoType,
  type VideoVisualStyle,
  type VideoVoiceProfile,
} from '@/lib/videoGeneration/types';

interface VideoConfigStepProps {
  chapterTitle: string;
  standardLabel: string;
  subjectLabel: string;
  config: VideoGenerationConfig;
  readiness: ChapterSourceReadiness | null;
  backendReady: boolean;
  cinematic3dEnabled?: boolean;
  /** Styles the server draws with the new scene engine; solved examples and practice questions apply only to those. */
  visualEngineV2Styles?: string[];
  onChange: (next: VideoGenerationConfig) => void;
  onResetDefaults: () => void;
  onBackToOverview: () => void;
  onGeneratePlan: () => void;
  generating: boolean;
  error: string | null;
}

function labelOf<T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T): string {
  return options.find((opt) => opt.value === value)?.label ?? value;
}

/**
 * Step 1 configuration surface inside the 6-step Video Generation workflow.
 * Inherits the active chapter context without adding duplicate selectors.
 */
export function VideoConfigStep({
  chapterTitle,
  standardLabel,
  subjectLabel,
  config,
  readiness,
  backendReady,
  cinematic3dEnabled = false,
  visualEngineV2Styles = [],
  onChange,
  onResetDefaults,
  onBackToOverview,
  onGeneratePlan,
  generating,
  error,
}: VideoConfigStepProps) {
  const insufficientSources = readiness?.overallStatus === 'insufficient';
  const usesSceneEngine = visualEngineV2Styles.includes(config.visualStyle);
  const styleOptions = cinematic3dEnabled ? [...VIDEO_VISUAL_STYLE_OPTIONS, VIDEO_CINEMATIC_3D_OPTION] : VIDEO_VISUAL_STYLE_OPTIONS;

  return (
    <section
      aria-labelledby="video-config-heading"
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      {/* 6-step workflow indicator */}
      <nav aria-label="Video generation steps" className="mb-6 border-b border-slate-200/80 pb-4">
        <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {VIDEO_WORKFLOW_STEPS.map((item) => {
            const isCurrent = item.step === 1;
            return (
              <li
                key={item.step}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  isCurrent
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200/70 bg-slate-50/70 text-slate-500'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    isCurrent ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isCurrent ? item.step : item.step}
                </span>
                <span className="truncate">{item.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBackToOverview}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft size={13} />
            Back to chapter video overview
          </button>
          <h3 id="video-config-heading" className="text-lg font-semibold text-slate-900">
            Step 1 — Configure chapter video
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Inherited target: <span className="font-medium text-slate-900">{standardLabel}</span> ·{' '}
            <span className="font-medium text-slate-900">{subjectLabel}</span> ·{' '}
            <span className="font-medium text-slate-900">{chapterTitle}</span>
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onResetDefaults}
          className="rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw size={13} className="mr-1.5" />
          Reset defaults
        </Button>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="vg-video-type" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Video type
          </Label>
          <Select
            value={config.videoType}
            onValueChange={(value) => {
              if (value) onChange({ ...config, videoType: value as VideoType });
            }}
          >
            <SelectTrigger id="vg-video-type" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf(VIDEO_TYPE_OPTIONS, config.videoType)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VIDEO_TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vg-language" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Language
          </Label>
          <Select
            value={config.language}
            onValueChange={(value) => {
              if (value) onChange({ ...config, language: value as VideoLanguage });
            }}
          >
            <SelectTrigger id="vg-language" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf(VIDEO_LANGUAGE_OPTIONS, config.language)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VIDEO_LANGUAGE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vg-duration" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Duration
          </Label>
          <Select
            value={config.durationMode}
            onValueChange={(value) => {
              if (value) onChange({ ...config, durationMode: value as VideoDurationMode });
            }}
          >
            <SelectTrigger id="vg-duration" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf(VIDEO_DURATION_OPTIONS, config.durationMode)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VIDEO_DURATION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {readiness && config.durationMode === 'auto' ? (
            <p className="text-[11px] text-slate-500">{readiness.complexityDurationLabel}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vg-visual-style" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Visual style
          </Label>
          <Select
            value={config.visualStyle}
            onValueChange={(value) => {
              if (value) onChange({ ...config, visualStyle: value as VideoVisualStyle });
            }}
          >
            <SelectTrigger id="vg-visual-style" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf([...VIDEO_VISUAL_STYLE_OPTIONS, VIDEO_CINEMATIC_3D_OPTION], config.visualStyle)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {styleOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {config.visualStyle === 'cinematic_3d_experimental' ? (
            <p className="text-[11px] text-slate-500">
              Experimental. Planned like the cinematic style; 3D scene rendering is still being built, so the video may look like the cinematic style for now.
            </p>
          ) : null}
          {config.visualStyle === 'cinematic_video_explanation' ? (
            <p className="text-[11px] text-slate-500">
              Immersive, chapter-grounded scenes with cinematic camera movement and lighting.
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vg-voice" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Voice
          </Label>
          <Select
            value={config.voice}
            onValueChange={(value) => {
              if (value) onChange({ ...config, voice: value as VideoVoiceProfile });
            }}
          >
            <SelectTrigger id="vg-voice" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf(VIDEO_VOICE_OPTIONS, config.voice)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VIDEO_VOICE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="vg-tone" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Narration tone
          </Label>
          <Select
            value={config.narrationTone}
            onValueChange={(value) => {
              if (value) onChange({ ...config, narrationTone: value as VideoNarrationTone });
            }}
          >
            <SelectTrigger id="vg-tone" className="h-11 rounded-xl border-slate-200 bg-white text-sm text-slate-900">
              <SelectValue>{labelOf(VIDEO_TONE_OPTIONS, config.narrationTone)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VIDEO_TONE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label
          htmlFor="vg-subtitles"
          className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900">Subtitles</p>
            <p className="text-xs text-slate-600">Generate synchronized Indian English WebVTT and SRT subtitles.</p>
          </div>
          <Switch
            id="vg-subtitles"
            checked={config.subtitlesEnabled}
            onChange={(event) => onChange({ ...config, subtitlesEnabled: event.target.checked })}
          />
        </label>

        <label
          htmlFor="vg-examples"
          className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3"
        >
          <div>
            <p className="text-sm font-semibold text-slate-900">Real-life examples</p>
            <p className="text-xs text-slate-600">Include familiar Indian classroom and everyday examples grounded in chapter concepts.</p>
          </div>
          <Switch
            id="vg-examples"
            checked={config.realLifeExamplesEnabled}
            onChange={(event) => onChange({ ...config, realLifeExamplesEnabled: event.target.checked })}
          />
        </label>

        {usesSceneEngine ? (
          <>
            <label
              htmlFor="vg-solved-examples"
              className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">Solved examples</p>
                <p className="text-xs text-slate-600">Add step-by-step solved examples after each major topic.</p>
              </div>
              <Switch
                id="vg-solved-examples"
                checked={config.solvedExamplesEnabled !== false}
                onChange={(event) => onChange({ ...config, solvedExamplesEnabled: event.target.checked })}
              />
            </label>

            <label
              htmlFor="vg-practice-questions"
              className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">Practice questions</p>
                <p className="text-xs text-slate-600">Pause for a practice question, then reveal the answer step by step.</p>
              </div>
              <Switch
                id="vg-practice-questions"
                checked={config.practiceQuestionsEnabled !== false}
                onChange={(event) => onChange({ ...config, practiceQuestionsEnabled: event.target.checked })}
              />
            </label>
          </>
        ) : null}
      </div>

      <div className="mt-5 space-y-1.5">
        <Label htmlFor="vg-teacher-notes" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Teacher guidance notes (optional)
        </Label>
        <Textarea
          id="vg-teacher-notes"
          value={config.teacherNotes ?? ''}
          onChange={(event) => onChange({ ...config, teacherNotes: event.target.value })}
          placeholder="Optional emphasis notes, e.g. slow down on definitions or highlight textbook Activity 1.2."
          className="min-h-20 rounded-xl border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400"
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-4">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          {backendReady ? (
            <>
              <Check size={14} className="text-emerald-600" />
              <span>Plan generation will require your review before rendering starts.</span>
            </>
          ) : (
            <>
              <Info size={14} className="text-indigo-600" />
              <span>
                The video service is not reachable on this server (defaults: {DEFAULT_VIDEO_CONFIG.language}, 1920×1080 16:9).
              </span>
            </>
          )}
        </div>

        <Button
          type="button"
          onClick={onGeneratePlan}
          disabled={!backendReady || insufficientSources || generating}
          title={
            !backendReady
              ? 'The video service is not reachable on this server'
              : insufficientSources
                ? 'Chapter lacks textbook and concept sources'
                : undefined
          }
          className="rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {generating ? <Loader2 size={15} className="mr-1.5 animate-spin" /> : <Sparkles size={15} className="mr-1.5" />}
          {generating ? 'Starting…' : 'Generate video plan'}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
    </section>
  );
}

