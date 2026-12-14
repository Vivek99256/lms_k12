/**
 * What the Live execution board shows for each orchestrated workflow. Everything here is read from the run list the
 * backend returns (`GET /orchestration/runs`): each task carries the stage ledger, the named failure cause, the
 * question it is waiting on and the approval it needs, exactly as the orchestrator recorded them. Nothing is invented:
 * a stage the run has not reached yet is "waiting", and a task with no recorded stages simply has none to show.
 */

type Json = Record<string, unknown>;

export type StageStatus = 'waiting' | 'running' | 'completed' | 'failed' | 'awaiting_input' | 'awaiting_approval';

export interface StageView {
  step: number;
  name: string;
  status: StageStatus;
  summary: string;
  durationMs: number | null;
  handoffTo: string | null;
  error: string | null;
}

export interface Diagnosis {
  cause: string;
  label: string;
  reason: string;
  auto: string;
  action: string;
  recoverable: boolean;
}

export interface InputRequest {
  field: string;
  question: string;
  stage: number;
  agent: string;
  why: string;
}

export interface ApprovalNeed {
  stage: number;
  agent: string;
  needsApprovalFor: string;
  why: string;
  afterApproval: string;
  approveVia: string | null;
  pipelineRunId: string | null;
  payloadFingerprint: string | null;
  /** What exactly will be approved, when the stage can show it (a generated automation shows its draft). */
  preview: { title: string; summary: string } | null;
}

export type CardState = 'running' | 'completed' | 'awaiting_input' | 'awaiting_approval' | 'failed' | 'waiting';

export interface WorkflowCard {
  key: string;
  runReference: string;
  taskId: string;
  agentKey: string;
  title: string;
  module: string;
  state: CardState;
  runStatus: string;
  stages: StageView[];
  completed: number;
  total: number;
  nextAgent: string | null;
  resumes: number;
  notes: string[];
  summary: string;
  diagnosis: Diagnosis | null;
  input: InputRequest | null;
  approval: ApprovalNeed | null;
  canResume: boolean;
  startedAt: string | null;
}

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const STAGE_STATUSES: StageStatus[] = ['waiting', 'running', 'completed', 'failed', 'awaiting_input', 'awaiting_approval'];

function stageOf(raw: Json, index: number): StageView {
  const status = text(raw.status);
  return {
    step: num(raw.step) ?? index + 1,
    name: text(raw.agent_name) || `Agent ${index + 1}`,
    status: (STAGE_STATUSES as string[]).includes(status) ? (status as StageStatus) : 'waiting',
    summary: text(raw.summary),
    durationMs: num(raw.duration_ms),
    handoffTo: text(obj(raw.handoff).to_agent) || null,
    error: text(raw.error) || null,
  };
}

function diagnosisOf(raw: unknown): Diagnosis | null {
  const d = obj(raw);
  if (!text(d.cause)) return null;
  return {
    cause: text(d.cause),
    label: text(d.label),
    reason: text(d.reason),
    auto: text(d.auto),
    action: text(d.action),
    recoverable: d.recoverable === true,
  };
}

function inputOf(raw: unknown): InputRequest | null {
  const q = obj(raw);
  if (!text(q.field)) return null;
  return { field: text(q.field), question: text(q.question), stage: num(q.stage) ?? 1, agent: text(q.agent), why: text(q.why) };
}

function previewOf(raw: unknown): { title: string; summary: string } | null {
  const p = obj(raw);
  return text(p.title) || text(p.summary) ? { title: text(p.title), summary: text(p.summary) } : null;
}

function approvalOf(raw: unknown): ApprovalNeed | null {
  const a = obj(raw);
  if (!text(a.agent) && !text(a.needs_approval_for)) return null;
  return {
    stage: num(a.stage) ?? 0,
    agent: text(a.agent),
    needsApprovalFor: text(a.needs_approval_for),
    why: text(a.why),
    afterApproval: text(a.after_approval),
    approveVia: text(a.approve_via) || null,
    pipelineRunId: text(a.pipeline_run_id) || null,
    payloadFingerprint: text(a.payload_fingerprint) || null,
    preview: previewOf(a.preview),
  };
}

function stateOf(status: string, stages: StageView[]): CardState {
  if (status === 'awaiting_input') return 'awaiting_input';
  if (status === 'awaiting_approval') return 'awaiting_approval';
  if (['failed', 'timed_out', 'rejected', 'blocked_by_dependency', 'blocked'].includes(status)) return 'failed';
  if (status === 'completed') return 'completed';
  if (status === 'running' || stages.some((s) => s.status === 'running')) return 'running';
  return 'waiting';
}

/**
 * One card per task that has stage data, or that needs a person, or that failed. Newest runs first. A task that is
 * simply pending or finished with nothing to say (a single-step agent) is not a "workflow" and is left out.
 */
export function workflowCards(runs: Array<Record<string, unknown>>, max = 12): WorkflowCard[] {
  const out: WorkflowCard[] = [];
  for (const run of runs) {
    const runReference = text(run.run_reference);
    if (!runReference) continue;
    for (const t of list(run.tasks)) {
      const stages = list(t.stages).map(stageOf);
      const status = text(t.status);
      const diagnosis = diagnosisOf(t.diagnosis);
      const input = inputOf(t.input_request);
      const approval = approvalOf(t.approval);
      const interesting = stages.length > 0 || !!input || !!approval || ['failed', 'timed_out', 'rejected', 'awaiting_input', 'awaiting_approval'].includes(status);
      if (!interesting) continue;
      const state = stateOf(status, stages);
      const next = stages.find((s) => s.status !== 'completed');
      out.push({
        key: `${runReference}:${text(t.task_id) || text(t.agent_key)}`,
        runReference,
        taskId: text(t.task_id),
        agentKey: text(t.agent_key),
        title: text(t.agent_name) || text(t.agent_key),
        module: text(t.module),
        state,
        runStatus: text(run.status),
        stages,
        completed: stages.filter((s) => s.status === 'completed').length,
        total: num(t.stage_count) ?? stages.length,
        nextAgent: state === 'completed' ? null : (next?.name ?? null),
        resumes: num(t.resumes) ?? 0,
        notes: Array.isArray(t.notes) ? (t.notes as unknown[]).map(text).filter(Boolean) : [],
        summary: text(t.summary),
        diagnosis,
        input,
        approval,
        canResume: state === 'failed' || state === 'awaiting_input' || state === 'awaiting_approval',
        startedAt: text(run.started_at) || null,
      });
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** Cards that need a person right now, in the order: an answer, an approval, then a failure. */
export function needsAttention(cards: WorkflowCard[]): WorkflowCard[] {
  const rank: Record<CardState, number> = { awaiting_input: 0, awaiting_approval: 1, failed: 2, running: 9, waiting: 9, completed: 9 };
  return cards.filter((c) => rank[c.state] < 9).sort((a, b) => rank[a.state] - rank[b.state]);
}

export const CARD_STATE_LABEL: Record<CardState, string> = {
  running: 'Running',
  completed: 'Completed',
  awaiting_input: 'Waiting for your answer',
  awaiting_approval: 'Waiting for your approval',
  failed: 'Stopped with a problem',
  waiting: 'Waiting to start',
};
