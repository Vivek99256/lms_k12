import { resolveAiBaseUrl } from '@/app/components/utils/api_url';
import type { IntelligenceContext } from '@/lib/intelligence/client';

export interface ContentStats {
  total_tasks: number;
  total_generated: number;
  total_verified_existing: number;
  remaining_pending: number;
  is_all_completed: boolean;
}

export interface ContentTaskRecord {
  id: number;
  sub_institute_id: number;
  standard_id: number;
  standard_name: string;
  subject_id: number;
  subject_name: string;
  chapter_id: number;
  chapter_name: string;
  topic_id: number;
  topic_name: string;
  status: 'verified_existing' | 'generated_new' | 'pending' | 'failed' | string;
  content_id: number | null;
  concept_id: number | null;
  action_taken: 'verified_existing' | 'generated_content' | 'skipped' | string;
  content_title: string;
  content_preview: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface CatalogueAgentState {
  sub_institute_id: number;
  agent_key: string;
  is_active: boolean;
  auto_generate_content?: boolean;
  content_agent_status?: string;
  content_tasks_completed?: number;
  content_tasks_generated?: number;
  content_tasks_verified?: number;
  interval_seconds: number;
  last_run_at: string | null;
  last_run_status: string | null;
  next_run_at: string | null;
  last_heartbeat_at: string | null;
  daemon_pid: number | null;
  latest_hash: string | null;
  summary_counts: Record<string, number>;
  content_stats?: ContentStats;
}

export interface HierarchyCounts {
  standards_checked: number;
  subjects_checked: number;
  chapters_checked: number;
  topics_checked: number;
  intelligence_configs_checked: number;
  complete_hierarchies_validated: number;
  missing_subjects_count: number;
  missing_chapters_count: number;
  missing_topics_count: number;
  missing_intelligence_count: number;
  broken_mappings_count: number;
  total_issues_detected: number;
}

export interface HierarchyIssues {
  missing_subjects?: Array<{
    standard_id: number;
    standard_name: string;
    issue: string;
  }>;
  missing_chapters?: Array<{
    standard_id: number;
    standard_name: string;
    subject_id: number;
    subject_name: string;
    issue: string;
  }>;
  missing_topics?: Array<{
    standard_id: number;
    standard_name: string;
    subject_id: number;
    subject_name: string;
    chapter_id: number;
    chapter_title: string;
    issue: string;
  }>;
  missing_intelligence?: Array<{
    standard_id: number;
    standard_name: string;
    subject_id: number;
    subject_name: string;
    chapter_id: number;
    chapter_title: string;
    topic_id: number;
    topic_title: string;
    issue: string;
  }>;
  broken_mappings?: Array<{
    type?: string;
    topic_id?: number;
    topic_title?: string;
    chapter_id?: number;
    issue: string;
  }>;
}

export interface HierarchyValidationReport {
  id?: number;
  agent_key: string;
  agent_name: string;
  sub_institute_id: number;
  status: string;
  message?: string;
  data_hash: string;
  last_run_time: string;
  finished_at?: string;
  next_scheduled_run: string;
  duration_ms: number;
  counts: HierarchyCounts;
  summary?: Record<string, unknown>;
  issues?: HierarchyIssues;
  newly_discovered_issues?: unknown[];
  resolved_issues?: unknown[];
}

export interface CatalogueAgentStateResponse {
  state: CatalogueAgentState | null;
  latest_run: HierarchyValidationReport | null;
  server_time: string;
}

const DEV_TRIZ_BACKEND = 'https://dev.triz.co.in';

function resolveBaseUrl(context: IntelligenceContext): string {
  return resolveAiBaseUrl(context.baseUrl);
}

function resolveEndpoint(context: IntelligenceContext, action?: string): string {
  const base = '/api/teach-learn/catalogue-agent';
  if (!action || action === 'state') return base;
  return `${base}?action=${encodeURIComponent(action)}`;
}

function buildHeaders(context: IntelligenceContext): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (context.token) {
    headers.Authorization = context.token.startsWith('Bearer ') ? context.token : `Bearer ${context.token}`;
    headers['x-laravel-token'] = context.token.replace(/^Bearer\s+/i, '');
  }
  if (context.baseUrl) {
    headers['x-laravel-base-url'] = context.baseUrl;
    headers['x-backend-url'] = context.baseUrl;
  }
  if (context.instituteId && String(context.instituteId).trim() !== '' && String(context.instituteId) !== '0') {
    const instId = String(context.instituteId).trim();
    headers['X-MCP-Institute-Id'] = instId;
    headers['x-sub-institute-id'] = instId;
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: { success?: boolean; message?: string; data?: T; errors?: unknown };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response from server (${res.status})`);
  }

  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Request failed with status ${res.status}`);
  }

  return json.data as T;
}

