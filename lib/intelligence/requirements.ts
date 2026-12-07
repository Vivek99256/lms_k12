/**
 * Client for the LangGraph.js requirement workflow service (Development Manager -> Requirement Analyst -> Task Planner ->
 * human approval). The call carries the user's own bearer token; the service asks Laravel who that is and which institute
 * it belongs to, so nothing here can name another school.
 */
import type { IntelligenceContext } from './client';

export type RequirementStatus =
  | 'running'
  | 'awaiting_clarification'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected'
  | 'failed';

export interface RequirementTicket {
  id: string;
  title: string;
  description: string;
  type: string;
  estimate_hours: number;
  depends_on: string[];
}

export interface RequirementView {
  task_id: string;
  status: RequirementStatus;
  pending?: { kind: 'clarification' | 'approval'; questions?: string[]; summary?: { tickets?: number; total_estimate_hours?: number; criteria?: number } };
  classification?: { type: string; complexity: string; risk: string; needs_clarification: boolean; questions?: string[] };
  acceptance_criteria?: string[];
  tickets?: RequirementTicket[];
  decision?: { decision: 'approve' | 'reject'; note?: string };
  error?: string;
  /** The approved plan has been kept in the institute's audit ledger. */
  recorded?: boolean;
  record_error?: string;
  trace: Array<{ node: string; at: string; note?: string }>;
}

export const orchestratorServiceUrl = () =>
  (process.env.NEXT_PUBLIC_ORCHESTRATOR_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');

async function call<T>(context: IntelligenceContext, path: string, body?: Record<string, unknown>): Promise<T> {
  if (!context.token) throw new Error('You are not signed in.');
  let response: Response;
  try {
    response = await fetch(`${orchestratorServiceUrl()}${path}`, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json', Authorization: `Bearer ${context.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('Cannot reach the requirement workflow service. Is it running?');
  }
  const payload = (await response.json().catch(() => ({}))) as { error?: string; issues?: Array<{ path: string; message: string }> };
  if (!response.ok) {
    const issue = payload.issues?.[0];
    throw new Error(payload.error ? `${payload.error}${issue ? ` (${issue.path}: ${issue.message})` : ''}` : `The workflow service answered ${response.status}.`);
  }
  return payload as T;
}

/** Start a requirement. The service runs the three agents and returns once it stops for a person (or finishes). */
export function startRequirement(context: IntelligenceContext, requirement: string, requestedBy: string) {
  const taskId = `REQ-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return call<RequirementView>(context, '/v1/tasks', {
    task_id: taskId,
    tenant_id: String(context.instituteId ?? ''),
    product: 'k12',
    task_type: 'development_requirement',
    requested_by: requestedBy.slice(0, 64) || 'user',
    input: { requirement },
    execution_policy: { approval_required: true, max_retries: 2 },
  });
}

export const getRequirement = (context: IntelligenceContext, taskId: string) =>
  call<RequirementView>(context, `/v1/tasks/${encodeURIComponent(taskId)}`);

export const answerRequirement = (context: IntelligenceContext, taskId: string, answers: string) =>
  call<RequirementView>(context, `/v1/tasks/${encodeURIComponent(taskId)}/clarification`, { answers });

export const decideRequirement = (context: IntelligenceContext, taskId: string, decision: 'approve' | 'reject', note?: string) =>
  call<RequirementView>(context, `/v1/tasks/${encodeURIComponent(taskId)}/decision`, { decision, ...(note ? { note } : {}) });

/** Try again to keep an approved plan in the audit ledger (Laravel records each task once). */
export const recordRequirement = (context: IntelligenceContext, taskId: string) =>
  call<RequirementView>(context, `/v1/tasks/${encodeURIComponent(taskId)}/record`, {});
