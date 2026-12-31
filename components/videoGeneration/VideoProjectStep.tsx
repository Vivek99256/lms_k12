'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Download, Film, Loader2, RefreshCw, Rocket, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  approveVideoPlan,
  discardVideoProject,
  generateVideoPlan,
  fetchVideoProject,
  publishVideoProject,
  reopenVideoPlan,
  retryVideoPlan,
  reviseVideoPlan,
  saveVideoPlan,
  startVideoRender,
  unpublishVideoProject,
  videoMediaUrl,
} from '@/lib/videoGeneration/api';
import { isActiveVideoGeneration, statusLabelForVideoProject } from '@/lib/videoGeneration/readiness';
import {
  VIDEO_VOICE_OPTIONS,
  VIDEO_WORKFLOW_STEPS,
  type VideoPlan,
  type VideoProjectDetail,
  type VideoWorkflowStep,
} from '@/lib/videoGeneration/types';

export interface VideoProjectStepProps {
  projectId: number;
  renderAvailable: boolean;
  canCreate: boolean;
  onBack: () => void;
  /** Called after anything that changes a project, so the history list refreshes. */
  onChanged: () => void;
  onOpenClassroomVideos?: () => void;
  /** Opens another project (the new version a regeneration creates). */
  onOpenProject?: (projectId: number) => void;
}

const POLL_MS = 3000;

function currentStep(project: VideoProjectDetail): VideoWorkflowStep {
  switch (project.status) {
    case 'plan_queued':
      return 2;
    case 'plan_ready':
      return 3;
    case 'plan_approved':
    case 'render_queued':
    case 'rendering':
      return 4;
    case 'ready':
      return 5;
    case 'published':
    case 'unpublished':
      return 6;
    case 'failed':
      return project.failedStage === 'plan' ? 2 : 4;
  }
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '—';
  return `${Math.floor(seconds / 60)}m ${String(Math.round(seconds % 60)).padStart(2, '0')}s`;
}

function wordCount(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
}

/**
 * Steps 2–6 of the Video Generation workflow for ONE project: plan progress, plan review and approval, render
 * progress, preview, and publish. The server owns the status; this screen polls it while a background job runs.
 */