/**
 * Fetch current continuous monitoring loop status and latest validation results.
 */
export async function getCatalogueAgentState(context: IntelligenceContext): Promise<CatalogueAgentStateResponse> {
  const url = resolveEndpoint(context);
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<CatalogueAgentStateResponse>(res);
}

/**
 * Start the continuous background validation loop from the web interface.
 */
export async function startCatalogueAgentContinuous(
  context: IntelligenceContext,
  intervalSeconds = 60
): Promise<{ activation: unknown; state: CatalogueAgentState; server_time: string }> {
  const url = resolveEndpoint(context, 'start');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ interval_seconds: intervalSeconds }),
    cache: 'no-store',
  });
  return handleResponse<{ activation: unknown; state: CatalogueAgentState; server_time: string }>(res);
}

/**
 * Stop or pause the continuous background validation loop from the web interface.
 */
export async function stopCatalogueAgentContinuous(
  context: IntelligenceContext
): Promise<{ deactivation: unknown; state: CatalogueAgentState; server_time: string }> {
  const url = resolveEndpoint(context, 'stop');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({}),
    cache: 'no-store',
  });
  return handleResponse<{ deactivation: unknown; state: CatalogueAgentState; server_time: string }>(res);
}

/**
 * Trigger an immediate on-demand full hierarchy validation sweep.
 */
export async function runCatalogueAgentValidationNow(
  context: IntelligenceContext
): Promise<{ report: HierarchyValidationReport; state: CatalogueAgentState; server_time: string }> {
  const url = resolveEndpoint(context, 'run-now');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({}),
    cache: 'no-store',
  });
  return handleResponse<{ report: HierarchyValidationReport; state: CatalogueAgentState; server_time: string }>(res);
}

/**
 * Update the validation interval without stopping the loop.
 */
export async function setCatalogueAgentInterval(
  context: IntelligenceContext,
  intervalSeconds: number
): Promise<{ state: CatalogueAgentState; server_time: string }> {
  const url = resolveEndpoint(context, 'interval');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ interval_seconds: intervalSeconds }),
    cache: 'no-store',
  });
  return handleResponse<{ state: CatalogueAgentState; server_time: string }>(res);
}

/**
 * Toggle Content Agent automatic content generation for missing intelligence.
 */
export async function toggleAutoGenerateContent(
  context: IntelligenceContext,
  enabled: boolean
): Promise<{ state: CatalogueAgentState; server_time: string }> {
  const url = resolveEndpoint(context, 'auto-generate-toggle');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ enabled }),
    cache: 'no-store',
  });
  return handleResponse<{ state: CatalogueAgentState; server_time: string }>(res);
}

/**
 * Trigger Content Agent to process a batch of pending topics on demand.
 */
export async function runContentAgentBatch(
  context: IntelligenceContext,
  batchLimit = 10
): Promise<{ batch_result: unknown; report: HierarchyValidationReport; state: CatalogueAgentState; content_stats: ContentStats; server_time: string }> {
  const url = resolveEndpoint(context, 'auto-generate-batch');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ limit: batchLimit }),
    cache: 'no-store',
  });
  return handleResponse<{ batch_result: unknown; report: HierarchyValidationReport; state: CatalogueAgentState; content_stats: ContentStats; server_time: string }>(res);
}

/**
 * Fetch recent Content Agent tasks ledger records.
 */
export async function getContentTasksLedger(
  context: IntelligenceContext,
  limit = 50,
  status?: string
): Promise<{ tasks: ContentTaskRecord[]; stats: ContentStats; server_time: string }> {
  const baseUrl = resolveEndpoint(context, 'content-tasks');
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}limit=${encodeURIComponent(limit)}${status ? `&status=${encodeURIComponent(status)}` : ''}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<{ tasks: ContentTaskRecord[]; stats: ContentStats; server_time: string }>(res);
}

