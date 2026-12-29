'use client';

import {
  asRecord,
  assertApiSuccess,
  getApiBaseUrl,
  readString,
  type ApiStatusPayload,
  type FeesSession,
} from '@/app/fees/_lib/fees-api';
import { IntelligencePanel, type Intelligence } from '@/app/modules/_components/intelligence-panel';

/**
 * Client for the Fees dashboard aggregate endpoint.
 *
 * Backend:  next_lms_erp/app/Http/Controllers/api/FeesDashboardApiController.php
 * Route:    next_lms_erp/routes/api.php:205
 *             Route::post('fees-dashboard/summary', [FeesDashboardApiController::class, 'summary']);
 * Contract: next_lms_erp/docs/fees-api/fees-dashboard-contract.md  (§3, "Part A")
 *
 * Upstream call is POST {LARAVEL_BASE_URL}/api/fees-dashboard/summary, but the
 * browser goes through the Next route handler below — same convention as every
 * other fees screen (app/api/fees/reports/*), which keeps Laravel off the
 * browser's origin and avoids CORS.
 *
 * The Laravel route sits on the `api` middleware group — no session — so the
 * controller seeds session from the request body itself (seedRequestSession).
 * That is why sub_institute_id / syear / user_id are sent explicitly.
 */
export const FEES_DASHBOARD_SUMMARY_PATH = '/api/fees/dashboard/summary';

/** Contract §3 "Request". `type` must be "JSON" or "API" — is_mobile() only returns JSON for those. */
export type FeesDashboardRequest = {
  sub_institute_id: string | number;
  syear: string | number;
  user_id: string | number;
  /** Scopes `collectedThisTerm` to one fee-month bucket. Omit ⇒ whole syear. */
  month_id?: string | number | null;
  /** `Y-m-d`; filters `receiptdate` for the collection figure. */
  from_date?: string | null;
  to_date?: string | null;
  grade_id?: string | number | null;
  standard_id?: string | number | null;
  section_id?: string | number | null;
};

export type FeesDashboardContext = {
  sub_institute_id: number;
  syear: number;
  month_id: number | null;
  month_label: string | null;
  from_date: string | null;
  to_date: string | null;
  currency: string;
  generated_at: string;
};

export type FeesDashboardSummary = {
  collected_amount: number;
  collected_display: string;
  demand_amount: number;
  demand_display: string;
  outstanding_amount: number;
  outstanding_display: string;
  collection_rate: number;
  collection_rate_display: string;
  defaulters_count: number;
  students_considered: number;
  receipts_count: number;
  fine_amount: number;
  discount_amount: number;
};

export type CollectionVsTargetRow = {
  month_id: number;
  month_label: string;
  target_amount: number;
  collected_amount: number;
};

export type HeadwiseRow = {
  fee_title: string;
  display_name: string;
  sort_order: number;
  target_amount: number;
  collected_amount: number;
  pending_amount: number;
};

export type PaymentModeRow = {
  payment_mode: string;
  receipts: number;
  amount: number;
};

export type FeesDashboardPayload = ApiStatusPayload & {
  context: FeesDashboardContext;
  summary: FeesDashboardSummary;
  collection_vs_target: CollectionVsTargetRow[];
  headwise: HeadwiseRow[];
  payment_mode_mix: PaymentModeRow[];
};

function optional(value: string | number | null | undefined) {
  return value === '' || value === undefined ? null : value;
}

/** Mirrors buildReportProxyHeaders in fees-report-utils.ts — the proxy reads session from these. */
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
  if (session.termId) headers.set('x-term-id', session.termId);
  return headers;
}

