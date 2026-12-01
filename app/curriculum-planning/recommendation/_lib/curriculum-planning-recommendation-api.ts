import { readGraphSession } from '@/app/_components/graph/graph-session';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

/**
 * Client for the Curriculum Planning "Recommendation Intelligence" panel.
 *
 * Deliberately a small local client, same reasoning as the Exam &
 * Assessment/PAL/Fees clients: reads
 * `CurriculumPlanningRecommendationIntelligenceController` directly, kept
 * isolated so it never shares a code path with the other modules' panels.
 */

export interface CurriculumPlanningRecommendationCard {
  id: string;
  title: string;
  category: string;
  severity: string;
  available: boolean;
  reason: string | null;
  priority: 'Major' | 'Medium' | 'Minor';
  priority_reason: string;
  evidence: Record<string, unknown>;
}

export interface CurriculumPlanningEvidenceRecord {
  id: number;
  summary: string | null;
  source: string | null;
  verified: boolean;
  is_generated: boolean;
}

export interface CurriculumPlanningTopPick {
  source: 'recommendation' | 'case';
  governed: boolean;
  id: number | null;
  title: string;
  risk_level: string | null;
  confidence: number | null;
  evidence_ids: number[];
  evidence_records?: CurriculumPlanningEvidenceRecord[];
  recommendation_id: number | null;
  workflow_key: string | null;
  requires_approval: boolean | null;
  status: string;
  subject_entity_key: string;
  subject_id: number | string;
}

export interface CurriculumPlanningPendingRecommendation {
  id: number;
  title: string;
  body: string | null;
  rationale: string | null;
  risk_level: string | null;
  confidence: number | null;
  status: string;
  subject_entity_key: string;
  subject_id: number | string;
  evidence_count: number;
  created_at: string;
}

/** Shape of `CurriculumPlanningAgentPipelineService::getAgentState()` — note the Fees-style field names (last_run_time/next_scheduled_run/counts), NOT Exam & Assessment's (last_run_at/next_run_at/summary_counts); each pipeline service is its own independently-written class. */
export interface CurriculumPlanningAgentState {
  agent_key: string;
  is_active: boolean;
  status: string;
  interval_seconds: number;
  last_run_time: string | null;
  last_run_status: string | null;
  next_scheduled_run: string | null;
  counts: {
    total_curricula?: number;
    total_lesson_plans?: number;
    total_periods?: number;
    behind_schedule_count?: number;
    draft_notes_count?: number;
    duration_ms?: number;
  };
  summary?: { status_label?: string };
}

export interface CurriculumPlanningRecommendationIntelligencePayload {
  generated_at: string;
  sub_institute_id: number;
  curriculum_id: number | null;
  standard_id: number | null;
  capabilities: {
    cross_module: { available: boolean; reason: string | null; cards: CurriculumPlanningRecommendationCard[] };
    graph_reasoning: { available: boolean; reason: string | null; cards: CurriculumPlanningRecommendationCard[] };
    predictive: { available: boolean; reason: string | null; cards: CurriculumPlanningRecommendationCard[] };
    recommendation: { available: boolean; reason: string | null; top_pick: CurriculumPlanningTopPick | null };
    agentic: {
      available: boolean;
      reason: string | null;
      agent_state: CurriculumPlanningAgentState;
      pending_recommendations: CurriculumPlanningPendingRecommendation[];
      execution_note: string;
    };
  };
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text.trim()) return {};

  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('The recommendation API returned a non-JSON response.');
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

function requireBaseUrl(session: ReturnType<typeof readGraphSession>): string {
  const baseUrl = resolveAiBaseUrl(session.baseUrl);

  if (!baseUrl) {
    throw new Error('The intelligence API base URL is not configured.');
  }

  return baseUrl;
}

