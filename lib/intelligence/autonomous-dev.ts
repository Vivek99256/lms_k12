/**
 * Client logic for the requirement-to-task Autonomous Development console. Every call goes through the same-origin relay
 * (`/api/orchestrator/...`), which forwards the signed-in user's own session token; the institute is never sent from here.
 */

export type OrchestratorStatus =
  | 'running' | 'awaiting_clarification' | 'awaiting_approval' | 'interrupted' | 'completed' | 'failed' | 'rejected' | 'cancelled';

export interface PendingApproval { id: number; kind: string; subject_type?: string; summary: string; /** The actual change (unified diff), when the approval is for code. */ diff?: string }
export interface OrchestratorTask { id: number; reference: string; title: string; task_type: string; status: string; depends_on: number[]; agent: string | null }
export interface OrchestratorTaskView {
  task_id: string;
  status: OrchestratorStatus;
  phase: string | null;
  requirement: { id: number | null; reference: string | null };
  pending: { kind: 'clarification'; questions: string[] } | { kind: 'approval'; approvals: PendingApproval[] } | null;
  tasks: OrchestratorTask[];
  error: string | null;
  trace: Array<{ node: string; at: string; note?: string; agent?: string }>;
  created_at: string | null;
}

export const STATUS_TEXT: Record<OrchestratorStatus, string> = {
  running: 'Running',
  awaiting_clarification: 'Needs your answers',
  awaiting_approval: 'Waiting for your decision',
  interrupted: 'Interrupted: can be resumed',
  completed: 'Finished',
  failed: 'Stopped on a failure',
  rejected: 'Plan rejected',
  cancelled: 'Cancelled',
};

const TERMINAL: OrchestratorStatus[] = ['completed', 'failed', 'rejected', 'cancelled'];
export const isTerminal = (s: OrchestratorStatus) => TERMINAL.includes(s);
export const canCancel = (s: OrchestratorStatus) => !isTerminal(s);
export const canResume = (s: OrchestratorStatus) => s === 'interrupted';
/** Worth polling: the run is moving without the person. */
export const isLive = (s: OrchestratorStatus) => s === 'running';

export function friendlyError(status: number, detail: string): string {
  if (status === 401) return 'Your session has ended. Sign in again.';
  if (status === 403) return 'Autonomous Development is for administrators only.';
  if (status === 429) return 'Too many requests. Wait a minute and try again.';
  if (status === 503) return 'The orchestrator is not configured for this environment.';
  if (/switched off/i.test(detail)) return 'Autonomous Development is switched off for this installation.';
  return detail || `The request failed (${status}).`;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export async function orchestratorRequest<T>(
  token: string | null | undefined,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  fetcher: Fetcher = fetch,
): Promise<T> {
  if (!token) throw new Error(friendlyError(401, ''));
  const response = await fetcher(`/api/orchestrator/${path}`, {
    method,
    cache: 'no-store',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = (await response.json().catch(() => ({}))) as { detail?: unknown; message?: unknown } & Record<string, unknown>;
  if (!response.ok) {
    const raw = payload.detail ?? payload.message;
    const detail = typeof raw === 'string' ? raw : Array.isArray(raw) ? String((raw[0] as { msg?: string })?.msg ?? '') : '';
    throw new Error(friendlyError(response.status, detail));
  }
  return payload as T;
}
