import { API_BASE_URL, resolveAiBaseUrl } from "@/app/components/utils/api_url";
import type { AiEnvelope, GenerationOutcome, GraphNodeRecord } from "./types";

/**
 * Client for the unified AI Workspace endpoints.
 *
 * Kept separate from `client.ts` because these calls all share one thing: they carry
 * the current route so the backend can resolve which module and record the user is
 * looking at. Everything the workspace does is context-first.
 *
 * The route is the only page-supplied input that matters, and it cannot widen access —
 * the backend derives tenant scope from the JWT and re-checks every lookup. At worst a
 * wrong route shows the wrong suggestions.
 */

export type Capability =
  | "conversational"
  | "generative"
  | "agent"
  | "workflow"
  | "ontology";

export interface WorkspaceSession {
  token?: string | null;
  baseUrl?: string | null;
  instituteId?: string | number | null;
  academicYear?: string | number | null;
  termId?: string | number | null;
}

/**
 * The backend's normalised view of what the page reported.
 *
 * The panel sends `page_data` loosely shaped and gets this back capped and typed. It is
 * the version worth forwarding to the conversation, because it is the one the
 * suggestion engine reasoned over — the two stay in agreement about what is on screen.
 */
export interface WorkspacePageSnapshot {
  title: string | null;
  type: 'dashboard' | 'list' | 'detail' | 'form' | 'report' | 'settings' | null;
  filters: Array<{ key: string; label: string; value: string }>;
  search_query: string | null;
  metrics: Array<{
    key: string;
    label: string;
    value: string;
    unit: string | null;
    trend: string | null;
  }>;
  records: Array<{ id: unknown; label: string | null; attributes: Record<string, string> }>;
  record_count: number;
  available_actions: Array<{ key: string; label: string }>;
}

export interface WorkspaceContext {
  user_id: number;
  role: string;
  is_admin: boolean;
  module: string | null;
  module_label: string | null;
  route: string;
  route_params: Record<string, string>;
  entity_type: string | null;
  entity_id: number | string | null;
  entity_label: string | null;
  entity_attributes: Record<string, unknown>;
  selected_records: Array<{ entity: string | null; id: unknown }>;
  page_data: Record<string, unknown>;
  page: WorkspacePageSnapshot;
  /** dashboard | report | list | detail | form | settings — drives which tabs appear. */
  page_type: 'dashboard' | 'report' | 'list' | 'detail' | 'form' | 'settings';
  capabilities: Record<Capability, boolean>;
  academic_year: number | null;
  term_id: number | null;
}

export interface WorkspaceSuggestion {
  key: string;
  label: string;
  description: string | null;
  icon: string | null;
  action_type:
    | "prompt"
    | "generate"
    | "analyse"
    | "run_agent"
    | "start_workflow"
    | "ontology_view"
    // Writes a saved report rather than prose — see `generateReportForContext`.
    | "report";
  action_ref: string | null;
  prompt?: string | null;
  payload?: Record<string, unknown>;
  requires_entity: boolean;
  /** Agent suggestions only — what the agent is licensed to do. */
  max_verb?: string;
  may_execute?: boolean;
  /** Workflow suggestions only. */
  trigger_type?: string;
  requires_approval?: boolean;
  is_consequential?: boolean;
}

export interface PendingRecommendationSummary {
  id: number;
  reference: string;
  title: string;
  action_type: string;
  risk_level: string;
  confidence: number | null;
  requires_approval: boolean;
  case_id: number | null;
}

