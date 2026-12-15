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
import { IntelligencePanel, type Intelligence } from '@/app/modules/_components/intelligence-panel';

/**
 * Client for the Library dashboard aggregate endpoint.
 *
 * Backend:  next_lms_erp/app/Http/Controllers/api/LibraryDashboardApiController.php
 * Route:    next_lms_erp/routes/api.php → Route::post('library-dashboard/summary', ...)
 */
export const LIBRARY_DASHBOARD_SUMMARY_PATH = '/api/library/dashboard/summary';

export type LibraryDashboardRequest = {
  sub_institute_id: string | number;
  syear: string | number;
  user_id: string | number;
};

export type LibraryDashboardSummary = {
  total_titles: number;
  total_items: number;
  currently_issued: number;
  overdue: number;
};

export type MaterialTypeRow = {
  material_type: string;
  total: number;
};

export type RecentIssueRow = {
  id: number;
  student_name: string;
  book_title: string;
  issued_date: string;
  due_date: string;
  return_date: string | null;
};

export type LibraryDashboardPayload = ApiStatusPayload & {
  /** Who this view is shaped for. When `people` is false the server sent no named people. */
  audience?: { role: string; view: string; label: string; note: string; people: boolean };
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  context: { sub_institute_id: number; syear: number; generated_at: string };
  summary: LibraryDashboardSummary;
  items_by_material_type: MaterialTypeRow[];
  recent_issues: RecentIssueRow[];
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

export async function fetchLibraryDashboardSummary(
  session: FeesSession,
  request: LibraryDashboardRequest,
  signal?: AbortSignal
): Promise<LibraryDashboardPayload> {
  const response = await fetch(LIBRARY_DASHBOARD_SUMMARY_PATH, {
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

  let payload: LibraryDashboardPayload;
  try {
    payload = JSON.parse(text) as LibraryDashboardPayload;
  } catch {
    throw new Error(
      "Couldn't load the dashboard. Try again."
    );
  }

  if (!response.ok) {
    throw new Error(
      readString(asRecord(payload).message) || `Couldn't load the library dashboard summary. Try again.`
    );
  }

  assertApiSuccess(payload, "Couldn't load the library dashboard summary. Try again.");

  return payload;
}

/* ---------------------------------------------------------------- insights */

/**
 * The Library dashboard's briefing: what needs the librarian first, how borrowing is going, how late the overdue books are and
 * which titles are read most.
 *
 * Backend: next_lms_erp LibraryDashboardApiController::insights (POST /api/library-dashboard/insights). School, year and the
 * caller come from the login token. It reads the circulation register the summary and the assistant's library.circulation tool
 * read, so the figures agree. When names are not for the reader (`audience.people` false) `overdue_books` arrives empty.
 */
export type LibraryInsights = ApiStatusPayload & {
  available: boolean;
  /** Why there is nothing to show, when `available` is false. */
  reason?: string;
  audience?: { role: string; view: string; label: string; note: string; people: boolean };
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  kpis?: {
    titles: number;
    copies: number;
    loans: number;
    borrowers: number;
    on_loan: number;
    overdue: number;
    due_week: number;
    longest_late: number | null;
    issued_30: number;
    issued_prev_30: number;
    returned_30: number;
  };
  ageing?: Array<{ label: string; count: number }>;
  series?: Array<{ month: string; label: string; issued: number; returned: number }>;
  top_titles?: Array<{ book_id: number; title: string; issues: number }>;
  overdue_books?: Array<{ id: number; title: string; student: string; due_on: string; days_late: number }>;
  attention?: AttentionItem[];
};

export async function fetchLibraryInsights(session: FeesSession, signal?: AbortSignal): Promise<LibraryInsights> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);

  const response = await fetch(`${getApiBaseUrl(session)}/api/library-dashboard/insights`, {
    method: 'POST',
    signal,
    headers,
    cache: 'no-store',
    body: JSON.stringify({ type: 'JSON' }),
  });

  const text = await response.text();
  let payload: LibraryInsights;

  try {
    payload = JSON.parse(text) as LibraryInsights;
  } catch {
    throw new Error(`The library briefing returned an invalid response (${response.headers.get('content-type') || 'unknown content type'}).`);
  }

  if (!response.ok) {
    throw new Error(readString(asRecord(payload).message) || "Couldn't load the library briefing. Try again.");
  }

  assertApiSuccess(payload, "Couldn't load the library briefing. Try again.");

  return payload;
}
