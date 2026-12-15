/**
 * What the chat knows about an orchestrated run, built ONLY from what the backend reported.
 *
 * Laravel streams one SSE `orchestration` event per thing that happened ({ event, ...payload }) and, when the
 * turn ends, puts the persisted record of the run in `done.orchestration`. This file folds the first into a view
 * and reconciles it with the second. Nothing here invents a status: a task is "running" because
 * `orchestration.task.started` arrived and nothing has finished it, and a run is "resumable" only because the
 * backend's own payload says so.
 *
 * Pure on purpose — no React, no fetch, no clock unless one is passed — so every rule is testable against a
 * scripted event list.
 */

import { awaitingApproval } from './dev-pilot';

export type OrchestrationTaskStatus =
  | 'pending'
  | 'dispatched'
  | 'running'
  | 'retrying'
  | 'completed'
  | 'failed'
  | 'timed_out'
  | 'blocked'
  | 'skipped'
  | 'awaiting_approval'
  | 'awaiting_input';

export type OrchestrationRunStatus =
  | 'planning'
  | 'running'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'awaiting_input'
  | 'awaiting_approval'
  | 'abandoned';

export interface OrchestrationAttempt {
  attempt: number;
  error: string | null;
  retryInSeconds: number | null;
}

export interface OrchestrationTaskView {
  taskId: string;
  agentKey: string;
  status: OrchestrationTaskStatus;
  wave: number | null;
  dependsOn: string[];
  attempts: number;
  attemptLog: OrchestrationAttempt[];
  summary: string;
  error: string | null;
  /** Set when the task is not failing but paused on a person (an approval gate). */
  approval?: { id: string; kind: string; summary: string } | null;
  reason: string | null;
  origin: string;
  durationMs: number | null;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface OrchestrationHandoffView {
  from: string;
  to: string;
  summary: string;
  at: number;
}

export interface OrchestrationWaveView {
  wave: number;
  taskIds: string[];
  parallel: boolean;
  done: boolean;
}

export interface OrchestrationTimelineEntry {
  at: number;
  kind: string;
  label: string;
  taskId: string | null;
  tone: 'info' | 'good' | 'warn' | 'bad';
}

export interface OrchestrationDecisionView {
  iteration: number | null;
  decision: string;
  reason: string;
}

export interface OrchestrationUsageView {
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  calls: number | null;
}

export interface OrchestrationView {
  runReference: string | null;
  status: OrchestrationRunStatus;
  intent: string | null;
  tasks: OrchestrationTaskView[];
  waves: OrchestrationWaveView[];
  handoffs: OrchestrationHandoffView[];
  timeline: OrchestrationTimelineEntry[];
  decisions: OrchestrationDecisionView[];
  checkpoints: number;
  lastCheckpointAt: number | null;
  /** The question the run stopped to ask a person, when it did. */
  question: string | null;
  summary: string | null;
  durationMs: number | null;
  resumable: boolean;
  resumes: number;
  usage: OrchestrationUsageView | null;
  /** True once the backend's persisted record has been merged in. */
  settled: boolean;
}

export interface OrchestrationEvent {
  event: string;
  [key: string]: unknown;
}

export function emptyOrchestration(): OrchestrationView {
  return {
    runReference: null,
    status: 'planning',
    intent: null,
    tasks: [],
    waves: [],
    handoffs: [],
    timeline: [],
    decisions: [],
    checkpoints: 0,
    lastCheckpointAt: null,
    question: null,
    summary: null,
    durationMs: null,
    resumable: false,
    resumes: 0,
    usage: null,
    settled: false,
  };
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function blankTask(taskId: string, agentKey = ''): OrchestrationTaskView {
  return {
    taskId,
    agentKey,
    status: 'pending',
    wave: null,
    dependsOn: [],
    attempts: 0,
    attemptLog: [],
    summary: '',
    error: null,
    reason: null,
    origin: 'plan',
    durationMs: null,
    startedAt: null,
    finishedAt: null,
  };
}

/** Return a copy of the view with one task created-or-updated. */
function withTask(
  view: OrchestrationView,
  taskId: string,
  patch: (task: OrchestrationTaskView) => Partial<OrchestrationTaskView>,
  agentKey?: string
): OrchestrationView {
  const existing = view.tasks.find((t) => t.taskId === taskId);
  const base = existing ?? blankTask(taskId, agentKey ?? '');
  const next = { ...base, ...patch(base) };

  if (agentKey && !next.agentKey) next.agentKey = agentKey;

  return {
    ...view,
    tasks: existing ? view.tasks.map((t) => (t.taskId === taskId ? next : t)) : [...view.tasks, next],
  };
}

function note(
  view: OrchestrationView,
  at: number,
  kind: string,
  label: string,
  tone: OrchestrationTimelineEntry['tone'],
  taskId: string | null = null
): OrchestrationView {
  return { ...view, timeline: [...view.timeline, { at, kind, label, taskId, tone }] };
}

function nameOf(view: OrchestrationView, taskId: string): string {
  const task = view.tasks.find((t) => t.taskId === taskId);

  return task?.agentKey || taskId;
}

/** Fold ONE backend event into the view. Unknown events are ignored, never an error. */
export function applyOrchestrationEvent(
  view: OrchestrationView,
  raw: OrchestrationEvent,
  at: number = Date.now()
): OrchestrationView {
  const taskId = str(raw.task_id);
  let next = view;

  switch (raw.event) {
    case 'orchestration.goal.planned': {
      next = { ...next, intent: str(raw.intent) || next.intent, runReference: str(raw.run_reference) || next.runReference };

      for (const t of Array.isArray(raw.tasks) ? (raw.tasks as Record<string, unknown>[]) : []) {
        const id = str(t.task_id);

        if (!id) continue;
        next = withTask(next, id, () => ({
          dependsOn: strings(t.depends_on),
          reason: str(t.reason) || null,
        }), str(t.agent_key));
      }

      return note(next, at, 'plan', `Planned ${Array.isArray(raw.tasks) ? raw.tasks.length : 0} task(s)`, 'info');
    }

    case 'orchestration.started':
      return note(
        { ...next, status: 'running', runReference: str(raw.run_reference) || next.runReference },
        at, 'start', `Started ${num(raw.task_count) ?? 0} task(s)`, 'info'
      );

    case 'orchestration.resumed':
      return note(
        { ...next, status: 'running', resumes: num(raw.resumes) ?? next.resumes + 1, runReference: str(raw.run_reference) || next.runReference },
        at, 'resume', 'Resumed from the last checkpoint', 'info'
      );

    case 'orchestration.wave.started': {
      const waveNo = num(raw.wave) ?? next.waves.length + 1;
      const ids = strings(raw.task_ids);

      next = { ...next, status: 'running', waves: [...next.waves.filter((w) => w.wave !== waveNo), { wave: waveNo, taskIds: ids, parallel: raw.parallel === true, done: false }] };
      for (const id of ids) next = withTask(next, id, () => ({ wave: waveNo }));

      return note(next, at, 'wave', `Wave ${waveNo}: ${ids.length} task(s)${raw.parallel === true ? ' in parallel' : ''}`, 'info');
    }

    case 'orchestration.wave.completed': {
      const waveNo = num(raw.wave);

      return note(
        {
          ...next,
          checkpoints: next.checkpoints + 1,
          lastCheckpointAt: at,
          waves: next.waves.map((w) => (w.wave === waveNo ? { ...w, done: true } : w)),
        },
        at, 'checkpoint', `Checkpoint saved after wave ${waveNo ?? ''}`.trim(), 'info'
      );
    }

    case 'orchestration.task.dispatched':
      return withTask(next, taskId, () => ({ status: 'dispatched' }), str(raw.agent_key));

    case 'orchestration.task.started':
      next = withTask(next, taskId, (t) => ({ status: 'running', startedAt: at, wave: num(raw.wave) ?? t.wave }), str(raw.agent_key));

      return note(next, at, 'task', `${nameOf(next, taskId)} started`, 'info', taskId);

    case 'orchestration.task.attempt_failed': {
      const attempt = num(raw.attempt) ?? 1;
      const error = str(raw.error) || null;
      // The backend emits this after every failed attempt. Whether another follows is only known when the task
      // ends (task.failed / task.completed settle it), so until then the task is shown as retrying unless the
      // runner said it stopped.
      const stopped = str(raw.stopped);
      const retryIn: number | null = null;
      const willRetry = stopped === '';

      next = withTask(next, taskId, (t) => ({
        status: willRetry ? 'retrying' : t.status,
        attempts: Math.max(t.attempts, attempt),
        attemptLog: [...t.attemptLog.filter((a) => a.attempt !== attempt), { attempt, error, retryInSeconds: retryIn }],
        error,
      }));

      return note(next, at, 'retry', `${nameOf(next, taskId)} attempt ${attempt} failed${error ? `: ${error}` : ''}${willRetry ? ' — retrying' : ''}`, 'warn', taskId);
    }

    case 'orchestration.task.completed':
      next = withTask(next, taskId, (t) => ({
        status: 'completed',
        summary: str(raw.summary),
        error: null,
        finishedAt: at,
        durationMs: t.startedAt !== null ? at - t.startedAt : t.durationMs,
        attempts: Math.max(t.attempts, 1),
      }), str(raw.agent_key));

      return note(next, at, 'task', `${nameOf(next, taskId)} completed`, 'good', taskId);

    case 'orchestration.task.failed': {
      const status = raw.status === 'timed_out' ? 'timed_out' : 'failed';

      next = withTask(next, taskId, (t) => ({
        status,
        error: str(raw.error) || t.error,
        finishedAt: at,
        durationMs: t.startedAt !== null ? at - t.startedAt : t.durationMs,
      }), str(raw.agent_key));

      return note(next, at, 'task', `${nameOf(next, taskId)} ${status === 'timed_out' ? 'timed out' : 'failed'}${str(raw.error) ? `: ${str(raw.error)}` : ''}`, 'bad', taskId);
    }

    case 'orchestration.task.awaiting_approval': {
      const message = str(raw.message);

      next = withTask(next, taskId, (t) => ({
        status: 'awaiting_approval',
        error: message || t.error,
        approval: awaitingApproval(message) ?? { id: '', kind: '', summary: message },
        finishedAt: at,
        durationMs: t.startedAt !== null ? at - t.startedAt : t.durationMs,
      }), str(raw.agent_key));

      return note(next, at, 'task', `${nameOf(next, taskId)} is waiting for your approval`, 'warn', taskId);
    }

    case 'orchestration.task.blocked':
      next = withTask(next, taskId, () => ({ status: 'blocked', error: str(raw.reason) || null, finishedAt: at }));

      return note(next, at, 'task', `${nameOf(next, taskId)} blocked: ${str(raw.reason)}`, 'warn', taskId);

    case 'orchestration.task.skipped':
      next = withTask(next, taskId, () => ({ status: 'skipped', summary: str(raw.reason), finishedAt: at }));

      return note(next, at, 'task', `${nameOf(next, taskId)} skipped: ${str(raw.reason)}`, 'info', taskId);

    case 'orchestration.handoff': {
      const from = str(raw.from_task_id);
      const to = str(raw.to_task_id);

      if (!from && !to) return next;

      return note(
        { ...next, handoffs: [...next.handoffs, { from, to, summary: str(raw.summary), at }] },
        at, 'handoff', `${nameOf(next, from)} → ${nameOf(next, to)}`, 'info'
      );
    }

    case 'orchestration.delegation':
      next = withTask(next, taskId, () => ({ origin: 'delegation', reason: str(raw.reason) || null, dependsOn: str(raw.from_task_id) ? [str(raw.from_task_id)] : [] }), str(raw.agent_key));

      return note(next, at, 'delegation', `${nameOf(next, str(raw.from_task_id))} asked for ${str(raw.agent_key)}${str(raw.reason) ? ` (${str(raw.reason)})` : ''}`, 'info', taskId);

    case 'orchestration.goal.decision': {
      const decision = str(raw.decision) || str(raw.action);
      const reason = str(raw.reason) || str(raw.rationale);

      return note(
        { ...next, decisions: [...next.decisions, { iteration: num(raw.iteration), decision, reason }] },
        at, 'decision', `Decision: ${decision}${reason ? ` — ${reason}` : ''}`, 'info'
      );
    }

    case 'orchestration.goal.replanned':
      return note(next, at, 'replan', `Replanned: ${strings(raw.task_ids).length} new task(s)`, 'info');

    case 'orchestration.goal.finished': {
      const goalStatus = str(raw.goal_status);
      const question = str(raw.question) || null;

      return note(
        {
          ...next,
          status: goalStatus === 'awaiting_input' ? 'awaiting_input' : goalStatus === 'abandoned' ? 'abandoned' : next.status,
          question,
          summary: str(raw.answer) || next.summary,
          resumable: goalStatus === 'awaiting_input',
          runReference: str(raw.run_reference) || next.runReference,
        },
        at, 'goal', goalStatus === 'awaiting_input' ? 'Waiting for your answer' : `Goal ${goalStatus || 'finished'}`, goalStatus === 'completed' ? 'good' : 'warn'
      );
    }

    case 'orchestration.completed': {
      const status = str(raw.status);
      const known: OrchestrationRunStatus[] = ['completed', 'partial', 'failed', 'awaiting_approval'];
      const runStatus = (known as string[]).includes(status) ? (status as OrchestrationRunStatus) : next.status === 'awaiting_input' ? next.status : 'completed';

      return note(
        {
          ...next,
          status: runStatus,
          summary: str(raw.summary) || next.summary,
          durationMs: num(raw.duration_ms) ?? next.durationMs,
          resumable: next.resumable || runStatus === 'partial' || runStatus === 'failed',
          runReference: str(raw.run_reference) || next.runReference,
        },
        at, 'run', runStatus === 'awaiting_approval' ? 'Run paused: waiting for your approval' : `Run ${runStatus}`, runStatus === 'completed' ? 'good' : runStatus === 'awaiting_approval' ? 'warn' : 'bad'
      );
    }

    default:
      return next;
  }
}

/** The backend's persisted record of the run (`done.orchestration`). */
export interface OrchestrationPayload {
  mode?: string;
  run_reference?: string | null;
  status?: string | null;
  goal_status?: string | null;
  resumable?: boolean;
  duration_ms?: number | null;
  tasks?: Array<{
    task_id: string;
    agent_key: string;
    status: string;
    attempts?: number;
    duration_ms?: number | null;
    origin?: string;
  }>;
  decisions?: Array<{ iteration?: number; decision?: string; reason?: string }>;
  usage?: {
    input_tokens?: number | null;
    output_tokens?: number | null;
    estimated_cost_usd?: number | null;
    calls?: number | null;
  } | null;
}

const TASK_STATUSES: OrchestrationTaskStatus[] = [
  'pending', 'dispatched', 'running', 'retrying', 'completed', 'failed', 'timed_out', 'blocked', 'skipped', 'awaiting_approval', 'awaiting_input',
];

/**
 * Merge the persisted record over the streamed view. The record wins wherever they disagree, because it is what
 * was saved; the stream only fills in what the record does not carry (timeline, handoffs, attempt log).
 * Returns null for a payload that is not an orchestration run (`ticket` mode has no live view).
 */
export function settleOrchestration(
  view: OrchestrationView | null,
  payload: OrchestrationPayload | null | undefined
): OrchestrationView | null {
  if (!payload || payload.mode !== 'run') return view;

  let next = view ?? emptyOrchestration();

  for (const t of payload.tasks ?? []) {
    const status = (TASK_STATUSES as string[]).includes(t.status) ? (t.status as OrchestrationTaskStatus) : 'failed';

    next = withTask(next, t.task_id, (existing) => ({
      status,
      attempts: t.attempts ?? existing.attempts,
      durationMs: t.duration_ms ?? existing.durationMs,
      origin: t.origin ?? existing.origin,
      approval: status === 'awaiting_approval' ? existing.approval ?? { id: '', kind: '', summary: '' } : existing.approval,
    }), t.agent_key);
  }

  const status = payload.goal_status === 'awaiting_input'
    ? 'awaiting_input'
    : (['completed', 'partial', 'failed', 'awaiting_approval'] as string[]).includes(payload.status ?? '')
      ? (payload.status as OrchestrationRunStatus)
      : next.status;

  return {
    ...next,
    runReference: payload.run_reference ?? next.runReference,
    status,
    resumable: payload.resumable === true,
    durationMs: payload.duration_ms ?? next.durationMs,
    decisions: payload.decisions?.length
      ? payload.decisions.map((d) => ({ iteration: d.iteration ?? null, decision: d.decision ?? '', reason: d.reason ?? '' }))
      : next.decisions,
    usage: payload.usage
      ? {
          inputTokens: payload.usage.input_tokens ?? null,
          outputTokens: payload.usage.output_tokens ?? null,
          costUsd: payload.usage.estimated_cost_usd ?? null,
          calls: payload.usage.calls ?? null,
        }
      : next.usage,
    settled: true,
  };
}

/** Tasks currently doing something, and those finished — for the "current / completed" counters. */
export function taskCounts(view: OrchestrationView) {
  const done = view.tasks.filter((t) => ['completed', 'skipped'].includes(t.status)).length;
  const failed = view.tasks.filter((t) => ['failed', 'timed_out', 'blocked'].includes(t.status) && !t.approval).length;
  const active = view.tasks.filter((t) => ['running', 'retrying', 'dispatched'].includes(t.status)).length;

  return { total: view.tasks.length, done, failed, active, waiting: view.tasks.length - done - failed - active };
}

type Json = Record<string, unknown>;

const asObj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const asList = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => !!x && typeof x === 'object') : Object.values(asObj(v)).map(asObj));

