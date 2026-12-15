'use client';

import {
  asRecord,
  assertApiSuccess,
  getApiBaseUrl,
  readString,
  type ApiStatusPayload,
  type FeesSession,
} from '@/app/fees/_lib/fees-api';
import type { AttentionItem } from '@/app/modules/_components/attention-cards';
import { postInsights, type InsightsAudience } from '@/app/modules/_lib/insights-client';
import { IntelligencePanel, type Intelligence } from '@/app/modules/_components/intelligence-panel';

/**
 * Client for the Students dashboard aggregate endpoint.
 *
 * Backend:  next_lms_erp/app/Http/Controllers/api/StudentsDashboardApiController.php
 * Route:    next_lms_erp/routes/api.php → Route::post('students-dashboard/summary', ...)
 *
 * Same shape as fetchFeesDashboardSummary (app/fees/_lib/fees-dashboard-api.ts).
 */
export const STUDENTS_DASHBOARD_SUMMARY_PATH = '/api/students/dashboard/summary';

export type StudentsDashboardRequest = {
  sub_institute_id: string | number;
  syear: string | number;
  user_id: string | number;
};

export type StudentsDashboardContext = {
  sub_institute_id: number;
  syear: number;
  generated_at: string;
};

export type StudentsDashboardSummary = {
  total_students: number;
  inactive_this_year: number;
  total_classes: number;
};

export type GenderCountRow = {
  gender: string;
  total: number;
};

export type DropReasonRow = {
  reason: string;
  total: number;
};

export type StudentsByClassRow = {
  standard_id: number;
  standard_name: string;
  students: number;
};

export type RecentEnrollmentRow = {
  student_id: number;
  student_name: string;
  standard_name: string;
  division_name: string | null;
  created_on: string;
};

export type StudentsDashboardPayload = ApiStatusPayload & {
  /** Who this view is shaped for. When `people` is false the server sent no named people. */
  audience?: { role: string; view: string; label: string; note: string; people: boolean };
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  context: StudentsDashboardContext;
  summary: StudentsDashboardSummary;
  gender_breakdown: GenderCountRow[];
  drop_reasons: DropReasonRow[];
  students_by_class: StudentsByClassRow[];
  recent_enrollments: RecentEnrollmentRow[];
};

function buildDashboardProxyHeaders(session: FeesSession) {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  headers.set('x-laravel-base-url', getApiBaseUrl(session));
  if (session.token) headers.set('x-laravel-token', session.token);
  if (session.subInstituteId) headers.set('x-sub-institute-id', session.subInstituteId);
  if (session.academicYearId) headers.set('x-academic-year-id', session.academicYearId);
  if (session.userId) headers.set('x-user-id', session.userId);
  return headers;
}

export async function fetchStudentsDashboardSummary(
  session: FeesSession,
  request: StudentsDashboardRequest,
  signal?: AbortSignal
): Promise<StudentsDashboardPayload> {
  const response = await fetch(STUDENTS_DASHBOARD_SUMMARY_PATH, {
    method: 'POST',
    signal,
    headers: buildDashboardProxyHeaders(session),
    cache: 'no-store',
    credentials: 'include',
    body: JSON.stringify({
      type: 'JSON',
      sub_institute_id: request.sub_institute_id,
      syear: request.syear,
      user_id: request.user_id,
    }),
  });

  const text = await response.text();

  let payload: StudentsDashboardPayload;
  try {
    payload = JSON.parse(text) as StudentsDashboardPayload;
  } catch {
    throw new Error(
      "Couldn't load the dashboard. Try again."
    );
  }

  if (!response.ok) {
    throw new Error(
      readString(asRecord(payload).message) || `Couldn't load the students dashboard summary. Try again.`
    );
  }

  assertApiSuccess(payload, "Couldn't load the students dashboard summary. Try again.");

  return payload;
}

/* ---------------------------------------------------------------- insights */

/**
 * The Students dashboard's briefing: where the students are, who has left and why, and which classes stand out.
 *
 * Backend: next_lms_erp StudentsDashboardApiController::insights (POST /api/students-dashboard/insights). School, year and the
 * caller come from the login token. When names are not for the reader (`audience.people` false) `recent` arrives empty.
 */
export type StudentsInsights = ApiStatusPayload & {
  available: boolean;
  reason?: string;
  audience?: InsightsAudience;
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  kpis?: { students: number; left: number; classes: number; average_class: number | null; girls: number; new_6m: number };
  classes?: Array<{ standard_id: number; label: string; total: number }>;
  gender?: Array<{ label: string; total: number }>;
  reasons?: Array<{ label: string; total: number }>;
  series?: Array<{ month: string; label: string; enrolments: number }>;
  recent?: Array<{ student_id: number; name: string; class: string; enrolled_on: string }>;
  attention?: AttentionItem[];
};

export function fetchStudentsInsights(session: FeesSession, signal?: AbortSignal) {
  return postInsights<StudentsInsights>(session, '/api/students-dashboard/insights', 'students briefing', signal);
}
