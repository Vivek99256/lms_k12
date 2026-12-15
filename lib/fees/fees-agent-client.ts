import type { IntelligenceContext } from '@/lib/intelligence/client';

/**
 * Client for the Fees sequential agent pipeline (`/api/fees/agent` -> `/api/ai/fees/agent/*`).
 * Shapes mirror the backend `FeesAgentPipelineService` report and `FeesEsoRegistry` object.
 */

export interface FeesGateCheck {
  status: 'passed' | 'failed';
  message: string;
}

export interface FeesGate {
  gate: string;
  name: string;
  status: 'passed' | 'failed';
  score: number;
  passed_checks: number;
  total_checks: number;
  checks: Record<string, FeesGateCheck>;
}

export interface FeesPipelineStep {
  step: number;
  agent_name: string;
  agent_id: string;
  tool: string;
  status: 'success' | 'failed';
  gate: string;
  gate_score: number;
  duration_ms: number;
  /** The real times (ISO, with zone) of this agent's own work. */
  started_at?: string;
  finished_at?: string;
  input: Record<string, unknown>;
  output_summary: Record<string, unknown>;
  actions?: FeesAction[];
  output?: Record<string, unknown> & {
    records_received?: number;
    records_fetched?: number;
    records_processed?: number;
    eligible_count?: number;
    held_back_count?: number;
    records_passed?: number;
    tables_accessed?: string[];
    input_received?: Record<string, unknown>;
    candidates?: FeesCandidate[];
    eligible?: FeesCandidate[];
    held_back?: FeesCandidate[];
    recipients?: Array<Record<string, unknown>>;
    unreachable?: Array<Record<string, unknown>>;
    recent_receipts_sample?: Array<Record<string, unknown>>;
    recent_reminders_sample?: Array<Record<string, unknown>>;
    classes_with_most_pending?: Array<{ standard_name: string; standard_id?: number; outstanding: number; students_owing: number; collection_rate?: string | null }>;
  };
}

export interface FeesAgentWorkValue {
  label: string;
  value: string | number | null;
  kind: 'money' | 'count' | 'percent' | 'text';
}

export interface FeesAgentWorkTable {
  title: string;
  columns: string[];
  kinds: Array<'money' | 'count' | 'text'>;
  rows: Array<Array<string | number | null>>;
}

export interface FeesAgentKnowledgeGraphUse {
  graph: string;
  queries: number;
  edges_returned: number;
  neo4j_hits: number;
  sql_ontology_hits: number;
  errors: number;
  sample_paths: string[];
  schedule_integrity?: string;
  cross_module_insights?: number;
  insight_titles?: string[];
}

export interface FeesAgentWork {
  agent: string;
  did: string;
  values: FeesAgentWorkValue[];
  tables: FeesAgentWorkTable[];
  handed_over: string;
  knowledge_graph: FeesAgentKnowledgeGraphUse | null;
}

export interface FeesHandoffStage {
  stage: number;
  from_agent: string;
  to_agent: string;
  handoff_title: string;
  input_records: number;
  processed_records: number;
  eligible_records?: number;
  held_back_records?: number;
  passed_records: number;
  validation_gate: string;
  validation_status: string;
  duration_ms: number;
  summary: string;
  agent_work?: FeesAgentWork;
}

export interface FeesStorageLocations {
  state_table: string;
  audit_runs_table: string;
  dispatch_audit_table: string;
  sms_log_table: string;
  logged_run_references?: string[];
  approval_status?: string;
}

export interface FeesCandidate {
  student_id: number;
  student_name: string | null;
  enrollment_no: string | null;
  class: string | null;
  standard_name?: string | null;
  outstanding: number;
  actual_outstanding?: number;
  is_custom_amount?: boolean;
  custom_amount?: number;
  pending_items: number;
  evidence?: Array<Record<string, unknown>> | null;
  reason?: string;
  last_reminder?: {
    recorded_at?: string;
    channel?: string;
    batch?: string;
  };
  knowledge_graph_path?: string;
  knowledge_graph_payment_edge?: string;
  graph_evidence?: Record<string, unknown>;
}

export interface FeesStudentCollection {
  student_id: number;
  student_name: string;
  enrollment_no: string | null;
  standard_name: string | null;
  receipts_count: number;
  total_paid: number;
  latest_payment_date: string | null;
  payment_mode: string;
}

export interface FeesPaymentModeSummary {
  mode: string;
  total_amount: number;
  receipt_count: number;
}

export interface FeesSentReminderRecord {
  reminder_id: number;
  student_id: number;
  student_name: string;
  class: string | null;
  channel: string;
  contact_masked: string | null;
  outstanding: number;
  status: string;
  delivery_status: string;
  sent_at: string;
}