export interface CatalogueStandard {
  id: number;
  name: string;
  grade_id?: number;
}

export interface CatalogueSubject {
  subject_id: number;
  subject_name: string;
  standard_id: number;
}

export interface CatalogueChapter {
  id: number;
  chapter_name: string;
  sort_order: number;
  standard_id: number;
  subject_id: number;
}

export interface ContentResourceStatus {
  key: string;
  name: string;
  exists: boolean;
  content_id: number | null;
  title: string | null;
  file_type: string | null;
}

export interface AvailableGenerator {
  id: string;
  label: string;
  available: boolean;
  generator: string | null;
  note?: string;
  description?: string;
}

export interface ContentCoverageCheck {
  exists: boolean;
  standard_id: number;
  standard_name: string;
  subject_id: number;
  subject_name: string;
  chapter_id: number;
  chapter_name: string;
  total_checked: number;
  existing_count: number;
  missing_count: number;
  resources_status: ContentResourceStatus[];
  available_generators: AvailableGenerator[];
  teaching_approaches: string[];
}

export interface PipelineStep {
  step: number;
  agent_name: string;
  agent_id: string;
  tool: string;
  status: 'success' | 'failed';
  duration_ms: number;
  input: Record<string, unknown>;
  output_summary: string;
}

export interface PipelineGate {
  gate: number;
  name: string;
  status: 'passed' | 'failed';
  [key: string]: unknown;
}

export interface UnifiedTeachLearnReport {
  success: boolean;
  step?: 1 | 2 | 3 | 'all';
  pipeline_status: 'completed' | 'failed' | 'step_1_completed' | 'step_2_completed' | string;
  sub_institute_id: number;
  generated_at: string;
  total_duration_ms: number;
  step_result?: PipelineStep;
  gate?: PipelineGate;
  handover?: Record<string, any>;
  error?: string;
  standard: {
    id: number;
    name: string;
    total_subjects: number;
    total_chapters: number;
  };
  curriculum: {
    subjects: Array<{ subject_id: number; subject_name: string; category: string; chapter_count: number }>;
    chapters_sample: Array<{ chapter_id: number; chapter_name: string; subject_id: number; subject_name: string }>;
    total_chapters: number;
  };
  activity_timeline: {
    total_activities: number;
    window: string;
    activities: Array<{
      id: number | null;
      kind: string;
      title: string;
      subject: string;
      date: string | null;
      status: string;
      when: string;
    }>;
  };
  content_readiness: {
    total_chapters_analyzed: number;
    fully_covered: number;
    partially_covered: number;
    missing_components_summary: Record<string, number>;
    four_type_model: Record<string, unknown>;
    chapter_details: Array<{
      id: number;
      name: string;
      standard: string;
      subject: string;
      concepts_count: number;
      status: string;
      coverage_pct: number;
      missing: string[];
      covered: string[];
    }>;
  };
  pipeline_execution: {
    steps: PipelineStep[];
    gates: PipelineGate[];
  };
  content_generation?: {
    scope: {
      standard_id?: number;
      standard_name?: string;
      standard_ids?: number[];
      subject_ids?: number[];
      chapter_ids?: number[];
      chapter_id?: number;
      chapter_name?: string;
      chapters?: Array<{
        id: number;
        name: string;
        standard_id?: number;
        subject_id?: number;
      }>;
    };
    teaching_approach?: string;
    student_experiences?: string[];
    selected_resources?: string[];
    selected_template?: string;
    existing_found?: Array<{
      chapter_id: number;
      chapter_name: string;
      resource_type: string;
      content_id: number;
      title: string;
      status: string;
      is_new: boolean;
    }>;
    missing_identified?: Array<{
      chapter_id: number;
      chapter_name: string;
      resource_type: string;
      status: string;
    }>;
    generated_resources?: Array<{
      success?: boolean;
      content_id: number;
      resource_type: string;
      category?: string;
      title: string;
      status: string;
      url?: string;
      file_type?: string;
      chapter_id?: number;
      chapter_name?: string;
      is_new?: boolean;
    }>;
    verified_resources?: Array<{
      chapter_id?: number;
      chapter_name?: string;
      type: string;
      status: string;
      content_id: number;
      title: string;
      url?: string;
      file_type?: string;
      is_new?: boolean;
      message?: string;
    }>;
    generated_count?: number;
    skipped_count?: number;
    failed_count?: number;
    failed_resources?: Array<{ chapter_id: number; resource_type: string; error: string }>;
    /**
     * Presentations and study documents started in the background (they take minutes). There is no review step: each stores itself
     * once it passes validation, and getResourceStatus says when it has.
     */
    pending_resources?: PendingResource[];
    pending_count?: number;
    images_applied?: boolean;
    verified_count?: number;
    duplicates_prevented?: number;
    assessment_created?: boolean;
    summary_message?: string;
    coverage_before?: ContentCoverageCheck;
  };
  quality_scorecard?: {
    composite_score: number;
    overall_status: string;
    quality_tier: string;
    gates_evaluated?: number;
    evaluated_at?: string;
    gates?: Record<string, any>;
    remediation_recommendations?: string[];
  };
  handoffs?: {
    step_1_to_step_2?: { valid: boolean; from?: string; to?: string; message?: string; error?: string; standard_id?: number; chapters_count?: number; payload_summary?: Record<string, any> };
    step_2_to_step_3?: { valid: boolean; from?: string; to?: string; message?: string; error?: string; existing_count?: number; missing_count?: number; payload_summary?: Record<string, any> };
  };
}

