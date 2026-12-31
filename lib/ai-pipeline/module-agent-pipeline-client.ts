import type { IntelligenceContext } from '@/lib/intelligence/client';

/**
 * Client for the Users / Attendance sequential agent pipelines
 * (`/api/ai-pipeline/{module}` -> `/api/ai/{module}/agent/*`).
 *
 * Shapes mirror the backend `ModuleAgentPipeline` step payload and the agent descriptors in
 * `agents()`. Nothing here supplies data: every count, row and check is the backend's.
 */

export type PipelineModule = 'users' | 'attendance' | 'fees' | 'exam' | 'exam_assessment' | 'timetable' | 'admission' | 'transport' | 'inventory';

export interface PipelineGateCheck {
  status: 'passed' | 'failed';
  message: string;
}

export interface PipelineGate {
  gate: string;
  name: string;
  status: 'passed' | 'failed';
  score: number;
  passed_checks: number;
  total_checks: number;
  checks: Record<string, PipelineGateCheck>;
}

export interface PipelineAction {
  type: 'sql' | 'graph' | 'tool' | 'check';
  tool: string;
  rows?: number | null;
  tables?: string[];
  pattern?: string;
  duration_ms: number;
  success: boolean;
  summary?: string;
}

export interface PipelineTable {
  key: string;
  title: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null>>;
  total: number;
  note?: string | null;
  /** Draw bars from these row fields (label, numeric value, unit) above the table. */
  chart?: { label: string; value: string; unit?: string } | null;
  /** The table is data the agent hands to the next agent. */
  handoff?: boolean;
}

export interface PipelineStepResult {
  step: number;
  agent_name: string;
  agent_id: string;
  tool: string;
  status: 'success' | 'failed';
  gate: string;
  gate_score: number;
  duration_ms: number;
  input: Record<string, unknown>;
  output_summary: Record<string, unknown>;
  records: { fetched: number; processed: number; produced: number };
  metrics: Array<{ label: string; value: string | number }>;
  tables: PipelineTable[];
  findings: string[];
  sources: string[];
  actions: PipelineAction[];
  /** What the previous agent handed this one (null for Agent 1). */
  received?: PipelineHandoff | null;
  /** What this agent handed to the next one (null for the last). */
  passed_to_next?: PipelineHandoff | null;
}

export interface PipelineHandoff {
  from: number;
  to: number;
  valid: boolean;
  message: string;
  checks: Record<string, PipelineGateCheck>;
}

export interface PipelineFinalOutput {
  headline: string;
  next_action: string | null;
  severity?: Record<string, number>;
  status?: string;
  approval_note?: string;
  persist_error?: string;
  drafts?: PipelineDraft[];
  queue?: PipelineQueueItem[];
  /** Exam and Time Table: the headline facts of the report, recommendations to review and what has no safe suggestion. */
  report?: Record<string, unknown>;
  /** Exam: the report in plain-language sections, and the detail tables behind it. */
  sections?: string[];
  report_tables?: PipelineTable[];
  recommendations?: PipelineRecommendation[];
  unresolved?: Array<{ severity: string; issue: string; why: string }>;
}

export interface PipelineRecommendation {
  priority: string;
  action: string;
  issue: string;
  type?: string;
  options: string[];
}

/** What one `step` request returns (`data.report`). */
export interface PipelineStepResponse {
  success: boolean;
  run_id: string;
  step: number;
  pipeline_status: string;
  academic_year?: number;
  academic_year_source?: string;
  step_result: PipelineStepResult;
  gate: PipelineGate;
  handoff?: PipelineHandoff;
  next?: { agent: number; name: string; message: string };
  report_complete?: boolean;
  note?: string | null;
  final_output?: PipelineFinalOutput | null;
  quality_scorecard?: { composite_score: number; overall_status: 'passed' | 'flagged'; gates_evaluated: number; quality_tier: string };
  total_duration_ms?: number;
}

export interface PipelineFailureDetails {
  run_id?: string;
  step_result?: PipelineStepResult;
  handoff?: PipelineHandoff;
  [gate: string]: unknown;
}

export interface PipelineFailure {
  failed_at_gate?: number;
  error?: string;
  details?: PipelineFailureDetails;
}

