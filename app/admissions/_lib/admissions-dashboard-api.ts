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
 * Client for the Admissions dashboard aggregate endpoint.
 *
 * Backend:  next_lms_erp/app/Http/Controllers/api/AdmissionsDashboardApiController.php
 * Route:    next_lms_erp/routes/api.php → Route::post('admissions-dashboard/summary', ...)
 *
 * Same shape as fetchFeesDashboardSummary (app/fees/_lib/fees-dashboard-api.ts):
 * the browser calls this Next.js proxy route rather than Laravel directly, to
 * avoid CORS and keep the Laravel base URL server-side.
 *
 * `getFeesSession`/`FeesSession` (from app/fees/_lib/fees-api.ts) are the
 * shared, module-agnostic session helpers already reused by Students, Library
 * and other non-fees screens — the "fees" prefix is historical, not a scope
 * limit.
 */
export const ADMISSIONS_DASHBOARD_SUMMARY_PATH = '/api/admissions/dashboard/summary';

export type AdmissionsDashboardRequest = {
  sub_institute_id: string | number;
  syear: string | number;
  user_id: string | number;
};

export type AdmissionsDashboardContext = {
  sub_institute_id: number;
  syear: number;
  generated_at: string;
};

export type AdmissionsDashboardSummary = {
  total_enquiries: number;
  total_applications: number;
  total_registrations: number;
  conversion_rate: number;
};

export type StatusCountRow = {
  status: string;
  total: number;
};

export type StandardCountRow = {
  admission_standard: number;
  total: number;
};

export type RecentEnquiryRow = {
  id: number;
  enquiry_no: number;
  student_name: string;
  admission_standard: number | null;
  source_of_enquiry: string | null;
  created_on: string;
};

export type AdmissionsDashboardPayload = ApiStatusPayload & {
  /** Who this view is shaped for. When `people` is false the server sent no named people. */
  audience?: { role: string; view: string; label: string; note: string; people: boolean };
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  context: AdmissionsDashboardContext;
  summary: AdmissionsDashboardSummary;
  registrations_by_status: StatusCountRow[];
  enquiries_by_standard: StandardCountRow[];
  recent_enquiries: RecentEnquiryRow[];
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

export async function fetchAdmissionsDashboardSummary(
  session: FeesSession,
  request: AdmissionsDashboardRequest,
  signal?: AbortSignal
): Promise<AdmissionsDashboardPayload> {
  const response = await fetch(ADMISSIONS_DASHBOARD_SUMMARY_PATH, {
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

  let payload: AdmissionsDashboardPayload;
  try {
    payload = JSON.parse(text) as AdmissionsDashboardPayload;
  } catch {
    throw new Error(
      "Couldn't load the dashboard. Try again."
    );
  }

  if (!response.ok) {
    throw new Error(
      readString(asRecord(payload).message) || `Couldn't load the admissions dashboard summary. Try again.`
    );
  }

  assertApiSuccess(payload, "Couldn't load the admissions dashboard summary. Try again.");

  return payload;
}

/* ---------------------------------------------------------------- insights */

/**
 * The Admissions dashboard's briefing: which families are waiting for a call, how enquiries become registrations, where they
 * come from and whether enquiries are slowing.
 *
 * Backend: next_lms_erp AdmissionsDashboardApiController::insights (POST /api/admissions-dashboard/insights). School, year and the
 * caller come from the login token. When names are not for the reader (`audience.people` false) `overdue_followups` arrives empty.
 */
export type AdmissionsInsights = ApiStatusPayload & {
  available: boolean;
  reason?: string;
  audience?: InsightsAudience;
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  kpis?: {
    enquiries: number;
    applications: number;
    registrations: number;
    conversion: number | null;
    overdue_followups: number;
    oldest_overdue: number | null;
    no_followup: number;
    new_30: number;
    new_prev_30: number;
  };
  funnel?: Array<{ label: string; count: number; kept: number | null }>;
  series?: Array<{ month: string; label: string; enquiries: number }>;
  by_source?: Array<{ label: string; total: number }>;
  by_standard?: Array<{ label: string; total: number }>;
  overdue_followups?: Array<{ id: number; enquiry_no: string; student: string; standard: string; source: string; followup_on: string; days_overdue: number }>;
  attention?: AttentionItem[];
};

export function fetchAdmissionsInsights(session: FeesSession, signal?: AbortSignal) {
  return postInsights<AdmissionsInsights>(session, '/api/admissions-dashboard/insights', 'admissions briefing', signal);
}
