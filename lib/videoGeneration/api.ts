import { API_BASE_URL } from '@/app/components/utils/api_url';
import {
  fetchChapterContent,
  fetchSemanticIntelligenceResult,
  type Chapter,
} from '@/app/course-master/data/chapters';
import { fetchCoherenceMap } from '@/app/course-master/data/coherenceMap';
import { fetchCurriculumData, getCurriculumSession } from '@/app/course-master/data/curriculum';
import { buildSessionContext } from '@/lib/erp-client';
import { assessChapterSourceReadiness } from './readiness';
import type {
  ChapterSourceReadiness,
  VideoGenerationConfig,
  VideoHistoryResult,
  VideoPlan,
  VideoProjectDetail,
  VideoProjectSummary,
} from './types';

export interface LoadChapterReadinessParams {
  chapter: Chapter;
  subjectId: string;
  standardId?: string;
  subInstituteId: number;
  signal?: AbortSignal;
}

/**
 * Fetches all grounded LMS sources for the active chapter in parallel and
 * aggregates a verified ChapterSourceReadiness report. Aborted requests exit
 * cleanly so switching chapters never surfaces stale chapter data.
 */
export async function loadChapterSourceReadiness(
  params: LoadChapterReadinessParams
): Promise<ChapterSourceReadiness> {
  const { chapter, subjectId, standardId, subInstituteId, signal } = params;
  const curriculumSession = getCurriculumSession();
  const isNumericChapter = /^\d+$/.test(chapter.id);

  const [curriculumRes, semanticRes, coherenceRes, contentRes] = await Promise.allSettled([
    curriculumSession && subjectId
      ? fetchCurriculumData(curriculumSession, subjectId, standardId)
      : Promise.resolve(null),
    isNumericChapter
      ? fetchSemanticIntelligenceResult(chapter.id, { signal })
      : Promise.resolve(null),
    curriculumSession && subjectId && standardId
      ? fetchCoherenceMap(curriculumSession, subjectId, standardId)
      : Promise.resolve(null),
    isNumericChapter && subInstituteId > 0
      ? fetchChapterContent(Number(chapter.id), subInstituteId)
      : Promise.resolve(null),
  ]);

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  return assessChapterSourceReadiness({
    chapter,
    curriculum: curriculumRes.status === 'fulfilled' ? curriculumRes.value : null,
    curriculumFailed: curriculumRes.status === 'rejected',
    semantic: semanticRes.status === 'fulfilled' ? semanticRes.value : null,
    semanticFailed: semanticRes.status === 'rejected',
    coherenceMap: coherenceRes.status === 'fulfilled' ? coherenceRes.value : null,
    coherenceFailed: coherenceRes.status === 'rejected',
    contentCategories:
      contentRes.status === 'fulfilled' ? contentRes.value?.content_categories ?? null : null,
    contentFailed: contentRes.status === 'rejected',
  });
}

/**
 * Fetches version history and active job status for the selected chapter.
 * When Phase 2 backend endpoints are not yet deployed (404 / 501), returns
 * `backendReady: false` cleanly rather than inventing placeholder projects.
 */
