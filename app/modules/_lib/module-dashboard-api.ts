'use client';

import { asRecord, assertApiSuccess, getApiBaseUrl, readString, type ApiStatusPayload, type FeesSession } from '@/app/fees/_lib/fees-api';
import type { AttentionItem, Audience } from '@/app/modules/_components/attention-cards';
import { IntelligencePanel, type Intelligence } from '@/app/modules/_components/intelligence-panel';

/**
 * The dashboard a module opens on when it is chosen in the main menu.
 *
 * Backend: next_lms_erp ModuleDashboardApiController::summary (POST /api/module-dashboard/summary). The school, the year and the
 * caller come from the login token; the only thing sent is which module. The figures come from that module's own read tools,
 * the same ones the assistant uses, so the dashboard and the chat agree.
 */
export type ModuleKpi = {
  label: string;
  /** Null when the figure could not be read. It is shown as such, never as zero. */
  value: string | null;
  hint: string | null;
  tone: 'good' | 'warning' | 'danger' | null;
};

export type ModuleList = {
  title: string;
  description: string | null;
  rows: Array<{ title: string; detail: string; value: string }>;
};

export type ModuleDashboard = ApiStatusPayload & {
  module: { slug: string; label: string; description: string };
  /** Who this view is shaped for: leadership, the board, the module's own desk, a teacher's classes, or an overview. */
  audience: Audience;
  /** What the Brain's nightly run found for this module; absent when it has no rules for it or the reader is not meant to see it. */
  intelligence?: Intelligence | null;
  /** The module is not for this role at all. Nothing else is returned. */
  restricted?: boolean;
  /** A teacher with no class this year. */
  no_classes?: boolean;
  kpis: ModuleKpi[];
  attention: AttentionItem[];
  lists: ModuleList[];
  /** How many of the module's sources could not be read just now. */
  unreadable: number;
  generated_at: string;
};

export async function fetchModuleDashboard(session: FeesSession, module: string, signal?: AbortSignal): Promise<ModuleDashboard> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);

  const response = await fetch(`${getApiBaseUrl(session)}/api/module-dashboard/summary`, {
    method: 'POST',
    signal,
    headers,
    cache: 'no-store',
    body: JSON.stringify({ type: 'JSON', module }),
  });

  const text = await response.text();
  let payload: ModuleDashboard;

  try {
    payload = JSON.parse(text) as ModuleDashboard;
  } catch {
    throw new Error(`The dashboard returned an invalid response (${response.headers.get('content-type') || 'unknown content type'}).`);
  }

  if (!response.ok) {
    throw new Error(readString(asRecord(payload).message) || "Couldn't load this dashboard. Try again.");
  }

  assertApiSuccess(payload, "Couldn't load this dashboard. Try again.");

  return payload;
}