export async function fetchCurriculumPlanningRecommendationIntelligence(params?: {
  curriculumId?: number;
  standardId?: number;
}): Promise<CurriculumPlanningRecommendationIntelligencePayload> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const query = new URLSearchParams();
  if (params?.curriculumId != null) query.set('curriculum_id', String(params.curriculumId));
  if (params?.standardId != null) query.set('standard_id', String(params.standardId));
  const qs = query.toString();

  const response = await fetch(`${baseUrl}/api/ai/curriculum-planning/recommendation-intelligence${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  const payload = (await readJson(response)) as {
    success?: boolean;
    message?: string;
    data?: CurriculumPlanningRecommendationIntelligencePayload;
  };

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'The Curriculum Planning recommendation intelligence request failed.');
  }

  if (!payload.data) {
    throw new Error('The Curriculum Planning recommendation intelligence request returned no data.');
  }

  return payload.data;
}

/* --------------------------------------------------- decisions and agent control */

async function postCurriculumPlanning(path: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { ...sessionHeaders(session), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await readJson(response)) as {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'The request failed.');
  }

  return payload.data ?? {};
}

export function approveCurriculumPlanningRecommendation(id: number, reason?: string) {
  return postCurriculumPlanning(`/api/ai/recommendations/${id}/approve`, reason ? { reason } : {});
}

export function rejectCurriculumPlanningRecommendation(id: number, reason?: string) {
  return postCurriculumPlanning(`/api/ai/recommendations/${id}/reject`, reason ? { reason } : {});
}

export function deferCurriculumPlanningRecommendation(id: number, reason?: string) {
  return postCurriculumPlanning(`/api/ai/recommendations/${id}/defer`, reason ? { reason } : {});
}

/** `/api/ai/curriculum-planning/agent/*` — CurriculumPlanningAgentController, same `{state}` response shape as Exam & Assessment's own agent-control routes. */
export async function startCurriculumPlanningAgentMonitoring(intervalSeconds: number): Promise<{ state: CurriculumPlanningAgentState }> {
  const data = await postCurriculumPlanning('/api/ai/curriculum-planning/agent/start', { interval_seconds: intervalSeconds });
  return { state: data.state as CurriculumPlanningAgentState };
}

export async function stopCurriculumPlanningAgentMonitoring(): Promise<{ state: CurriculumPlanningAgentState }> {
  const data = await postCurriculumPlanning('/api/ai/curriculum-planning/agent/stop');
  return { state: data.state as CurriculumPlanningAgentState };
}

export async function runCurriculumPlanningAgentNow(): Promise<{ state: CurriculumPlanningAgentState }> {
  const data = await postCurriculumPlanning('/api/ai/curriculum-planning/agent/run-now');
  return { state: data.state as CurriculumPlanningAgentState };
}

export async function setCurriculumPlanningAgentInterval(intervalSeconds: number): Promise<{ state: CurriculumPlanningAgentState }> {
  const data = await postCurriculumPlanning('/api/ai/curriculum-planning/agent/interval', { interval_seconds: intervalSeconds });
  return { state: data.state as CurriculumPlanningAgentState };
}

/* ------------------------------------------------------------- display adapter */

export interface CurriculumPlanningRecommendationDisplayCard {
  id: string;
  title: string;
  category: string;
  severity: string;
  available: boolean;
  reason: string | null;
  priority: 'Major' | 'Medium' | 'Minor';
  priorityReason: string;
  description: string | null;
  impactLine: string | null;
  evidencePoints: Array<{ label: string; value: string; note?: string | null }>;
  listItems: string[];
}

const CATEGORY_LABELS: Record<string, string> = {
  cross_module: 'Cross-module',
  graph_reasoning: 'Graph reasoning',
  predictive: 'Predictive',
};

function fmt(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return new Intl.NumberFormat('en-IN').format(value);
  return String(value);
}

/**
 * Turns one backend card into display-ready copy, per card id — mirrors
 * the Exam & Assessment/PAL/Fees `toDisplayCard` pattern, intentionally a
 * switch rather than one generic formatter.
 */
export function toDisplayCard(card: CurriculumPlanningRecommendationCard): CurriculumPlanningRecommendationDisplayCard {
  const evidence = card.evidence ?? {};
  const impactLine = typeof evidence.expected_impact === 'string' ? evidence.expected_impact : null;
  const description = typeof evidence.why === 'string' ? evidence.why : null;

  const evidencePoints: CurriculumPlanningRecommendationDisplayCard['evidencePoints'] = [];
  const listItems: string[] = [];

  const base = {
    id: card.id,
    title: card.title,
    category: CATEGORY_LABELS[card.category] ?? card.category,
    severity: card.severity,
    available: card.available,
    reason: card.reason,
    priority: card.priority,
    priorityReason: card.priority_reason,
    description,
    impactLine,
  };

  if (card.id.startsWith('curriculum_planning.predictive.curriculum.')) {
    if (evidence.score !== undefined) evidencePoints.push({ label: 'Risk score', value: fmt(evidence.score) });
    if (evidence.confidence !== undefined) evidencePoints.push({ label: 'Confidence', value: fmt(evidence.confidence) });
    if (evidence.detected_at !== undefined) evidencePoints.push({ label: 'Detected', value: fmt(evidence.detected_at) });

    const recommendation = evidence.recommendation as { title?: string; status?: string } | null | undefined;
    if (recommendation?.title) {
      listItems.push(`Recommendation drafted: "${recommendation.title}" (${recommendation.status ?? 'pending'})`);
    }

    return { ...base, evidencePoints, listItems };
  }

  switch (card.id) {
    case 'curriculum_planning.cross_module.exam_score':
      if (evidence.standards_checked !== undefined) {
        evidencePoints.push(
          { label: 'Standards checked', value: fmt(evidence.standards_checked) },
          { label: 'With low exam score signal', value: fmt(evidence.standards_with_low_score_signal) },
        );
      }
      break;

    case 'curriculum_planning.cross_module.attendance':
      if (evidence.standards_checked !== undefined) {
        evidencePoints.push(
          { label: 'Standards checked', value: fmt(evidence.standards_checked) },
          { label: 'With low attendance (≥20% absent)', value: fmt(evidence.standards_with_low_attendance) },
        );
      }
      break;

    case 'curriculum_planning.graph_reasoning.coverage':
      if (evidence.curricula_synced !== undefined) {
        evidencePoints.push(
          { label: 'Curricula synced', value: fmt(evidence.curricula_synced) },
          { label: 'Units linked', value: fmt(evidence.units_linked) },
          { label: 'Chapters linked', value: fmt(evidence.chapters_linked) },
          { label: 'Total concepts covered', value: fmt(evidence.concepts_total) },
          { label: 'Hops walked', value: fmt(evidence.hops) },
        );
      }
      break;

    default:
      break;
  }

  return { ...base, evidencePoints, listItems };
}