export interface WorkflowRunSummaryRow {
  id: number;
  reference: string;
  workflow_key: string;
  status: string;
  current_step_key: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface OntologyViewSummary {
  key: string;
  label: string;
  description: string | null;
  steps: string[];
  /** Present on the module-level listing (fetchModuleViews); absent on the
   * context-level one (fetchWorkspaceContext's ontology_views), which is
   * already anchored to the record on screen. */
  root_entity_key?: string;
}

export interface WorkspacePayload {
  context: WorkspaceContext;
  suggestions: Partial<Record<Capability, WorkspaceSuggestion[]>>;
  active: {
    workflow_runs: WorkflowRunSummaryRow[];
    pending_recommendations: PendingRecommendationSummary[];
  };
  ontology_views: OntologyViewSummary[];
  /** Derived stage of the intelligence chain for the current record. */
  flow: FlowState;
  /** Centralized channel configuration (voice & language synchronized across platforms). */
  channel_settings?: {
    project_id: string;
    voice_enabled: boolean;
    default_language: string;
    show_ask_tab?: boolean;
    show_create_tab?: boolean;
    suggested_prompt_source?: string;
    updated_at?: string | null;
    updated_by?: string | null;
  };
}

export interface PlannedStep {
  key: string;
  label: string;
  type: string | null;
  sequence: number;
  status:
    | "pending"
    | "current"
    | "running"
    | "completed"
    | "failed"
    | "skipped"
    | "awaiting_approval"
    | "rejected";
  is_current: boolean;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  output: Record<string, unknown> | null;
  requires_approval: boolean;
}

export interface WorkflowRunDetail {
  id: number;
  reference: string;
  workflow_key: string;
  status: string;
  current_step_key: string | null;
  recommendation_id: number | null;
  case_id: number | null;
  subject_entity_key: string | null;
  subject_id: number | string | null;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  planned_steps: PlannedStep[];
  progress: { total: number; completed: number };
  approvals: Array<{
    id: number;
    step_key: string | null;
    approver_role: string | null;
    assigned_to: number | null;
    status: string;
    comment: string | null;
    decided_at: string | null;
    expires_at: string | null;
  }>;
}

export interface OntologyViewResult {
  found: boolean;
  view: { key: string; label: string; description: string | null } | null;
  root: { entity: string; id: number | string; label: string | null } | null;
  hops: Array<{
    label: string;
    entity: string | null;
    relation: string;
    available: boolean;
    reason?: string;
    total: number;
    source?: "sql" | "graph" | null;
    items: Array<Pick<GraphNodeRecord, "entity" | "id" | "label" | "attributes">>;
  }>;
  sources: { sql: number; graph: number };
}

export interface AgentRunOutcome {
  run_id: number | null;
  status: string;
  summary: string;
  result: Record<string, unknown> & {
    students_at_risk?: number;
    cases?: Array<Record<string, unknown>>;
  };
  counters: {
    signals_detected: number;
    evidence_collected: number;
    cases_opened: number;
    recommendations_drafted: number;
  };
  error: string | null;
}

/**
 * A report built from the module's own data, grounded on a live read rather than a
 * model's memory. Returned by `POST /api/ai/workspace/report`, which resolves the
 * module from the given route and renders its published report layout (or a generic
 * one, when no layout is published yet) against the school's own records.
 */
export interface WorkspaceReport {
  module: string;
  /** The `ai_generated_reports` row id this was saved as. */
  template_id: number | null;
  title: string;
  row_count: number;
  columns: string[];
  /** The MCP tool the underlying data came from, e.g. `students.directory`. */
  source_tool: string | null;
  /** Which centrally configured layout produced this, or null for the generic layout. */
  layout_template_id: number | null;
  layout_name: string | null;
  /** The saved report's own page — `/ai-reports/<id>` — not this page. */
  template_link: string | null;
}

function normalizeBaseUrl(baseUrl?: string | null) {
  return resolveAiBaseUrl(baseUrl);
}

/**
 * Where a plain PAL REST call (`/api/pal/*`) should go — deliberately NOT
 * `resolveAiBaseUrl()`. That resolver's `NEXT_PUBLIC_AI_BASE_URL` override
 * exists only for the AI/MCP/twelve-stage-lifecycle surface under
 * `/api/ai/*` (see its own docblock: "those can legitimately be two
 * different hosts"), which `/api/pal/shared-context` is not part of — it is
 * served by the same Laravel app as the rest of the ERP. Routing it through
 * the AI-specific override in a split deployment would send it to a host
 * that does not serve `/api/pal/*` at all. This mirrors the same
 * local-dev-detection / session-host / fixed-fallback shape, minus that one
 * AI-specific override.
 */
function normalizePalBaseUrl(sessionBaseUrl?: string | null): string {
  const trimmed = (sessionBaseUrl || "").trim().replace(/\/$/, "");

  if (typeof window !== "undefined") {
    const isLocal =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

    if (isLocal) {
      return trimmed || API_BASE_URL || "http://127.0.0.1:8000";
    }
  }

  return trimmed || API_BASE_URL;
}

async function post<T>(
  session: WorkspaceSession,
  path: string,
  body: Record<string, unknown>
): Promise<T> {
  const baseUrl = normalizeBaseUrl(session.baseUrl);

  if (!baseUrl) {
    throw new Error("The AI workspace base URL is not configured.");
  }

  const response = await fetch(`${baseUrl}/api/ai/workspace${path}`, {
    method: "POST",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(session.instituteId != null && `${session.instituteId}`.trim()
        ? { "X-MCP-Institute-Id": String(session.instituteId) }
        : {}),
    },
    body: JSON.stringify({
      ...body,
      meta: {
        ...(session.instituteId ? { institute_id: Number(session.instituteId) } : {}),
        ...(session.academicYear ? { academic_year: Number(session.academicYear) } : {}),
        ...(session.termId ? { term_id: Number(session.termId) } : {}),
      },
    }),
  });

