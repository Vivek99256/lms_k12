/**
 * Governed MCP tool runs, as the browser sees them. Every call goes through /api/orchestrator/mcp/* (the relay), which forwards the
 * signed-in user's own token; the Python orchestrator and Laravel decide what is allowed. Nothing here approves anything.
 */
import { orchestratorRequest } from './autonomous-dev';

export interface McpToolInfo {
  name: string;
  description?: string;
  version: string;
  fingerprint: string;
  capabilities: string[];
  tenant_scope: 'institute' | 'platform' | string;
  read_only: boolean;
  requires_confirmation: boolean;
  sandbox_only: boolean;
  timeout_seconds: number;
}

export interface McpToolsView {
  environment: string;
  tools: McpToolInfo[];
  published_but_not_permitted_for_the_pilot: string[];
  allow_list: string[];
  sandbox_only: boolean;
}

export type McpRunStatus = 'running' | 'awaiting_approval' | 'completed' | 'rejected' | 'failed' | 'interrupted';

export interface McpAuditEvent {
  event: string;
  tool: string;
  outcome: string;
  attempt: number;
  ms: number;
  tenant?: string;
  user?: string;
  tool_version?: string;
  detail?: string;
  arguments?: string[];
}

export interface McpRunView {
  run_id: string;
  tool: string | null;
  status: McpRunStatus;
  spec: { version: string; capabilities: string[]; tenant_scope: string } | null;
  pending: { kind: string; tool: string; version: string; preview: Record<string, unknown> | null; idempotency_key: string | null } | null;
  result: { tool: string; version: string; mode: string; result: unknown; idempotent_replay: boolean } | null;
  error: string | null;
  error_kind: string | null;
  trace: Array<{ node: string; at: string; note: string }>;
  audit: McpAuditEvent[];
  created_at: string | null;
}

export const RUN_STATUS_TEXT: Record<McpRunStatus, string> = {
  running: 'Running',
  awaiting_approval: 'Waiting for your approval',
  completed: 'Completed',
  rejected: 'Rejected (nothing was done)',
  failed: 'Failed',
  interrupted: 'Interrupted (can be resumed)',
};

export const ERROR_KIND_TEXT: Record<string, string> = {
  denied: 'Denied: the caller or the tool is not permitted',
  invalid: 'Invalid: the request does not match the tool',
  output_invalid: 'The tool answered outside its contract; the answer was discarded',
  unavailable: 'Unavailable: gave up after bounded retries',
  refused: 'Refused by the tool',
  preview_changed: 'The preview changed after approval; nothing was done',
  crashed: 'Unexpected error',
};

export const EXAMPLE_ARGUMENTS: Record<string, unknown> = {
  'github.repository.get': { repository: 'owner/name' },
  'github.pulls.list': { repository: 'owner/name', state: 'open', limit: 5 },
  'github.file.read': { repository: 'owner/name', path: 'README.md' },
  'github.issue.comment': { repository: 'owner/sandbox-repo', issue_number: 1, body: 'Test comment from the MCP pilot' },
  'orchestration.agents': { limit: 5 },
};

export const isRunLive = (s: McpRunStatus) => s === 'running';
export const canDecide = (s: McpRunStatus) => s === 'awaiting_approval';
export const canResume = (s: McpRunStatus) => s === 'interrupted';

/** The arguments box must hold one JSON object. Returns the object or an error message fit to show the person. */
export function parseArguments(text: string): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  const raw = text.trim() === '' ? '{}' : text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: 'The arguments are not valid JSON.' };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, message: 'The arguments must be one JSON object, like {"limit": 5}.' };
  return { ok: true, value: parsed as Record<string, unknown> };
}

export function newRunId(now: number = Date.now(), rand: () => number = Math.random): string {
  return `ui-${now.toString(36)}-${Math.floor(rand() * 36 ** 4).toString(36).padStart(4, '0')}`;
}

type Token = string | null | undefined;
export const loadMcpTools = (token: Token) => orchestratorRequest<McpToolsView>(token, 'GET', 'mcp/tools');
export const listMcpRuns = (token: Token) => orchestratorRequest<{ items: Array<Pick<McpRunView, 'run_id' | 'tool' | 'status' | 'created_at'> & { error_kind: string | null }> }>(token, 'GET', 'mcp/runs?limit=30');
export const getMcpRun = (token: Token, id: string) => orchestratorRequest<McpRunView>(token, 'GET', `mcp/runs/${encodeURIComponent(id)}`);
export const startMcpRun = (token: Token, body: { run_id: string; tool: string; arguments: Record<string, unknown>; expected_version?: string }) =>
  orchestratorRequest<McpRunView>(token, 'POST', 'mcp/runs', body);
export const decideMcpRun = (token: Token, id: string, decision: 'approve' | 'reject') =>
  orchestratorRequest<McpRunView>(token, 'POST', `mcp/runs/${encodeURIComponent(id)}/decision`, { decision });
export const resumeMcpRun = (token: Token, id: string) => orchestratorRequest<McpRunView>(token, 'POST', `mcp/runs/${encodeURIComponent(id)}/resume`);