export interface FeesFinancialAnalytics {
  total_demand: number;
  total_collected: number;
  total_outstanding: number;
  collection_rate: number;
  paying_students_count: number;
  non_paying_students_count: number;
  total_enrolled_students: number;
  total_receipts_count: number;
  student_wise_collections: FeesStudentCollection[];
  payment_modes: FeesPaymentModeSummary[];
  reminders_summary: {
    total_sent: number;
    total_email_sent: number;
    total_sms_sent: number;
    history: FeesSentReminderRecord[];
  };
}

export interface FeesKnowledgeGraphCard {
  id: string;
  title: string;
  category: string;
  severity: string;
  available: boolean;
  reason?: string | null;
  evidence?: Record<string, unknown>;
}

export interface FeesKnowledgeGraphReasoning {
  engine: string;
  cross_module_engine: string;
  recommendation_engine: string;
  knowledge_graph_active: boolean;
  neo4j_hybrid_active: boolean;
  centralized_kg_tables_used: string[];
  reasoning_cards: FeesKnowledgeGraphCard[];
  cross_module_insights: FeesKnowledgeGraphCard[];
  graph_path_format: string;
}

export interface FeesPipelineReport {
  success: boolean;
  pipeline_status: string;
  sub_institute_id: number;
  academic_year: number;
  academic_year_source: string;
  generated_at: string;
  total_duration_ms: number;
  note: string | null;
  quality_scorecard: {
    composite_score: number;
    overall_status: 'passed' | 'flagged';
    gates_evaluated: number;
    quality_tier: string;
    gates: Record<string, FeesGate>;
  };
  ledger_position: {
    headline: string | null;
    total_demand: number | null;
    total_collected: number | null;
    total_outstanding: number | null;
    overdue_amount: number | null;
    collection_rate: string | null;
    students_owing: number | null;
    students_fully_paid: number | null;
    aging?: Record<string, unknown>;
    classes_with_most_pending: Array<{ standard_name: string; standard_id?: number; outstanding: number; students_owing: number; collection_rate?: string | null }>;
  };
  arrears_scan: {
    cohort_size: number;
    students_checked: number;
    truncated: boolean;
    defaulter_count: number;
    total_outstanding_in_scan: number;
    failed_lookups: number;
    candidates: FeesCandidate[];
  };
  evidence_analysis: {
    eligible: FeesCandidate[];
    held_back: FeesCandidate[];
    evidence_lookups_count?: number;
    reminder_history_checked?: number;
    recent_reminders_sample?: Array<Record<string, unknown>>;
    recent_receipts_sample?: Array<Record<string, unknown>>;
    collection_in_period: {
      period: { label?: string } | null;
      total_collected: number | null;
      receipts: number | null;
      by_payment_mode?: Array<Record<string, unknown>>;
    };
  };
  reminder_draft: {
    attempted: boolean;
    available: boolean;
    message: string | null;
    channel: string | null;
    deadline: string | null;
    recipient_count: number;
    unreachable_count: number;
    total_outstanding: number;
    recipients: Array<{
      student_id: number;
      name: string;
      class: string | null;
      outstanding: number;
      actual_outstanding?: number;
      is_custom_amount?: boolean;
      outstanding_label?: string;
      actual_outstanding_label?: string;
      contact_masked: string;
      is_test_contact?: boolean;
      contact_destination?: string;
    }>;
    unreachable: Array<{ student_id: number; name: string; class: string | null; outstanding: number; reason: string }>;
    sample_subject?: string | null;
    sample_message: string | null;
    warnings: string[];
    fingerprint: string | null;
    sent: number;
    next_action: string;
  };
  handoffs?: Record<string, { valid: boolean; message?: string; error?: string; candidates_count?: number; eligible_count?: number; held_back_count?: number }>;
  handoff_chain?: FeesHandoffStage[];
  financial_analytics?: FeesFinancialAnalytics;
  knowledge_graph_reasoning?: FeesKnowledgeGraphReasoning;
  storage_locations?: FeesStorageLocations;
  pipeline_execution: { steps: FeesPipelineStep[]; gates: FeesGate[] };
}

