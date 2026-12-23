'use client';

/**
 * Status and start/retry of the automatic chapter lesson plan (built by the backend from the stored curriculum and textbook).
 * Talks to GET|POST /api/lesson-plan-doc/generation and POST /api/lesson-plan-doc/generation/start. The plan itself is still
 * read through fetchLessonPlanDocument (lessonPlanDocument.ts) - there is one reader, whoever wrote the plan.
 */

import { API_BASE_URL } from '@/app/components/utils/api_url';
import { parseGenerationStatus, type GenerationStatus } from '@/lib/course-master/lesson-plan-generation';
import type { CurriculumSession } from './curriculum';

type Params = { subjectId: string | number; standardId: string | number; chapterId: string | number; subInstituteId: string | number };

function baseUrl(session: CurriculumSession): string {
  return (session.hostName || API_BASE_URL).replace(/\/$/, '');
}

function body(params: Params): Record<string, string> {
  return {
    sub_institute_id: String(params.subInstituteId),
    standard_id: String(params.standardId),
    subject_id: String(params.subjectId),
    chapter_id: String(params.chapterId),
  };
}

async function call(session: CurriculumSession, path: string, method: 'GET' | 'POST', params: Params): Promise<GenerationStatus> {
  const query = new URLSearchParams(body(params)).toString();
  const response = await fetch(`${baseUrl(session)}/api/lesson-plan-doc/${path}${method === 'GET' ? `?${query}` : ''}`, {
    method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.token}`,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    body: method === 'POST' ? JSON.stringify(body(params)) : undefined,
  });
  let payload: { status?: boolean; message?: string; data?: unknown } | null = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const parsed = parseGenerationStatus(payload?.data);
  if (!response.ok || payload?.status === false || !parsed) {
    // The envelope's own message is written for users; anything else gets a generic line (never a raw exception).
    throw new Error(response.ok || !payload?.message ? 'Could not read the lesson plan status.' : payload.message);
  }
  return parsed;
}

export function fetchLessonPlanGenerationStatus(session: CurriculumSession, params: Params): Promise<GenerationStatus> {
  return call(session, 'generation', 'GET', params);
}

export function startLessonPlanGeneration(session: CurriculumSession, params: Params): Promise<GenerationStatus> {
  return call(session, 'generation/start', 'POST', params);
}
