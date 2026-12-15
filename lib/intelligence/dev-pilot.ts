/**
 * Autonomous Development pilot: pure helpers over what the backend returns. No state, no fetching.
 *
 * An approval wait is reported by the backend as a failed task whose error reads
 * "Awaiting human approval [<id>] (<kind>): <summary>". `awaitingApproval` turns that into a first-class state so the
 * screen can say "waiting for you" instead of "failed".
 */

export type DevApprovalKind = 'file_change' | 'commit' | 'pull_request';
export type DevApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface DevApproval {
  id: string;
  kind: DevApprovalKind | string;
  summary: string;
  details: Record<string, unknown>;
  status: DevApprovalStatus | string;
  requested_at: string | null;
  decided_by: number | string | null;
  decided_at: string | null;
  note: string | null;
}

export interface AwaitingApproval {
  id: string;
  kind: string;
  summary: string;
}

const WAIT = /^Awaiting human approval \[([a-z_]+-[a-f0-9]{16})\] \(([a-z_]+)\): ?([\s\S]*)$/;

/** The approval a task is waiting on, or null when its error is anything else (a real failure). */
export function awaitingApproval(error: unknown): AwaitingApproval | null {
  if (typeof error !== 'string') return null;
  const m = WAIT.exec(error.trim());

  return m ? { id: m[1], kind: m[2], summary: m[3].trim() } : null;
}

export const KIND_LABEL: Record<string, string> = {
  file_change: 'Change to a sensitive file',
  commit: 'Commit to the sandbox branch',
  pull_request: 'Open a pull request',
};

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind.replace(/_/g, ' ');
}

export function pendingApprovals(list: readonly DevApproval[] | null | undefined): DevApproval[] {
  return (list ?? []).filter((a) => a.status === 'pending');
}

/** Tasks of a run (as the backend returns it) that are paused on a person rather than failed. */
export function approvalWaits(run: Record<string, unknown> | null | undefined): Array<AwaitingApproval & { taskId: string }> {
  // The backend keys tasks by id (an object); a list is accepted too.
  const raw = run?.tasks;
  const tasks: Array<Record<string, unknown>> = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? (Object.values(raw as Record<string, unknown>) as Array<Record<string, unknown>>)
      : [];
  const out: Array<AwaitingApproval & { taskId: string }> = [];

  for (const t of tasks) {
    // The backend stores a pause as `awaiting_approval`; a `failed` task carrying the same message is an older run.
    const wait = t.status === 'awaiting_approval'
      ? (awaitingApproval(t.error) ?? { id: '', kind: '', summary: typeof t.error === 'string' ? t.error : '' })
      : t.status === 'failed' ? awaitingApproval(t.error) : null;
    if (wait) out.push({ ...wait, taskId: String(t.task_id ?? '') });
  }

  return out;
}

export type PilotPhase = 'idle' | 'running' | 'needs_approval' | 'ready_to_resume' | 'done' | 'failed';

/**
 * Where a pilot run stands, from the persisted run plus the workspace's approvals:
 *  - a pending approval            -> a person must decide;
 *  - decided but not yet resumed   -> resume it;
 *  - every task completed          -> done;
 *  - otherwise a task really failed.
 */
export function pilotPhase(run: Record<string, unknown> | null | undefined, approvals: readonly DevApproval[]): PilotPhase {
  if (!run) return 'idle';
  if (run.status === 'running' || run.status === 'planning') return 'running';
  if (run.status === 'completed') return 'done';
  if (pendingApprovals(approvals).length) return 'needs_approval';

  const waits = approvalWaits(run);
  const isDecided = (a: DevApproval) => a.status === 'approved' || a.status === 'rejected';
  const decided = new Set(approvals.filter(isDecided).map((a) => a.id));
  if (waits.length && waits.every((w) => decided.has(w.id) || approvals.some((a) => (!w.kind || a.kind === w.kind) && isDecided(a)))) {
    return 'ready_to_resume';
  }
  if (waits.length) return 'needs_approval';

  return 'failed';
}