export interface FeesPipelineFailure {
  failed_at_gate?: number;
  error?: string;
  run_id?: string;
  details?: {
    run_id?: string;
    gate_1?: FeesGate;
    gate_2?: FeesGate;
    gate_3?: FeesGate;
    gate_4?: FeesGate;
    gate_5?: FeesGate;
    steps?: FeesPipelineStep[];
    step_result?: FeesStepResult;
    /** Set when Stop cancelled an automatic cycle before its next agent. */
    cancelled?: boolean;
    /** Another runner (second tab, the worker) already holds this institute's cycle: not an error. */
    cycle_in_progress?: boolean;
    automation_stopped?: boolean;
    /** Refusals of approve-delivery: run_not_found, fingerprint_mismatch, no_enabled_channel, approval_not_recorded, delivery_not_sent. */
    code?: string;
    message?: string;
  };
}

export interface FeesAvailableYear {
  syear: number;
  label: string;
  structure_count: number;
  receipts_count: number;
  in_academic_year_table?: boolean;
}

export interface FeesPipelineOptions {
  academic_year?: number;
  explicit_academic_year?: boolean;
  standard_id?: number;
  student_ids?: number[];
  custom_amounts?: Record<number, number>;
  contact_overrides?: Record<number, { email?: string; sms?: string } | string>;
  min_amount?: number;
  limit?: number;
  evidence_limit?: number;
  cooldown_days?: number;
  period?: string;
  channel?: 'email' | 'sms' | 'whatsapp';
  deadline?: string;
  step?: 1 | 2 | 3 | 4 | 5 | '1' | '2' | '3' | '4' | '5' | 'all';
  run_id?: string;
  /** True for an automatic cycle: the backend then cancels it before the next agent once the loop is stopped. */
  auto?: boolean;
  persist?: boolean;
}

export interface FeesRecentRun {
  id: number;
  run_reference: string;
  tool: string;
  step: number;
  status: string;
  duration_ms: number | null;
  input?: Record<string, unknown> | null;
  output?: Record<string, unknown> | null;
  started_at: string | null;
  finished_at?: string | null;
  triggered_by?: number | null;
}

export interface FeesLiveSummaryCounts {
  total_demand?: number;
  total_collected?: number;
  total_outstanding?: number;
  collection_rate?: number;
  students_owing?: number;
  defaulters_count?: number;
  paying_students_count?: number;
  non_paying_students_count?: number;
  total_enrolled_students?: number;
  total_reminders_sent?: number;
  email_reminders_sent?: number;
  sms_reminders_sent?: number;
  fee_accounts?: number;
  receipts_count?: number;
  pending_approvals_count?: number;
  classes_with_most_pending?: Array<{
    standard_name: string;
    standard_id?: number;
    outstanding: number;
    students_owing: number;
    fee_accounts?: number;
    collection_rate?: string | null;
  }>;
}

export interface FeesAgentState {
  id?: number;
  sub_institute_id: number;
  agent_key?: string;
  is_active?: boolean | number;
  interval_seconds?: number;
  last_run_at?: string | null;
  last_run_status?: string | null;
  next_run_at?: string | null;
  last_heartbeat_at?: string | null;
  daemon_pid?: number | null;
  academic_year?: number | null;
  academic_year_source?: string;
  recent_runs: FeesRecentRun[];
  summary_counts?: FeesLiveSummaryCounts;
}

export interface FeesEsoAgent {
  order: number;
  name: string;
  agent_id: string;
  tool_key: string;
  role_description: string;
  validation_rules: { gate: string; name: string; rules: string[] };
  database_resources: { primary_tables: string[]; live_metrics: Record<string, number | null> };
  ek: { summary: string; schemas_and_relationships: string[]; tables_and_sources: string[]; live_metrics?: Record<string, string | number | null> };
  ea: { summary?: string; skills: string[]; capabilities: Array<string | { name: string; status?: string; description?: string; handler?: string }>; constraints_and_safeguards: string[] };
  er: { must_do: string[]; must_not_do: string[]; stopping_conditions: string[]; handoff_rules: string; dependencies: string };
  eq: { applicable_gates: string[]; quality_rules: string[]; scoring_formula: string };
  outputs: string;
  eso: {
    activities: { summary: string; items: string[] };
    usage: { summary: string; step_by_step_flow: string[]; upstream_dependencies: string; downstream_handoff: string };
  };
}

export interface FeesEso {
  overview: {
    system_name: string;
    architecture: string;
    academic_year: number | null;
    status: string;
    capability_summary: { total_capabilities: number; fully_implemented: number; partially_implemented: number; readiness_percentage: number };
  };
  agents: Record<'agent_1' | 'agent_2' | 'agent_3' | 'agent_4' | 'agent_5', FeesEsoAgent>;
  execution_workflow: {
    pattern: string;
    execution_order: string[];
    data_flow: Record<string, string>;
    isolation_and_safety: Record<string, string | boolean>;
  };
  capability_registry: { items: Array<{ agent: string; capability: string; tool: string; status: string; note?: string }> };
}

