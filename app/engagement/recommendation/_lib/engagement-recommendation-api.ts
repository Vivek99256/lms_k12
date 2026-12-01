import { readGraphSession } from '@/app/_components/graph/graph-session';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

/**
 * Client for the Engagement "Recommendation Intelligence" panel.
 *
 * Deliberately a small local client, same reasoning as the other modules'
 * clients: reads `EngagementRecommendationIntelligenceController` directly.
 */

export interface EngagementRecommendationCard {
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

export interface EngagementEvidenceRecord {
  id: number;
  summary: string | null;
  source: string | null;
  verified: boolean;
  is_generated: boolean;
}

export interface EngagementTopPick {
  source: 'recommendation' | 'case';
  governed: boolean;
  id: number | null;
  title: string;
  risk_level: string | null;
  confidence: number | null;
  evidence_ids: number[];
  evidence_records?: EngagementEvidenceRecord[];
  recommendation_id: number | null;
  workflow_key: string | null;
  requires_approval: boolean | null;
  status: string;
  subject_entity_key: string;
  subject_id: number | string;
}

export interface EngagementPendingRecommendation {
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

/** Shape of `EngagementAgentPipelineService::getAgentState()` — same Fees-style field names as Curriculum Planning (last_run_time/next_scheduled_run/counts). */
export interface EngagementAgentState {
  agent_key: string;
  is_active: boolean;
  status: string;
  interval_seconds: number;
  last_run_time: string | null;
  last_run_status: string | null;
  next_scheduled_run: string | null;
  counts: {
    flagged_students?: number;
    draft_interventions?: number;
    duration_ms?: number;
    total_attendance?: number;
    total_homework?: number;
    total_assignments?: number;
    total_engagement_events?: number;
    total_students?: number;
  };
  summary?: { status_label?: string };
}

export interface EngagementRecommendationIntelligencePayload {
  generated_at: string;
  sub_institute_id: number;
  student_id: number | null;
  capabilities: {
    cross_module: { available: boolean; reason: string | null; cards: EngagementRecommendationCard[] };
    graph_reasoning: { available: boolean; reason: string | null; cards: EngagementRecommendationCard[] };
    predictive: { available: boolean; reason: string | null; cards: EngagementRecommendationCard[] };
    recommendation: { available: boolean; reason: string | null; top_pick: EngagementTopPick | null };
    agentic: {
      available: boolean;
      reason: string | null;
      agent_state: EngagementAgentState;
      pending_recommendations: EngagementPendingRecommendation[];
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

export async function fetchEngagementRecommendationIntelligence(params?: {
  studentId?: number;
}): Promise<EngagementRecommendationIntelligencePayload> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const query = new URLSearchParams();
  if (params?.studentId != null) query.set('student_id', String(params.studentId));
  const qs = query.toString();

  const response = await fetch(`${baseUrl}/api/ai/engagement/recommendation-intelligence${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  const payload = (await readJson(response)) as {
    success?: boolean;
    message?: string;
    data?: EngagementRecommendationIntelligencePayload;
  };

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'The Engagement recommendation intelligence request failed.');
  }

  if (!payload.data) {
    throw new Error('The Engagement recommendation intelligence request returned no data.');
  }

  return payload.data;
}

/* --------------------------------------------------- decisions and agent control */

async function postEngagement(path: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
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

export function approveEngagementRecommendation(id: number, reason?: string) {
  return postEngagement(`/api/ai/recommendations/${id}/approve`, reason ? { reason } : {});
}

export function rejectEngagementRecommendation(id: number, reason?: string) {
  return postEngagement(`/api/ai/recommendations/${id}/reject`, reason ? { reason } : {});
}

export function deferEngagementRecommendation(id: number, reason?: string) {
  return postEngagement(`/api/ai/recommendations/${id}/defer`, reason ? { reason } : {});
}

/** `/api/ai/engagement/agent/*` — EngagementAgentController, same `{state}` response shape as the other modules' agent-control routes. */
export async function startEngagementAgentMonitoring(intervalSeconds: number): Promise<{ state: EngagementAgentState }> {
  const data = await postEngagement('/api/ai/engagement/agent/start', { interval_seconds: intervalSeconds });
  return { state: data.state as EngagementAgentState };
}

export async function stopEngagementAgentMonitoring(): Promise<{ state: EngagementAgentState }> {
  const data = await postEngagement('/api/ai/engagement/agent/stop');
  return { state: data.state as EngagementAgentState };
}

export async function runEngagementAgentNow(): Promise<{ state: EngagementAgentState }> {
  const data = await postEngagement('/api/ai/engagement/agent/run-now');
  return { state: data.state as EngagementAgentState };
}

export async function setEngagementAgentInterval(intervalSeconds: number): Promise<{ state: EngagementAgentState }> {
  const data = await postEngagement('/api/ai/engagement/agent/interval', { interval_seconds: intervalSeconds });
  return { state: data.state as EngagementAgentState };
}

/* ------------------------------------------------------------- display adapter */

export interface EngagementRecommendationDisplayCard {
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

/** Turns one backend card into display-ready copy, per card id — mirrors the other modules' `toDisplayCard`. */
export function toDisplayCard(card: EngagementRecommendationCard): EngagementRecommendationDisplayCard {
  const evidence = card.evidence ?? {};
  const impactLine = typeof evidence.expected_impact === 'string' ? evidence.expected_impact : null;
  const description = typeof evidence.why === 'string' ? evidence.why : null;

  const evidencePoints: EngagementRecommendationDisplayCard['evidencePoints'] = [];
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

  if (card.id.startsWith('engagement.predictive.student.')) {
    if (typeof evidence.source === 'string') {
      listItems.push(`Source: ${evidence.source === 'engagement_pipeline_sql' ? 'live pipeline sweep (not a governed signal)' : String(evidence.source)}`);
    }
    if (evidence.attendance_percent !== undefined && evidence.attendance_percent !== null) {
      evidencePoints.push({ label: 'Attendance', value: `${fmt(evidence.attendance_percent)}%` });
    }
    if (evidence.homework_percent !== undefined && evidence.homework_percent !== null) {
      evidencePoints.push({ label: 'Homework', value: `${fmt(evidence.homework_percent)}%` });
    }
    if (evidence.assignments_percent !== undefined && evidence.assignments_percent !== null) {
      evidencePoints.push({ label: 'Assignments', value: `${fmt(evidence.assignments_percent)}%` });
    }
    if (evidence.threshold_percent !== undefined) {
      evidencePoints.push({ label: 'Threshold', value: `${fmt(evidence.threshold_percent)}%` });
    }
    if (evidence.window_days !== undefined) {
      evidencePoints.push({ label: 'Window', value: `${fmt(evidence.window_days)} day(s)` });
    }
    const belowThreshold = Array.isArray(evidence.below_threshold) ? (evidence.below_threshold as string[]) : [];
    for (const signal of belowThreshold) {
      listItems.push(`Below threshold: ${signal}`);
    }
    if (evidence.sweep_timestamp) {
      listItems.push(`From sweep at ${fmt(evidence.sweep_timestamp)}`);
    }

    return { ...base, evidencePoints, listItems };
  }

  switch (card.id) {
    case 'engagement.cross_module.homework':
      if (evidence.low_attendance_sampled !== undefined) {
        evidencePoints.push(
          { label: 'Low-attendance students', value: fmt(evidence.low_attendance_sampled) },
          { label: 'With homework data', value: fmt(evidence.homework_checked) },
          { label: 'Low completion (≥30% incomplete)', value: fmt(evidence.low_attendance_with_low_completion) },
        );
      }
      break;

    case 'engagement.cross_module.exam_score':
      if (evidence.low_attendance_sampled !== undefined) {
        evidencePoints.push(
          { label: 'Low-attendance students', value: fmt(evidence.low_attendance_sampled) },
          { label: 'With low exam score signal', value: fmt(evidence.with_low_score_signal) },
        );
      }
      break;

    default:
      break;
  }

  return { ...base, evidencePoints, listItems };
}