export function VideoProjectStep({
  projectId,
  renderAvailable,
  canCreate,
  onBack,
  onChanged,
  onOpenClassroomVideos,
  onOpenProject,
}: VideoProjectStepProps) {
  const [project, setProject] = useState<VideoProjectDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The teacher's unsaved edits to the plan; null = nothing edited.
  const [draft, setDraft] = useState<VideoPlan | null>(null);

  // Bumping this reloads the project (after an action, and on every poll while a background job runs).
  const [reloadTick, setReloadTick] = useState(0);
  const reload = useCallback(() => setReloadTick((tick) => tick + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    fetchVideoProject(projectId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setProject(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setLoadError(error instanceof Error ? error.message : 'Could not load this video project.');
      });
    return () => controller.abort();
  }, [projectId, reloadTick]);

  const active = project ? isActiveVideoGeneration(project.status) : false;
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(reload, POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, reload]);

  // A job that finished while the page was open changes what the history list shows.
  const status = project?.status;
  useEffect(() => {
    if (status) onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a status change should refresh the list
  }, [status]);

  const run = useCallback(
    async (label: string, action: () => Promise<unknown>) => {
      setBusy(label);
      setActionError(null);
      try {
        await action();
        setDraft(null);
        reload();
      } catch (error) {
        setActionError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
      } finally {
        setBusy(null);
      }
    },
    [reload]
  );

  const plan = draft ?? project?.plan ?? null;
  const dirty = draft !== null;

  const updateScene = (index: number, patch: { title?: string; narration?: string }) => {
    if (!plan) return;
    setDraft({ ...plan, scenes: plan.scenes.map((scene, i) => (i === index ? { ...scene, ...patch } : scene)) });
  };

  const narrationTooShort = useMemo(
    () => (plan?.scenes ?? []).some((scene) => wordCount(scene.narration) < 20 || scene.title.trim() === ''),
    [plan]
  );

  if (!project) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm" aria-busy={!loadError}>
        <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft size={13} />
          Back to chapter video overview
        </button>
        {loadError ? (
          <p role="alert" className="text-sm text-rose-800">{loadError}</p>
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 size={16} className="animate-spin" /> Loading video project…
          </div>
        )}
      </section>
    );
  }

  const step = currentStep(project);
  const failed = project.status === 'failed';
  const media = project.media;
  const videoSrc = videoMediaUrl(media.video);

  return (
    <section aria-labelledby="video-project-heading" className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <nav aria-label="Video generation steps" className="mb-6 border-b border-slate-200/80 pb-4">
        <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {VIDEO_WORKFLOW_STEPS.map((item) => {
            const done = item.step < step;
            const isCurrent = item.step === step;
            return (
              <li
                key={item.step}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  isCurrent
                    ? failed
                      ? 'border-rose-300 bg-rose-50 text-rose-800'
                      : 'border-indigo-300 bg-indigo-50 text-indigo-800'
                    : done
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      : 'border-slate-200/70 bg-slate-50/70 text-slate-500'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    isCurrent ? (failed ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white') : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {done ? <Check size={11} /> : item.step}
                </span>
                <span className="truncate">{item.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
            <ArrowLeft size={13} />
            Back to chapter video overview
          </button>
          <h3 id="video-project-heading" className="truncate text-lg font-semibold text-slate-900">
            v{project.versionNumber} · {project.title}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {statusLabelForVideoProject(project.status)}
            {project.sceneCount ? ` · ${project.sceneCount} scenes` : ''}
            {` · Voice: ${VIDEO_VOICE_OPTIONS.find((v) => v.value === project.config.voice)?.label ?? project.config.voice} (generated on the server, free)`}
            {project.durationSeconds ? ` · ${formatDuration(project.durationSeconds)}` : plan?.estimated_seconds ? ` · about ${formatDuration(plan.estimated_seconds)}` : ''}
          </p>
        </div>
      </div>

      {actionError || loadError ? (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          {actionError ?? loadError}
        </p>
      ) : null}

      {/* Background work in progress */}
      {active ? (
        <div className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-4" role="status" aria-live="polite">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-indigo-900">
            <Loader2 size={16} className="animate-spin text-indigo-600" />
            {project.status === 'plan_queued' ? 'Writing the video plan' : 'Generating the video'}
          </div>
          <p className="mt-1 text-xs text-indigo-700">{project.progressStage || 'Working in the background'}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-indigo-100" aria-hidden>
            <div className="h-full rounded-full bg-indigo-600 transition-[width] duration-500" style={{ width: `${project.progressPercent ?? 3}%` }} />
          </div>
          <p className="mt-2 text-xs text-indigo-700">
            {project.progressPercent ?? 0}% · You can leave this page. The work continues on the server.
          </p>
        </div>
      ) : null}

      {/* Failure */}
      {failed ? (
        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-4">
          <p className="text-sm font-semibold text-rose-900">
            {project.failedStage === 'plan'
              ? 'The video plan could not be written'
              : project.failedStage === 'voice'
                ? 'The voice-over could not be generated'
                : project.failedStage === 'store'
                  ? 'The video was made but could not be saved'
                  : 'The video could not be generated'}
          </p>
          <p className="mt-1 text-sm text-rose-800">{project.errorMessage || 'Something went wrong.'}</p>
          {canCreate ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                // Saving a finished video needs the database, not the render engine, so only that retry ignores renderAvailable.
                disabled={busy !== null || (project.failedStage !== 'plan' && project.failedStage !== 'store' && !renderAvailable)}
                onClick={() =>
                  run('retry', () => (project.failedStage === 'plan' ? retryVideoPlan(project.id) : startVideoRender(project.id)))
                }
                className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
              >
                {busy === 'retry' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <RefreshCw size={14} className="mr-1.5" />}
                {project.failedStage === 'plan'
                  ? 'Try again'
                  : project.failedStage === 'voice'
                    ? 'Try again (scenes already voiced are kept)'
                    : project.failedStage === 'store'
                      ? 'Save the video again (no re-rendering)'
                      : 'Try again (the voice-over is kept)'}
              </Button>
              {project.failedStage !== 'plan' ? (
                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => run('reopen', () => reopenVideoPlan(project.id))} className="rounded-xl">
                  Edit narration
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Plan review (step 3) */}
      {plan && (project.status === 'plan_ready' || project.status === 'plan_approved') ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-700">
            {project.status === 'plan_ready'
              ? 'Read the narration for each scene and edit anything that is wrong. Nothing is rendered until you approve the plan.'
              : 'Plan approved. Generate the video when you are ready.'}
          </div>

          <p className="text-xs text-slate-600">
            {plan.curriculum && plan.curriculum.outcome_count > 0
              ? `Aligned to ${plan.curriculum.name || 'the school curriculum'}: ${plan.curriculum.outcome_count} learning outcomes${plan.curriculum.document_used ? ' and the curriculum document' : ''}.`
              : 'No curriculum is linked to this chapter, so the script follows the textbook and concepts only.'}
          </p>

          {plan.revision && Object.keys(plan.revision.scenes).length > 0 ? (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="narration-revision">
              <p className="font-semibold">Narration revised in {Object.keys(plan.revision.scenes).length} scene(s)</p>
              <p className="mt-1">
                Read the marked scenes and approve the plan again. Only these scenes get a new voice-over, subtitles and timings when the video is generated; every other scene keeps its
                voice.
              </p>
            </div>
          ) : null}

          {project.status === 'plan_ready' && project.errorMessage ? (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">{project.errorMessage}</p>
          ) : null}
          {plan.validation ? (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700" data-testid="plan-validation">
              <p className="font-semibold text-slate-900">Checked before review</p>
              <p className="mt-1">
                {plan.validation.report.concepts_covered}/{plan.validation.report.concepts_total} concepts and{' '}
                {plan.validation.report.outcomes_covered}/{plan.validation.report.outcomes_total} learning outcomes covered ·{' '}
                {plan.validation.report.duplicate_concepts} repeated concepts · {plan.validation.report.ungrounded_scenes} scenes without a textbook reference ·{' '}
                {plan.validation.report.out_of_order_scenes} out of textbook order
                {plan.validation.rounds.length > 1 ? ' · issues were fixed automatically before this review' : ''}
              </p>
              {project.status === 'plan_ready' && canCreate && plan.validation.blocking?.length ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span>{plan.validation.blocking.length} problem(s) stop approval.</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy !== null || dirty}
                    onClick={() => run('revise', () => reviseVideoPlan(project.id))}
                  >
                    {busy === 'revise' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <RefreshCw size={14} className="mr-1.5" />}
                    Rewrite failing scenes
                  </Button>
                  {dirty ? <span>Save your edits first.</span> : null}
                </div>
              ) : null}
              {plan.validation.issues.length > 0 ? (
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-rose-800">
                  {plan.validation.issues.slice(0, 8).map((issue, i) => (
                    <li key={`${issue.code}-${i}`}>{issue.message}</li>
                  ))}
                  {plan.validation.issues.length > 8 ? <li>and {plan.validation.issues.length - 8} more</li> : null}
                </ul>
              ) : (
                <p className="mt-1 text-emerald-700">No open issues.</p>
              )}
            </div>
          ) : null}

          {plan.verification ? (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700" data-testid="plan-verification">
              <p className="font-semibold text-slate-900">Facts checked against the textbook</p>
              <p className="mt-1">
                {plan.verification.summary.claims} claims: {plan.verification.summary.supported} supported by a textbook quote,{' '}
                {plan.verification.summary.extension} everyday examples (not in the textbook),{' '}
                <span className={plan.verification.summary.unverified + plan.verification.summary.unsupported > 0 ? 'font-semibold text-rose-800' : ''}>
                  {plan.verification.summary.unverified} could not be verified, {plan.verification.summary.unsupported} not supported
                </span>
                . Please read the highlighted scenes.
              </p>
              {(plan.verification.summary.scenes_unchecked ?? 0) > 0 ? (
                <p className="mt-1 font-semibold text-rose-800">
                  {plan.verification.summary.scenes_unchecked} scene(s) have not been fact-checked yet. Read them closely.
                </p>
              ) : null}
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-slate-600">
                {plan.verification.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {project.status === 'plan_ready' ? (
            <div className="space-y-1.5">
              <label htmlFor="vg-plan-title" className="text-xs font-semibold uppercase tracking-wide text-slate-500">Video title</label>
              <Input
                id="vg-plan-title"
                value={plan.title}
                maxLength={200}
                onChange={(event) => setDraft({ ...plan, title: event.target.value })}
                className="rounded-xl border-slate-200"
              />
            </div>
          ) : null}

          <ol className="space-y-3">
            {plan.scenes.map((scene, index) => {
              const editable = project.status === 'plan_ready' && canCreate;
              const words = wordCount(scene.narration);
              return (
                <li key={scene.id} className="rounded-xl border border-slate-200/80 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Scene {index + 1}</span>
                    {scene.narration_revised ? (
                      <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Revised narration</span>
                    ) : null}
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                      {scene.layout === 'flow' ? 'Step diagram' : scene.layout === 'title' ? 'Title' : scene.layout === 'summary' ? 'Summary' : 'Key points'}
                    </span>
                    <span className="text-xs text-slate-500">{words} words · about {Math.max(1, Math.round(words / 2.3))}s</span>
                  </div>
                  {editable ? (
                    <>
                      <Input
                        aria-label={`Scene ${index + 1} title`}
                        value={scene.title}
                        maxLength={120}
                        onChange={(event) => updateScene(index, { title: event.target.value })}
                        className="mt-3 rounded-xl border-slate-200 font-medium"
                      />
                      <Textarea
                        aria-label={`Scene ${index + 1} narration`}
                        value={scene.narration}
                        maxLength={2500}
                        onChange={(event) => updateScene(index, { narration: event.target.value })}
                        className="mt-2 min-h-24 rounded-xl border-slate-200 text-sm"
                      />
                    </>
                  ) : (
                    <>
                      <h4 className="mt-2 text-sm font-semibold text-slate-900">{scene.title}</h4>
                      <p className="mt-1 text-sm leading-6 text-slate-700">{scene.narration}</p>
                    </>
                  )}
                  {scene.visual ? (
                    <details className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <summary className="cursor-pointer font-medium text-slate-800">
                        Visual, voice and sources · {scene.visual.template.replace(/_/g, ' ')}
                      </summary>
                      <dl className="mt-2 space-y-1.5">
                        <div>
                          <dt className="font-semibold">Concepts and outcomes</dt>
                          <dd>
                            {(scene.concept_ids ?? []).map((id) => plan.concepts?.[String(id)] ?? id).join(', ') || 'Introduction or recap'}
                            {scene.outcome_codes && scene.outcome_codes.length > 0 ? ` · ${scene.outcome_codes.join(', ')}` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold">What the learner sees</dt>
                          <dd>{scene.visual.description}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold">Animation, sentence by sentence</dt>
                          <dd>
                            <ol className="list-decimal pl-4">
                              {scene.visual.animation_sequence.map((beat, i) => (
                                <li key={i}>Sentence {beat.at_sentence}: {beat.action}</li>
                              ))}
                            </ol>
                          </dd>
                        </div>
                        {scene.voice_direction ? (
                          <div>
                            <dt className="font-semibold">Voice</dt>
                            <dd>
                              {scene.voice_direction.pace} pace, {scene.voice_direction.tone}
                              {scene.voice_direction.emphasis.length > 0 ? ` · stress: ${scene.voice_direction.emphasis.join(', ')}` : ''}
                            </dd>
                          </div>
                        ) : null}
                        {scene.source_refs && scene.source_refs.length > 0 ? (
                          <div>
                            <dt className="font-semibold">Textbook source</dt>
                            <dd className="italic">“{scene.source_refs[0].quote}”</dd>
                          </div>
                        ) : null}
                        {(plan.verification?.scenes[scene.id]?.claims ?? []).some((c) => c.verdict === 'unsupported' || c.verdict === 'unverified') ? (
                          <div>
                            <dt className="font-semibold text-rose-800">Check these claims</dt>
                            <dd>
                              <ul className="list-disc pl-4">
                                {(plan.verification?.scenes[scene.id]?.claims ?? [])
                                  .filter((c) => c.verdict === 'unsupported' || c.verdict === 'unverified')
                                  .map((c, i) => (
                                    <li key={i}>
                                      {c.claim} <span className="font-semibold">({c.verdict === 'unsupported' ? 'not in the textbook' : 'no textbook quote found'})</span>
                                    </li>
                                  ))}
                              </ul>
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </details>
                  ) : null}
                  {scene.key_points.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {scene.key_points.map((point) => (
                        <li key={point} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">{point}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>

          {canCreate ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-4">
              <div className="text-xs text-slate-600">
                {narrationTooShort && project.status === 'plan_ready' ? 'Every scene needs a title and at least 20 words of narration.' : null}
                {!renderAvailable ? 'The video engine is not ready on this server, so the video cannot be generated yet. Reload the page; if this stays, ask your administrator.' : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => {
                    if (!window.confirm('Write a new plan for this chapter with the same settings? This one stays in the version history.')) return;
                    void run('regen', async () => {
                      const created = await generateVideoPlan(String(project.chapterId), project.config);
                      onChanged();
                      onOpenProject?.(created.id);
                    });
                  }}
                  className="rounded-xl"
                >
                  {busy === 'regen' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <RefreshCw size={14} className="mr-1.5" />}
                  Regenerate plan
                </Button>
                {project.status === 'plan_ready' ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!dirty || busy !== null || narrationTooShort}
                      onClick={() => plan && run('save', () => saveVideoPlan(project.id, plan))}
                      className="rounded-xl"
                    >
                      {busy === 'save' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Save size={14} className="mr-1.5" />}
                      Save changes
                    </Button>
                    <Button
                      type="button"
                      disabled={busy !== null || narrationTooShort}
                      onClick={() =>
                        run('approve', async () => {
                          if (plan && dirty) await saveVideoPlan(project.id, plan);
                          await approveVideoPlan(project.id);
                        })
                      }
                      className="rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      {busy === 'approve' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Check size={14} className="mr-1.5" />}
                      Approve plan
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    disabled={busy !== null || !renderAvailable}
                    onClick={() => run('render', () => startVideoRender(project.id))}
                    className="rounded-xl bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    {busy === 'render' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Film size={14} className="mr-1.5" />}
                    Generate video
                  </Button>
                )}
                {project.status === 'plan_approved' ? (
                  <Button type="button" variant="outline" disabled={busy !== null} onClick={() => run('reopen', () => reopenVideoPlan(project.id))} className="rounded-xl">
                    {busy === 'reopen' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : null}
                    Edit narration
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Preview and publish (steps 5–6) */}
      {videoSrc && (project.status === 'ready' || project.status === 'published' || project.status === 'unpublished') ? (
        <div className="mt-5 space-y-4">
          <video
            key={videoSrc}
            controls
            preload="metadata"
            crossOrigin="anonymous"
            poster={videoMediaUrl(media.poster)}
            className="aspect-video w-full rounded-xl border border-slate-200 bg-black"
          >
            <source src={videoSrc} type="video/mp4" />
            {media.subtitles ? (
              <track kind="subtitles" src={videoMediaUrl(media.subtitles)} srcLang="en" label="English (India)" default />
            ) : null}
          </video>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              {media.download ? (
                <a href={videoMediaUrl(media.download)} download="chapter-video.mp4" className="inline-flex items-center gap-1.5 font-medium text-indigo-700 hover:underline">
                  <Download size={13} /> Download video (MP4)
                </a>
              ) : null}
              {media.srt ? (
                <a href={videoMediaUrl(media.srt)} className="inline-flex items-center gap-1.5 font-medium text-indigo-700 hover:underline">
                  <Download size={13} /> Subtitles (SRT)
                </a>
              ) : null}
              {project.status === 'published' && onOpenClassroomVideos ? (
                <button type="button" onClick={onOpenClassroomVideos} className="font-medium text-indigo-700 hover:underline">
                  View in classroom videos
                </button>
              ) : null}
            </div>

            {canCreate ? (
              <div className="flex flex-wrap gap-2">
                {project.status === 'published' ? (
                  <Button type="button" variant="outline" disabled={busy !== null} onClick={() => run('unpublish', () => unpublishVideoProject(project.id))} className="rounded-xl">
                    {busy === 'unpublish' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : null}
                    Unpublish
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => run('discard', async () => { await discardVideoProject(project.id); onBack(); })}
                      className="rounded-xl text-rose-700"
                    >
                      <Trash2 size={14} className="mr-1.5" />
                      Discard
                    </Button>
                    <Button type="button" disabled={busy !== null} onClick={() => run('publish', () => publishVideoProject(project.id))} className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">
                      {busy === 'publish' ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Rocket size={14} className="mr-1.5" />}
                      Approve and publish
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
