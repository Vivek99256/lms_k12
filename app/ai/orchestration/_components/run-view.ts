/**
 * Plain-language details for the Queue & runs panel: what a request is for, which module and agents it involves, how far it got
 * and how it ended. Pure functions over the data the orchestration API already returns; nothing here is invented.
 */
import type { OrchestrationQueueItem } from '@/lib/intelligence/client';
import { humanise } from './modules';

export type RunTask = {
  agent_key: string;
  agent_name: string;
  module: string;
  status: string;
  summary: string | null;
  error: string | null;
};

type RunLike = Record<string, unknown> & { run_reference: string; status?: string };

export function tasksOf(run?: RunLike | null): RunTask[] {
  const raw = run?.tasks;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
    .map((t) => ({
      agent_key: String(t.agent_key ?? ''),
      agent_name: String(t.agent_name || t.agent_key || 'Unnamed agent'),
      module: String(t.module ?? ''),
      status: String(t.status ?? 'pending'),
      summary: t.summary ? String(t.summary) : null,
      error: t.error ? String(t.error) : null,
    }));
}

/** Distinct, readable module names ("fees" -> "Fees"), in the order the tasks appear. */
export function modulesOf(tasks: RunTask[]): string[] {
  const seen: string[] = [];
  for (const t of tasks) {
    const label = t.module ? humanise(t.module) : '';
    if (label && !seen.includes(label)) seen.push(label);
  }
  return seen;
}

const DONE = new Set(['completed', 'skipped']);
const FAILED = new Set(['failed', 'unavailable', 'error']);

export function progressOf(tasks: RunTask[]): string {
  if (!tasks.length) return 'No plan yet';
  const done = tasks.filter((t) => DONE.has(t.status)).length;
  const failed = tasks.filter((t) => FAILED.has(t.status)).length;
  const waiting = tasks.filter((t) => t.status === 'awaiting_approval').length;
  return [`${done} of ${tasks.length} tasks done`, failed ? `${failed} failed` : '', waiting ? `${waiting} awaiting approval` : ''].filter(Boolean).join(' · ');
}

/** What the request is for. A queue ticket that owns an empty run row takes its wording from the queue entry. */
export function purposeOf(run: RunLike | undefined, queue: OrchestrationQueueItem[]): string {
  const own = String(run?.request ?? '').trim();
  if (own) return own;
  const fromQueue = queue.find((q) => q.ticket === run?.run_reference || q.run_reference === run?.run_reference)?.request?.trim();
  return fromQueue || 'Queued request (no plan was made for it)';
}

export type Result = { tone: 'ok' | 'bad' | 'wait'; text: string };

const QUEUE_TEXT: Record<string, string> = {
  queued: 'Waiting for the scheduler. Nothing has started yet.',
  running: 'Started and has not finished.',
  completed: 'Finished.',
  failed: 'Failed.',
  cancelled: 'Cancelled before it finished.',
};

/** How a queued request ended, in words: the failure reason if there is one, else the run's own summary. */
export function queueResult(item: OrchestrationQueueItem, run?: RunLike): Result {
  const attempts = item.attempts ? ` after ${item.attempts} attempt${item.attempts === 1 ? '' : 's'}` : '';
  if (item.status === 'failed') return { tone: 'bad', text: `Failed${attempts}.${item.error ? ` Reason: ${friendlyReason(item.error)}` : ''}` };
  if (item.status === 'completed') return { tone: 'ok', text: String(run?.summary || QUEUE_TEXT.completed) };
  if (item.status === 'cancelled') return { tone: 'wait', text: QUEUE_TEXT.cancelled };
  return { tone: 'wait', text: QUEUE_TEXT[item.status] ?? item.status };
}

export function runResult(run: RunLike): Result {
  const tasks = tasksOf(run);
  const status = String(run.status ?? '');
  const firstError = tasks.find((t) => t.error)?.error || (run.error_message ? String(run.error_message) : '');
  if (status === 'failed' || tasks.some((t) => FAILED.has(t.status))) {
    return { tone: 'bad', text: firstError ? `Failed. ${firstError}` : 'Failed.' };
  }
  if (status === 'completed') return { tone: 'ok', text: String(run.summary || 'Finished.') };
  if (status === 'cancelled') return { tone: 'wait', text: 'Cancelled before it finished.' };
  if (status === 'running') return { tone: 'wait', text: 'Started and has not finished.' };
  if (!tasks.length) return { tone: 'wait', text: 'No plan yet; nothing has run.' };
  return { tone: 'wait', text: 'Waiting.' };
}

// ---- Plain-language labels for the queue list -------------------------------------------------------------------------

/** A request this short has too little text for the planner to choose a module or an agent. */
const MIN_MEANINGFUL = 12;

export const looksLikeTestEntry = (request: string | null | undefined): boolean => (request ?? '').trim().length < MIN_MEANINGFUL;

/** The heading for a queue entry: the request itself, or an honest label when it is only a letter or two. */
export function requestTitle(request: string | null | undefined): { title: string; note: string | null } {
  const text = (request ?? '').trim();
  if (!text) return { title: 'Empty request', note: 'No text was entered, so there is nothing for the agents to work on.' };
  if (looksLikeTestEntry(text)) {
    return { title: `Test entry “${text}”`, note: 'The text is too short for the system to choose a module or agent. It looks like a test, not real work.' };
  }
  return { title: text, note: null };
}

/** What "no plan" means for each state, so a blank plan is never a mystery. */
export function planHint(status: string, hasPlan: boolean, tiny: boolean): string {
  if (hasPlan) return '';
  const why = tiny ? ' The request text is too short to match any module.' : '';
  switch (status) {
    case 'queued':
      return 'Not planned yet. The orchestrator chooses the module and agents when this request starts.';
    case 'running':
      return `Starting or planning. The module and agents appear here once they are chosen.${why}`;
    case 'cancelled':
      return 'Cancelled before any module or agent was chosen.';
    case 'failed':
      return `Stopped before any module or agent was chosen.${why}`;
    case 'completed':
      return `Finished without choosing a module or agent.${why} Nothing was done for the school.`;
    default:
      return 'No module or agent has been chosen.';
  }
}

/** The backend's one-word reasons, with what they mean. Unknown reasons are shown as they came. */
export function friendlyReason(error: string | null | undefined): string {
  const e = (error ?? '').trim();
  if (!e) return '';
  if (/^cycle$/i.test(e)) return 'The plan contained a circular dependency (steps waiting on each other), so it was stopped.';
  return e;
}

/** How long a request has been running, in words, and whether that is longer than a normal run can be (the lease is 15 minutes). */
export function runningFor(startedAt: string | null | undefined, now: number = Date.now()): { text: string; stuck: boolean } | null {
  const started = startedAt ? Date.parse(startedAt) : NaN;
  if (!Number.isFinite(started) || now < started) return null;
  const minutes = Math.floor((now - started) / 60000);
  const text = minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 1440)} d ${Math.floor((minutes % 1440) / 60)} h`;
  return { text, stuck: minutes > 30 };
}