  const text = await response.text();
  let payload: AiEnvelope<T>;

  try {
    payload = (text.trim() ? JSON.parse(text) : {}) as AiEnvelope<T>;
  } catch {
    throw new Error("The AI workspace returned a non-JSON response.");
  }

  if (!response.ok || payload.success === false) {
    throw new Error(
      typeof payload.message === "string"
        ? payload.message
        : `AI workspace request failed (${response.status}).`
    );
  }

  return payload.data as T;
}

/** The single call the panel makes on open, and on every route change. */
export function fetchWorkspaceContext(
  session: WorkspaceSession,
  input: {
    route: string;
    entity_type?: string | null;
    entity_id?: string | number | null;
    selected_records?: Array<{ entity?: string; id: unknown }>;
    page_data?: Record<string, unknown>;
  }
) {
  return post<WorkspacePayload>(session, "/context", input);
}

/** Step-by-step status of the workflows attached to the current record. */
export function fetchWorkflowStatus(
  session: WorkspaceSession,
  input: { route: string; entity_type?: string | null; entity_id?: string | number | null; run_id?: number }
) {
  return post<{ runs: WorkflowRunDetail[] }>(session, "/workflow-status", input);
}

export function runWorkspaceAgent(
  session: WorkspaceSession,
  agentKey: string,
  input: { route: string; entity_type?: string | null; entity_id?: string | number | null; limit?: number }
) {
  return post<AgentRunOutcome>(session, `/agents/${agentKey}/run`, input);
}

export function generateForContext(
  session: WorkspaceSession,
  input: {
    route: string;
    template_key: string;
    entity_type?: string | null;
    entity_id?: string | number | null;
    variables?: Record<string, unknown>;
    /** Correct an earlier draft instead of writing a new one. */
    revision?: { previous: string; instruction: string };
  }
) {
  return post<GenerationOutcome>(session, "/generate", input);
}

/**
 * Build a report from this module's own live data for the page at `route`, using the
 * module's published report layout when one exists. `arguments` are the layout's own
 * filters (e.g. `standard_id`, `active_only`) — omitted ones fall back to the layout's
 * default view rather than an empty one.
 *
 * `row_count: 0` with no `template_link` is a real, empty answer — a filter combination
 * this institute has no matching records for — and is not an error.
 */
export function generateReportForContext(
  session: WorkspaceSession,
  input: {
    route: string;
    arguments?: Record<string, unknown>;
    /** Which published report layout to build when the module has several. */
    template_id?: number;
  }
) {
  return post<WorkspaceReport>(session, "/report", input);
}

/** A published report layout the module can build, from `ai_templates` (kind = report). */
export interface CreateOptionsReport {
  id: number;
  template_key: string;
  name: string;
  description: string | null;
  data_source: string | null;
  scope: "platform" | "school";
  is_default: boolean;
  suggested_templates: Array<{
    template_key: string;
    name: string;
    score: number;
    /** Why it is suggested, e.g. "Both cover: pending". */
    reason: string;
    best?: boolean;
  }>;
}

/** A published prompt template the module can generate from. */
export interface CreateOptionsTemplate {
  template_key: string;
  name: string;
  description: string | null;
  category: string | null;
  scope: "platform" | "school";
  /** The Create buttons that already offer it. */
  offered_as: string[];
  suggested_for_reports: string[];
  /** What the person must supply; the page fills everything else itself. */
  inputs: Array<{ key: string; label: string; required: boolean; type: string }>;
}

export interface CreateOptions {
  module: string | null;
  module_label?: string | null;
  reports: CreateOptionsReport[];
  templates: CreateOptionsTemplate[];
}

/** Every report and template this module can create, with suggested pairings. */
export function fetchCreateOptions(session: WorkspaceSession, input: { route: string }) {
  return post<CreateOptions>(session, "/create-options", input);
}