export async function fetchChapterVideoHistory(
  chapterId: string,
  signal?: AbortSignal
): Promise<VideoHistoryResult> {
  if (!/^\d+$/.test(chapterId)) {
    return {
      backendReady: false,
      notice: 'Select a saved chapter to load video generation history.',
      projects: [],
    };
  }

  const { token } = buildSessionContext();
  if (!token) {
    return {
      backendReady: false,
      notice: 'Session token missing. Sign in again to load chapter video history.',
      projects: [],
    };
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/api/lms/video-generation/history?chapter_id=${encodeURIComponent(chapterId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal,
      }
    );

    if (res.status === 404 || res.status === 501) {
      return {
        backendReady: false,
        notice:
          'The Video Generation service is not deployed on this server yet. Ask your administrator to deploy the backend and run the video projects migration.',
        projects: [],
      };
    }

    const raw = (await res.json().catch(() => ({}))) as {
      status_code?: number;
      message?: string;
      data?: VideoProjectSummary[];
      render_available?: boolean;
      cinematic_3d_enabled?: boolean;
      visual_engine_v2?: string[];
      key_configured?: boolean;
      render_problems?: string[];
      plan_key_name?: string;
      voice_engine_ready?: boolean;
    };

    if (!res.ok || Number(raw.status_code) !== 1) {
      throw new Error(raw.message || `Couldn't load video history (${res.status}).`);
    }

    return {
      backendReady: true,
      renderAvailable: raw.render_available !== false,
      cinematic3dEnabled: raw.cinematic_3d_enabled === true,
      visualEngineV2Styles: Array.isArray(raw.visual_engine_v2) ? raw.visual_engine_v2.filter((s) => typeof s === 'string') : [],
      notice:
        raw.key_configured === false
          ? `Video generation has no Gemini provider configured yet. Ask your administrator to add an active Gemini key for ${raw.plan_key_name ?? 'Video Generation'} in AI Providers.`
          : raw.render_available === false
          ? `The server cannot render video yet: ${raw.render_problems?.[0] ?? 'the video engine is not ready'}. You can still create and approve plans.`
          : null,
      projects: Array.isArray(raw.data) ? raw.data : [],
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    return {
      backendReady: false,
      notice:
        error instanceof Error
          ? error.message
          : 'Video Generation service is not available yet.',
      projects: [],
    };
  }
}


interface VideoEnvelope<T> {
  status_code?: number;
  message?: string;
  data?: T;
}

/**
 * One call to the Laravel video-generation API. Throws an Error whose message is the server's own safe sentence
 * (the envelope's `message`), never a raw exception.
 */
async function videoRequest<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {}
): Promise<T> {
  const { token } = buildSessionContext();
  if (!token) throw new Error('Session expired. Sign in again to continue.');

  const res = await fetch(`${API_BASE_URL}/api/lms/video-generation/${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
  });
  const raw = (await res.json().catch(() => ({}))) as VideoEnvelope<T>;
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new Error(raw.message || `Video generation request failed (${res.status}).`);
  }
  return raw.data as T;
}

export function generateVideoPlan(chapterId: string, config: VideoGenerationConfig): Promise<VideoProjectSummary> {
  return videoRequest('generate-plan', { method: 'POST', body: { chapter_id: Number(chapterId), config } });
}

export function fetchVideoProject(projectId: number, signal?: AbortSignal): Promise<VideoProjectDetail> {
  return videoRequest(`projects/${projectId}`, { signal });
}

export function saveVideoPlan(projectId: number, plan: VideoPlan): Promise<VideoProjectDetail> {
  const scenes = plan.scenes.map(({ id, title, narration, key_points }) => ({ id, title, narration, key_points }));
  return videoRequest(`projects/${projectId}/plan`, { method: 'POST', body: { plan: { title: plan.title, scenes } } });
}

function projectAction<T = VideoProjectSummary>(projectId: number, action: string): Promise<T> {
  return videoRequest<T>(`projects/${projectId}/${action}`, { method: 'POST', body: {} });
}

export const approveVideoPlan = (projectId: number) => projectAction(projectId, 'approve-plan');
export const startVideoRender = (projectId: number) => projectAction(projectId, 'render');
export const retryVideoPlan = (projectId: number) => projectAction(projectId, 'retry-plan');
/** Rewrites only the scenes that fail the checks; scenes that pass are kept word for word. */
export const reviseVideoPlan = (projectId: number) => projectAction(projectId, 'revise');
/** Takes an approved, finished or failed project back to review so its narration can be edited (the voice of unchanged scenes is kept). */
export const reopenVideoPlan = (projectId: number) => projectAction<VideoProjectDetail>(projectId, 'reopen-plan');
export const publishVideoProject = (projectId: number) => projectAction(projectId, 'publish');
export const unpublishVideoProject = (projectId: number) => projectAction(projectId, 'unpublish');
export const discardVideoProject = (projectId: number) => projectAction<null>(projectId, 'discard');

/** Media links come back as relative signed paths; the browser opens them against the API origin. */
export function videoMediaUrl(path: string | null): string | undefined {
  return path ? `${API_BASE_URL}${path}` : undefined;
}
