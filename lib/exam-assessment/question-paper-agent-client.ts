import type { IntelligenceContext } from '@/lib/intelligence/client';

/**
 * The Exam & Assessment agent's Question Paper stage, as the Teach/Learn screen uses it once a chapter's Question Master is complete:
 *   - Agent 1 lists the chapter's valid questions (and says whether the chapter is ready),
 *   - Agent 2 checks the teacher's selection and returns a single-use confirmation, creating nothing,
 *   - Agent 3 creates the paper in the Exam module after that confirmation.
 * The school is never defaulted here: with none selected the call is refused before anything is sent.
 */

export interface PaperPoolQuestion {
  id: number;
  question: string;
  format_code: string | null;
  format_label: string | null;
  marks: number;
  bloom: string | null;
  difficulty: string | null;
  dok: string | null;
  concept_id: number | null;
  concept: string | null;
  option_count: number;
}

export interface PaperDistribution {
  bloom: Record<string, number>;
  difficulty: Record<string, number>;
  format: Record<string, number>;
  marks: number;
}

export interface PaperPool {
  chapter: { id: number; name: string; standard_id: number; subject_id: number };
  ready: boolean;
  valid_questions: number;
  target: number;
  shortfall: number;
  questions: PaperPoolQuestion[];
  distribution: PaperDistribution;
  exam_types: string[];
}

export interface PaperAgentStep {
  step: number;
  /** Always the Paper Validator & Publisher (Agent 4 of the Exam & Assessment agents): these are its three steps, not three agents. */
  agent_name: string;
  step_name: string;
  agent_id: string;
  tool: string;
  status: 'success' | 'failure' | string;
  duration_ms: number;
  output_summary: string;
}

export interface PaperAgentGate {
  gate: number;
  name: string;
  status: 'passed' | 'failed' | string;
  [key: string]: unknown;
}

export interface PaperPreview {
  chapter: { id: number; name: string; standard_id: number; subject_id: number };
  paper: { name: string; description: string; exam_type: string; time_allowed: number; syear: number };
  question_count: number;
  total_marks: number;
  distribution: PaperDistribution;
  /** An identical paper already in the Exam module: confirming will not create another. */
  duplicate: { id: number; name: string } | null;
  fingerprint: string;
}

export interface PaperPreviewReport {
  pipeline_status: 'awaiting_confirmation';
  mode: 'preview';
  /** Ties this preview to the create that follows it, and to the entry in the Question Paper workflow tracker. */
  run_id: string;
  confirmation: { token: string; expires_at: string };
  preview: PaperPreview;
  pool: { valid_questions: number; target: number };
  pipeline_execution: { steps: PaperAgentStep[]; total_duration_ms: number };
  validation_gates: PaperAgentGate[];
}

export interface CreatedPaper {
  paper_id: number;
  duplicate: boolean;
  name: string;
  paper_name?: string;
  chapter_id: number;
  standard_id: number;
  subject_id: number;
  question_count: number;
  total_marks: number;
  time_allowed: number;
  exam_type: string;
  syear: number;
  pdf_file: string;
  /** ready = the PDF is made; pending = it is being made right after the response (and is also made when the paper is opened). */
  pdf_status?: 'ready' | 'pending' | 'failed';
  pdf_error?: string | null;
}

export interface PaperCreatedReport {
  pipeline_status: 'completed' | 'already_exists';
  mode: 'create';
  run_id: string;
  paper: CreatedPaper;
  pipeline_execution: { steps: PaperAgentStep[]; total_duration_ms: number };
  validation_gates: PaperAgentGate[];
}

export interface PaperSelection {
  chapter_id: number;
  question_ids: number[];
  paper_name?: string;
  paper_desc?: string;
  exam_type?: string;
  time_allowed?: number;
}

/** A refusal from the agents, with the gate that stopped it and the reason in words. */
export class PaperAgentError extends Error {
  readonly failedAtGate: number | null;

  constructor(message: string, failedAtGate: number | null = null) {
    super(message);
    this.name = 'PaperAgentError';
    this.failedAtGate = failedAtGate;
  }
}

const PROXY = '/api/exam-assessment/agent-control';

function headers(context: IntelligenceContext): HeadersInit {
  const instituteId = context.instituteId != null ? String(context.instituteId).trim() : '';
  if (!instituteId) throw new PaperAgentError('No school is selected, so no question paper can be made.');
  if (!context.token) throw new PaperAgentError('Sign in again: this request carries no session.');
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: context.token.startsWith('Bearer ') ? context.token : `Bearer ${context.token}`,
    'X-MCP-Institute-Id': instituteId,
  };
}