/**
 * The relationship views available for the module on screen, before any record
 * is selected — what the decentralized Knowledge Graph tab shows before the
 * user picks one. `module`, when the page already knows its own slug more
 * reliably than the route can say (the generic /modules/<slug>/<category>
 * family), is sent directly rather than left to route-pattern matching.
 */
export interface ModuleViewsPayload {
  module: string | null;
  module_label: string | null;
  views: OntologyViewSummary[];
}

export function fetchModuleViews(
  session: WorkspaceSession,
  input: { route: string; module?: string | null }
) {
  return post<ModuleViewsPayload>(session, "/module-views", input);
}

/**
 * Non-blocking sync health for both Knowledge Graph surfaces, from
 * `GET|POST /api/ai/workspace/graph-sync-status`. MySQL-only on the backend
 * (never opens a Neo4j connection), so it stays reliable even while a heavy
 * drain/backfill is running. `status` is derived from real counts, never a
 * fabricated percentage — render accordingly, not as a progress bar.
 */
export interface GraphSyncStatus {
  available: boolean;
  status?: "idle" | "draining" | "attention";
  pending_nodes?: number;
  pending_relationships?: number;
  failed_nodes?: number;
  failed_relationships?: number;
  last_successful_sync_at?: string | null;
}

export function fetchGraphSyncStatus(session: WorkspaceSession) {
  return post<GraphSyncStatus>(session, "/graph-sync-status", {});
}

export function fetchOntologyView(
  session: WorkspaceSession,
  viewKey: string,
  input: { route: string; entity_type?: string | null; entity_id?: string | number | null }
) {
  return post<OntologyViewResult>(session, `/ontology-views/${viewKey}`, input);
}

/**
 * One node's real connections in every direction, from
 * `POST /api/ai/workspace/nodes/{entity}/{id}/expand` — the click-to-expand
 * backend for the decentralized canvas, as opposed to `fetchOntologyView`'s
 * fixed, pre-authored hop path.
 */
export interface NodeExpansionResult {
  found: boolean;
  node: { entity: string; id: number | string | null; label: string; attributes: Record<string, unknown> } | null;
  relations: Array<{
    relation: string;
    direction: 'outgoing' | 'incoming';
    entity: string | null;
    available: boolean;
    reason: string | null;
    source: 'sql' | 'graph' | null;
    total: number;
    items: Array<{ entity: string; id: number | string | null; label: string; attributes: Record<string, unknown> }>;
  }>;
}

export function expandGraphNode(
  session: WorkspaceSession,
  entity: string,
  id: string | number,
  limit = 10
) {
  return post<NodeExpansionResult>(session, `/nodes/${entity}/${id}/expand`, { limit });
}

export function startWorkspaceWorkflow(
  session: WorkspaceSession,
  workflowKey: string,
  input: {
    route: string;
    entity_type?: string | null;
    entity_id?: string | number | null;
    input?: Record<string, unknown>;
  }
) {
  return post<{ run_id: number | null; status: string; message: string; current_step: string | null }>(
    session,
    `/workflows/${workflowKey}/start`,
    input
  );
}

// ---- Flow state -------------------------------------------------------------

export type FlowStageKey =
  | 'signal'
  | 'evidence'
  | 'case'
  | 'explanation'
  | 'recommendation'
  | 'decision'
  | 'action'
  | 'outcome';

export interface FlowStage {
  key: FlowStageKey;
  label: string;
  status: 'complete' | 'current' | 'pending';
  summary: string;
  data: Record<string, unknown> | null;
}

export interface FlowNextAction {
  capability: Capability;
  label: string;
  hint: string;
  action_type: 'run_agent' | 'approve' | 'track_workflow' | 'view_outcome';
  recommendation_id?: number | null;
  requires_approval?: boolean;
}

/**
 * Where the current record sits in Signal → … → Outcome.
 *
 * `applicable` is false on list pages: a flow describes one record, and there is no
 * single record to describe.
 */
export interface FlowState {
  applicable: boolean;
  stage: FlowStageKey | null;
  stages: FlowStage[];
  next: FlowNextAction | null;
  refs: {
    case_id: number | null;
    recommendation_id: number | null;
    workflow_run_id: number | null;
    outcome_id: number | null;
  };
}