export interface RunPipelineOptions {
  step?: 1 | 2 | 3 | 'all';
  handover?: Record<string, unknown>;
  standard_name?: string;
  standard_id?: number;
  standard_ids?: number[];
  subject_id?: number;
  subject_ids?: number[];
  chapter_id?: number;
  chapter_ids?: number[];
  teaching_approach?: string;
  student_experiences?: string[];
  selected_resources?: string[];
  /** Teacher training only: the whole chapter (default) or one concept of a single chapter. */
  teacher_training_scope?: 'chapter' | 'concept';
  teacher_training_concept_id?: number;
  selected_template?: 'modern_tech' | 'academic_classic' | 'vibrant_creative' | 'stem_blueprint' | 'warm_editorial' | 'minimalist_clean' | 'infographic_visual' | 'gamified_quest' | string;
  generate_assessment?: boolean;
  /** Optional user-chosen images (http(s) URL or site path) for the generated layouts. Omitted when none are chosen. */
  selected_images?: { hero?: string; hook?: string };
  check_only?: boolean;
  days_back?: number;
  days_ahead?: number;
  limit?: number;
  content_limit?: number;
}

/**
 * Fetch real database standards for the active institute.
 */
export async function fetchCatalogueStandards(
  context: IntelligenceContext
): Promise<{ standards: CatalogueStandard[]; count: number; server_time: string }> {
  const url = resolveEndpoint(context, 'standards');
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<{ standards: CatalogueStandard[]; count: number; server_time: string }>(res);
}

/**
 * Fetch real database subjects mapped to the selected standard(s).
 */
export async function fetchCatalogueSubjects(
  context: IntelligenceContext,
  standardIds?: number[] | number
): Promise<{ subjects: CatalogueSubject[]; count: number; server_time: string }> {
  const url = resolveEndpoint(context, 'subjects');
  const ids = Array.isArray(standardIds) ? standardIds.join(',') : standardIds != null ? String(standardIds) : '';
  const finalUrl = ids ? `${url}&standard_ids=${encodeURIComponent(ids)}` : url;
  const res = await fetch(finalUrl, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<{ subjects: CatalogueSubject[]; count: number; server_time: string }>(res);
}

/**
 * Fetch real database chapters for the selected subject(s) and standard(s).
 */
export async function fetchCatalogueChapters(
  context: IntelligenceContext,
  standardIds?: number[] | number,
  subjectIds?: number[] | number
): Promise<{ chapters: CatalogueChapter[]; count: number; server_time: string }> {
  const url = resolveEndpoint(context, 'chapters');
  const stdParam = Array.isArray(standardIds) ? standardIds.join(',') : standardIds != null ? String(standardIds) : '';
  const subParam = Array.isArray(subjectIds) ? subjectIds.join(',') : subjectIds != null ? String(subjectIds) : '';
  const finalUrl = `${url}&standard_ids=${encodeURIComponent(stdParam)}&subject_ids=${encodeURIComponent(subParam)}`;
  const res = await fetch(finalUrl, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<{ chapters: CatalogueChapter[]; count: number; server_time: string }>(res);
}

/**
 * Check whether content already exists for a Chapter before generating content.
 */
export async function checkChapterContent(
  context: IntelligenceContext,
  params: { standard_id: number; subject_id?: number; chapter_id?: number }
): Promise<{ coverage: ContentCoverageCheck; server_time: string }> {
  const url = resolveEndpoint(context, 'check-content');
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify(params),
    cache: 'no-store',
  });
  return handleResponse<{ coverage: ContentCoverageCheck; server_time: string }>(res);
}