export interface PipelineAgentSpec {
  order: number;
  name: string;
  agent_id: string;
  gate_name: string;
  purpose: string;
  tasks: string[];
  tables: string[];
  graph: string[];
  tools: string[];
  receives: string;
  produces: string;
  stored: string;
  passes_to: string;
  validation: string[];
  safeguards: string[];
}

export interface PipelineEso {
  module: PipelineModule;
  agents: PipelineAgentSpec[];
  execution_order: string[];
  safety: string;
}

export interface PipelineAutomation {
  active: boolean;
  interval_seconds: number;
  started_at: string | null;
  started_by: { id: number; name: string | null } | null;
  stopped_at: string | null;
  stopped_by: { id: number; name: string | null } | null;
  options?: { days?: number; threshold?: number; limit?: number };
  last_cycle_at: string | null;
  last_cycle_status: string | null;
  last_cycle_run_id: string | null;
  last_error: string | null;
  next_run_at: string | null;
  cycles: number;
  cycle_running: boolean;
  running_run_id: string | null;
  current_agent?: number | null;
  current_activity?: string | null;
  progress?: ExamAssessmentQueueProgress | null;
  server_time: string;
}

export interface PipelineState {
  automation?: PipelineAutomation;
  sub_institute_id: number;
  academic_year: number | null;
  academic_year_source: string;
  live: Record<string, number | string | null>;
  knowledge_graph: { ok: boolean; ms: number; error: string | null };
  defaults: Record<string, number>;
  /** Exam & Assessment: every chapter of the school with its real valid-question count, and the paper types it uses. */
  chapters?: Array<{ id: number; name: string; standard_id?: number; standard: string; subject_id?: number; subject: string; valid: number; target: number; concepts: number }>;
  standards_count?: number;
  exam_types?: string[];
  recent_runs: Array<{ id: number; run_reference: string; step: number; status: string; duration_ms: number | null; started_at: string | null }>;
  queue?: ExamAssessmentQueue | null;
}

export interface PipelineRunOptions {
  step: number;
  run_id?: string;
  academic_year?: number;
  days?: number;
  threshold?: number;
  limit?: number;
  persist?: boolean;
  /** Exam & Assessment: the chapter to build a paper for, the requirements, and the two approvals (the number of questions to generate; the fingerprint of the validated paper). */
  chapter_id?: number;
  question_count?: number;
  easy_pct?: number;
  hard_pct?: number;
  exam_type?: string;
  paper_name?: string;
  time_allowed?: number;
  approve_generation?: number;
  approve_publish?: string;
  /** A cycle of the continuous automation: takes the cycle lease and stops when Stop is pressed. */
  auto?: boolean;
}

/** Thrown when the pipeline stopped at a gate or handoff, so the UI can show which check failed. */
export class PipelineError extends Error {
  constructor(message: string, readonly failure: PipelineFailure | null, readonly status: number) {
    super(message);
  }
}

function headers(context: IntelligenceContext): HeadersInit {
  const h: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
  if (context.token) {
    h.Authorization = context.token.startsWith('Bearer ') ? context.token : `Bearer ${context.token}`;
    h['x-laravel-token'] = context.token.replace(/^Bearer\s+/i, '');
  }
  if (context.baseUrl) {
    h['x-laravel-base-url'] = String(context.baseUrl);
    h['x-backend-url'] = String(context.baseUrl);
  }
  const inst = String(context.instituteId ?? '').trim();
  if (inst && inst !== '0') {
    h['X-MCP-Institute-Id'] = inst;
    h['x-sub-institute-id'] = inst;
  }
  return h;
}

function requestKey(prefix: string, context: IntelligenceContext): string {
  const tokenTail = (context.token ?? '').slice(-12);
  return `${prefix}|${context.baseUrl ?? ''}|${context.instituteId ?? ''}|${context.academicYear ?? ''}|${tokenTail}`;
}

const inFlightPipelineState = new Map<string, Promise<PipelineState>>();
const inFlightPipelineOutputs = new Map<string, Promise<PipelineOutputs>>();
const inFlightExamAssessmentQueue = new Map<string, Promise<ExamAssessmentQueue | null>>();

