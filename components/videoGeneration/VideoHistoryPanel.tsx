'use client';

import {
  AlertCircle,
  Clock,
  ExternalLink,
  Film,
  Loader2,
  PencilLine,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  canDeleteVideoDraft,
  isActiveVideoGeneration,
  statusLabelForVideoProject,
} from '@/lib/videoGeneration/readiness';
import type { VideoHistoryResult, VideoProjectStatus, VideoProjectSummary } from '@/lib/videoGeneration/types';

interface VideoHistoryPanelProps {
  chapterTitle: string;
  history: VideoHistoryResult | null;
  loading: boolean;
  existingClassroomVideoCount: number;
  canCreate: boolean;
  onStartNewVideo: () => void;
  onOpenProject: (projectId: number) => void;
  onDiscardProject: (projectId: number) => void;
  /** A failed action from the screen (for example a refused delete). */
  actionError?: string | null;
  onOpenClassroomVideos?: () => void;
}

const STATUS_STYLE: Record<VideoProjectStatus, string> = {
  plan_queued: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  plan_ready: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  plan_approved: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  render_queued: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  rendering: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  ready: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  published: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300',
  unpublished: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300',
  failed: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
};

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Displays chapter-scoped video version history, active job progress, and
 * links to any videos already published in Classroom Resources.
 */
export function VideoHistoryPanel({
  chapterTitle,
  history,
  loading,
  existingClassroomVideoCount,
  canCreate,
  onStartNewVideo,
  onOpenProject,
  onDiscardProject,
  actionError,
  onOpenClassroomVideos,
}: VideoHistoryPanelProps) {
  const projects: VideoProjectSummary[] = history?.projects ?? [];
  const activeProject = projects.find((project) => isActiveVideoGeneration(project.status)) ?? null;

  return (
    <section
      aria-labelledby="video-history-heading"
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="video-history-heading" className="text-base font-semibold text-slate-900">
            Chapter video history & versions
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Versions generated for <span className="font-medium text-slate-900">{chapterTitle}</span>. New versions never overwrite existing drafts or published videos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {existingClassroomVideoCount > 0 && onOpenClassroomVideos ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenClassroomVideos}
              className="rounded-xl border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink size={14} className="mr-1.5" />
              Classroom videos ({existingClassroomVideoCount})
            </Button>
          ) : null}

          <Button
            type="button"
            onClick={onStartNewVideo}
            disabled={!canCreate}
            className="rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={15} className="mr-1.5" />
            New video
          </Button>
        </div>
      </div>

      {activeProject ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-sm text-indigo-900">
          <div className="flex items-center gap-2.5">
            <Loader2 size={16} className="animate-spin text-indigo-600" />
            <div>
              <p className="font-semibold">
                v{activeProject.versionNumber} · {activeProject.title} — {statusLabelForVideoProject(activeProject.status)}
              </p>
              <p className="text-xs text-indigo-700">
                {activeProject.progressStage || 'Background job active'}
                {activeProject.progressPercent != null ? ` (${activeProject.progressPercent}%)` : ''}
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenProject(activeProject.id)} className="rounded-lg border-indigo-200 bg-white text-xs text-indigo-800">
            View progress
          </Button>
        </div>
      ) : null}

      {actionError ? (
        <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
          {actionError}
        </p>
      ) : null}

      {history?.notice ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-slate-500" />
          <span>{history.notice}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-4 space-y-2.5">
          {[1, 2].map((row) => (
            <div key={row} className="h-16 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200">
            <Film size={20} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">No generated video versions for this chapter yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-600">
            Click <span className="font-semibold text-slate-800">New video</span> to configure language, voice, visual style, and duration defaults for this chapter.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80">
          {projects.map((project) => (
            <div
              key={project.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    v{project.versionNumber}
                  </span>
                  <h4 className="truncate text-sm font-semibold text-slate-900">{project.title}</h4>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[project.status]}`}>
                    {statusLabelForVideoProject(project.status)}
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} />
                    {formatDuration(project.durationSeconds)}
                  </span>
                  {project.sceneCount != null ? <span>{project.sceneCount} scenes</span> : null}
                  <span>Updated {project.updatedAt.split('T')[0]}</span>
                </p>
                {project.errorMessage ? (
                  <p className="text-xs text-rose-700">{project.errorMessage}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {project.status === 'ready' || project.status === 'published' || project.status === 'unpublished' ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => onOpenProject(project.id)} className="rounded-lg text-xs">
                    <Play size={13} className="mr-1" />
                    Preview
                  </Button>
                ) : null}
                {project.status === 'plan_ready' || project.status === 'plan_approved' ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => onOpenProject(project.id)} className="rounded-lg text-xs">
                    <PencilLine size={13} className="mr-1" />
                    {project.status === 'plan_ready' ? 'Review plan' : 'Generate video'}
                  </Button>
                ) : null}
                {project.status === 'failed' ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => onOpenProject(project.id)} className="rounded-lg text-xs">
                    <RefreshCw size={13} className="mr-1" />
                    Retry
                  </Button>
                ) : null}
                {canDeleteVideoDraft(project.status) && canCreate ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDiscardProject(project.id)}
                    aria-label={`Delete version ${project.versionNumber}`}
                    className="rounded-lg text-xs text-rose-700"
                  >
                    <Trash2 size={13} className="mr-1" />
                    Delete
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