/**
 * The view of a run rebuilt from its PERSISTED state (`GET /orchestration/runs/{ref}` or the `run` a resume
 * returns). Used after a reload or a resume, when there is no stream to fold. Same shape as the live view, so the
 * panel draws both the same way.
 */
export function orchestrationFromRun(run: Json, usage?: Json | null): OrchestrationView {
  const status = str(run.status);
  const goal = asObj(run.goal);
  const goalStatus = str(goal.status);

  const tasks: OrchestrationTaskView[] = asList(run.tasks).map((t) => {
    const raw = str(t.status);
    const attemptLog = asList(t.attempt_history).filter((a) => str(a.status) === 'failed' || str(a.status) === 'timed_out').map((a) => ({
      attempt: num(a.attempt) ?? 0,
      error: str(a.error) || null,
      retryInSeconds: null,
    }));

    return {
      ...blankTask(str(t.task_id), str(t.agent_key)),
      status: (TASK_STATUSES as string[]).includes(raw) ? (raw as OrchestrationTaskStatus) : 'pending',
      wave: num(t.wave),
      dependsOn: strings(t.depends_on),
      attempts: num(t.attempts) ?? 0,
      attemptLog,
      summary: str(t.summary),
      error: str(t.error) || null,
      approval: raw === 'awaiting_approval' ? awaitingApproval(t.error) ?? { id: '', kind: '', summary: str(t.error) } : raw === 'failed' ? awaitingApproval(t.error) : null,
      reason: str(t.reason) || null,
      origin: str(t.origin) || 'plan',
      durationMs: num(t.duration_ms),
    };
  });

  const waves = asList(run.waves).map((w, i) => ({
    wave: num(w.wave) ?? i + 1,
    taskIds: strings(w.task_ids),
    parallel: w.parallel === true || strings(w.task_ids).length > 1,
    done: true,
  }));

  const timeline = asList(run.logs).map((l) => {
    const level = str(l.level);

    return {
      at: Date.parse(str(l.at)) || 0,
      kind: str(l.event),
      label: str(l.message),
      taskId: str(asObj(l.meta).task_id) || null,
      tone: (level === 'error' ? 'bad' : level === 'warning' ? 'warn' : 'info') as OrchestrationTimelineEntry['tone'],
    };
  });

  const known = ['completed', 'partial', 'failed', 'awaiting_approval', 'awaiting_input'];
  const runStatus: OrchestrationRunStatus = goalStatus === 'awaiting_input'
    ? 'awaiting_input'
    : known.includes(status) ? (status as OrchestrationRunStatus) : 'running';

  const u = usage ? asObj(usage) : null;

  return {
    ...emptyOrchestration(),
    runReference: str(run.run_reference) || null,
    status: runStatus,
    intent: str(goal.intent) || null,
    tasks,
    waves,
    handoffs: asList(run.handoffs).map((h) => ({
      from: str(h.from_task_id),
      to: str(h.to_task_id),
      summary: str(h.summary),
      at: Date.parse(str(h.at)) || 0,
    })),
    timeline,
    decisions: asList(run.decisions).map((d) => ({ iteration: num(d.iteration), decision: str(d.decision), reason: str(d.reason) })),
    checkpoints: waves.length,
    question: str(goal.question) || null,
    summary: str(run.final_answer) || str(run.summary) || null,
    durationMs: num(run.duration_ms),
    resumable: runStatus === 'partial' || runStatus === 'failed' || runStatus === 'awaiting_input',
    resumes: num(run.resumes) ?? 0,
    usage: u ? { inputTokens: num(u.input_tokens), outputTokens: num(u.output_tokens), costUsd: num(u.estimated_cost_usd), calls: num(u.calls) } : null,
    settled: true,
  };
}