async function request(url: string, init: RequestInit, getTimeoutMs = 65_000): Promise<Response> {
  const isGet = (init.method ?? 'GET').toUpperCase() === 'GET';
  const maxAttempts = isGet ? 3 : 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // Slightly above the proxy's GET timeout so the server returns a 504 JSON message before the browser aborts.
      const timeoutSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(isGet ? getTimeoutMs : 120_000)
        : undefined;
      return await fetch(url, { ...init, ...(init.signal ? {} : timeoutSignal ? { signal: timeoutSignal } : {}) });
    } catch (err) {
      lastError = err;
      const isNetworkError = err instanceof TypeError || (err instanceof Error && /failed to fetch|load failed|network/i.test(err.message));
      if (!isGet || !isNetworkError || attempt >= maxAttempts) {
        if (err instanceof Error && (err.name === 'TimeoutError' || /abort|timeout/i.test(err.message))) {
          throw new PipelineError('The server took too long to respond. Please try again.', null, 504);
        }
        if (isNetworkError) {
          throw new PipelineError('Unable to reach the server right now. Check that the dev server is running and try again.', null, 0);
        }
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 350));
    }
  }
  throw lastError;
}

async function read<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: { success?: boolean; message?: string; data?: T; errors?: PipelineFailure };
  try {
    json = JSON.parse(text);
  } catch {
    throw new PipelineError(`Non-JSON response from server (${res.status})`, null, res.status);
  }
  if (!res.ok || json.success === false) {
    throw new PipelineError(json.errors?.error || json.message || `Request failed with status ${res.status}`, json.errors ?? null, res.status);
  }
  return (json.data ?? json) as T;
}

export async function getPipelineState(module: PipelineModule, context: IntelligenceContext): Promise<PipelineState> {
  const key = requestKey(module, context);
  const existing = inFlightPipelineState.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const res = await request(`/api/ai-pipeline/${module}?action=state`, { method: 'GET', headers: headers(context), cache: 'no-store' });
    return (await read<{ state: PipelineState }>(res)).state;
  })();
  inFlightPipelineState.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightPipelineState.delete(key);
  }
}

/** One line of an Admission / Transport / Inventory agent's action ledger. */
export interface LedgerAction {
  action_id: string;
  type: 'work_item' | 'approval_request';
  status: 'completed' | 'pending_approval' | 'approved' | 'rejected';
  priority: 'high' | 'medium' | 'low';
  title: string;
  record: string;
  detail: string;
  owner: string;
  due: string;
  steps: string[];
  draft: string | null;
  result: string;
  prepared_by: string;
  run_id: string;
  created_at?: string;
  decided_by_name?: string;
  decided_at?: string;
  note?: string;
  official_record_changed: boolean;
  message_sent: boolean;
  history: { status: string; at: string; by: string; note: string }[];
  updated_at?: string | null;
  first_seen?: string | null;
}

export interface LedgerActions {
  counts: { completed: number; pending_approval: number; approved: number; rejected: number; total: number };
  actions: LedgerAction[];
}

