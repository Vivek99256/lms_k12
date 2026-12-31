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
/** Active Autonomous Development projects of the caller's institute (the backend scopes and authorises the request). */
export function listAutonomousProjects(context: IntelligenceContext) {
  return get<{ items: Array<{ id: number; project_key: string; name: string; default_repository_id: number | null }> }>(
    context,
    "/autonomous-dev/projects",
    { status: "active", per_page: 100 }
  );
}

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

// ---- Knowledge Graph Health (Epic 6 of the Shared Graph Intelligence program) ----
//
// A sibling family to the browser endpoints above, under the same
// `/knowledge-graph/*` namespace on next_lms_erp's own backend (not EB) —
// being built in parallel there as this is written. Every shape below is
// deliberately loose (nullable/optional fields, defensive reads in the
// panel that consumes them) because the migration behind it has not run
// yet: `neo4j_available: false` and an empty `proposals` array are the
// correct, honest answer until that lands, not a bug in this client.

/** One product's current score in the health scan — "product" is whichever
 *  key the backend uses for next_lms_erp / g2gv0 / hpbrain_backend etc. */
export interface KnowledgeGraphHealthProductScore {
  product: string;
  product_label?: string | null;
  quality_score?: number | null;
  grade?: string | null;
}

export interface KnowledgeGraphHealthScanStatus {
  /** False while Neo4j cannot be reached — render an honest "unavailable" state, never blank. */
  neo4j_available: boolean;
  status?: 'idle' | 'scanning' | 'error' | string | null;
  last_scan_at?: string | null;
  message?: string | null;
}

export type KnowledgeGraphHealthProposalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'applied'
  | 'rolled_back'
  | string;

export interface KnowledgeGraphHealthProposal {
  id: string | number;
  title?: string | null;
  description?: string | null;
  product?: string | null;
  status: KnowledgeGraphHealthProposalStatus;
  created_at?: string | null;
}

export interface KnowledgeGraphHealthDashboard {
  neo4j_available: boolean;
  scan_status?: KnowledgeGraphHealthScanStatus | null;
  products?: KnowledgeGraphHealthProductScore[] | null;
  proposals?: KnowledgeGraphHealthProposal[] | null;
}

export function fetchKnowledgeGraphHealthDashboard(context: IntelligenceContext) {
  return get<KnowledgeGraphHealthDashboard>(context, "/knowledge-graph/health/dashboard");
}

export function createKnowledgeGraphHealthProposal(
  context: IntelligenceContext,
  payload: Record<string, unknown>
) {
  return post<KnowledgeGraphHealthProposal>(context, "/knowledge-graph/health/proposals", payload);
}

function actOnKnowledgeGraphHealthProposal(
  context: IntelligenceContext,
  proposalId: string | number,
  action: "approve" | "reject" | "apply" | "rollback"
) {
  return post<KnowledgeGraphHealthProposal>(
    context,
    `/knowledge-graph/health/proposals/${encodeURIComponent(String(proposalId))}/${action}`,
    {}
  );
}

export const approveKnowledgeGraphHealthProposal = (context: IntelligenceContext, proposalId: string | number) =>
  actOnKnowledgeGraphHealthProposal(context, proposalId, "approve");

export const rejectKnowledgeGraphHealthProposal = (context: IntelligenceContext, proposalId: string | number) =>
  actOnKnowledgeGraphHealthProposal(context, proposalId, "reject");

export const applyKnowledgeGraphHealthProposal = (context: IntelligenceContext, proposalId: string | number) =>
  actOnKnowledgeGraphHealthProposal(context, proposalId, "apply");

export const rollbackKnowledgeGraphHealthProposal = (context: IntelligenceContext, proposalId: string | number) =>
  actOnKnowledgeGraphHealthProposal(context, proposalId, "rollback");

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
  /** The automation's own report of its current cycle. Absent/null = this automation does not report its stages. */
  execution?: AgentExecution | null;
  /** What recovery means for this agent now, from its own report, the worker and the supervisor's audit history. Null = nothing to recover. */
  recovery?: AgentRecovery | null;
};