/**
 * Execute the complete 3-agent synchronized Teach/Learn pipeline:
 *   1. Course Catalogue Agent -> Gate 1
 *   2. Activity Timeline Agent -> Gate 2
 *   3. Content Model Coverage Agent -> Gate 3 -> Unified Teach/Learn Report
 */
/** One resource AI Stack started in the background. */
export interface PendingResource {
  kind: 'presentation' | 'document';
  chapter_id: number;
  chapter_name?: string;
  standard_id?: number;
  subject_id?: number;
  resource_type: string;
  /** Presentation only: the Course Presentation run to ask about. */
  run?: string;
  /** Document only: revision_notes | remedial | activities | assessment. */
  document_kind?: string;
  format_label?: string;
  /** Presentation only: what a retry needs to start the same draft again. */
  format?: string;
  teaching_approach?: string;
  status: 'generating';
  message?: string;
}

export interface ResourceStatusItem {
  kind: string;
  chapter_id: number;
  run?: string;
  document_kind?: string;
  /** queued = waiting for a worker; running = a worker has it; stored / failed are final. */
  state: 'queued' | 'running' | 'stored' | 'failed';
  content_id?: number;
  url?: string | null;
  error?: string;
  /** Failed only because no worker took the job, so trying again is meaningful. */
  retryable?: boolean;
  /** What the run is doing right now, read from the run record, the worker heartbeat and the queue. Absent for presentations. */
  progress?: ResourceProgress;
}

export interface ResourceProgressStep {
  key: string;
  label: string;
  status: 'done' | 'active' | 'pending';
}

export interface ResourceProgressEstimate {
  /** Median real run time of finished runs of this kind; null when none has been recorded. */
  typical_seconds: number | null;
  based_on_runs: number;
  remaining_seconds: number | null;
  expected_completion_at: string | null;
  /** Why there is no (or only a rough) estimate. */
  reason: string | null;
}

export interface ResourceProgressOther {
  kind: string;
  chapter_id: number;
  chapter_name: string | null;
  standard: string | null;
  subject: string | null;
  state: string;
  queued_at: string | null;
  started_at: string | null;
  elapsed_seconds: number | null;
  typical_seconds: number | null;
  remaining_seconds: number | null;
  expected_completion_at: string | null;
}

/** Where a task stands in the line of open tasks, and when it is expected to start and finish (null, with the reason, when that cannot be measured). */
export interface ResourceQueuePosition {
  position: number;
  of: number;
  expected_start_at: string | null;
  expected_completion_at: string | null;
  reason: string | null;
}

export interface QueueTask {
  key: string;
  position: number;
  kind: string;
  chapter_id: number;
  chapter_name: string | null;
  standard: string | null;
  subject: string | null;
  state: 'running' | 'waiting';
  phase_label: string;
  queued_at: string | null;
  started_at: string | null;
  typical_seconds: number | null;
  based_on_runs: number;
  expected_start_at: string | null;
  expected_completion_at: string | null;
  reason: string | null;
}

/** The whole line of open tasks, read from the worker and the database. */
export interface ResourceQueue {
  sequential: boolean;
  worker: { seen_recently: boolean; last_activity_at: string | null; jobs_running_now: number; applicable: boolean };
  open_tasks: number;
  running_tasks: number;
  waiting_tasks: number;
  current: QueueTask | null;
  tasks: QueueTask[];
  expected_completion_at: string | null;
  expected_completion_reason: string | null;
}