export async function getPipelineActions(module: PipelineModule, context: IntelligenceContext, status = ''): Promise<LedgerActions> {
  const res = await fetch(`/api/ai-pipeline/${module}?action=actions&limit=300${status ? `&status=${status}` : ''}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<LedgerActions>(res);
}

/** An administrator's decision on ONE pending action. The agent never decides for them. */
export async function decidePipelineAction(module: PipelineModule, context: IntelligenceContext, actionId: string, decision: 'approve' | 'reject', note = ''): Promise<LedgerAction> {
  const res = await fetch(`/api/ai-pipeline/${module}?action=decide-action`, { method: 'POST', headers: headers(context), body: JSON.stringify({ action_id: actionId, decision, note }), cache: 'no-store' });
  return (await read<{ action: LedgerAction }>(res)).action;
}

export async function getPipelineEso(module: PipelineModule, context: IntelligenceContext): Promise<PipelineEso> {
  const res = await request(`/api/ai-pipeline/${module}?action=eso`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return (await read<{ eso: PipelineEso }>(res)).eso;
}

export async function runPipelineStep(module: PipelineModule, context: IntelligenceContext, options: PipelineRunOptions): Promise<PipelineStepResponse> {
  const res = await fetch(`/api/ai-pipeline/${module}`, {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify(options),
    cache: 'no-store',
  });
  return (await read<{ report: PipelineStepResponse }>(res)).report;
}

// ---- Persisted final outputs and per-agent execution history (Admin Dashboard) ----------

export interface PipelineDraftStudent {
  student_id: number;
  name: string;
  class: string;
  rate_percent: string;
  present: number;
  absent: number;
  absent_streak: number;
  absent_last_7: number;
  severity: string;
  prior_term_percent: number | null;
  change_points: number | null;
}

export interface PipelineDraft {
  teacher_id: number;
  teacher: string;
  class: string;
  students: number;
  severity: string;
  message: string;
  student_rows: PipelineDraftStudent[];
  recommendation_id?: number;
  workflow_run_id?: number;
  workflow_status?: string;
  recommendation_status?: string | null;
  approval_id?: number | null;
  approval_status?: string | null;
  approval_expires_at?: string | null;
  approval_decided_by?: { id: number; name: string | null } | null;
  approval_decided_at?: string | null;
  approval_comment?: string | null;
  reused_pending_draft?: boolean;
  approval_error?: string;
}

export interface PipelineQueueItem {
  category: string;
  severity: string;
  count: number;
  examples: string;
  action: string;
  approver: string;
  found_by_agent: number;
  accounts: Array<{ id: number; name: string }>;
}

export interface PipelineOutput {
  audit_id: number;
  pipeline_run_id: string | null;
  generated_at: string;
  started_by: { id: number | null; name: string | null };
  status: string;
  academic_year: number | null;
  duration_ms: number | null;
  agent_run_ids: Record<string, number | null>;
  gates: Record<string, { name: string; status: string; score: number }>;
  final: {
    headline?: string;
    next_action?: string | null;
    status?: string;
    approval_note?: string;
    persist_error?: string;
    severity?: Record<string, number>;
    window?: { start: string; end: string; days: number };
    threshold_percent?: number;
    at_risk_students?: number;
    unassigned_classes?: Array<{ class: string; students: number; action: string }>;
    drafts?: PipelineDraft[];
    queue?: PipelineQueueItem[];
    active_accounts?: number;
    /** Exam and Time Table. */
    report?: Record<string, unknown>;
    sections?: string[];
    report_tables?: PipelineTable[];
    recommendations?: PipelineRecommendation[];
    unresolved?: Array<{ severity: string; issue: string; why: string }>;
  };
  steps: Array<{
    step: number;
    agent_id: string;
    agent_name: string;
    status: string;
    started_at: string;
    duration_ms: number | null;
    records: { fetched: number; processed: number; produced: number } | null;
    gate_score: number | null;
    tool: string | null;
    agent_run_id: number | null;
    tables_read: string[];
    checks: Record<string, PipelineGateCheck>;
  }>;
}

export interface PipelineRosterAgent {
  order: number;
  agent_id: string;
  name: string;
  purpose: string;
  tables: string[];
  graph: string[];
  tools: string[];
  passes_to: string;
  gate_name: string;
  runs: number;
  first_run_at: string | null;
  last_run_at: string | null;
  last_status: 'completed' | 'failed' | 'never_run';
  last_duration_ms?: number | null;
  last_records?: { fetched: number; processed: number; produced: number } | null;
  last_gate?: { score: number | null; status: string | null; checks: Record<string, PipelineGateCheck> } | null;
  last_started_by?: { id: number | null; name: string | null };
  last_pipeline_run_id?: string | null;
  last_tables_read?: string[];
  last_summary?: Array<{ label: string; value: string | number }>;
}

export interface PipelineOutputs {
  module: PipelineModule;
  outputs: PipelineOutput[];
  roster: PipelineRosterAgent[];
}

/** One persisted agent execution, exactly as the backend stored it (works for cycles the browser ran and cycles the worker ran). */
export interface PipelineRunStep {
  step: number;
  agent_id: string;
  agent_name: string;
  status: 'completed' | 'failed';
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number;
  tool: string | null;
  input: Record<string, unknown>;
  records: { fetched: number; processed: number; produced: number } | null;
  metrics: Array<{ label: string; value: string | number }>;
  findings: string[];
  sources: string[];
  actions: PipelineAction[];
  tables: PipelineTable[];
  gate: PipelineGate | null;
  received: PipelineHandoff | null;
}

export interface PipelineRunDetail {
  pipeline_run_id: string;
  started_at: string | null;
  last_activity_at: string | null;
  started_by: { id: number | null; name: string | null };
  academic_year: number | null;
  steps: PipelineRunStep[];
  final: PipelineFinalOutput | null;
  complete: boolean;
  failed: boolean;
  step_count: number;
}

export interface PipelineRunView {
  module: string;
  agents: PipelineAgentSpec[];
  automation: PipelineAutomation;
  run: PipelineRunDetail | null;
}

export async function getPipelineRun(module: PipelineModule, context: IntelligenceContext, runId?: string): Promise<PipelineRunView> {
  const qs = runId ? `&run_id=${encodeURIComponent(runId)}` : '';
  const res = await request(`/api/ai-pipeline/${module}?action=run${qs}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<PipelineRunView>(res);
}

export async function getPipelineOutputs(module: PipelineModule, context: IntelligenceContext, limit = 5): Promise<PipelineOutputs> {
  const key = requestKey(`${module}_outputs_${limit}`, context);
  const existing = inFlightPipelineOutputs.get(key);
  if (existing) return existing;

  const promise = (async () => {
    // Allow extra headroom above the proxy's 90s outputs timeout for modules with hundreds of completed runs.
    const res = await request(`/api/ai-pipeline/${module}?action=outputs&limit=${limit}`, { method: 'GET', headers: headers(context), cache: 'no-store' }, 95_000);
    return read<PipelineOutputs>(res);
  })();
  inFlightPipelineOutputs.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightPipelineOutputs.delete(key);
  }
}

