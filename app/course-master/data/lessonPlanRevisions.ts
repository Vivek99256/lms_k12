'use client';

/**
 * Suggested lesson plan revisions: list, open, edit, accept, reject and approve a chapter's plan.
 * Talks to POST /api/lesson-plan-doc/revisions[/show|/edit|/accept|/reject|/approve-plan] with the same base URL and
 * bearer token as lessonPlanGeneration.ts. Failures become RevisionApiError, whose message is always safe to show.
 */

import { API_BASE_URL } from '@/app/components/utils/api_url';
import {
  classifyRevisionError,
  parseRevisionDetail,
  parseRevisionList,
  revisionErrorMessage,
  type RevisionDetail,
  type RevisionErrorKind,
  type RevisionListItem,
} from '@/lib/course-master/lesson-plan-revision';
import type { CurriculumSession } from './curriculum';

export class RevisionApiError extends Error {
  readonly kind: RevisionErrorKind;

  constructor(kind: RevisionErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

async function post(session: CurriculumSession, path: string, payload: Record<string, unknown>): Promise<unknown> {
  const base = (session.hostName || API_BASE_URL).replace(/\/$/, '');
  let response: Response;
  try {
    response = await fetch(`${base}/api/lesson-plan-doc/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
      body: JSON.stringify({ sub_institute_id: String(session.subInstituteId), ...payload }),
    });
  } catch {
    throw new RevisionApiError('failed', revisionErrorMessage('failed', null));
  }
  let json: { status?: boolean; message?: unknown; code?: unknown; data?: unknown } | null = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  if (!response.ok || json?.status === false) {
    const kind = classifyRevisionError(response.status, typeof json?.code === 'string' ? json.code : null);
    // The envelope message is written for users; only it (never a raw exception) is passed on.
    throw new RevisionApiError(kind, revisionErrorMessage(kind, typeof json?.message === 'string' ? json.message : null));
  }
  return json?.data;
}

export async function fetchRevisionList(session: CurriculumSession, chapterId: string | number): Promise<RevisionListItem[]> {
  return parseRevisionList(await post(session, 'revisions', { chapter_id: String(chapterId) }));
}

export async function fetchRevisionDetail(session: CurriculumSession, revisionId: number): Promise<RevisionDetail> {
  const detail = parseRevisionDetail(await post(session, 'revisions/show', { revision_id: revisionId }));
  if (!detail) throw new RevisionApiError('failed', 'Could not read this suggestion.');
  return detail;
}

export async function saveRevisionEdits(
  session: CurriculumSession,
  revisionId: number,
  days: Record<string, Record<string, string>>
): Promise<void> {
  await post(session, 'revisions/edit', { revision_id: revisionId, days });
}

export async function acceptRevision(session: CurriculumSession, revisionId: number, note?: string): Promise<void> {
  await post(session, 'revisions/accept', { revision_id: revisionId, ...(note ? { note } : {}) });
}

export async function rejectRevision(session: CurriculumSession, revisionId: number, note?: string): Promise<void> {
  await post(session, 'revisions/reject', { revision_id: revisionId, ...(note ? { note } : {}) });
}

export async function approveLessonPlan(session: CurriculumSession, chapterId: string | number): Promise<void> {
  await post(session, 'revisions/approve-plan', { chapter_id: String(chapterId) });
}
