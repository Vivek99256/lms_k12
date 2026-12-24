import { readGraphSession } from '@/app/_components/graph/graph-session';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

/**
 * Client for the Teach/Learn "Findings" section — the browser-reachable
 * Finding contract (`PalFindingsIntelligenceController` → `GraphIntelligenceService::retrieveFindings()`).
 * Same classified-finding shape the cross-product MCP tools and
 * `/api/intelligence/v1/findings/retrieve` return; this is the one path the
 * app's own frontend calls, under the session this screen already uses.
 *
 * Kept isolated from `pal-recommendation-api.ts` for the same reason every
 * other capability client here is isolated: a Finding's shape (classification,
 * claim_kind, graph_paths, confidence_basis) is structurally different from a
 * "card", and nothing is gained by forcing one type to cover both.
 */

export const FINDING_CLASSIFICATIONS = ['VALIDATED_FACT', 'HYPOTHESIS', 'PREDICTION'] as const;
export type FindingClassification = (typeof FINDING_CLASSIFICATIONS)[number];

export interface FindingEvidenceItem {
  ref_type: string;
  id: number | string | null;
  kind: string;
  role: string;
  summary: string;
  verified: boolean;
  is_generated: boolean;
  graph_backed?: boolean;
  observed_at?: string;
}

export interface FindingGraphPathStep {
  [key: string]: unknown;
}

export interface Finding {
  id: string;
  persisted: boolean;
  tenant_scope: { sub_institute_id: number; academic_year: number | null; module: string | null };
  finding_type: string;
  claim_kind: 'observation' | 'structural_inference' | 'explanatory_inference' | 'forecast';
  classification: FindingClassification;
  classification_basis: string[] | Record<string, unknown>;
  statement: string;
  confidence: number | null;
  confidence_basis: { kind: string; method: string | null; explanation: string };
  evidence: FindingEvidenceItem[];
  graph_paths: FindingGraphPathStep[];
  source_ref: { table: string | null; id: number | string | null };
  detected_at: string;
  review: { status: string; reviewed_by: string | null; reviewed_at: string | null };
  limitations: string[];
  asserts_causation: boolean;
  explanation: string;
}

export interface FindingSourceReport {
  key: string;
  state: string;
  reason?: string | null;
}

export interface PalFindingsPayload {
  findings: Finding[];
  undetermined: Array<{ source_key: string; reason: string; [key: string]: unknown }>;
  sources: FindingSourceReport[];
  truncated: boolean;
  confidence: number | null;
  unavailable: boolean;
  explanation: string;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text.trim()) return {};

  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('The findings API returned a non-JSON response.');
  }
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

export async function fetchPalFindings(params?: {
  learnerId?: number;
  standardId?: number;
  subjectId?: number;
}): Promise<PalFindingsPayload> {
  const session = readGraphSession();
  const baseUrl = resolveAiBaseUrl(session.baseUrl);

  if (!baseUrl) {
    throw new Error('The intelligence API base URL is not configured.');
  }

  const query = new URLSearchParams();
  if (params?.learnerId != null) query.set('learner_id', String(params.learnerId));
  if (params?.standardId != null) query.set('standard_id', String(params.standardId));
  if (params?.subjectId != null) query.set('subject_id', String(params.subjectId));
  const qs = query.toString();

  const response = await fetch(`${baseUrl}/api/ai/pal/findings${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  const payload = (await readJson(response)) as {
    success?: boolean;
    message?: string;
    data?: PalFindingsPayload;
  };

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'The findings request failed.');
  }

  if (!payload.data) {
    throw new Error('The findings request returned no data.');
  }

  return payload.data;
}
