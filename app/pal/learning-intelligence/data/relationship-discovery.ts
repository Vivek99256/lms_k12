'use client';

/**
 * Client for Epic 5 (Intelligent Relationship Discovery & Graph Analytics) —
 * `PalGraphDiscoveryController`'s two read-only endpoints
 * (`/api/ai/pal/graph/discover`, `/api/ai/pal/graph/centrality`). Both were
 * built and tested in the backend with no frontend caller anywhere in this
 * app; this is that caller.
 *
 * Follows the exact session/envelope pattern `pal-findings-api.ts` already
 * established for this same `AiController` family ({success, message, data,
 * errors}) — not the `{status, ...}` envelope `coherenceMap.ts` uses for the
 * unrelated manual-curriculum-editing endpoints.
 */

import { readGraphSession } from '@/app/_components/graph/graph-session';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

export type DiscoveryMode = 'indirect' | 'missing' | 'domain_rule';

export interface DiscoveredCandidate {
  from_concept_id: number;
  to_concept_id: number;
  concept_a: { id: number; name: string };
  concept_b: { id: number; name: string };
  relation_type: 'requires' | 'cross_curricular';
  confidence: number;
  discovery_method: string;
  direction_signal: string;
  evidence: Record<string, unknown>;
}

export interface DiscoverResult {
  available: boolean;
  reason: string | null;
  mode: DiscoveryMode;
  candidates: DiscoveredCandidate[];
  total_found?: number;
  bridge_dimensions_supported?: string[];
  bridge_dimensions_unsupported?: string[];
  bridge_dimensions_unsupported_reason?: string;
  domain_rules_supported?: string[];
  domain_rules_unsupported?: string[];
  domain_rules_unsupported_reason?: string;
  unavailable?: boolean;
  error?: string;
}

export interface CentralityConcept {
  id: number;
  name: string;
  code: string | null;
  chapter_id: number | null;
  chapter: string | null;
  depth: number;
  fan_out: number;
  on_cycle: boolean;
}

export interface CentralityChapter {
  id: number;
  name: string | null;
  order: number | null;
  concepts: number;
  fan_out_sum: number;
  fan_out_max: number;
}

export interface CentralityResult {
  available: boolean;
  reason: string | null;
  concepts: CentralityConcept[];
  chapters: CentralityChapter[];
  total_concepts?: number;
  unavailable?: boolean;
  error?: string;
}

function sessionHeaders(session: ReturnType<typeof readGraphSession>): Record<string, string> {
  return {
    Accept: 'application/json',
    ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
    ...(session.instituteId != null && `${session.instituteId}`.trim()
      ? { 'X-MCP-Institute-Id': String(session.instituteId) }
      : {}),
  };
}

async function readEnvelope<T>(response: Response): Promise<T> {
  let payload: { success?: boolean; message?: string; data?: T } | null = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || `Request failed (${response.status})`);
  }
  if (payload?.data === undefined) {
    throw new Error('The server returned no data.');
  }
  return payload.data;
}

function requireBaseUrl(session: ReturnType<typeof readGraphSession>): string {
  const baseUrl = resolveAiBaseUrl(session.baseUrl);
  if (!baseUrl) {
    throw new Error('The intelligence API base URL is not configured.');
  }
  return baseUrl;
}

export async function fetchDiscoveredRelationships(
  standardId: number,
  subjectId: number,
  mode: DiscoveryMode = 'missing'
): Promise<DiscoverResult> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const query = new URLSearchParams({
    standard_id: String(standardId),
    subject_id: String(subjectId),
    mode,
  });

  const response = await fetch(`${baseUrl}/api/ai/pal/graph/discover?${query.toString()}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  return readEnvelope<DiscoverResult>(response);
}

export async function fetchCentralityRanking(
  standardId: number,
  subjectId: number,
  limit = 20
): Promise<CentralityResult> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const query = new URLSearchParams({
    standard_id: String(standardId),
    subject_id: String(subjectId),
    limit: String(limit),
  });

  const response = await fetch(`${baseUrl}/api/ai/pal/graph/centrality?${query.toString()}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  return readEnvelope<CentralityResult>(response);
}
