'use client';

/**
 * Scheduled chapter lessons. Talks to /api/lesson-schedule/{plan,teacher,student} (read only, no AI, no generation) and
 * POST /api/lesson-schedule/record (the teacher's own record of a taught lesson). The school and the user come from the token,
 * so nothing here sends an identity the server would trust.
 */

import { API_BASE_URL } from '@/app/components/utils/api_url';
import {
  parseChecks,
  parseClassProgress,
  parseHomeworkList,
  parseMyWork,
  parsePlanSchedule,
  parseStudentDay,
  parseTeacherDay,
  parseTimetableLessons,
  type ClassProgress,
  type LessonCheck,
  type LessonHomework,
  type LessonOutcome,
  type MyWork,
  type PlanSchedule,
  type StudentDay,
  type TeacherDay,
  type TimetableLesson,
} from '@/lib/course-master/lesson-schedule';
import type { CurriculumSession } from './curriculum';

type Envelope = { status?: boolean; message?: string; data?: unknown };

async function call(session: CurriculumSession, path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<{ ok: boolean; envelope: Envelope | null }> {
  const base = (session.hostName || API_BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${base}/api/lesson-schedule/${path}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  let envelope: Envelope | null = null;
  try {
    envelope = (await response.json()) as Envelope;
  } catch {
    envelope = null;
  }
  return { ok: response.ok && envelope?.status !== false, envelope };
}

/** Only the envelope's own message is written for users; anything else gets a generic line (never a raw exception). */
function failure(res: { ok: boolean; envelope: Envelope | null }, fallback: string): Error {
  return new Error(!res.ok && res.envelope?.message ? res.envelope.message : fallback);
}

export async function fetchPlanSchedule(session: CurriculumSession, lessonPlanId: number, signal?: AbortSignal): Promise<PlanSchedule> {
  const res = await call(session, 'plan', { lesson_plan_id: lessonPlanId }, signal);
  const parsed = parsePlanSchedule(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read the lesson schedule.');
  return parsed;
}

export async function scheduleLessonPlan(session: CurriculumSession, lessonPlanId: number): Promise<string> {
  const res = await call(session, 'sync', { lesson_plan_id: lessonPlanId });
  if (!res.ok) throw failure(res, 'Could not put this plan on the timetable. Try again.');
  return res.envelope?.message ?? 'Timetable updated.';
}

export async function removeLessonSchedule(session: CurriculumSession, lessonPlanId: number): Promise<string> {
  const res = await call(session, 'remove', { lesson_plan_id: lessonPlanId });
  if (!res.ok) throw failure(res, 'Could not remove these lessons. Try again.');
  return res.envelope?.message ?? 'Lessons removed.';
}

export async function fetchTeacherDay(session: CurriculumSession, signal?: AbortSignal): Promise<TeacherDay> {
  // 60 days is the most the API gives: a whole chapter at a few periods a week does not fit in its 14-day default.
  const res = await call(session, 'teacher', { days: 60 }, signal);
  const parsed = parseTeacherDay(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read your lessons.');
  return parsed;
}

export async function fetchStudentDay(session: CurriculumSession, signal?: AbortSignal): Promise<StudentDay> {
  const res = await call(session, 'student', {}, signal);
  const parsed = parseStudentDay(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read your lessons.');
  return parsed;
}

export type RecordInput = { periodId: number; outcome: LessonOutcome; minutes?: number; percent?: number; notes?: string; reason?: string; extraPeriods?: number };

export async function recordLesson(session: CurriculumSession, input: RecordInput): Promise<string> {
  const res = await call(session, 'record', {
    period_id: input.periodId,
    outcome: input.outcome,
    minutes: input.minutes,
    percent: input.percent,
    notes: input.notes || undefined,
    reason: input.reason || undefined,
    extra_periods: input.extraPeriods || undefined,
  });
  if (!res.ok) throw failure(res, 'Could not save this lesson. Try again.');
  return res.envelope?.message ?? 'Lesson saved.';
}

export async function fetchTimetableLessons(session: CurriculumSession, scope: { divisionId?: number; standardId?: number }, from: string, to: string, signal?: AbortSignal): Promise<TimetableLesson[]> {
  const res = await call(session, 'timetable', { from, to, division_id: scope.divisionId, standard_id: scope.standardId }, signal);
  const parsed = parseTimetableLessons(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read the lessons for this timetable.');
  return parsed;
}

export async function fetchHomework(session: CurriculumSession, signal?: AbortSignal): Promise<LessonHomework[]> {
  const res = await call(session, 'homework', {}, signal);
  const parsed = parseHomeworkList(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read the homework.');
  return parsed;
}

export async function assignHomework(session: CurriculumSession, linkId: number): Promise<string> {
  const res = await call(session, 'homework/assign', { link_id: linkId });
  if (!res.ok) throw failure(res, 'Could not set this homework. Try again.');
  return res.envelope?.message ?? 'Homework set.';
}

export async function fetchMyWork(session: CurriculumSession, signal?: AbortSignal): Promise<MyWork> {
  const res = await call(session, 'my-work', {}, signal);
  const parsed = parseMyWork(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read your homework.');
  return parsed;
}

export async function reviewResource(session: CurriculumSession, lessonPlanId: number, contentId: number, publish: boolean): Promise<string> {
  const res = await call(session, 'resource/review', { lesson_plan_id: lessonPlanId, content_id: contentId, publish });
  if (!res.ok) throw failure(res, 'Could not change this resource. Try again.');
  return res.envelope?.message ?? 'Saved.';
}

export async function fetchChecks(session: CurriculumSession, periodId: number, signal?: AbortSignal): Promise<LessonCheck[]> {
  const res = await call(session, 'assessment/list', { period_id: periodId }, signal);
  const parsed = parseChecks(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read the lesson check.');
  return parsed;
}

export async function recordCheckResult(session: CurriculumSession, checkId: number, studentId: number, percent: number): Promise<string> {
  const res = await call(session, 'assessment/record', { assessment_link_id: checkId, student_id: studentId, percent });
  if (!res.ok) throw failure(res, 'Could not save this result. Try again.');
  return res.envelope?.message ?? 'Result recorded.';
}

export async function fetchClassProgress(session: CurriculumSession, lessonPlanId: number, divisionId: number, signal?: AbortSignal): Promise<ClassProgress> {
  const res = await call(session, 'progress', { lesson_plan_id: lessonPlanId, division_id: divisionId }, signal);
  const parsed = parseClassProgress(res.envelope?.data);
  if (!res.ok || !parsed) throw failure(res, 'Could not read the class progress.');
  return parsed;
}