export interface FeesStandard {
  id: number;
  name: string;
  code?: string;
  standard_id?: number;
  standard_name?: string;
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

/** Thrown for a pipeline that stopped at a gate, so the UI can show which check failed. */
export class FeesPipelineError extends Error {
  constructor(message: string, readonly failure: FeesPipelineFailure | null) {
    super(message);
  }
}

async function read<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: { success?: boolean; message?: string; data?: T; errors?: FeesPipelineFailure };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response from server (${res.status})`);
  }
  if (!res.ok || json.success === false) {
    throw new FeesPipelineError(json.errors?.error || json.message || `Request failed with status ${res.status}`, json.errors ?? null);
  }
  return (json.data ?? json) as T;
}

/** The academic year the browser has selected, only when it is a plain four-digit year. */
export function sessionAcademicYear(context: IntelligenceContext): number | undefined {
  const year = Number(context.academicYear);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : undefined;
}

export interface FeesAgentStateResponse {
  success?: boolean;
  state?: FeesAgentState;
  sub_institute_id?: number;
  academic_year?: number | null;
  academic_year_source?: string;
  available_years?: FeesAvailableYear[];
  recent_runs?: FeesRecentRun[];
  latest_report?: FeesPipelineReport | null;
  /** ISO time on the server, so the screen can tell when a cycle is due on the server's clock. */
  server_time?: string;
}

/** What start / stop / interval answer: the loop's state and the server clock. */
export interface FeesLoopResponse {
  success: boolean;
  state: FeesAgentState;
  server_time?: string;
}

export async function getFeesAgentState(
  context: IntelligenceContext,
  explicitYear?: number | null,
  includeLatest = true,
): Promise<FeesAgentStateResponse & FeesAgentState> {
  const qs = new URLSearchParams({ action: 'state' });
  if (explicitYear && explicitYear >= 2000 && explicitYear <= 2100) {
    qs.set('academic_year', String(explicitYear));
    qs.set('explicit_academic_year', '1');
  }
  if (!includeLatest) {
    qs.set('include_latest', '0');
  }
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, {
    method: 'GET',
    headers: headers(context),
    cache: 'no-store',
  });
  return read<FeesAgentStateResponse & FeesAgentState>(res);
}

export async function startFeesAgentMonitoring(
  context: IntelligenceContext,
  intervalSeconds = 60
): Promise<FeesLoopResponse> {
  const res = await fetch('/api/fees/agent?action=start', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ interval_seconds: intervalSeconds }),
    cache: 'no-store',
  });
  return read<FeesLoopResponse>(res);
}

export async function stopFeesAgentMonitoring(
  context: IntelligenceContext
): Promise<FeesLoopResponse> {
  const res = await fetch('/api/fees/agent?action=stop', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({}),
    cache: 'no-store',
  });
  return read<FeesLoopResponse>(res);
}

export async function setFeesAgentInterval(
  context: IntelligenceContext,
  intervalSeconds: number
): Promise<FeesLoopResponse> {
  const res = await fetch('/api/fees/agent?action=interval', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ interval_seconds: intervalSeconds }),
    cache: 'no-store',
  });
  return read<FeesLoopResponse>(res);
}

export async function runFeesPipeline(
  context: IntelligenceContext,
  options: FeesPipelineOptions = {},
): Promise<{ report: FeesPipelineReport; server_time: string }> {
  const res = await fetch('/api/fees/agent', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify(options),
    cache: 'no-store',
  });
  return read<{ report: FeesPipelineReport; server_time: string }>(res);
}

export async function getFeesEso(
  context: IntelligenceContext,
  explicitYear?: number | null,
): Promise<{ eso: FeesEso }> {
  const qs = new URLSearchParams({ action: 'eso' });
  if (explicitYear && explicitYear >= 2000 && explicitYear <= 2100) {
    qs.set('academic_year', String(explicitYear));
  }
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, {
    method: 'GET',
    headers: headers(context),
    cache: 'no-store',
  });
  return read<{ eso: FeesEso }>(res);
}

export async function fetchFeesStandards(context: IntelligenceContext): Promise<FeesStandard[]> {
  const res = await fetch('/api/fees/agent?action=standards', {
    method: 'GET',
    headers: headers(context),
    cache: 'no-store',
  });
  if (!res.ok) {
    return [];
  }
  const json = await res.json().catch(() => ({}));
  const data = json.data || json;
  return data.standards || [];
}

export interface FeesDefaulterStudent {
  student_id: number;
  name: string;
  enrollment_no: string | null;
  standard_name: string | null;
  outstanding: number;
  email: string | null;
  email_masked: string | null;
  mobile: string | null;
  mobile_masked: string | null;
  has_email: boolean;
  has_mobile: boolean;
  channels: Array<'email' | 'sms' | 'whatsapp'>;
}

export async function fetchFeesDefaulterStudents(
  context: IntelligenceContext,
  standardId?: number | 'all',
  limit = 50,
  explicitYear?: number | null,
): Promise<FeesDefaulterStudent[]> {
  const stdParam = standardId && standardId !== 'all' ? `&standard_id=${standardId}` : '';
  const yearParam = explicitYear && explicitYear >= 2000 && explicitYear <= 2100 ? `&academic_year=${explicitYear}` : '';
  const res = await fetch(`/api/fees/agent?action=students${stdParam}${yearParam}&limit=${limit}`, {
    method: 'GET',
    headers: headers(context),
    cache: 'no-store',
  });
  if (!res.ok) {
    return [];
  }
  const json = await res.json().catch(() => ({}));
  const data = json.data || json;
  return data.students || [];
}

export interface FeesSendPayload {
  fingerprint: string;
  channel: 'email' | 'sms' | 'whatsapp';
  deadline: string;
  student_ids?: number[];
  custom_amounts?: Record<number, number>;
  contact_overrides?: Record<number, { email?: string; sms?: string } | string>;
  standard_id?: number;
  message?: string;
}

export interface FeesSendResultItem {
  student_id: number;
  name: string;
  outstanding: number;
  actual_outstanding?: number;
  is_custom_amount?: boolean;
  status: 'sent' | 'failed' | 'skipped';
  detail: string;
}

export interface FeesSendResult {
  reference: string;
  channel: string;
  channel_label: string;
  deadline: string;
  sent: number;
  failed: number;
  skipped: number;
  results: FeesSendResultItem[];
}

export async function sendApprovedFeesReminders(
  context: IntelligenceContext,
  payload: FeesSendPayload,
  explicitYear?: number | null,
): Promise<{ result: FeesSendResult }> {
  const res = await fetch('/api/fees/agent?action=send', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ ...(explicitYear ? { academic_year: explicitYear } : {}), ...payload }),
    cache: 'no-store',
  });
  return read<{ result: FeesSendResult }>(res);
}

// ───────────────────────── Step-wise execution ─────────────────────────
// Each agent is its own request, exactly as Teach/Learn runs its agents. The server keeps the
// handover between agents under `run_id`; the browser only carries the id.

/** One thing the agent did while running: a tool call, a local check, or a gate evaluation. */
export interface FeesAction {
  type: 'tool' | 'check' | 'gate';
  tool?: string;
  arguments?: Record<string, unknown>;
  duration_ms?: number;
  success: boolean;
  summary: string;
}

/** What one agent reported back for its own step (Agent 1, 2 or 3). */
export interface FeesStepResult extends FeesPipelineStep {
  actions: FeesAction[];
  output: Record<string, unknown> & {
    candidates?: FeesCandidate[];
    eligible?: FeesCandidate[];
    held_back?: FeesCandidate[];
  };
}

export interface FeesHandoff {
  valid: boolean;
  message?: string;
  error?: string;
}

export interface FeesStepResponse {
  success: boolean;
  run_id: string;
  step?: number;
  pipeline_status: string;
  step_result: FeesStepResult;
  gate?: FeesGate;
  handoff?: FeesHandoff;
  next: { agent: number; name: string; message: string } | null;
  /** Present on the final response only: the unified report assembled from every step that ran. */
  report_complete?: boolean;
  /** Step 5 only: the cycle's final summary. */
  cycle_summary?: FeesCycleSummary;
}

export type FeesFinalStepResponse = FeesStepResponse & FeesPipelineReport;

/** Runs ONE of the five agents (1..5). Pass the previous response's `run_id` for steps 2..5. */
export async function runFeesPipelineStep(
  context: IntelligenceContext,
  step: 1 | 2 | 3 | 4 | 5,
  options: FeesPipelineOptions = {},
  runId?: string,
): Promise<FeesStepResponse | FeesFinalStepResponse> {
  const res = await fetch('/api/fees/agent?action=pipeline', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ ...options, step, ...(runId ? { run_id: runId } : {}) }),
    cache: 'no-store',
  });
  const data = await read<{ report: FeesStepResponse | FeesFinalStepResponse }>(res);
  return data.report;
}

// ───────────────────────── Five-agent lifecycle: previews, approval, delivery, history ─────────────────────────

export type FeesChannelName = 'email' | 'sms' | 'whatsapp';

export interface FeesChannelSettings {
  channels: string[];
  explicit: boolean;
  updated_at?: string | null;
  updated_by?: string | number | null;
}

export interface FeesPreviewRecipient {
  student_id: number;
  name: string;
  outstanding: number;
  class?: string | null;
  contact_masked?: string | null;
  [key: string]: unknown;
}

export interface FeesPreviewUnreachable {
  student_id: number;
  name: string;
  class?: string | null;
  outstanding?: number | null;
  reason?: string | null;
}

/** One channel's reminder preview, as Agent 3 produced it. Nothing here has been sent. */
export interface FeesChannelPreview {
  channel: string;
  enabled?: boolean;
  success?: boolean;
  message?: string | null;
  recipient_count: number;
  unreachable_count: number;
  total_outstanding: number;
  deadline?: string | null;
  fingerprint?: string | null;
  sample_subject?: string | null;
  sample_message?: string | null;
  recipients?: FeesPreviewRecipient[];
  unreachable?: FeesPreviewUnreachable[];
  warnings?: string[];
}

export interface FeesAgent3Output {
  enabled_channels?: string[];
  channels?: FeesChannelPreview[];
  payload_fingerprint?: string | null;
  eligible_count?: number;
  records_passed?: number;
  input_received?: Record<string, unknown>;
}

export interface FeesDeliveryAttempt {
  attempt: number;
  at?: string | null;
  accepted?: number;
  failed?: number;
  skipped?: number;
  reference?: string | null;
  message?: string | null;
  refused?: boolean;
}

export interface FeesDeliveryRecipient {
  student_id: number;
  name: string;
  outstanding?: number | null;
  status: string;
  detail?: string | null;
  retryable?: boolean;
}

export interface FeesDeliveryChannel {
  channel: string;
  status?: string;
  message?: string | null;
  accepted?: number;
  failed?: number;
  skipped?: number;
  retryable_pending?: number;
  attempts?: number;
  attempt_log?: FeesDeliveryAttempt[];
  references?: string[];
  recipients?: FeesDeliveryRecipient[];
}

export type FeesDeliveryOutcome =
  | 'nothing_to_send'
  | 'awaiting_approval'
  | 'delivered'
  | 'partial'
  | 'failed'
  | 'already_delivered'
  | 'not_sent'
  | 'retried'
  | 'cancelled';

export interface FeesDeliveryTotals {
  accepted: number;
  failed: number;
  skipped: number;
  retryable_pending: number;
  attempts: number;
}

/** What the providers themselves reported. `confirmed_delivered` is the only count that may be called delivered. */
export interface FeesDeliveryConfirmation {
  confirmed_delivered: number;
  read: number;
  pending: number;
  not_confirmed: number;
  unknown: number;
  not_delivered: number;
}

/** Earlier failures retried this cycle, keyed `retry:<channel>`. */
export interface FeesRetryResult {
  totals?: Partial<FeesDeliveryTotals>;
  channels?: Record<string, Partial<FeesDeliveryChannel>>;
}

export interface FeesAgent4Output {
  outcome: FeesDeliveryOutcome | string;
  message?: string | null;
  awaiting_approval?: boolean;
  payload_fingerprint?: string | null;
  approval_state?: 'none' | 'approved' | 'consumed' | 'expired' | string;
  approval?: { id?: number | string; approved_at?: string | null; approved_by?: string | number | null; expires_at?: string | null; channels?: unknown } | null;
  enabled_channels?: string[];
  channels?: FeesDeliveryChannel[];
  totals?: Partial<FeesDeliveryTotals>;
  delivery_confirmation?: Partial<FeesDeliveryConfirmation>;
  retry?: FeesRetryResult | null;
  accepted_means?: string | null;
  input_received?: Record<string, unknown>;
}

export interface FeesCycleSummary {
  headline?: string;
  outcome?: FeesDeliveryOutcome | string;
  students_analysed?: number;
  eligible_recipients?: number;
  excluded_students?: number;
  reminders_drafted?: number;
  /** Accepted by a provider. Not the same as delivered. */
  messages_sent?: number;
  /** Provider-confirmed deliveries only. */
  delivery_successes?: number;
  failures?: number;
  skipped?: number;
  pending_retries?: number;
  awaiting_approval?: boolean;
  payload_fingerprint?: string | null;
  channels?: Array<{ channel: string | null; status?: string | null; accepted?: number; failed?: number; skipped?: number; attempts?: number }>;
  agents?: Array<{ step: number; agent: string; status: string; duration_ms: number }>;
  cycle_audit_id?: number | null;
}

export interface FeesApprovalResult {
  approval_id?: number | string | null;
  message?: string;
  already_delivered?: boolean;
  delivery?: {
    status?: string;
    final?: boolean;
    totals?: Partial<FeesDeliveryTotals>;
    channels?: Record<string, FeesDeliveryChannel>;
    delivery_event_id?: number | null;
  };
  confirmation?: Partial<FeesDeliveryConfirmation>;
}

export interface FeesDeliveryBatch {
  id: number;
  at: string;
  by?: string | number | null;
  approval_id?: number | string | null;
  run_id?: string | null;
  status?: string;
  final?: boolean;
  pending_retry?: unknown;
  totals?: Partial<FeesDeliveryTotals>;
  channels?: Record<string, Partial<FeesDeliveryChannel>>;
}

export interface FeesApprovalRecord {
  id: number;
  at: string;
  approved_by?: string | number | null;
  channels?: Record<string, { recipient_count?: number | null; total_outstanding?: number | null }>;
  expires_at?: string | null;
}

export interface FeesStudentHistoryRow {
  reminder_id: number;
  batch?: string | null;
  student_id?: number | null;
  student_name?: string | null;
  channel: string;
  class?: string | null;
  message?: string | null;
  outstanding?: number | null;
  deadline?: string | null;
  status: string;
  detail?: string | null;
  sent_to?: string | null;
  provider_id?: string | null;
  delivery_status?: string | null;
  delivery_note?: string | null;
  recorded_at?: string | null;
  /** The three statuses kept apart: sent, delivered, read. */
  status_trail?: { sent?: string | null; delivery?: FeesStatusState | null; read?: FeesStatusState | null };
}

/** A provider-reported state with the plain-words reason. */
export interface FeesStatusState {
  state: string;
  note?: string | null;
}

export interface FeesMessageActivity {
  at: string;
  source: 'agent' | 'manual' | 'test' | string;
  agent: { id: string; name: string; step: number } | null;
  run_id: string | null;
  channel: string;
  recipient?: string | null;
  student_id?: number | null;
  student_name?: string | null;
  class?: string | null;
  outstanding?: number | null;
  message?: string | null;
  sent_status: 'accepted' | 'failed' | 'skipped' | string;
  /** delivered | pending | not_confirmed | failed | not_supported | unknown | not_sent */
  delivery: FeesStatusState;
  /** read | unknown | not_supported | not_sent */
  read: FeesStatusState;
  provider_response?: string | null;
  provider_id?: string | null;
  batch?: string | null;
}

export interface FeesCycleRecord {
  id: number;
  at: string;
  started_by?: string | number | null;
  pipeline_run_id?: string | null;
  summary?: FeesCycleSummary & { academic_year?: number | null };
}

/** One automation run (cycle) as the history lists it. */
export interface FeesRunRow {
  run_id: string;
  at: string;
  headline?: string | null;
  outcome?: FeesDeliveryOutcome | string | null;
  agents?: Array<{ step: number; agent: string; status: string; duration_ms?: number; started_at?: string | null; finished_at?: string | null; records_processed?: number | null; error?: string | null }>;
  students_processed?: number | null;
  students_eligible?: number | null;
  students_excluded?: number | null;
  reminders_drafted?: number | null;
  reminders_approved?: number | null;
  /** Accepted by the provider. */
  reminders_sent?: number | null;
  /** Provider-confirmed delivery only; null = nothing sent or not yet read. */
  reminders_delivered_confirmed?: number | null;
  reminders_failed?: number | null;
  reminders_pending_retry?: number | null;
  reminders_skipped?: number | null;
  reminders_rejected?: number | null;
  awaiting_approval?: boolean;
  approvals?: Array<{ id: number; at: string; approved_by?: string | number | null; reminders?: number | null; expires_at?: string | null }>;
  channels?: Record<string, { approved?: number; accepted?: number; failed?: number; pending?: number; skipped?: number }>;
}

export interface FeesRunAttempt {
  at?: string | null;
  status?: string | null;
  detail?: string | null;
  provider_id?: string | null;
}

export interface FeesRunStudent {
  student_id: number | null;
  student_name?: string | null;
  class?: string | null;
  channel: string;
  contact?: string | null;
  outstanding?: number | null;
  deadline?: string | null;
  message?: string | null;
  status: string;
  sent_at?: string | null;
  provider_response?: string | null;
  provider_id?: string | null;
  sent_status?: string | null;
  delivery?: FeesStatusState | null;
  read?: FeesStatusState | null;
  agent?: { id: string; name: string; step: number } | null;
  attempt_count?: number | null;
  attempts?: FeesRunAttempt[];
  batch?: string | null;
}

export interface FeesPendingPreview {
  run_id: string;
  payload_fingerprint: string | null;
  approval_state: 'none' | 'approved' | 'consumed' | 'expired' | string;
  channels: FeesChannelPreview[];
}

export interface FeesDeliveryRun {
  run_id: string;
  at?: string;
  summary?: FeesCycleSummary | null;
  approvals?: FeesRunRow['approvals'];
  drafted_students?: Array<{ student_id: number; name: string; class?: string | null; outstanding?: number | null; channels?: string[] }>;
  students?: FeesRunStudent[];
  pending_preview: FeesPendingPreview | null;
}

export interface FeesDeliveryHistory {
  runs?: FeesRunRow[];
  history: {
    settings?: FeesChannelSettings;
    batches: FeesDeliveryBatch[];
    approvals: FeesApprovalRecord[];
    student_history: FeesStudentHistoryRow[];
    student_history_totals?: { accepted?: number; failed?: number; skipped?: number; delivery?: Record<string, number> };
    rule?: string | null;
  };
  cycles: FeesCycleRecord[];
  server_time?: string;
}

/** Every message sent, newest first, with sent / delivered / read kept apart. May ask the SMS provider: call on demand only. */
export async function getFeesMessageActivity(context: IntelligenceContext, limit = 40, channel?: 'email' | 'sms' | 'whatsapp'): Promise<{ messages: FeesMessageActivity[] }> {
  const qs = new URLSearchParams({ action: 'message-activity', limit: String(limit) });
  if (channel) qs.set('channel', channel);
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<{ messages: FeesMessageActivity[] }>(res);
}

/** One run in full: every student drafted or attempted, with the provider's own answers. */
export async function getFeesDeliveryRun(context: IntelligenceContext, runId: string): Promise<{ run: FeesDeliveryRun }> {
  const qs = new URLSearchParams({ action: 'delivery-run', run_id: runId });
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<{ run: FeesDeliveryRun }>(res);
}

/** Which channels reminders are previewed and sent on. */
export async function getFeesChannels(context: IntelligenceContext): Promise<{ settings: FeesChannelSettings }> {
  const res = await fetch('/api/fees/agent?action=channels', { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<{ settings: FeesChannelSettings }>(res);
}

/** Administrator only. The backend rejects anyone else with its own message. */
export async function saveFeesChannels(context: IntelligenceContext, channels: string[]): Promise<{ settings: FeesChannelSettings }> {
  const res = await fetch('/api/fees/agent?action=channels', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ channels }),
    cache: 'no-store',
  });
  return read<{ settings: FeesChannelSettings }>(res);
}

/**
 * Administrator approval of the exact batch a run previewed. THIS SENDS REAL MESSAGES to families.
 * It is bound to the run id and the payload fingerprint the screen is showing.
 */
export async function approveFeesDelivery(
  context: IntelligenceContext,
  runId: string,
  payloadFingerprint: string,
): Promise<{ result: FeesApprovalResult }> {
  const res = await fetch('/api/fees/agent?action=approve-delivery', {
    method: 'POST',
    headers: headers(context),
    body: JSON.stringify({ run_id: runId, payload_fingerprint: payloadFingerprint }),
    cache: 'no-store',
  });
  return read<{ result: FeesApprovalResult }>(res);
}

/** One stored agent execution of a Fees cycle, as the backend recorded it. */
export interface FeesRunHistoryStep {
  pipeline_run_id: string | null;
  step: number;
  agent_name: string;
  status: 'success' | 'failure';
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number;
  records: { fetched: number; processed: number; produced: number } | null;
  error: string | null;
}

/** The agent a cycle is on right now (from the backend's cycle lease), plus every stored step, newest first. */
export interface FeesRunHistory {
  steps: FeesRunHistoryStep[];
  running: { pipeline_run_id: string | null; step: number; agent_id: string | null; agent_name: string | null; since: string | null } | null;
}

export async function getFeesRunHistory(context: IntelligenceContext, limit = 30): Promise<FeesRunHistory> {
  const qs = new URLSearchParams({ action: 'history', limit: String(limit) });
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<FeesRunHistory>(res);
}

export async function getFeesDeliveryHistory(context: IntelligenceContext, limit = 20, cycles = 10): Promise<FeesDeliveryHistory> {
  const qs = new URLSearchParams({ action: 'delivery-history', limit: String(limit), cycles: String(cycles) });
  const res = await fetch(`/api/fees/agent?${qs.toString()}`, { method: 'GET', headers: headers(context), cache: 'no-store' });
  return read<FeesDeliveryHistory>(res);
}