export type AgentRecovery = {
  status: 'none' | 'required' | 'eligible' | 'verifying' | 'in_progress' | 'succeeded' | 'failed' | 'awaiting_admin';
  /** The stage the automation stopped at or is stalled before. */
  failed_stage?: string | null;
  last_progress_at?: string | null;
  /** The single action the backend considers valid and safe now, with what it will do. */
  proposed?: { kind: 'resume' | 'start_worker' | 'clear_lease' | 'provide_input'; label: string; impact: string; environment: { os: string; where: string } | null } | null;
  /** What the Orchestrator is currently checking or waiting for. */
  checking?: string | null;
  verification?: { state: 'verifying' | 'verified' | 'failed'; reason: string; checks: Array<{ name: string; ok: boolean | null }> } | null;
  in_progress: boolean;
  cause: string | null;
  cause_label: string | null;
  reason: string | null;
  safe: boolean;
  last_completed_stage: string | null;
  action: string | null;
  history: Array<{ at: string | null; by?: string; action: string | null; status: string | null; from_stage: number | null; stages_run: number[]; finished?: boolean; error: string | null }>;
};

export type AgentExecution = {
  reported: boolean;
  active_cycle: boolean;
  running: boolean;
  run_id: string | null;
  generated?: boolean;
  status?: string | null;
  summary?: string | null;
  run_reference?: string | null;
  draft?: { title?: string; summary?: string; instruction?: string } | null;
  approval?: Record<string, unknown> | null;
  stages: Array<{
    step: number;
    name?: string;
    agent_name?: string;
    agent_id?: string | null;
    status: 'completed' | 'running' | 'waiting' | 'failed' | 'interrupted';
    duration_ms: number | null;
    finished_at: string | null;
    started_at?: string | null;
    summary?: string | null;
    error?: string | null;
    handoff?: { to_stage?: number; to_agent?: string; message?: string; validated?: boolean } | null;
  }>;
  /** True only while a lease is fresh and no stage has been recorded yet. */
  starting?: boolean;
  /** A lease is held but no stage has been recorded for too long: not "running". */
  stale_lease?: boolean;
  /** The automation itself confirms a resume is executing right now. */
  recovery_in_progress?: boolean;
  /** Single-call sweeps: which standard/pass the agents are on. */
  pass?: number | null;
  total: number;
  completed: number;
  current_stage: number | null;
  next_agent: string | null;
  interrupted: boolean;
  idle_seconds: number | null;
  last_stage_at: string | null;
  can_resume: boolean;
  /** Set by single-call automations: they report only a whole-cycle result, never per-stage progress. */
  opaque?: boolean;
  stage_reporting?: boolean;
  resume_note?: string;
  started_at?: string | null;
  /** A required answer the automation is waiting for from an Admin (e.g. the academic year). */
  pending_input?: { field: string; question: string; why: string } | null;
  /** A human approval this automation is held at (e.g. Fees delivery). Approving happens on the module's own screen. */
  pending_approval?: { stage: number; agent: string; [k: string]: unknown } | null;
  last_outcome?: {
    status: string | null;
    at: string | null;
    error: string | null;
    diagnosis: { cause: string; label: string; reason: string; auto: boolean; action: string; recoverable: boolean } | null;
  } | null;
  /** Opaque automations: the result of the last whole cycle, with the stages it returned. */
  last_cycle?: {
    status: string;
    finished_at: string | null;
    stages: Array<{ name: string; status: string }>;
    completed: number;
    total: number;
    error: string | null;
  } | null;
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

/** Run an orchestration task immediately and return its completed/paused run state. */
export function executeOrchestration(context: IntelligenceContext, body: OrchestrationRequest) {
  return post<{ run: Record<string, unknown> }>(context, "/orchestration/execute", body);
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

/**
 * Answer the question a paused task asked (administrators only). The server stores the answer against that run and
 * task, then resumes the run from its checkpoint: finished stages are kept and the waiting agent continues.
 */
export function answerOrchestrationRun(
  context: IntelligenceContext,
  runReference: string,
  body: { task_id: string; field: string; value: string }
) {
  return post<{ run: Record<string, unknown> }>(
    context,
    `/orchestration/runs/${encodeURIComponent(runReference)}/answer`,
    body
  );
}

/**
 * Answer a question an automation raised (administrators only). The answer is saved into the automation's own options and its
 * next scheduled cycle becomes due; nothing is run from here.
 */
export function answerAutomationInput(
  context: IntelligenceContext,
  body: { agent_key: string; field: string; value: string }
) {
  return post<{ result: Record<string, unknown> }>(context, "/orchestration/automations/answer", body);
}

/**
 * Administrator-pressed recovery of one existing automation: continue a cut-off cycle from its last finished stage, or start the
 * existing pipeline worker. The press is the approval; the server decides which single safe step applies.
 */
export function recoverAutomation(context: IntelligenceContext, body: { agent_key: string }) {
  return post<{ result: { action: 'resume' | 'start_worker' | 'clear_lease' | 'none'; done: boolean; reason: string } }>(context, "/orchestration/automations/recover", body);
}

// ---- Autonomous Development: automation for a module that has no agents (administrators only) -----------------

export type ModuleOption = { module: string; label: string; has_agents: boolean; agents: Array<{ agent_key: string; name: string; generated: boolean }> };
export type BlueprintAgent = {
  key: string; role: string; name: string; responsibility: string; reads: string[]; writes: string[]; requires: string[]; produces: string[];
  depends_on: string[]; approval: boolean; on_failure: string; status: 'proposed' | string;
};
export type ValidationCheck = { check: string; passed: boolean; detail: string };
export type SandboxScenario = { scenario: string; passed: boolean; detail: string };
export type ModuleAutomationProposal = {
  id: string; module: string; status: 'proposed' | 'rejected' | 'tested' | 'approved' | 'active' | 'paused' | 'superseded';
  /** Set when this proposal is an edited version of another one; activating it replaces that one. */
  supersedes?: string; revision?: number;
  created_at: string;
  blueprint: {
    mode: 'generate' | 'reuse_existing' | 'blocked'; instruction: string; notes: string[]; agents: BlueprintAgent[];
    /** Every requirement this automation serves (absent on an automation with a single one). The last is the newest. */
    jobs?: Array<{ job_id: string; job_title?: string; instruction: string }>;
    reused_agents: Array<{ agent_key: string; name: string; covers: string[]; status: string }>;
    output_target: { table: string } | null;
  };
  validation: { valid: boolean; errors: string[]; checks: ValidationCheck[] };
  analysis: {
    routes_found: number; controllers: string[]; tenant_isolated: boolean; unresolved_tables: string[];
    tables: Array<{ name: string; access: string; tenant_column: string | null }>;
    manual_workflow: { views: number; mutations: number };
    existing_agents: Array<{ agent_key: string; name: string }>;
  };
  test: { passed: boolean; scenarios: SandboxScenario[]; isolation: string; tested_at: string } | null;
};

export const listAutomationModules = (c: IntelligenceContext) => get<ModuleOption[]>(c, "/autonomous-dev/module-automation/modules");
export type ModuleAdvice = {
  module: string;
  /** True when the language model wrote the description and suggestions; false when they were built by rule from the same facts. */
  ai_used: boolean;
  summary: string;
  screens: { routes: number; views: number; changes: number; controllers: string[]; sample: Array<{ method: string; uri: string }> };
  data: Array<{ name: string; columns: string[]; access: 'read' | 'write' | 'read_write' | string; tenant_column: string | null }>;
  manual_steps: string[];
  suggestions: Array<{ title: string; why: string; prompt: string }>;
  tenant_isolated: boolean;
  unresolved_tables: string[];
  existing_agents: Array<{ agent_key: string; name: string; purpose: string }>;
  buildable: boolean;
  note: string | null;
};
/** How the module works today and what an automation could do. Reads and describes only; nothing is stored. */
export const adviseModuleAutomation = (c: IntelligenceContext, body: { module: string }) => post<ModuleAdvice>(c, "/autonomous-dev/module-automation/advise", body);
/** What a module already has for a requirement: nothing (new), the same work (covered), other work in an automation that can take this too (extend), or a built-in agent. */
export type ModuleAutomationMatch = {
  kind: 'new' | 'covered' | 'extend' | 'other_agent' | 'blocked';
  note?: string;
  notes?: string[];
  reused_agents?: Array<{ agent_key: string; name: string; covers: string[] }>;
  automation?: { id: string; status: string };
  /** covered: the requirement of that automation which already does this. */
  job?: { id: string; title: string; instruction: string };
  /** extend: what the automation already does, and the tables both share. */
  jobs?: Array<{ id: string; title: string; instruction: string }>;
  shared_tables?: string[];
};
export const matchModuleAutomation = (c: IntelligenceContext, body: { module: string; instruction: string }) => post<ModuleAutomationMatch>(c, "/autonomous-dev/module-automation/match", body);
export const analyzeModuleForAutomation = (c: IntelligenceContext, body: { module: string; instruction: string; extend_of?: string; /** Background-job watcher only. */ watch?: string[]; safe_retry?: boolean }) =>
  post<ModuleAutomationProposal>(c, "/autonomous-dev/module-automation/analyze", body);
export const testModuleAutomation = (c: IntelligenceContext, id: string) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/test`, {});
export const approveModuleAutomation = (c: IntelligenceContext, id: string) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/approve`, {});
/** `scheduleMinutes` makes it run by itself at that interval; without it, it runs only when someone starts it. */
export const activateModuleAutomation = (c: IntelligenceContext, id: string, scheduleMinutes?: number) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/activate`, scheduleMinutes ? { schedule_minutes: scheduleMinutes } : {});
export type AutomationSchedule = { every_minutes: number; last_run_at: string | null; last_status: string | null; last_note: string | null; next_run_at: string; set_by: number | null };
/** Set, change or (null) remove the recurring schedule of an activated automation. */
export const setModuleAutomationSchedule = (c: IntelligenceContext, id: string, minutes: number | null) => post<{ schedule: AutomationSchedule | null }>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/schedule`, { schedule_minutes: minutes });
export type BackgroundJobReading = {
  key: string; label: string; command: string | null; state: 'ok' | 'stale' | 'never' | 'failing' | 'backlog' | 'failed_records' | 'disabled' | 'unknown';
  detail: string; retryable: boolean; safe_retry?: boolean; last_success_at: string | null; age_minutes: number | null;
};
export const getBackgroundJobs = (c: IntelligenceContext) => get<{ jobs: BackgroundJobReading[]; heartbeats_installed: boolean }>(c, "/autonomous-dev/module-automation/background-jobs");
/** Start one run. `job` picks which requirement of the automation runs (the first when omitted). */
export const startModuleAutomation = (c: IntelligenceContext, id: string, job?: string) => post<{ run: Record<string, unknown> }>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/start`, job ? { job } : {});
/** Edit: proposes a NEW version of the automation from a changed requirement. The running version is untouched until the new one is tested, approved and activated. */
export const reviseModuleAutomation = (c: IntelligenceContext, id: string, body: { instruction: string; job?: string }) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/revise`, body);
/** Pause: the agents stay registered but nothing can run. Reversible with resume. */
export const pauseModuleAutomation = (c: IntelligenceContext, id: string) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/pause`, {});
export const resumeModuleAutomation = (c: IntelligenceContext, id: string) => post<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}/resume`, {});
/** Delete: an active automation must be paused first. Records it already wrote are not touched. */
export const deleteModuleAutomation = (c: IntelligenceContext, id: string) => deleteDev<{ id: string; deleted: boolean; agents_removed: number }>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}`);

/** What a module's automation is doing: latest run, analysis of the real data, the draft waiting for approval, and the run log. Read only. */
export type ModuleAutomationLatest = {
  module: string;
  schedule?: AutomationSchedule | null;
  /** Live health of the watched jobs; only for a background-job watcher. */
  monitor?: BackgroundJobReading[] | null;
  automation: null | {
    proposal: string | null; status: string; instruction: string; changes_data: boolean;
    jobs: Array<{ id: string; title: string; instruction: string; changes_data: boolean }>;
    agents: Array<{ name: string; role: string; tools: string[] }>;
    conditions: Array<{ table: string; text: string }>;
    preview: Array<{ table: string; conditions: string; table_rows: number; matched: number; sample: Array<Record<string, unknown>> }>;
  };
  last_run: null | {
    status: string; summary: string; at: string; run_reference: string | null;
    job?: { id: string; title: string };
    stages: Array<{ step: number; agent_name: string; status: string; summary?: string; duration_ms?: number | null }>;
    approval: null | { agent?: string; payload_fingerprint?: string; preview?: { title?: string; summary?: string } | null };
    draft: null | {
      title: string; summary: string;
      analysis?: Array<{ table: string; conditions: string; matched: number; table_rows: number; focus_column: string | null; breakdown: Record<string, number>; missing_values: Record<string, number> }>;
    };
  };
  run_log: Array<{ run_reference: string; job?: string; status: string; summary: string; at: string; stages_done: number; stages_total: number; matched: number }>;
};
export const getModuleAutomationLatest = (c: IntelligenceContext, module: string) => get<ModuleAutomationLatest>(c, "/autonomous-dev/module-automation/latest", { module });
export const listModuleAutomationProposals = (c: IntelligenceContext) => get<ModuleAutomationProposal[]>(c, "/autonomous-dev/module-automation/proposals");
export const getModuleAutomationProposal = (c: IntelligenceContext, id: string) => get<ModuleAutomationProposal>(c, `/autonomous-dev/module-automation/${encodeURIComponent(id)}`);
/** Approve exactly the draft a generated automation prepared; the waiting run then continues from its checkpoint. */
export const approveGeneratedDraft = (c: IntelligenceContext, body: { module: string; fingerprint: string; run_reference: string }) =>
  post<{ run: Record<string, unknown> }>(c, "/autonomous-dev/module-automation/draft-approval", body);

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

// ---- Autonomous Development: the 32 endpoints of the backend API reference ---------------------------------------------
// Base: /api/ai/autonomous-dev. Administrators only; the institute comes from the token / X-MCP-Institute-Id, never the body.

export type DevPage<T> = { items: T[]; meta: { page: number; per_page: number; total: number; last_page: number } };
export type DevRow = Record<string, unknown> & { id: number };
export type DevPhase = 'draft' | 'analysing' | 'awaiting_clarification' | 'analysed' | 'awaiting_plan_approval' | 'plan_rejected' | 'awaiting_approval' | 'executing' | 'blocked' | 'done' | 'cancelled';
export type DevProgress = {
  requirement: { id: number; reference: string; title: string; status: string; workflow_run_reference: string | null; workspace_key: string | null };
  phase: DevPhase;
  questions: string[];
  tasks: { total: number; by_status: Record<string, number> | [] };
  pending_approvals: Array<{ id: number; subject_type: string; subject_id: number; kind: string; summary: string }>;
  startable: string[];
  stuck: Array<{ reference: string; title: string; status: string; reason: string }>;
};
export type DevLiveFile = { path: string; repo?: 'backend' | 'frontend'; status: 'new' | 'modified'; bytes: number; blocked: boolean; reason: string | null; diff: string };
export type DevLiveChanges = { requirement: { id: number; reference: string }; live_apply_enabled: boolean; preview?: boolean; files: DevLiveFile[] };
export type DevLiveApplied = { applied: string[]; backup: string; restore_hint: string; type_check?: { status: 'passed' | 'failed' | 'skipped' | 'none'; reason: string | null; problems: Array<{ file: string; line: number; message: string }> } };
export type DevGitRepo = { name: string; kind: 'backend' | 'frontend'; branch: string | null; remote: string | null; blocked: string | null; note?: string | null; push_only?: boolean; done?: boolean; files: Array<{ path: string; state: 'new' | 'modified' | 'already committed' | 'committed, not pushed' }> };
export type DevGitPlan = { enabled: boolean; repositories: DevGitRepo[] };
export type DevGitPublished = { repositories: Array<{ name: string; branch: string | null; files: string[]; commit: string | null; pushed: boolean; error: string | null }> };
export type DevMigration = { path: string; tables: string[]; columns: string[]; blocked: boolean; reason: string | null; source: string };
export type DevMigrations = { enabled: boolean; warning: string; migrations: DevMigration[] };
export type DevMigrationRan = { ran: Array<{ path: string; output: string }>; backup: string; undo_hint: string };
export type DevRun = { run: { run_reference: string; status: string; summary: string; duration_ms: number; resumes: number; steps: Array<{ task_id: string; agent_key: string; status: string; summary: string; error: string | null }> }; progress: DevProgress };
export type DevTaskInput = {
  title: string; task_type: 'analysis' | 'coding' | 'testing' | 'review' | 'integration'; description?: string | null; priority?: number; priority_score?: number;
  estimate?: string | null; implementation_steps?: string[]; affected_files?: string[]; requires_approval?: boolean; story_id?: number | null; sort_order?: number; parent_task_id?: number;
};
export type DevRepositoryInput = { name: string; provider?: 'sandbox_seed' | 'github'; seed_path?: string; remote_url?: string; default_branch?: string; stack?: string[]; test_command?: string[] };

function patchDev<T>(context: IntelligenceContext, path: string, body: Record<string, unknown>) {
  return request<T>(context, path, { method: 'PATCH', body: JSON.stringify(body) });
}
function deleteDev<T>(context: IntelligenceContext, path: string) {
  return request<T>(context, path, { method: 'DELETE' });
}
function postDev<T>(context: IntelligenceContext, path: string, body?: Record<string, unknown>) {
  return request<T>(context, path, { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });
}
const dev = (path: string) => `/autonomous-dev${path}`;

export const autonomousDev = {
  // Contract and agents (2)
  workflow: (c: IntelligenceContext) => get<Record<string, unknown>>(c, dev('/workflow')),
  agents: (c: IntelligenceContext) => get<Array<{ agent_key: string; role: string; registered: boolean; available: boolean; name: string; reason: string | null }>>(c, dev('/agents')),
  // Projects and repositories (10; POST /projects/{id}/requirements is under requirements)
  listProjects: (c: IntelligenceContext, q: { status?: 'active' | 'archived'; page?: number; per_page?: number } = {}) => get<DevPage<DevRow>>(c, dev('/projects'), q),
  createProject: (c: IntelligenceContext, body: { project_key: string; name: string; description?: string | null; settings?: Record<string, unknown> | null }) => postDev<DevRow>(c, dev('/projects'), body),
  getProject: (c: IntelligenceContext, id: number) => get<DevRow & { repositories: DevRow[] }>(c, dev(`/projects/${id}`)),
  updateProject: (c: IntelligenceContext, id: number, body: { name?: string; description?: string | null; settings?: Record<string, unknown> | null; status?: 'active' | 'archived'; default_repository_id?: number | null }) => patchDev<DevRow>(c, dev(`/projects/${id}`), body),
  deleteProject: (c: IntelligenceContext, id: number) => deleteDev<null>(c, dev(`/projects/${id}`)),
  listRepositories: (c: IntelligenceContext, project: number) => get<DevRow[]>(c, dev(`/projects/${project}/repositories`)),
  addRepository: (c: IntelligenceContext, project: number, body: DevRepositoryInput) => postDev<DevRow>(c, dev(`/projects/${project}/repositories`), body),
  getRepository: (c: IntelligenceContext, id: number) => get<DevRow>(c, dev(`/repositories/${id}`)),
  updateRepository: (c: IntelligenceContext, id: number, body: Partial<DevRepositoryInput>) => patchDev<DevRow>(c, dev(`/repositories/${id}`), body),
  // Requirements and the workflow (9)
  createRequirement: (c: IntelligenceContext, project: number, body: { title: string; body: string; type?: 'functional' | 'technical'; priority?: number; repository_id?: number | null }) => postDev<DevRow>(c, dev(`/projects/${project}/requirements`), body),
  listRequirements: (c: IntelligenceContext, q: { project_id?: number; status?: string; page?: number; per_page?: number } = {}) => get<DevPage<DevRow>>(c, dev('/requirements'), q),
  getRequirement: (c: IntelligenceContext, id: number) => get<DevRow & { user_stories: DevRow[] }>(c, dev(`/requirements/${id}`)),
  answerClarifications: (c: IntelligenceContext, id: number, answers: string[]) => postDev<DevProgress>(c, dev(`/requirements/${id}/clarifications`), { answers }),
  startRequirement: (c: IntelligenceContext, id: number) => postDev<DevRun>(c, dev(`/requirements/${id}/start`)),
  advanceRequirement: (c: IntelligenceContext, id: number) => postDev<DevRun>(c, dev(`/requirements/${id}/advance`)),
  requirementProgress: (c: IntelligenceContext, id: number) => get<DevProgress>(c, dev(`/requirements/${id}/progress`)),
  createModuleRequirement: (c: IntelligenceContext, body: { title: string; body: string; target: { module: string; label?: string; href?: string }; source?: { module: string; label?: string; href?: string } | null }) => postDev<DevRow>(c, dev('/module-requirements'), body),
  migrations: (c: IntelligenceContext, id: number) => get<DevMigrations>(c, dev(`/requirements/${id}/migrations`)),
  applyMigrations: (c: IntelligenceContext, id: number, files: string[]) => postDev<DevMigrationRan>(c, dev(`/requirements/${id}/apply-migrations`), { files, confirm: true }),
  liveChanges: (c: IntelligenceContext, id: number) => get<DevLiveChanges>(c, dev(`/requirements/${id}/live-changes`)),
  applyLive: (c: IntelligenceContext, id: number, files: string[]) => postDev<DevLiveApplied>(c, dev(`/requirements/${id}/apply-live`), { files }),
  publishPreview: (c: IntelligenceContext, id: number) => get<DevGitPlan>(c, dev(`/requirements/${id}/publish-preview`)),
  publishToGit: (c: IntelligenceContext, id: number, repo?: 'backend' | 'frontend') => postDev<DevGitPublished>(c, dev(`/requirements/${id}/publish`), repo ? { confirm: true, repo } : { confirm: true }),
  cancelRequirement: (c: IntelligenceContext, id: number) => postDev<DevRow>(c, dev(`/requirements/${id}/cancel`)),
  requirementTasks: (c: IntelligenceContext, id: number) => get<DevRow[]>(c, dev(`/requirements/${id}/tasks`)),
  // Tasks, dependencies, assignments and executions (8; POST /requirements/{id}/tasks included)
  createTask: (c: IntelligenceContext, requirement: number, body: DevTaskInput) => postDev<DevRow>(c, dev(`/requirements/${requirement}/tasks`), body),
  getTask: (c: IntelligenceContext, id: number) => get<DevRow>(c, dev(`/tasks/${id}`)),
  updateTask: (c: IntelligenceContext, id: number, body: Partial<Omit<DevTaskInput, 'task_type' | 'parent_task_id'>>) => patchDev<DevRow>(c, dev(`/tasks/${id}`), body),
  setTaskStatus: (c: IntelligenceContext, id: number, status: 'ready' | 'pending' | 'blocked' | 'cancelled') => postDev<DevRow>(c, dev(`/tasks/${id}/status`), { status }),
  addDependency: (c: IntelligenceContext, id: number, dependsOn: number) => postDev<DevRow>(c, dev(`/tasks/${id}/dependencies`), { depends_on_task_id: dependsOn }),
  removeDependency: (c: IntelligenceContext, id: number, dependsOn: number) => deleteDev<null>(c, dev(`/tasks/${id}/dependencies/${dependsOn}`)),
  assignAgent: (c: IntelligenceContext, id: number, body: { agent_key?: string; reason?: string } = {}) => postDev<DevRow>(c, dev(`/tasks/${id}/assignment`), body),
  releaseAgent: (c: IntelligenceContext, id: number) => deleteDev<null>(c, dev(`/tasks/${id}/assignment`)),
  taskExecutions: (c: IntelligenceContext, id: number) => get<DevRow[]>(c, dev(`/tasks/${id}/executions`)),
  // Approvals (3)
  listApprovals: (c: IntelligenceContext, q: { status?: 'pending' | 'approved' | 'rejected'; subject_type?: string; page?: number; per_page?: number } = {}) => get<DevPage<DevRow>>(c, dev('/approvals'), q),
  getApproval: (c: IntelligenceContext, id: number) => get<DevRow>(c, dev(`/approvals/${id}`)),
  decideApproval: (c: IntelligenceContext, id: number, decision: 'approve' | 'reject', note?: string | null) => postDev<DevRow>(c, dev(`/approvals/${id}/decision`), { decision, ...(note ? { note } : {}) }),
};
