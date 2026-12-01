import { readGraphSession } from '@/app/_components/graph/graph-session';
import { resolveAiBaseUrl } from '@/app/components/utils/api_url';

/**
 * Client for the Exam & Assessment "Recommendation Intelligence" panel.
 *
 * Deliberately a small local client, same reasoning as
 * `pal-recommendation-api.ts`/`fees-recommendation-api.ts`: reads
 * `ExamAssessmentRecommendationIntelligenceController` directly, kept
 * isolated so it never accidentally shares a code path with the other
 * modules' panels.
 */

export interface ExamAssessmentRecommendationCard {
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

export interface ExamAssessmentEvidenceRecord {
  id: number;
  summary: string | null;
  source: string | null;
  verified: boolean;
  is_generated: boolean;
}

export interface ExamAssessmentTopPick {
  source: 'recommendation' | 'case';
  governed: boolean;
  id: number | null;
  title: string;
  risk_level: string | null;
  confidence: number | null;
  evidence_ids: number[];
  evidence_records?: ExamAssessmentEvidenceRecord[];
  recommendation_id: number | null;
  workflow_key: string | null;
  requires_approval: boolean | null;
  status: string;
  subject_entity_key: string;
  subject_id: number | string;
}

export interface ExamAssessmentPendingRecommendation {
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

/** Shape of `ExamAssessmentAgentPipelineService::getAgentState()` — a single pipeline-state row, not an agent roster. */
export interface ExamAssessmentAgentState {
  sub_institute_id: number;
  agent_key: string;
  is_active: boolean | number;
  interval_seconds: number;
  last_run_at: string | null;
  last_run_status: string | null;
  next_run_at: string | null;
  last_heartbeat_at: string | null;
  summary_counts?: {
    exams_published?: number;
    attempts_recorded?: number;
    students_assessed?: number;
    average_score?: number | null;
    needs_attention?: number;
    total_assignments?: number;
    not_submitted?: number;
    draft_notes_count?: number;
  } | null;
}

export interface ExamAssessmentRecommendationIntelligencePayload {
  generated_at: string;
  sub_institute_id: number;
  student_id: number | null;
  standard_id: number | null;
  subject_id: number | null;
  capabilities: {
    cross_module: { available: boolean; reason: string | null; cards: ExamAssessmentRecommendationCard[] };
    graph_reasoning: { available: boolean; reason: string | null; cards: ExamAssessmentRecommendationCard[] };
    predictive: { available: boolean; reason: string | null; cards: ExamAssessmentRecommendationCard[] };
    recommendation: { available: boolean; reason: string | null; top_pick: ExamAssessmentTopPick | null };
    agentic: {
      available: boolean;
      reason: string | null;
      agent_state: ExamAssessmentAgentState;
      pending_recommendations: ExamAssessmentPendingRecommendation[];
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

export async function fetchExamAssessmentRecommendationIntelligence(params?: {
  studentId?: number;
  standardId?: number;
  subjectId?: number;
}): Promise<ExamAssessmentRecommendationIntelligencePayload> {
  const session = readGraphSession();
  const baseUrl = requireBaseUrl(session);

  const query = new URLSearchParams();
  if (params?.studentId != null) query.set('student_id', String(params.studentId));
  if (params?.standardId != null) query.set('standard_id', String(params.standardId));
  if (params?.subjectId != null) query.set('subject_id', String(params.subjectId));
  const qs = query.toString();

  const response = await fetch(`${baseUrl}/api/ai/exam-assessment/recommendation-intelligence${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
    headers: sessionHeaders(session),
  });

  const payload = (await readJson(response)) as {
    success?: boolean;
    message?: string;
    data?: ExamAssessmentRecommendationIntelligencePayload;
  };

  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'The Exam & Assessment recommendation intelligence request failed.');
  }

  if (!payload.data) {
    throw new Error('The Exam & Assessment recommendation intelligence request returned no data.');
  }

  return payload.data;
}

/* --------------------------------------------------- decisions and agent control */

async function postExamAssessment(path: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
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

export function approveExamAssessmentRecommendation(id: number, reason?: string) {
  return postExamAssessment(`/api/ai/recommendations/${id}/approve`, reason ? { reason } : {});
}

export function rejectExamAssessmentRecommendation(id: number, reason?: string) {
  return postExamAssessment(`/api/ai/recommendations/${id}/reject`, reason ? { reason } : {});
}

export function deferExamAssessmentRecommendation(id: number, reason?: string) {
  return postExamAssessment(`/api/ai/recommendations/${id}/defer`, reason ? { reason } : {});
}

/** `/api/ai/exam-assessment/agent/*` — ExamAssessmentAgentController, same shape Fees' own agent-control routes use. */
export async function startExamAssessmentAgentMonitoring(intervalSeconds: number): Promise<{ state: ExamAssessmentAgentState }> {
  const data = await postExamAssessment('/api/ai/exam-assessment/agent/start', { interval_seconds: intervalSeconds });
  return { state: data.state as ExamAssessmentAgentState };
}

export async function stopExamAssessmentAgentMonitoring(): Promise<{ state: ExamAssessmentAgentState }> {
  const data = await postExamAssessment('/api/ai/exam-assessment/agent/stop');
  return { state: data.state as ExamAssessmentAgentState };
}

export async function runExamAssessmentAgentNow(): Promise<{ state: ExamAssessmentAgentState }> {
  const data = await postExamAssessment('/api/ai/exam-assessment/agent/run-now');
  return { state: data.state as ExamAssessmentAgentState };
}

export async function setExamAssessmentAgentInterval(intervalSeconds: number): Promise<{ state: ExamAssessmentAgentState }> {
  const data = await postExamAssessment('/api/ai/exam-assessment/agent/interval', { interval_seconds: intervalSeconds });
  return { state: data.state as ExamAssessmentAgentState };
}

/* ------------------------------------------------------------- display adapter */

export interface ExamAssessmentRecommendationDisplayCard {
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
 * Turns one backend card into display-ready copy, per card id — each id has
 * a different evidence shape (see `ExamAssessmentCrossModuleInsightEngine`,
 * `ExamAssessmentGraphReasoningEngine`, `ExamAssessmentPredictiveInsightReader`),
 * so this is intentionally a switch rather than one generic formatter,
 * mirroring PAL's/Fees' own `toDisplayCard`.
 */
export function toDisplayCard(card: ExamAssessmentRecommendationCard): ExamAssessmentRecommendationDisplayCard {
  const evidence = card.evidence ?? {};
  const impactLine = typeof evidence.expected_impact === 'string' ? evidence.expected_impact : null;
  const description = typeof evidence.why === 'string' ? evidence.why : null;

  const evidencePoints: ExamAssessmentRecommendationDisplayCard['evidencePoints'] = [];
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

  // Predictive cards carry a per-student dynamic id (`exam_assessment.predictive.student.<id>`).
  if (card.id.startsWith('exam_assessment.predictive.student.')) {
    if (evidence.score !== undefined) evidencePoints.push({ label: 'Risk score', value: fmt(evidence.score) });
    if (evidence.lowest_percent !== undefined) evidencePoints.push({ label: 'Lowest score', value: `${fmt(evidence.lowest_percent)}%` });
    if (evidence.at_risk_percent !== undefined) evidencePoints.push({ label: 'At-risk bar', value: `${fmt(evidence.at_risk_percent)}%` });
    if (evidence.attempts_below_bar !== undefined) evidencePoints.push({ label: 'Attempts below bar', value: fmt(evidence.attempts_below_bar) });
    if (evidence.confidence !== undefined) evidencePoints.push({ label: 'Confidence', value: fmt(evidence.confidence) });
    if (evidence.detected_at !== undefined) evidencePoints.push({ label: 'Detected', value: fmt(evidence.detected_at) });

    const recommendation = evidence.recommendation as { title?: string; status?: string } | null | undefined;
    if (recommendation?.title) {
      listItems.push(`Recommendation drafted: "${recommendation.title}" (${recommendation.status ?? 'pending'})`);
    }
    const evidenceRecords = Array.isArray(evidence.evidence_records)
      ? (evidence.evidence_records as Array<{ summary?: string | null }>)
      : [];
    for (const record of evidenceRecords) {
      if (record.summary) listItems.push(`Evidence: ${record.summary}`);
    }

    return { ...base, evidencePoints, listItems };
  }

  switch (card.id) {
    case 'exam_assessment.cross_module.attendance':
      if (evidence.low_score_sampled !== undefined) {
        evidencePoints.push(
          { label: 'Low-score students', value: fmt(evidence.low_score_sampled) },
          { label: 'With attendance data', value: fmt(evidence.attendance_checked) },
          { label: 'Low attendance (≥20% absent)', value: fmt(evidence.low_score_with_low_attendance) },
        );
      }
      break;

    case 'exam_assessment.cross_module.homework':
      if (evidence.low_score_sampled !== undefined) {
        evidencePoints.push(
          { label: 'Low-score students', value: fmt(evidence.low_score_sampled) },
          { label: 'With homework data', value: fmt(evidence.homework_checked) },
          { label: 'Low completion (≥30% incomplete)', value: fmt(evidence.low_score_with_low_completion) },
        );
      }
      break;

    case 'exam_assessment.graph_reasoning.coverage':
      if (evidence.assessments_synced !== undefined) {
        evidencePoints.push(
          { label: 'Assessments synced', value: fmt(evidence.assessments_synced) },
          { label: 'Questions synced', value: fmt(evidence.questions_synced) },
          { label: 'Chapters linked', value: fmt(evidence.chapters_linked) },
          { label: 'Concepts linked', value: fmt(evidence.concepts_linked) },
          { label: 'Hops walked', value: fmt(evidence.hops) },
        );
      }
      break;

    case 'exam_assessment.graph_reasoning.attempt_depth':
      if (evidence.assessments_synced !== undefined) {
        evidencePoints.push(
          { label: 'Assessments synced', value: fmt(evidence.assessments_synced) },
          { label: 'Students with attempts', value: fmt(evidence.students_with_attempts) },
          { label: 'Questions reachable', value: fmt(evidence.questions_reachable) },
        );
      }
      break;

    default:
      break;
  }

  return { ...base, evidencePoints, listItems };
}