export function fetchFlowState(
  session: WorkspaceSession,
  input: { route: string; entity_type?: string | null; entity_id?: string | number | null }
) {
  return post<{ flow: FlowState }>(session, '/flow', input);
}

// ---- Shared Context (K-12 production-integration gate, Phase 4) -----------

/**
 * Per-reference knowledge-graph provenance, per
 * docs/context-graph/SHARED_CONTEXT_CONTRACT_V1.md §2 — never a single
 * aggregate field pretending every reference shares one provenance.
 */
export interface SharedContextKnowledgeRef {
  entity_type: string;
  id: number | string;
  tenant_id: number;
  source: 'neo4j_live' | 'sql_projection' | 'not_synced' | 'graph_unavailable';
  verified: boolean;
}

/**
 * The backend's own server-resolved Shared Context Object, for DISPLAY ONLY
 * (see the trust-boundary note on `fetchSharedContext` below). Field names
 * and nullability mirror `docs/context-graph/SHARED_CONTEXT_CONTRACT_V1.md`
 * (K-12's snake_case wire shape) exactly.
 */
export interface SharedContextPayload {
  context_schema_version: number;
  tenant_id: number;
  user_id: number;
  session_id: string | null;
  task_id: string | null;
  intent_hint: string | null;
  role: string;
  role_category: string | null;
  module: string | null;
  authorization_scope: string[];
  entity_type: string | null;
  entity_id: number | string | null;
  knowledge_refs: SharedContextKnowledgeRef[];
  /** Aggregate, advisory only — see SHARED_CONTEXT_CONTRACT_V1.md §2. Never a verification signal. */
  knowledge_graph_source: 'neo4j_live' | 'sql_projection' | 'not_synced' | 'graph_unavailable' | 'mixed' | null;
  relevant_concepts: Array<{ id: number | string; name: string | null }> | null;
  prerequisites: Array<{ id: number | string; name: string | null }> | null;
  situation: string | null;
  decision_id: string | null;
  decision_type: string | null;
  evidence_refs: Array<Record<string, unknown>>;
  confidence: number | null;
  explanation: string | null;
  trace_id: string;
  assembly_timestamp: string;
  access_control_result: string;
}

/**
 * `GET /api/pal/shared-context/{entityType?}/{entityId?}`.
 *
 * TRUST BOUNDARY — critical: the object this returns is for DISPLAY ONLY
 * (e.g. a role badge, a "N of M knowledge references verified" indicator) in
 * whatever UI already renders workspace-context-derived info. It must NEVER
 * be sent back to any backend endpoint as a parameter — no code here, and no
 * code consuming this function's result, should add a request parameter
 * that would let a frontend-supplied role/tenant/permission value be read as
 * trusted by any backend endpoint. The real PAL/agent/chat requests continue
 * to resolve their OWN context server-side, independently, exactly as
 * today — this fetch does not feed into them.
 *
 * Deliberately does NOT throw on failure, unlike `fetchWorkspaceContext`
 * above: a rejection (`unauthorized`/`ambiguous_scope`/`not_found` — all
 * normal, expected outcomes for a display-only, often-entity-less read) or a
 * transport error resolves to `null` instead, so a caller sharing the
 * workspace hook's own loading/error state machine (see
 * `hooks/use-ai-workspace.ts`) can never have THIS call's failure blank out
 * the real workspace context that already loaded successfully.
 */
export async function fetchSharedContext(
  session: WorkspaceSession,
  entityType?: string | null,
  entityId?: string | number | null
): Promise<SharedContextPayload | null> {
  try {
    const baseUrl = normalizePalBaseUrl(session.baseUrl);

    if (!baseUrl) {
      return null;
    }

    const segments = [baseUrl, "api", "pal", "shared-context"];
    const hasEntityType = entityType != null && `${entityType}`.trim() !== "";
    const hasEntityId = entityId != null && `${entityId}`.trim() !== "";

    if (hasEntityType) {
      segments.push(encodeURIComponent(String(entityType)));

      if (hasEntityId) {
        segments.push(encodeURIComponent(String(entityId)));
      }
    }

    const response = await fetch(segments.join("/"), {
      method: "GET",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
      },
    });

    const text = await response.text();
    const payload = (text.trim() ? JSON.parse(text) : {}) as AiEnvelope<SharedContextPayload>;

    if (!response.ok || payload.success === false) {
      return null;
    }

    return (payload.data as SharedContextPayload | undefined) ?? null;
  } catch {
    return null;
  }
}