export interface ResourceProgress {
  phase: 'waiting_for_worker' | 'waiting_for_turn' | 'waiting_to_retry' | 'loading' | 'calling_model' | 'processing' | 'saving' | 'completed' | 'failed';
  queue_position?: ResourceQueuePosition;
  phase_label: string;
  /** What this means, in words. */
  detail: string;
  agent: string;
  worker: { seen_recently: boolean; last_activity_at: string | null; jobs_running_now: number; host: string | null };
  steps: ResourceProgressStep[];
  steps_done: number;
  steps_total: number;
  attempt: number | null;
  max_attempts: number;
  model_calls_done: number | null;
  queued_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  elapsed_seconds: number | null;
  queue_wait_seconds: number | null;
  last_sign_of_life_seconds: number | null;
  jobs_ahead: number | null;
  estimate: ResourceProgressEstimate;
  /** Proof of saving, looked up again in the database when the item is stored. */
  persisted: {
    content_master: { id: number; title: string; category: string } | null;
    /** Assessment only: how many of the paper's questions were found in the Question Bank, out of how many it has. */
    question_bank_questions?: number;
    paper_questions?: number;
    /** Assessment only: valid questions the chapter now holds in the Question Master. */
    question_bank_valid?: number;
  } | null;
  /** Assessment only: the live Question Master counts of the run (valid vs target, generated so far, what is being written now). */
  question_master: {
    target: number;
    valid: number;
    generated: number;
    to_generate: number;
    concept: string | null;
    formats: string[];
    done?: boolean;
  } | null;
  others: ResourceProgressOther[];
  /** Server clock when this was read, so the screen can tick elapsed time without trusting the browser's clock. */
  generated_at: string;
}

/** Try again an item whose worker never started. The server keeps a still-queued job (no duplicate) or queues a new one. */
export async function retryResource(context: IntelligenceContext, item: PendingResource): Promise<ResourceStatusItem | null> {
  const res = await fetch(resolveEndpoint(context, 'resource-retry'), {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ item }),
    cache: 'no-store',
  });
  const data = await handleResponse<{ item?: ResourceStatusItem }>(res);
  return data?.item ?? null;
}

/** The visible concepts of one chapter, for choosing a single concept. Read-only. */
export async function getChapterConcepts(context: IntelligenceContext, chapterId: number): Promise<Array<{ id: number; name: string }>> {
  const res = await fetch(resolveEndpoint(context, 'chapter-concepts'), {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ chapter_id: chapterId }),
    cache: 'no-store',
  });
  const data = await handleResponse<{ concepts?: Array<{ id: number; name: string }> }>(res);
  return data?.concepts ?? [];
}

/** Where each background resource has got to: running, stored (with its content id) or failed (with the reason). Read-only. */
export async function getResourceStatus(
  context: IntelligenceContext,
  items: Array<Pick<ResourceStatusItem, 'kind' | 'chapter_id' | 'run' | 'document_kind'>>
): Promise<ResourceStatusItem[]> {
  const res = await fetch(resolveEndpoint(context, 'resource-status'), {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ items }),
    cache: 'no-store',
  });
  const data = await handleResponse<{ items?: ResourceStatusItem[] }>(res);
  return data?.items ?? [];
}

/** The same read as getResourceStatus, plus the whole line of open tasks (which is running, the order of the rest, expected finish). */
export async function getResourceStatusWithQueue(
  context: IntelligenceContext,
  items: Array<Pick<ResourceStatusItem, 'kind' | 'chapter_id' | 'run' | 'document_kind'>>
): Promise<{ items: ResourceStatusItem[]; queue: ResourceQueue | null; serverTime: string | null }> {
  const res = await fetch(resolveEndpoint(context, 'resource-status'), {
    method: 'POST',
    headers: buildHeaders(context),
    body: JSON.stringify({ items }),
    cache: 'no-store',
  });
  const data = await handleResponse<{ items?: ResourceStatusItem[]; queue?: ResourceQueue | null; server_time?: string }>(res);
  return { items: data?.items ?? [], queue: data?.queue ?? null, serverTime: data?.server_time ?? null };
}

export async function runTeachLearnPipeline(
  context: IntelligenceContext,
  options: RunPipelineOptions = {}
): Promise<{ report: UnifiedTeachLearnReport; server_time: string }> {
  const url = resolveEndpoint(context, 'pipeline');
  const send = () =>
    fetch(url, {
      method: 'POST',
      headers: buildHeaders(context),
      body: JSON.stringify(options),
      cache: 'no-store',
    });
  let res = await send();
  // Retry transient gateway errors (502/503); do not blindly double-wait on a hard 504 timeout.
  if (res.status === 502 || res.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    res = await send();
  }
  return handleResponse<{ report: UnifiedTeachLearnReport; server_time: string }>(res);
}

