import { resolveAiBaseUrl } from "@/app/components/utils/api_url";
import type {
  AgentRunResult,
  AiEnvelope,
  AiReport,
  AiReportFigures,
  AiReportRecipient,
  AiReportSendPreview,
  AskIntent,
  AskResult,
  CaseDetail,
  CaseRecord,
  ConversationTranscript,
  DecisionResult,
  ErpModule,
  ErpSubmodule,
  ErpSubmoduleGraph,
  GenerationOutcome,
  GraphBrowserResult,
  GraphModule,
  GraphNodeDetail,
  GraphPathResult,
  GraphSearchResult,
  GraphSubmodule,
  GraphTraversal,
  OrganizationStaffGraph,
  LifecycleModule,
  OntologyEntity,
  OntologyRelationship,
  PendingApproval,
  RecommendationRecord,
  SignalRecord,
  SubjectIntelligence,
  WorkflowRunSummary,
} from "./types";

/**
 * Client for the shared intelligence API.
 *
 * Mirrors `lib/ai/mcp-client.ts`: same base URL resolution, same bearer-token
 * handling, same envelope unwrapping. Reusing that shape rather than inventing a
 * second HTTP convention means the two AI surfaces behave identically when a token
 * expires or a tenant scope is refused.
 *
 * Scope is never sent from here. The backend derives it from the JWT via
 * McpContextHydrator, so a client cannot ask for another school's data by
 * constructing a different payload.
 */

export interface IntelligenceContext {
  token?: string | null;
  baseUrl?: string | null;
  instituteId?: string | number | null;
  academicYear?: string | number | null;
  termId?: string | number | null;
}

function normalizeBaseUrl(baseUrl?: string | null) {
  return resolveAiBaseUrl(baseUrl);
}

function buildHeaders(context: IntelligenceContext, extra?: HeadersInit): HeadersInit {
  return {
    Accept: "application/json",
    ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
    // The institute header is a *selection* within the caller's allowed set, not a
    // grant. The backend rejects anything outside that set.
    ...(context.instituteId != null && `${context.instituteId}`.trim()
      ? { "X-MCP-Institute-Id": String(context.instituteId) }
      : {}),
    ...extra,
  };
}

function buildMeta(context: IntelligenceContext) {
  const meta: Record<string, number> = {};

  if (context.instituteId != null && `${context.instituteId}`.trim()) {
    meta.institute_id = Number(context.instituteId);
  }
  if (context.academicYear != null && `${context.academicYear}`.trim()) {
    meta.academic_year = Number(context.academicYear);
  }
  if (context.termId != null && `${context.termId}`.trim()) {
    meta.term_id = Number(context.termId);
  }

  return meta;
}

async function readJson(response: Response) {
  const text = await response.text();

  if (!text.trim()) {
    return {} as Record<string, unknown>;
  }

  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("The intelligence API returned a non-JSON response.");
  }
}

