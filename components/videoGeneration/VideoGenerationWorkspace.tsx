'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Film, Layers } from 'lucide-react';
import type { Chapter } from '@/app/course-master/data/chapters';
import { isActiveVideoGeneration } from '@/lib/videoGeneration/readiness';
import {
  discardVideoProject,
  fetchChapterVideoHistory,
  generateVideoPlan,
  loadChapterSourceReadiness,
} from '@/lib/videoGeneration/api';
import {
  DEFAULT_VIDEO_CONFIG,
  type ChapterSourceReadiness,
  type VideoGenerationConfig,
  type VideoHistoryResult,
} from '@/lib/videoGeneration/types';
import { OfflineModeSwitch } from './offline/offline-mode-switch';
import { SourceReadinessPanel } from './SourceReadinessPanel';
import { VideoConfigStep } from './VideoConfigStep';
import { VideoHistoryPanel } from './VideoHistoryPanel';
import { VideoProjectStep } from './VideoProjectStep';

interface VideoGenerationWorkspaceProps {
  chapter: Chapter;
  subjectId: string;
  standardId?: string;
  subInstituteId: number;
  subjectLabel: string;
  standardLabel: string;
  curriculumLabel?: string;
  canCreate: boolean;
  onOpenClassroomVideos?: () => void;
}

/**
 * Centralized Video Generation workspace inside Teacher Workspace.
 * Keyed by `chapter.id` at the mount site so switching chapters cleanly resets
 * state and aborts any in-flight requests from the previous chapter.
 */
export function VideoGenerationWorkspace({
  chapter,
  subjectId,
  standardId,
  subInstituteId,
  subjectLabel,
  standardLabel,
  curriculumLabel,
  canCreate,
  onOpenClassroomVideos,
}: VideoGenerationWorkspaceProps) {
  const [mode, setMode] = useState<'overview' | 'configure' | 'project'>('overview');
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  // After a refresh the screen reopens work that is still running, once; later the teacher can go back to the overview freely.
  const resumedRef = useRef(false);
  const [config, setConfig] = useState<VideoGenerationConfig>({ ...DEFAULT_VIDEO_CONFIG });

  const [readiness, setReadiness] = useState<ChapterSourceReadiness | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);
  const [readinessError, setReadinessError] = useState<string | null>(null);

  const [history, setHistory] = useState<VideoHistoryResult | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    loadChapterSourceReadiness({
      chapter,
      subjectId,
      standardId,
      subInstituteId,
      signal: controller.signal,
    })
      .then((report) => {
        if (!controller.signal.aborted) {
          setReadiness(report);
          setReadinessError(null);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setReadinessError(error instanceof Error ? error.message : 'Failed to load chapter sources.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setReadinessLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [chapter, subjectId, standardId, subInstituteId, refreshTick]);

  // History is separate so a running video job can refresh it without reloading every chapter source.
  useEffect(() => {
    const controller = new AbortController();

    fetchChapterVideoHistory(chapter.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setHistory(result);
          const running = result.projects.find((project) => isActiveVideoGeneration(project.status));
          if (running && !resumedRef.current) {
            resumedRef.current = true;
            setActiveProjectId(running.id);
            setMode('project');
          }
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setHistoryLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [chapter.id, refreshTick, historyTick]);

  const handleRefresh = useCallback(() => {
    setReadinessLoading(true);
    setReadinessError(null);
    setHistoryLoading(true);
    setRefreshTick((tick) => tick + 1);
  }, []);

  const refreshHistory = useCallback(() => setHistoryTick((tick) => tick + 1), []);

  const openProject = useCallback((projectId: number) => {
    setActiveProjectId(projectId);
    setMode('project');
  }, []);

  const handleGeneratePlan = useCallback(async () => {
    setGenerating(true);
    setGenerateError(null);
    try {
      const created = await generateVideoPlan(chapter.id, config);
      refreshHistory();
      openProject(created.id);
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Couldn't start the video plan. Please try again.");
    } finally {
      setGenerating(false);
    }
  }, [chapter.id, config, openProject, refreshHistory]);

  const handleDiscard = useCallback(
    async (projectId: number) => {
      try {
        await discardVideoProject(projectId);
      } catch (error) {
        setGenerateError(error instanceof Error ? error.message : "Couldn't delete this video draft.");
      } finally {
        refreshHistory();
      }
    },
    [refreshHistory]
  );

  return (
    <div className="space-y-6" data-testid="video-generation-workspace">
      {/* Inherited chapter context banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
              <Film size={12} />
              Video Generation
            </span>
            <span>{standardLabel}</span>
            <span>·</span>
            <span>{subjectLabel}</span>
            {curriculumLabel ? (
              <>
                <span>·</span>
                <span>{curriculumLabel}</span>
              </>
            ) : null}
          </div>
          <h2 className="truncate text-lg font-bold text-slate-900">
            Chapter {chapter.number} · {chapter.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-700">
            <Layers size={13} />
            {chapter.topics?.length ?? 0} topics
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium text-slate-700">
            <BookOpen size={13} />
            {chapter.concepts?.length ?? 0} concepts
          </span>
        </div>
      </div>

      <OfflineModeSwitch chapterId={chapter.id} canCreate={canCreate}>
        {mode === 'overview' ? (
          <>
            <SourceReadinessPanel
              readiness={readiness}
              loading={readinessLoading}
              error={readinessError}
              onRefresh={handleRefresh}
            />
            <VideoHistoryPanel
              chapterTitle={chapter.title}
              history={history}
              loading={historyLoading}
              existingClassroomVideoCount={readiness?.existingClassroomVideoCount ?? 0}
              canCreate={canCreate}
              onStartNewVideo={() => {
                setGenerateError(null);
                setMode('configure');
              }}
              onOpenProject={openProject}
              onDiscardProject={handleDiscard}
              actionError={generateError}
              onOpenClassroomVideos={onOpenClassroomVideos}
            />
          </>
        ) : mode === 'project' && activeProjectId !== null ? (
          <VideoProjectStep
            key={activeProjectId}
            projectId={activeProjectId}
            renderAvailable={history?.renderAvailable ?? false}
            canCreate={canCreate}
            onBack={() => setMode('overview')}
            onChanged={refreshHistory}
            onOpenProject={openProject}
            onOpenClassroomVideos={onOpenClassroomVideos}
          />
        ) : (
          <VideoConfigStep
            chapterTitle={chapter.title}
            standardLabel={standardLabel}
            subjectLabel={subjectLabel}
            config={config}
            readiness={readiness}
            backendReady={history?.backendReady ?? false}
            cinematic3dEnabled={history?.cinematic3dEnabled ?? false}
            visualEngineV2Styles={history?.visualEngineV2Styles ?? []}
            onChange={setConfig}
            onResetDefaults={() => setConfig({ ...DEFAULT_VIDEO_CONFIG })}
            onBackToOverview={() => setMode('overview')}
            onGeneratePlan={handleGeneratePlan}
            generating={generating}
            error={generateError}
          />
        )}
      </OfflineModeSwitch>
    </div>
  );
}