export async function startPipelineAutomation(module: PipelineModule, context: IntelligenceContext, intervalSeconds?: number, options: { days?: number; threshold?: number; limit?: number } = {}): Promise<PipelineAutomation> {
  const res = await fetch(`/api/ai-pipeline/${module}?action=start`, { method: 'POST', headers: headers(context), body: JSON.stringify({ interval_seconds: intervalSeconds, ...options }), cache: 'no-store' });
  return (await read<{ automation: PipelineAutomation }>(res)).automation;
}

export async function stopPipelineAutomation(module: PipelineModule, context: IntelligenceContext): Promise<PipelineAutomation> {
  const res = await fetch(`/api/ai-pipeline/${module}?action=stop`, { method: 'POST', headers: headers(context), body: JSON.stringify({}), cache: 'no-store' });
  return (await read<{ automation: PipelineAutomation }>(res)).automation;
}

export async function setPipelineInterval(module: PipelineModule, context: IntelligenceContext, intervalSeconds: number): Promise<PipelineAutomation> {
  const res = await fetch(`/api/ai-pipeline/${module}?action=interval`, { method: 'POST', headers: headers(context), body: JSON.stringify({ interval_seconds: intervalSeconds }), cache: 'no-store' });
  return (await read<{ automation: PipelineAutomation }>(res)).automation;
}

// ---- Exam & Assessment: the chapter queue, which runs on the server ------------------------------------------

export interface ExamAssessmentQueueChapter {
  id: number;
  name: string;
  standard_id?: number;
  standard?: string;
  subject_id?: number;
  subject?: string;
  state: 'pending' | 'running' | 'done' | 'waiting' | 'failed' | 'skipped';
  papers: number;
  note: string;
}

export interface ExamAssessmentQueueBatch {
  chapter: string;
  standard?: string;
  subject?: string;
  type: string;
  batch: number;
  asked: number;
  stored: number;
  duplicates: number;
  invalid: number;
  remaining: number;
  at: string;
}