async function request<T>(
  context: IntelligenceContext,
  path: string,
  init?: RequestInit
): Promise<T> {
  const baseUrl = normalizeBaseUrl(context.baseUrl);

  if (!baseUrl) {
    throw new Error("The intelligence API base URL is not configured.");
  }

  const response = await fetch(`${baseUrl}/api/ai${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...buildHeaders(context, init?.headers),
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
  });

  const payload = (await readJson(response)) as unknown as AiEnvelope<T>;

  if (!response.ok || payload.success === false) {
    const errorDetails = (payload as { errors?: Record<string, string[] | string> })?.errors;
    let detail = "";
    if (errorDetails && typeof errorDetails === "object") {
      const firstVal = Object.values(errorDetails)[0];
      if (Array.isArray(firstVal) && firstVal.length > 0) {
        detail = String(firstVal[0]);
      } else if (typeof firstVal === "string") {
        detail = firstVal;
      }
    }

    throw new Error(
      detail ||
      (typeof payload.message === "string"
        ? payload.message
        : `Intelligence request failed (${response.status}).`)
    );
  }

  return payload.data as T;
}

function get<T>(context: IntelligenceContext, path: string, query?: Record<string, unknown>) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query || {})) {
    if (Array.isArray(value)) {
      // PHP's query-string parsing only collects repeats into an array when
      // the key carries the `[]` suffix — a bare repeated key keeps only the
      // last value. Laravel's `labels` => "array" validation depends on this.
      for (const item of value) {
        if (item !== undefined && item !== null && `${item}` !== "") {
          params.append(`${key}[]`, String(item));
        }
      }
      continue;
    }
    if (value !== undefined && value !== null && `${value}` !== "") {
      params.set(key, String(value));
    }
  }

  const suffix = params.toString() ? `?${params.toString()}` : "";

  return request<T>(context, `${path}${suffix}`);
}

function post<T>(context: IntelligenceContext, path: string, body: Record<string, unknown> = {}) {
  return request<T>(context, path, {
    method: "POST",
    body: JSON.stringify({ ...body, meta: buildMeta(context) }),
  });
}

// ---- Ask — the conversational front door -----------------------------------

/**
 * Ask a question.
 *
 * This is the only call that runs the whole architecture from a sentence, and the
 * only one that reports which of the twelve lifecycle stages ran. Everything the
 * console renders comes from this one response — including the approve and reject
 * buttons, which are just the next question with its subject pinned.
 *
 * `payload` exists so a button lands on the record the user was looking at rather
 * than on whatever was most recently mentioned. The sentence still drives the
 * intent; the payload only removes ambiguity about which record it applies to.
 *
 * `module` and `route` say where the question was asked from. Both are hints and
 * neither is required: the backend treats a declared module as authoritative and a
 * route as strong evidence, and falls back to reading the words. Sending them
 * matters because the module decides which tools the turn may select and how far
 * down the ladder it can go — a fees question asked on the fees screen should not
 * have to say the word "fees" to be routed there.
 */
export function ask(
  context: IntelligenceContext,
  question: string,
  options: {
    conversationId?: number | null;
    payload?: Partial<
      Record<"case_id" | "student_id" | "recommendation_id" | "workflow_approval_id", number>
    >;
    limit?: number;
    module?: string | null;
    route?: string | null;
  } = {}
) {
  return post<AskResult>(context, "/ask", {
    question,
    conversation_id: options.conversationId ?? null,
    payload: options.payload ?? {},
    limit: options.limit,
    module: options.module ?? null,
    route:
      options.route ??
      (typeof window === "undefined" ? null : window.location.pathname),
  });
}

/**
 * Which modules the lifecycle serves, and how deep each one goes.
 *
 * Every module reports all twelve stages. This says which of them can reach stage 10
 * and beyond, and names what is missing for the ones that cannot — so a panel can
 * tell a user "this module answers from real data but opens no cases" rather than
 * silently rendering a shorter ladder.
 */
export function listLifecycleModules(context: IntelligenceContext) {
  return get<{
    pipeline: string;
    stages: Array<{
      key: string;
      order: number;
      layer: string;
      component: string;
      surface: string;
    }>;
    modules: LifecycleModule[];
  }>(context, "/ask/modules");
}

/**
 * Classification only — nothing runs and nothing is written.
 *
 * Use this to check that a rephrasing still lands on the intent you expect without
 * starting an analysis to find out.
 */
export function interpretQuestion(
  context: IntelligenceContext,
  question: string,
  memory?: Record<string, unknown>
) {
  return post<{ intent: AskIntent }>(context, "/ask/interpret", { question, memory });
}

/** The questions this module understands, for the console's starter chips. */
export function listIntents(context: IntelligenceContext) {
  return get<{ intents: Array<{ key: string; label: string; description: string; requires: string[] }> }>(
    context,
    "/ask/intents"
  );
}

/** The thread, oldest turn first — what the console renders on reload. */
export function getConversation(context: IntelligenceContext, conversationId: number) {
  return get<ConversationTranscript>(context, `/conversations/${conversationId}`);
}

// ---- Signals, cases, evidence ---------------------------------------------

export function listSignals(
  context: IntelligenceContext,
  options: { signalKey?: string; minSeverity?: string; limit?: number } = {}
) {
  return get<{ signals: SignalRecord[] }>(context, "/signals", {
    signal_key: options.signalKey,
    min_severity: options.minSeverity,
    limit: options.limit,
  });
}

export function listCases(
  context: IntelligenceContext,
  options: { caseType?: string; status?: string; minSeverity?: string; limit?: number } = {}
) {
  return get<{ cases: CaseRecord[] }>(context, "/cases", {
    case_type: options.caseType,
    status: options.status,
    min_severity: options.minSeverity,
    limit: options.limit,
  });
}

/** The whole chain for one case in a single request. */
export function getCase(context: IntelligenceContext, caseId: number) {
  return get<CaseDetail>(context, `/cases/${caseId}`);
}

export function getCaseEvidence(context: IntelligenceContext, caseId: number) {
  return get<{ evidence: CaseDetail["evidence"] }>(context, `/cases/${caseId}/evidence`);
}

export function getCaseExplanation(
  context: IntelligenceContext,
  caseId: number,
  audience = "teacher",
  includeHistory = false
) {
  return get<{ explanation: CaseDetail["explanation"]; history: CaseDetail["explanation"][] | null }>(
    context,
    `/cases/${caseId}/explanation`,
    { audience, include_history: includeHistory ? 1 : undefined }
  );
}

export function updateCaseStatus(context: IntelligenceContext, caseId: number, status: string) {
  return post<{ case: CaseRecord }>(context, `/cases/${caseId}/status`, { status });
}

/** Everything the intelligence layer knows about one record. */
export function getSubjectIntelligence(
  context: IntelligenceContext,
  entity: string,
  id: number,
  status?: string
) {
  return get<SubjectIntelligence>(context, `/subjects/${entity}/${id}`, { status });
}

// ---- Recommendations and the approval gate --------------------------------

export function listPendingRecommendations(context: IntelligenceContext, limit = 50) {
  return get<{ recommendations: RecommendationRecord[] }>(context, "/recommendations/pending", {
    limit,
  });
}

export function getRecommendation(context: IntelligenceContext, id: number) {
  return get<{ recommendation: RecommendationRecord; decisions: unknown[] }>(
    context,
    `/recommendations/${id}`
  );
}

/**
 * Approve a recommendation. This records the decision and, when the recommendation
 * names a workflow, starts it — but it does not itself execute anything.
 */
export function approveRecommendation(
  context: IntelligenceContext,
  id: number,
  options: {
    reason?: string;
    modifications?: Record<string, unknown>;
    decidedByName?: string;
    startWorkflow?: boolean;
  } = {}
) {
  return post<{
    decision: DecisionResult;
    recommendation: RecommendationRecord;
    workflow: WorkflowRunSummary | null;
  }>(context, `/recommendations/${id}/approve`, {
    reason: options.reason,
    modifications: options.modifications,
    decided_by_name: options.decidedByName,
    start_workflow: options.startWorkflow ?? true,
  });
}

export function rejectRecommendation(
  context: IntelligenceContext,
  id: number,
  reason?: string,
  decidedByName?: string
) {
  return post<{ decision: DecisionResult; recommendation: RecommendationRecord }>(
    context,
    `/recommendations/${id}/reject`,
    { reason, decided_by_name: decidedByName }
  );
}

export function deferRecommendation(context: IntelligenceContext, id: number, reason?: string) {
  return post<{ decision: DecisionResult }>(context, `/recommendations/${id}/defer`, { reason });
}

// ---- Agents ----------------------------------------------------------------

export function listAgents(context: IntelligenceContext, domain?: string) {
  return get<{ agents: Array<Record<string, unknown>> }>(context, "/agents", { domain });
}

/**
 * Run one registered agent.
 *
 * The first three fields are the original contract and are unchanged. The rest are
 * optional cohort filters the backend validates as nullable — an agent that does not read
 * one ignores it, and a caller that sends none produces exactly the request it did
 * before. They exist so a run launched from a module's AI Stack can carry the filters
 * that are on screen; `days` in particular is what lets an attendance sweep read a window
 * long enough to gather citable evidence.
 *
 * The institute and academic year are NOT here and must never be: the backend derives
 * them from the bearer token, so a caller cannot widen its own scope.
 */
export function runAgent(
  context: IntelligenceContext,
  agentKey: string,
  input: {
    subject_id?: number;
    student_ids?: number[];
    limit?: number;
    days?: number;
    standard_id?: number;
    division_id?: number;
    min_attendance_rate?: number;
    // Admissions filters, added with the matching nullable rules on AgentController.
    // Optional like the rest, so every existing caller is unaffected.
    enquiry_id?: number;
    overdue_days?: number;
    search_text?: string;
  } = {}
) {
  return post<AgentRunResult>(context, `/agents/${agentKey}/run`, input);
}

export function listAgentRuns(context: IntelligenceContext, agentKey?: string, limit = 50) {
  return get<{ runs: Array<Record<string, unknown>> }>(context, "/agent-runs", {
    agent_key: agentKey,
    limit,
  });
}

// ---- Workflows -------------------------------------------------------------

export function listWorkflows(context: IntelligenceContext) {
  return get<{ workflows: Array<Record<string, unknown>> }>(context, "/workflows");
}

export function getWorkflowRun(context: IntelligenceContext, runId: number) {
  return get<{ run: Record<string, unknown> }>(context, `/workflow-runs/${runId}`);
}

export function listWorkflowRuns(
  context: IntelligenceContext,
  options: { status?: string; workflowKey?: string; limit?: number } = {}
) {
  return get<{ runs: Array<Record<string, unknown>> }>(context, "/workflow-runs", {
    status: options.status,
    workflow_key: options.workflowKey,
    limit: options.limit,
  });
}

export function listPendingApprovals(context: IntelligenceContext, limit = 50) {
  return get<{ approvals: PendingApproval[] }>(context, "/approvals/pending", { limit });
}

export function resolveApproval(
  context: IntelligenceContext,
  approvalId: number,
  decision: "approved" | "rejected",
  comment?: string
) {
  return post<WorkflowRunSummary>(context, `/approvals/${approvalId}/resolve`, {
    decision,
    comment,
  });
}

// ---- Ontology and Knowledge Graph -----------------------------------------

export function listOntologyEntities(context: IntelligenceContext, domain?: string) {
  return get<{ entities: OntologyEntity[] }>(context, "/ontology/entities", { domain });
}

export function listOntologyRelationships(context: IntelligenceContext, from?: string) {
  return get<{ relationships: OntologyRelationship[] }>(context, "/ontology/relationships", {
    from,
  });
}

export function resolveEntity(
  context: IntelligenceContext,
  entity: string,
  search?: string,
  limit = 25
) {
  return post<{ entity: string; results: Array<Record<string, unknown>> }>(
    context,
    "/ontology/resolve",
    { entity, search, limit }
  );
}

export function candidateEntities(context: IntelligenceContext, text: string) {
  return post<{ candidates: Array<{ entity: string; label: string; score: number }> }>(
    context,
    "/ontology/candidates",
    { text }
  );
}

/** Walk the graph — the query behind "why is this student at risk?". */
export function queryKnowledgeGraph(
  context: IntelligenceContext,
  spec: {
    entity: string;
    id: number | string;
    path?: string[];
    relations?: string[];
    max_depth?: number;
    limit?: number;
    prefer_graph?: boolean;
  }
) {
  return post<GraphTraversal>(context, "/knowledge-graph/query", spec);
}

export function availableRelations(context: IntelligenceContext, entity: string) {
  return get<{ entity: string; relations: Array<Record<string, unknown>> }>(
    context,
    `/knowledge-graph/relations/${entity}`
  );
}

// ---- Centralized Knowledge Graph browser: Modules -> Submodules -> Data flow,
// read straight from Neo4j (GraphModuleBrowser) — no SQL fallback, no ontology
// layer. Separate from the entity-search/traversal functions above.

export function listGraphModules(context: IntelligenceContext) {
  return get<{ modules: GraphModule[] }>(context, "/knowledge-graph/browser/modules");
}

export function listGraphSubmodules(context: IntelligenceContext, family: string) {
  return get<{ family: string; submodules: GraphSubmodule[] }>(
    context,
    `/knowledge-graph/browser/modules/${encodeURIComponent(family)}/submodules`
  );
}

export function fetchGraphForLabel(
  context: IntelligenceContext,
  label: string,
  options: { sampleSize?: number; limit?: number } = {}
) {
  return get<GraphBrowserResult>(context, `/knowledge-graph/browser/submodules/${encodeURIComponent(label)}/graph`, {
    sample_size: options.sampleSize,
    limit: options.limit,
  });
}

// The real ERP module/submodule navigation (tblmenumaster-backed) — what the
// Knowledge Graph's "All Modules" screen actually uses.

export function listErpModules(context: IntelligenceContext) {
  return get<{ modules: ErpModule[] }>(context, "/knowledge-graph/browser/erp-modules");
}

export function listErpSubmodules(context: IntelligenceContext, moduleId: number) {
  return get<{ module_id: number; submodules: ErpSubmodule[] }>(
    context,
    `/knowledge-graph/browser/erp-modules/${moduleId}/submodules`
  );
}

export function fetchErpSubmoduleGraph(
  context: IntelligenceContext,
  submoduleId: number,
  options: { sampleSize?: number; limit?: number } = {}
) {
  return get<ErpSubmoduleGraph>(context, `/knowledge-graph/browser/erp-submodules/${submoduleId}/graph`, {
    sample_size: options.sampleSize,
    limit: options.limit,
  });
}

export function fetchErpModuleGraph(
  context: IntelligenceContext,
  moduleId: number,
  options: { sampleSize?: number; limit?: number } = {}
) {
  return get<ErpSubmoduleGraph>(context, `/knowledge-graph/browser/erp-modules/${moduleId}/graph`, {
    sample_size: options.sampleSize,
    limit: options.limit,
  });
}

// ---- Global search, path-finder, full node drill-down, and Organization
// Management's own staff/department/role graph — all additive to the six
// browser endpoints above, same GraphModuleBrowser/Neo4j path, tenant scope
// always derived server-side from the JWT (never sent from here).

/**
 * Cross-label search. A non-empty `term` searches by name, optionally
 * restricted to `labels`. An empty `term` with `labels` given instead
 * returns a few real sample nodes of those labels, no text filter — the
 * "pick a starting point for this submodule" case the contextual explorer
 * uses in place of a flat cross-label sample.
 */
export function searchKnowledgeGraph(context: IntelligenceContext, term: string, limit?: number, labels?: string[]) {
  const query = term.trim() || labels?.[0] || "*";
  return get<GraphSearchResult>(context, "/knowledge-graph/browser/search", { q: query, limit, labels });
}

export function findKnowledgeGraphPath(
  context: IntelligenceContext,
  spec: {
    fromLabel: string;
    fromId: string | number;
    toLabel: string;
    toId: string | number;
    maxDepth?: number;
    relationshipTypes?: string[];
  }
) {
  return post<GraphPathResult>(context, "/knowledge-graph/browser/path", {
    from_label: spec.fromLabel,
    from_id: spec.fromId,
    to_label: spec.toLabel,
    to_id: spec.toId,
    max_depth: spec.maxDepth,
    relationship_types: spec.relationshipTypes,
  });
}

export function fetchGraphNodeDetail(
  context: IntelligenceContext,
  label: string,
  recordId: string | number,
  options: { relationshipLimit?: number; skip?: number; relation?: string; direction?: 'incoming' | 'outgoing' } = {}
) {
  return get<GraphNodeDetail>(
    context,
    `/knowledge-graph/browser/node/${encodeURIComponent(label)}/${encodeURIComponent(String(recordId))}`,
    {
      relationship_limit: options.relationshipLimit,
      skip: options.skip,
      relation: options.relation,
      direction: options.direction,
    }
  );
}

export function fetchOrganizationStaffGraph(
  context: IntelligenceContext,
  options: { perRole?: number; subjects?: boolean } = {}
) {
  return get<OrganizationStaffGraph>(context, "/knowledge-graph/browser/organization/staff-graph", {
    per_role: options.perRole,
    subjects: options.subjects ? 1 : undefined,
  });
}

// ---- Generation ------------------------------------------------------------

export function listTemplates(context: IntelligenceContext, category?: string) {
  return get<{ templates: Array<Record<string, unknown>> }>(context, "/templates", { category });
}

export function generate(
  context: IntelligenceContext,
  input: {
    template_key: string;
    purpose: string;
    variables?: Record<string, unknown>;
    domain?: string;
    subject_entity_key?: string;
    subject_id?: number;
    case_id?: number;
  }
) {
  return post<GenerationOutcome>(context, "/generate", input);
}

export function reviewGeneratedOutput(
  context: IntelligenceContext,
  outputId: number,
  status: "accepted" | "edited" | "rejected",
  note?: string
) {
  return post<null>(context, `/generated-outputs/${outputId}/review`, { status, note });
}

// ---- Saved reports ---------------------------------------------------------

/** One report and its document — what `/ai-reports/{id}` opens. */
export function getAiReport(context: IntelligenceContext, reportId: number) {
  return get<{ report: AiReport }>(context, `/reports/${reportId}`);
}

/** Save an edited report. The title and the document travel together. */
export function saveAiReport(
  context: IntelligenceContext,
  reportId: number,
  input: { title: string; html: string }
) {
  return post<{ report: { id: number; title: string; figures: AiReportFigures | null } }>(
    context,
    `/reports/${reportId}`,
    input
  );
}

/**
 * Re-read the live rows and replace only the generated table.
 *
 * Not a re-generate: the prose written around the figures is preserved, because by
 * the time anyone refreshes a report it usually carries a covering note. Backend
 * refuses rather than blanking the table when the query now matches nothing, so an
 * empty result arrives here as an error with the reason.
 */

/**
 * Export URL for an AI report as HTML, PDF (printable format), or CSV.
 */
export function exportAiReport(context: IntelligenceContext, reportId: number, format: 'html' | 'pdf' | 'csv' = 'html'): string {
  const baseUrl = normalizeBaseUrl(context.baseUrl);
  return `${baseUrl}/api/ai/reports/${reportId}/export?format=${format}`;
}

export function regenerateAiReport(context: IntelligenceContext, reportId: number) {
  return post<{
    template_id: number;
    module: string;
    row_count: number;
    columns: string[];
    source_tool: string;
    html: string;
  }>(context, `/reports/${reportId}/regenerate`);
}

/**
 * Who this report would reach, and what one of them would receive.
 *
 * Sends nothing. Each person is composed their own figures rather than the report, so
 * a consolidated arrears table is never mailed to the families it names.
 */
export function getReportRecipients(context: IntelligenceContext, reportId: number) {
  return get<AiReportSendPreview>(context, `/reports/${reportId}/recipients`);
}

/**
 * Send each person in the report their own figures.
 *
 * `expectedRecipients` is the count `getReportRecipients` returned. The backend refuses
 * the send if the list has changed since — somebody paid, a record moved — rather than
 * delivering to a list nobody approved.
 */
export function sendAiReport(
  context: IntelligenceContext,
  reportId: number,
  expectedRecipients: number
) {
  return post<{
    template_id: number;
    queued: number;
    failed_count: number;
    sent: AiReportRecipient[];
    failed: AiReportRecipient[];
  }>(context, `/reports/${reportId}/send`, {
    expected_recipients: expectedRecipients,
    confirm: true,
  });
}

// ---- Outcomes and audit ----------------------------------------------------

export function listOutcomes(context: IntelligenceContext, status?: string, limit = 50) {
  return get<{ outcomes: CaseDetail["outcomes"] }>(context, "/outcomes", { status, limit });
}

export function measureDueOutcomes(context: IntelligenceContext) {
  return post<{
    measured: number;
    improved: number;
    worsened: number;
    unchanged: number;
    inconclusive: number;
  }>(context, "/outcomes/measure-due");
}

export function outcomeEffectiveness(context: IntelligenceContext, caseType?: string) {
  return get<{ by_action_type: Record<string, unknown> }>(context, "/outcomes/effectiveness", {
    case_type: caseType,
  });
}

export function listAuditLogs(
  context: IntelligenceContext,
  options: { eventType?: string; outcome?: string; subjectId?: number; limit?: number } = {}
) {
  return get<{ logs: Array<Record<string, unknown>> }>(context, "/audit-logs", {
    event_type: options.eventType,
    outcome: options.outcome,
    subject_id: options.subjectId,
    limit: options.limit,
  });
}

// ---- Orchestration (central AI orchestrator) --------------------------------

export type FleetHealth =
  | "running"
  | "active"
  | "idle"
  | "stopped"
  | "failing"
  | "stalled"
  | "unavailable";

export type FleetAgent = {
  agent_key: string;
  name: string;
  module: string;
  product: string;
  source: string;
  depends_on: string[];
  health: FleetHealth;
  detail?: string | null;
  automation?: Record<string, unknown>;
  last_run?: Record<string, unknown> | null;
  /** 'observe' = the orchestrator reports this agent's state but never runs it. */
  run_mode?: 'observe' | string;
  stack?: string;
  outputs?: Record<string, unknown>;
  purpose?: string;
  /** How the agent is driven: its own module automation, the governed runner, read-only analytics, or the orchestrator. */
  control?: 'module_automation' | 'governed_agent' | 'analytics' | 'orchestrator' | string;
};

export type OrchestrationQueueItem = {
  ticket: string;
  request: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  attempts: number;
  run_reference: string | null;
  error: string | null;
  submitted_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type OrchestrationRequest = {
  request?: string;
  tasks?: Array<Record<string, unknown>>;
  input?: Record<string, unknown>;
  max_agents?: number;
};

/** Live state of every existing agent, read from the stores each one already writes to. */
export function getAgentFleet(context: IntelligenceContext) {
  return get<{
    fleet: {
      generated_at: string;
      worker: { alive: boolean; pid: number | null; automations_active: number };
      counts: Record<string, number>;
      agents: FleetAgent[];
    };
    queue: Record<string, number>;
  }>(context, "/orchestration/fleet");
}

/** Queue a request; the autonomous supervisor runs it. Returns at once with a ticket. */
export function submitOrchestration(context: IntelligenceContext, body: OrchestrationRequest) {
  return post<{ queued: OrchestrationQueueItem }>(context, "/orchestration/submit", body);
}

export function listOrchestrationQueue(context: IntelligenceContext, limit = 30) {
  return get<{ counts: Record<string, number>; items: OrchestrationQueueItem[] }>(
    context,
    "/orchestration/queue",
    { limit }
  );
}

export function cancelOrchestration(context: IntelligenceContext, ticket: string) {
  return post<{ queued: OrchestrationQueueItem }>(
    context,
    `/orchestration/queue/${encodeURIComponent(ticket)}/cancel`
  );
}

/** Administrators only: start the supervisor tick now (in the background) instead of waiting for the scheduler. */
export function runOrchestrationQueue(context: IntelligenceContext) {
  return post<{ started: boolean }>(context, "/orchestration/queue/run");
}

export function listOrchestrationRuns(context: IntelligenceContext, limit = 30) {
  return get<{ runs: Array<Record<string, unknown>> }>(context, "/orchestration/runs", { limit });
}

/** The persisted state of one orchestration run, with its token usage (what the chat's live view settles to). */
export function getOrchestrationRun(context: IntelligenceContext, runReference: string) {
  return get<{ run: Record<string, unknown>; usage?: Record<string, unknown> | null; neo4j_graph?: { knowledge_graph_used: boolean; nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>> } | null }>(
    context,
    `/orchestration/runs/${encodeURIComponent(runReference)}`
  );
}

export type AutonomousAction = {
  agent_key: string;
  name: string;
  health: string;
  action: string;
  run_reference?: string | null;
  status?: string;
  error?: string | null;
};

export type AutonomousEscalation = { agent_key: string; name: string; health: string; reason: string };

export type AutonomousCycle = {
  at: string;
  observed: Record<string, number>;
  actions: AutonomousAction[];
  escalations: AutonomousEscalation[];
};

export type AutonomousState = {
  active: boolean;
  interval_seconds: number;
  started_at: string | null;
  started_by: unknown;
  stopped_at: string | null;
  next_run_at: string | null;
  last_cycle_at: string | null;
  cycles: number;
  history: AutonomousCycle[];
};

export type AutonomousPreview = {
  generated_at: string;
  worker: { alive: boolean; pid: number | null; automations_active: number };
  counts: { ok: number; would_run: number; would_repair: number; wait: number; escalate: number };
  watching: Array<{
    agent_key: string;
    name: string;
    module: string;
    source: string;
    health: FleetHealth;
    plan: 'ok' | 'would_run' | 'would_repair' | 'wait' | 'escalate';
    note: string | null;
    last_cycle_at: string | null;
    next_run_at: string | null;
  }>;
};

/** Autonomous mode: whether the supervisor is watching and recovering agents on its own. `preview` is what the next cycle would do now. */
export function getAutonomousMode(context: IntelligenceContext) {
  return get<{ autonomous: AutonomousState; preview: AutonomousPreview | null; scheduler_enabled: boolean }>(context, "/orchestration/autonomous");
}

/** Admin only. */
export function startAutonomousMode(context: IntelligenceContext, intervalSeconds?: number) {
  return post<{ autonomous: AutonomousState; scheduler_enabled?: boolean }>(
    context,
    "/orchestration/autonomous/start",
    intervalSeconds ? { interval_seconds: intervalSeconds } : {}
  );
}

/** Admin only. */
export function stopAutonomousMode(context: IntelligenceContext) {
  return post<{ autonomous: AutonomousState; scheduler_enabled?: boolean }>(context, "/orchestration/autonomous/stop");
}

export type AgentRef = string | { agent_key: string; name?: string };

export type AgentDetail = {
  agent: FleetAgent;
  capabilities: string[];
  produces: string[];
  tools: string[];
  runs_agents: AgentRef[];
  run_by_stacks: AgentRef[];
  upstream: Array<{ agent_key: string; name: string }>;
  downstream: Array<{ agent_key: string; name: string }>;
  own_runs: Array<{
    reference: string;
    status: string;
    label?: string | null;
    started_at?: string | null;
    duration_ms?: number | null;
    error?: string | null;
  }>;
  orchestration_tasks: Array<{
    run_reference: string;
    task_id: string;
    status: string;
    summary?: string | null;
    error?: string | null;
    attempts?: number;
    depends_on?: string[];
    started_at?: string | null;
    duration_ms?: number | null;
  }>;
  recovery: Array<{
    at: string;
    kind: 'recovery_run' | 'escalated' | 'health_change' | string;
    status?: string | null;
    run_reference?: string | null;
    note?: string | null;
  }>;
};

/** Everything the orchestrator knows about one agent. 404 when it is not in your scope. */
export function getAgentDetail(context: IntelligenceContext, agentKey: string) {
  return get<{ detail: AgentDetail }>(context, `/orchestration/agent-detail/${encodeURIComponent(agentKey)}`);
}

export type WorkflowRef = { agent_key: string; name: string; module?: string | null };

export type WorkflowInternalAgent = {
  order: number | null;
  name: string;
  agent_id: string | null;
  purpose: string | null;
  tasks: string[];
  receives: string | null;
  produces: string | null;
  stored: string | null;
  passes_to: string | null;
  tables: string[];
  validation: string[];
  safeguards: string[];
};

export type WorkflowEntry = {
  agent_key: string;
  name: string;
  source: string;
  control: 'module_automation' | 'governed_agent' | 'analytics' | 'orchestrator' | string;
  health: FleetHealth;
  detail: string | null;
  available: boolean;
  automation: Record<string, unknown> | null;
  outputs: Record<string, unknown> | null;
  last_run: Record<string, unknown> | null;
  responsibility: string;
  capabilities: string[];
  why_here: string;
  receives: string;
  on_completion: string;
  stores: Array<{ what: string; where: string }>;
  orchestrator_role: string;
  depends_on: WorkflowRef[];
  feeds: WorkflowRef[];
  runs_agents: WorkflowRef[];
  run_by_stacks: WorkflowRef[];
  internal_agents: WorkflowInternalAgent[];
  activity: Array<{
    agent_key: string;
    runs: number;
    cases_opened: number;
    recommendations_drafted: number;
    last_run_at: string | null;
    by_trigger: Record<string, number>;
  }>;
};

export type ModuleWorkflow = {
  module: string;
  product: string;
  counts: Record<string, number>;
  governed: WorkflowEntry[];
  automations: WorkflowEntry[];
  flow: Array<{ from: string; from_name: string; to: string; to_name: string; kind: 'dependency' | 'runs' | 'step' | string; external: boolean; pipeline?: string }>;
  related: Array<{ direction: 'upstream' | 'downstream'; agent_key: string; name: string; module: string; with: string }>;
};

/** One module's complete agent workflow: who is assigned, why, how each is driven, dependencies and outputs. */
export function getModuleWorkflow(context: IntelligenceContext, module: string, product = 'k12') {
  return get<{ workflow: ModuleWorkflow }>(context, `/orchestration/module-workflow/${encodeURIComponent(module)}`, { product });
}

/**
 * Resume a run that stopped (partial, failed, or waiting on a person). The backend runs only the tasks that did
 * not finish; it refuses a run outside the caller's institute, and one the caller neither started nor administers.
 */
export function resumeOrchestrationRun(context: IntelligenceContext, runReference: string) {
  return post<{ run: Record<string, unknown> }>(
    context,
    `/orchestration/runs/${encodeURIComponent(runReference)}/resume`,
    {}
  );
}

// ---- Autonomous Development pilot (sandboxed, approval-gated; administrators only) ------------------------------

export type DevPilotApprovalRecord = import("./dev-pilot").DevApproval;

/** Start a sandboxed run. Returns when the run finishes or pauses at an approval. 409 means the pilot is switched off. */
export function startDevPilot(context: IntelligenceContext, requirement: string) {
  return post<{ workspace: string; run: Record<string, unknown>; approvals: DevPilotApprovalRecord[] }>(
    context,
    "/dev-pilot/start",
    { requirement }
  );
}

export function getDevPilotWorkspace(context: IntelligenceContext, workspace: string) {
  return get<{ workspace: string; files: unknown[]; approvals: DevPilotApprovalRecord[]; audit: Array<Record<string, unknown>> }>(
    context,
    `/dev-pilot/${encodeURIComponent(workspace)}`
  );
}

/** Approve or reject one approval. Does not continue the run; call resumeOrchestrationRun afterwards. */
export function decideDevPilotApproval(
  context: IntelligenceContext,
  workspace: string,
  approvalId: string,
  decision: "approve" | "reject",
  note?: string
) {
  return post<{ approval: DevPilotApprovalRecord }>(
    context,
    `/dev-pilot/${encodeURIComponent(workspace)}/approvals/${encodeURIComponent(approvalId)}`,
    { decision, ...(note ? { note } : {}) }
  );
}