export async function fetchFeesDashboardSummary(
  session: FeesSession,
  request: FeesDashboardRequest,
  signal?: AbortSignal
): Promise<FeesDashboardPayload> {
  const response = await fetch(FEES_DASHBOARD_SUMMARY_PATH, {
    method: 'POST',
    signal,
    headers: buildDashboardProxyHeaders(session),
    cache: 'no-store',
    credentials: 'same-origin',
    body: JSON.stringify({
      type: 'JSON',
      sub_institute_id: request.sub_institute_id,
      syear: request.syear,
      user_id: request.user_id,
      month_id: optional(request.month_id),
      from_date: optional(request.from_date),
      to_date: optional(request.to_date),
      grade_id: optional(request.grade_id),
      standard_id: optional(request.standard_id),
      section_id: optional(request.section_id),
    }),
  });

  const text = await response.text();

  if (!response.ok) {
    let errorMessage = "Couldn't load the fee dashboard summary. Try again.";
    try {
      const errorPayload = JSON.parse(text) as Record<string, unknown>;
      errorMessage = readString(errorPayload.message) || errorMessage;
    } catch {
      if (response.status === 404) {
        errorMessage = 'Fees dashboard summary service endpoint was not found (404).';
      } else if (response.status >= 500) {
        errorMessage = 'Fees dashboard service encountered a server error. Please try again.';
      } else {
        errorMessage = `Fees dashboard service returned an unexpected response (HTTP ${response.status}).`;
      }
    }
    throw new Error(errorMessage);
  }

  let payload: FeesDashboardPayload;
  try {
    payload = JSON.parse(text) as FeesDashboardPayload;
  } catch {
    throw new Error(
      `Fees dashboard proxy returned an invalid response (${response.headers.get('content-type') || 'unknown content type'}).`
    );
  }

  assertApiSuccess(payload, "Couldn't load the fee dashboard summary. Try again.");

  return payload;
}

/* ---------------------------------------------------------------- insights */

/**
 * The dashboard's briefing: the fee position, the classes that carry it, the pace of collection and what to do first.
 *
 * Backend: next_lms_erp FeesDashboardApiController::insights (POST /api/fees-dashboard/insights). School, year and the
 * caller come from the login token, never from this request. It reads the same ledger the assistant's fees.position
 * tool reads, so the dashboard and the chat give one figure.
 */
export type FeesAttentionItem = {
  title: string;
  detail: string;
  do: string;
  tone: 'danger' | 'warning' | 'neutral';
  score: number;
  /** The number the card leads with ("₹3.97 crore") and what it is. Absent from an older backend. */
  figure?: string;
  figure_label?: string;
};

export type FeesClassPending = {
  standard_id: number;
  label: string;
  outstanding: number;
  owing: number;
  accounts: number;
  collection_rate: number | null;
};

export type FeesTrend = {
  available: boolean;
  days: Array<{ date: string; receipts: number; amount: number }>;
  today: { amount: number; receipts: number } | null;
  last_7_days: { amount: number; receipts: number } | null;
  average_daily: number | null;
  last_receipt_date: string | null;
};

export type FeesInsights = ApiStatusPayload & {
  available: boolean;
  /** Who this view is shaped for. The board sees totals only: `people` is false and no student is named. */
  audience?: { role: string; view: string; label: string; note: string; people: boolean };
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  /** Why there is nothing to show, when `available` is false. */
  reason?: string;
  syear?: string;
  kpis?: {
    demand: number;
    collected: number;
    outstanding: number;
    overdue: number;
    collection_rate: number | null;
    students_owing: number;
    students_paying: number;
    fully_paid: number;
    accounts: number;
    receipts: number;
    average_owed: number | null;
  };
  aging?: Array<{ label: string; amount: number }>;
  classes?: FeesClassPending[];
  classes_total?: number;
  trend?: FeesTrend;
  top_accounts?: Array<{ student_id: number; name: string; class: string; outstanding: number }>;
  attention?: FeesAttentionItem[];
};

export async function fetchFeesInsights(session: FeesSession, signal?: AbortSignal): Promise<FeesInsights> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);

  const response = await fetch(`${getApiBaseUrl(session)}/api/fees-dashboard/insights`, {
    method: 'POST',
    signal,
    headers,
    cache: 'no-store',
    body: JSON.stringify({ type: 'JSON' }),
  });

  const text = await response.text();
  let payload: FeesInsights;

  try {
    payload = JSON.parse(text) as FeesInsights;
  } catch {
    throw new Error(`The fees briefing returned an invalid response (${response.headers.get('content-type') || 'unknown content type'}).`);
  }

  if (!response.ok) {
    throw new Error(readString(asRecord(payload).message) || "Couldn't load the fees briefing. Try again.");
  }

  assertApiSuccess(payload, "Couldn't load the fees briefing. Try again.");

  return payload;
}