/**
 * Merge sequential per-chapter Step 3 reports into one UnifiedTeachLearnReport
 * matching the single-request backend response shape.
 */
export function mergeStep3ChapterReports(reports: UnifiedTeachLearnReport[]): UnifiedTeachLearnReport {
  if (reports.length === 0) {
    throw new Error('No chapter reports were returned.');
  }
  if (reports.length === 1) {
    return reports[0];
  }

  const last = reports[reports.length - 1];
  const allChapters = reports.flatMap((r) => r.content_generation?.scope?.chapters ?? []);
  const allChapterIds = Array.from(
    new Set(reports.flatMap((r) => r.content_generation?.scope?.chapter_ids ?? []))
  );
  const existingFound = reports.flatMap((r) => r.content_generation?.existing_found ?? []);
  const missingIdentified = reports.flatMap((r) => r.content_generation?.missing_identified ?? []);
  const generatedResources = reports.flatMap((r) => r.content_generation?.generated_resources ?? []);
  const verifiedResources = reports.flatMap((r) => r.content_generation?.verified_resources ?? []);
  const failedResources = reports.flatMap((r) => r.content_generation?.failed_resources ?? []);
  const pendingResources = reports.flatMap((r) => r.content_generation?.pending_resources ?? []);

  const generatedCount = reports.reduce((sum, r) => sum + Number(r.content_generation?.generated_count ?? 0), 0);
  const skippedCount = reports.reduce((sum, r) => sum + Number(r.content_generation?.skipped_count ?? 0), 0);
  const failedCount = reports.reduce((sum, r) => sum + Number(r.content_generation?.failed_count ?? 0), 0);
  const pendingCount = reports.reduce((sum, r) => sum + Number(r.content_generation?.pending_count ?? 0), 0);
  const verifiedCount = reports.reduce((sum, r) => sum + Number(r.content_generation?.verified_count ?? 0), 0);
  const duplicatesPrevented = reports.reduce((sum, r) => sum + Number(r.content_generation?.duplicates_prevented ?? 0), 0);
  const totalDurationMs = reports.reduce((sum, r) => sum + Number(r.total_duration_ms ?? 0), 0);
  const step3DurationMs = reports.reduce(
    (sum, r) => sum + Number(r.pipeline_execution?.steps?.[2]?.duration_ms ?? 0),
    0
  );

  const chapterDetails = reports.flatMap((r) => r.content_readiness?.chapter_details ?? []);
  const mergedSteps = (last.pipeline_execution?.steps ?? []).map((s, idx) =>
    idx === 2
      ? {
          ...s,
          duration_ms: step3DurationMs,
          output_summary: `Processed ${reports.length} chapter(s): ${pendingCount} queued in background, ${generatedCount} generated, ${verifiedCount} verified existing${failedCount > 0 ? `, ${failedCount} failed` : ''}.`,
        }
      : s
  );

  const summaryMessage =
    pendingCount > 0 && generatedCount === 0
      ? `${pendingCount} resource(s) are being generated in the background across ${reports.length} chapter(s) and are stored automatically in Classroom Resource once they pass validation. Verified and reused ${verifiedCount} existing resource(s).`
      : `Processed ${reports.length} chapter(s): generated ${generatedCount}, verified existing ${verifiedCount}, queued ${pendingCount}${failedCount > 0 ? `, failed ${failedCount}` : ''}.`;

  return {
    ...last,
    total_duration_ms: totalDurationMs,
    content_readiness: last.content_readiness
      ? {
          ...last.content_readiness,
          chapter_details: chapterDetails,
        }
      : last.content_readiness,
    pipeline_execution: last.pipeline_execution
      ? {
          ...last.pipeline_execution,
          steps: mergedSteps,
        }
      : last.pipeline_execution,
    content_generation: {
      ...(last.content_generation ?? {}),
      scope: {
        ...(last.content_generation?.scope ?? {}),
        chapter_ids: allChapterIds,
        chapters: allChapters,
      },
      existing_found: existingFound,
      missing_identified: missingIdentified,
      generated_resources: generatedResources,
      verified_resources: verifiedResources,
      failed_resources: failedResources,
      pending_resources: pendingResources,
      generated_count: generatedCount,
      skipped_count: skippedCount,
      failed_count: failedCount,
      pending_count: pendingCount,
      verified_count: verifiedCount,
      duplicates_prevented: duplicatesPrevented,
      assessment_created: reports.some((r) => Boolean(r.content_generation?.assessment_created)),
      summary_message: summaryMessage,
    },
  };
}

