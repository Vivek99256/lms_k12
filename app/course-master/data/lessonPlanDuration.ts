'use client';

/**
 * The explainable duration of a chapter's lesson plan. Read only: GET|POST /api/lesson-plan-doc/duration calculates it from the
 * same stored data the generator uses (no AI, nothing is written).
 */

import { API_BASE_URL } from '@/app/components/utils/api_url';
import { parseDuration, type DurationResult } from '@/lib/course-master/lesson-plan-duration';
import type { CurriculumSession } from './curriculum';

type Params = { subjectId: string | number; standardId: string | number; chapterId: string | number; subInstituteId: string | number };

export async function fetchLessonPlanDuration(session: CurriculumSession, params: Params, signal?: AbortSignal): Promise<DurationResult> {
  const query = new URLSearchParams({
    sub_institute_id: String(params.subInstituteId),
    standard_id: String(params.standardId),
    subject_id: String(params.subjectId),
    chapter_id: String(params.chapterId),
  }).toString();
  const base = (session.hostName || API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${base}/api/lesson-plan-doc/duration?${query}`, {
    method: 'GET',
    headers: { Accept: 'application/json', Authorization: `Bearer ${session.token}` },
    signal,
  });
  let payload: { status?: boolean; message?: string; data?: unknown } | null = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const parsed = parseDuration(payload?.data);
  if (!response.ok || payload?.status === false || !parsed) {
    // Only the envelope's own message is written for users; anything else gets a generic line.
    throw new Error(response.ok || !payload?.message ? 'Could not read the duration calculation.' : payload.message);
  }
  return parsed;
}