async function read<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.success === false) {
    const gate = json?.errors && typeof json.errors === 'object' ? (json.errors.failed_at_gate as number | undefined) : undefined;
    // The gate's own reason is the useful message; the envelope's generic one is the fallback.
    const reason = (json?.errors && typeof json.errors === 'object' ? (json.errors.error as string | undefined) : undefined) || json?.message || `Request failed with status ${res.status}`;
    throw new PaperAgentError(reason, gate ?? null);
  }
  return (json.data ?? json) as T;
}

/** Agent 1: the chapter's valid Question Master questions, and whether the chapter has reached its target. */
export async function getQuestionPaperPool(context: IntelligenceContext, chapterId: number): Promise<PaperPool> {
  const res = await fetch(`${PROXY}?action=question-paper-pool&chapter_id=${encodeURIComponent(String(chapterId))}`, {
    method: 'GET',
    headers: headers(context),
    cache: 'no-store',
  });
  const data = await read<{ pool: PaperPool }>(res);
  return data.pool;
}

/** Agents 1 and 2: check the selection and get the single-use confirmation. Creates nothing. */
export async function previewQuestionPaper(context: IntelligenceContext, selection: PaperSelection): Promise<PaperPreviewReport> {
  const res = await fetch(`${PROXY}?action=question-paper`, {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ ...selection, mode: 'preview' }),
    cache: 'no-store',
  });
  const data = await read<{ report: PaperPreviewReport }>(res);
  return data.report;
}

/** Agent 3: create the paper from the reviewed selection, with the confirmation the preview returned. */
export async function createQuestionPaper(
  context: IntelligenceContext,
  selection: PaperSelection,
  confirmationToken: string,
  runId?: string
): Promise<PaperCreatedReport> {
  const res = await fetch(`${PROXY}?action=question-paper`, {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ ...selection, mode: 'create', confirmation_token: confirmationToken, ...(runId ? { run_id: runId } : {}) }),
    cache: 'no-store',
  });
  const data = await read<{ report: PaperCreatedReport }>(res);
  return data.report;
}

// ---------------------------------------------------------------------------------------------------------------------
// The Question Paper workflow tracker (Exam & Assessment module): every request, agent by agent.

export type PaperAgentState = 'completed' | 'working' | 'failed' | 'stopped' | 'pending' | 'skipped' | 'waiting_for_confirmation' | 'expired';

export type PaperRunState = 'working' | 'awaiting_confirmation' | 'completed' | 'already_exists' | 'failed' | 'expired';

export interface PaperRunAgent {
  step: number;
  agent_name: string;
  step_name: string;
  tool: string;
  state: PaperAgentState;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  summary: string | null;
  error: string | null;
}

export interface PaperRunPaper {
  id: number;
  name: string | null;
  question_count?: number;
  total_marks?: number;
  exam_type?: string;
  time_allowed?: number;
  created_on?: string;
  /** The paper was made and has since been deleted in the Exam module. */
  deleted: boolean;
}

export interface PaperRun {
  run_id: string;
  state: PaperRunState;
  chapter_id: number;
  chapter_name: string | null;
  standard: string | null;
  subject: string | null;
  agents: PaperRunAgent[];
  steps_done: number;
  steps_total: number;
  current_agent: string | null;
  /** What this run is doing or why it stopped, in words. */
  message: string;
  started_at: string | null;
  finished_at: string | null;
  elapsed_seconds: number | null;
  selected_count: number;
  paper: PaperRunPaper | null;
  /** Only when one run is asked for: the selected questions as the Question Master holds them now. */
  questions?: PaperPoolQuestion[];
  questions_not_found?: number[];
}

export interface PaperRunsResult {
  runs: PaperRun[];
  server_time: string;
}

/** Every question-paper request of the school (newest first), each with its agents' states; with a run id, that one run with its selected questions. */
export async function getQuestionPaperRuns(context: IntelligenceContext, options: { limit?: number; runId?: string } = {}): Promise<PaperRunsResult> {
  const params = new URLSearchParams({ action: 'question-paper-runs', limit: String(options.limit ?? 15) });
  if (options.runId) params.set('run_id', options.runId);
  const res = await fetch(`${PROXY}?${params.toString()}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<PaperRunsResult>(res);
}