export interface ExecutiveKnowledge {
  summary: string;
  schemas_and_relationships: string[];
  academic_curriculum_knowledge?: string[];
  pedagogical_knowledge?: string[];
  live_metrics: Record<string, number>;
  tables_and_sources: string[];
}

export interface AgentCapabilityItem {
  agent: string;
  name: string;
  description: string;
  status: 'fully_implemented' | 'partially_implemented' | 'unavailable';
  handler?: string;
}

export interface ExecutiveAbilities {
  summary: string;
  skills: string[];
  capabilities?: AgentCapabilityItem[];
  constraints_and_safeguards: string[];
}

export interface ExecutiveResponsibilities {
  summary: string;
  must_do: string[];
  must_not_do: string[];
  allowed_data_access: string[];
  dependencies: string;
  input_contract: Record<string, unknown>;
  output_contract: Record<string, unknown>;
  stopping_conditions: string[];
  error_handling: string;
  handoff_rules: string;
  state_and_history: string;
}

export interface ExecutiveQuality {
  summary: string;
  applicable_gates: string[];
  quality_rules: string[];
  scoring_formula: string;
  live_quality_score: number;
  tenant_isolation_verified: boolean;
  deduplication_enforced?: boolean;
}

export interface CapabilityRegistrySummary {
  total: number;
  fully_implemented: number;
  partially_implemented: number;
  unavailable: number;
  readiness_percentage: number;
}

export interface AgentEsoStructuredObject {
  knowledge: {
    summary: string;
    items: string[];
    tables_and_sources?: string[];
  };
  activities: {
    summary: string;
    items: string[];
  };
  abilities: {
    summary: string;
    skills: string[];
    constraints_and_safeguards?: string[];
  };
  usage: {
    summary: string;
    step_by_step_flow: string[];
    upstream_dependencies?: string;
    downstream_handoff?: string;
  };
}

export interface AgentEsoDetail {
  order: number;
  name: string;
  agent_id: string;
  backend_key: string;
  module: string;
  status: string;
  trigger: string;
  tool_key: string;
  tool_alias: string;
  role_description: string;
  knowledge_requirements: Record<string, unknown>;
  database_resources: {
    primary_tables: string[];
    live_metrics: Record<string, number>;
  };
  input_schema: {
    type?: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };
  inputs_received_from_upstream?: Record<string, string>;
  outputs: Record<string, string>;
  validation_rules: {
    gate: number;
    name: string;
    enforcement: string;
    rules: string[];
  };
  ek?: ExecutiveKnowledge;
  ea?: ExecutiveAbilities;
  er?: ExecutiveResponsibilities;
  eq?: ExecutiveQuality;
  eso?: AgentEsoStructuredObject;
}

export interface ExpertSystemOverviewData {
  overview: {
    system_name: string;
    framework_version?: string;
    module: string;
    sub_institute_id: number;
    architecture: string;
    generated_at: string;
    total_agents: number;
    status: string;
    capability_summary?: CapabilityRegistrySummary;
  };
  agents: {
    agent_1: AgentEsoDetail;
    agent_2: AgentEsoDetail;
    agent_3: AgentEsoDetail;
  };
  execution_workflow: {
    pattern: string;
    execution_order: string[];
    data_flow: Record<string, string>;
    isolation_and_safety: Record<string, boolean>;
  };
  capability_registry?: {
    summary: CapabilityRegistrySummary;
    items: Record<string, AgentCapabilityItem>;
  };
}

/**
 * Fetch the live Executive Skill Object (ESO) for all three Teach/Learn agents.
 */
export async function getExpertSystemOverview(
  context: IntelligenceContext
): Promise<{ eso: ExpertSystemOverviewData; server_time: string }> {
  const url = resolveEndpoint(context, 'eso');
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(context),
    cache: 'no-store',
  });
  return handleResponse<{ eso: ExpertSystemOverviewData; server_time: string }>(res);
}