export interface ExamAssessmentQueueAgentStatus {
  order: number;
  agent_id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  activity: string | null;
  duration_ms: number | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface ExamAssessmentQueueProgress {
  chapters: {
    total: number;
    completed: number;
    done: number;
    skipped: number;
    failed: number;
    processing: number;
    pending: number;
    papers_saved: number;
  };
  standards: {
    total: number;
    completed: number;
    processing: number;
    pending: number;
  };
}

export interface ExamAssessmentQueueStandardProgress {
  standard_id: number;
  standard: string;
  total_chapters: number;
  completed_chapters: number;
  processing_chapters: number;
  pending_chapters: number;
  failed_chapters: number;
  papers_saved: number;
  status: 'completed' | 'processing' | 'pending';
}

export interface ExamAssessmentQueuePriority {
  chapter_id: number;
  chapter_name: string;
  standard: string;
  subject: string;
  state: 'queued' | 'running' | 'completed' | 'skipped' | 'failed' | 'cancelled';
  note: string;
  requested_at: string;
  finished_at: string | null;
  run_id?: string | null;
  papers_saved?: number;
  agents?: ExamAssessmentQueueAgentStatus[];
  batches?: ExamAssessmentQueueBatch[];
}

export interface ExamAssessmentPausedLoop {
  status: 'paused';
  index: number;
  total: number;
  current_chapter?: ExamAssessmentQueueChapter | null;
  progress: ExamAssessmentQueueProgress['chapters'];
}

export interface ExamAssessmentPaperBackfill {
  status: 'queued' | 'running' | 'completed' | 'stopped';
  chapters: Array<{
    id: number;
    name: string;
    standard?: string;
    subject?: string;
    state: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
    papers_saved: number;
    missing_types: string[];
    note: string | null;
  }>;
  index: number;
  current_chapter?: ExamAssessmentPaperBackfill['chapters'][number] | null;
  progress: {
    total: number;
    processed: number;
    completed: number;
    failed: number;
    skipped: number;
    pending: number;
    processing: number;
    papers_saved: number;
  };
  note?: string | null;
  started_at: string | null;
  finished_at?: string | null;
}

export interface ExamAssessmentQueue {
  status: 'running' | 'waiting' | 'stopped' | 'completed' | 'failed';
  chapters: ExamAssessmentQueueChapter[];
  index: number;
  /** The agent (1–4) working right now, or null between passes. */
  current_agent: number | null;
  current_chapter?: (ExamAssessmentQueueChapter & { index?: number; number?: number }) | null;
  current_activity?: string | null;
  agents?: ExamAssessmentQueueAgentStatus[];
  progress?: ExamAssessmentQueueProgress;
  standards?: ExamAssessmentQueueStandardProgress[];
  priority?: ExamAssessmentQueuePriority | null;
  paused_loop?: ExamAssessmentPausedLoop | null;
  backfill?: ExamAssessmentPaperBackfill | null;
  /** The pipeline run the agents' stored steps belong to (for the agent panels). */
  run_id: string | null;
  waiting: { kind: 'generation' | 'publish'; value: number | string; text: string } | null;
  auto_approve: boolean;
  batches: ExamAssessmentQueueBatch[];
  note: string | null;
  started_at: string;
  updated_at: string;
  server_time: string;
}

export async function getExamAssessmentQueue(context: IntelligenceContext): Promise<ExamAssessmentQueue | null> {
  const key = requestKey('exam_assessment_queue', context);
  const existing = inFlightExamAssessmentQueue.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const res = await request('/api/ai-pipeline/exam_assessment?action=queue-state', { method: 'GET', headers: headers(context), cache: 'no-store' });
    return (await read<{ queue: ExamAssessmentQueue | null }>(res)).queue;
  })();
  inFlightExamAssessmentQueue.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightExamAssessmentQueue.delete(key);
  }
}

async function queuePost(context: IntelligenceContext, action: string, body: Record<string, unknown>): Promise<ExamAssessmentQueue | null> {
  const res = await request(`/api/ai-pipeline/exam_assessment?action=${action}`, { method: 'POST', headers: headers(context), body: JSON.stringify(body), cache: 'no-store' });
  return (await read<{ queue: ExamAssessmentQueue | null }>(res)).queue;
}

export const startExamAssessmentQueue = (context: IntelligenceContext, body: { chapter_ids: number[]; easy_pct: number; hard_pct: number; auto_approve: boolean }) => queuePost(context, 'queue-start', body);
export const backfillMissingExamAssessmentPapers = (context: IntelligenceContext) => queuePost(context, 'queue-backfill', {});
export const prioritizeExamAssessmentQueueChapter = (context: IntelligenceContext, chapterId: number) => queuePost(context, 'queue-priority', { chapter_id: chapterId });
export const stopExamAssessmentQueue = (context: IntelligenceContext) => queuePost(context, 'queue-stop', {});
export const approveExamAssessmentQueue = (context: IntelligenceContext, kind: 'generation' | 'publish') => queuePost(context, 'queue-approve', { kind });
