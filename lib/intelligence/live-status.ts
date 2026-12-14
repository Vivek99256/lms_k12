/**
 * Plain-language answers to "what is this agent doing right now, and why is it not?", built only from what the orchestration API
 * already reports (fleet health, the supervisor's own diagnosis, schedule). Nothing is guessed: where the system does not report a
 * stage or a progress figure, the answer says so.
 */

export type Plan = 'ok' | 'would_run' | 'would_repair' | 'wait' | 'escalate';

export interface AgentExecutionLike {
  reported: boolean;
  active_cycle: boolean;
  running: boolean;
  current_stage: number | null;
  total: number;
  completed: number;
  next_agent: string | null;
  interrupted: boolean;
  idle_seconds: number | null;
  can_resume?: boolean;
  opaque?: boolean;
  starting?: boolean;
  stale_lease?: boolean;
  recovery_in_progress?: boolean;
  pending_input?: { field: string; question: string; why: string } | null;
  pending_approval?: { stage: number; agent: string } | null;
  last_outcome?: { status: string | null; error: string | null } | null;
}

export interface LiveAgent {
  health: string;
  control?: string;
  detail?: string | null;
  execution?: AgentExecutionLike | null;
  /** The schedule the backend reports for it (interval, next run). Absent or empty = no schedule is recorded. */
  automation?: Record<string, unknown> | null;
  /** The backend's recovery view for this agent (FleetMonitor::recoveryView). */
  recovery?: { in_progress?: boolean; status?: string; cause?: string | null } | null;
}

export type AutomationState =
  | 'running'
  | 'scheduled'
  | 'on_demand'
  | 'awaiting_input'
  | 'awaiting_approval'
  | 'stalled_recoverable'
  | 'recovering'
  | 'worker_stopped'
  | 'stalled'
  | 'failed'
  | 'stopped'
  | 'no_telemetry';

export const STATE_LABEL: Record<AutomationState, string> = {
  running: 'Running',
  scheduled: 'Waiting for next scheduled cycle',
  on_demand: 'Idle — no schedule recorded; runs when started',
  awaiting_input: 'Paused — waiting for Admin input',
  awaiting_approval: 'Paused — waiting for approval',
  stalled_recoverable: 'Stalled — safe to recover',
  recovering: 'Recovery in progress',
  worker_stopped: 'Stopped — pipeline worker unavailable',
  stalled: 'Stalled — no progress',
  failed: 'Failed — needs a person',
  stopped: 'Switched off',
  no_telemetry: 'No execution telemetry available',
};

/**
 * One honest state per automation, taken only from what the backend reports. "Enabled" or "scheduled" never means "running": a cycle
 * counts as running only when the automation itself says a stage is live (or a fresh lease is starting one). A stalled automation
 * whose cause is the stopped pipeline worker is a recoverable stop, not a failure. Without a report the state is "no telemetry".
 */
export function automationState(a: LiveAgent): AutomationState {
  const x = a.execution;
  if (a.health === 'stopped') return 'stopped';
  if (!x || !x.reported) return a.health === 'failing' ? 'failed' : 'no_telemetry';
  if (x.pending_input) return 'awaiting_input';
  if (x.pending_approval) return 'awaiting_approval';
  // Only the automation's own confirmation counts as recovery in progress.
  if ((a.recovery?.in_progress || x.recovery_in_progress) && x.running) return 'recovering';
  if (a.recovery?.cause === 'worker_stopped') return 'worker_stopped';
  if (x.interrupted || x.stale_lease || a.health === 'stalled') {
    if (x.can_resume) return 'stalled_recoverable';
    return x.opaque || x.stale_lease ? 'stalled' : 'failed';
  }
  if (a.health === 'failing' || (x.last_outcome?.status && ['failed', 'error'].includes(x.last_outcome.status) && !x.active_cycle)) return 'failed';
  if (x.running && (x.active_cycle || x.starting)) return 'running';
  // Only an automation that reports a schedule is "waiting for its next cycle". With none recorded, nothing proves one exists.
  return a.automation && Object.keys(a.automation).length > 0 ? 'scheduled' : 'on_demand';
}

/**
 * Is this agent doing work right now? True only for a live cycle (or one paused mid-cycle for an answer or an approval, or cut off
 * and awaiting recovery). A merely enabled, scheduled, idle, switched-off or silent agent is NOT working now.
 */
export function isWorkingNow(a: LiveAgent): boolean {
  if (a.health === 'running' && !a.execution?.stale_lease) return true;
  const s = automationState(a);
  return s === 'running' || s === 'recovering' || s === 'awaiting_input' || s === 'awaiting_approval' || s === 'stalled_recoverable';
}

/** Working now, or in a state that genuinely needs attention (stopped by the worker, stalled, failed). Never merely enabled or idle. */
export function needsAttentionOrWorking(a: LiveAgent): boolean {
  if (isWorkingNow(a)) return true;
  const s = automationState(a);
  return s === 'worker_stopped' || s === 'stalled' || s === 'failed';
}

/** The cycle an automation reports about itself, in one plain sentence. Null when it reports nothing. */
export function stageLine(x: AgentExecutionLike | null | undefined): string | null {
  if (!x || !x.reported) return null;
  if (!x.active_cycle) return x.running ? 'A cycle is starting.' : null;
  const at = x.current_stage ?? 0;
  const who = x.next_agent ?? 'the next agent';
  if (x.interrupted) {
    const mins = Math.floor((x.idle_seconds ?? 0) / 60);
    return `Cut off before stage ${at} of ${x.total} (${who}); no progress for ${mins} min. ${x.completed} stage(s) are finished and would not be repeated.`;
  }
  return `Stage ${at} of ${x.total}: ${who} ${x.running ? 'is working' : 'is next'}. ${x.completed} stage(s) finished.`;
}

export function doingNow(a: LiveAgent): string {
  const x = a.execution;
  if (x?.stale_lease) return `A cycle holds its lease but has recorded no stage for ${Math.floor((x.idle_seconds ?? 0) / 60)} min, so it is not counted as running.`;
  if (a.recovery?.cause === 'worker_stopped') return 'Not being run: the pipeline worker is not running. The automation itself is not at fault.';
  // The health word can lag behind the automation's own report: a finished cycle with no agent working is not "in progress".
  if (x?.reported && a.health === 'running' && !x.running && !x.active_cycle) return 'Its last cycle has finished and is being closed; no agent is working right now.';
  const line = stageLine(a.execution);
  if (line && (a.health === 'running' || a.health === 'stalled' || a.execution?.interrupted)) return line;
  switch (a.health) {
    case 'running':
      return 'A cycle is in progress now.';
    case 'active':
      return a.automation && Object.keys(a.automation).length > 0 ? 'On schedule, waiting for its next cycle.' : 'Idle. No schedule is recorded for it; it runs when it is started.';
    case 'idle':
      return a.control === 'governed_agent' ? 'Waiting to be asked (chat, the module screen, or a queued plan).' : 'Nothing has run yet.';
    case 'stopped':
      return 'Switched off by a person.';
    case 'stalled':
      return 'Overdue: no cycle for more than three intervals.';
    case 'failing':
      return 'Its last cycle or run failed.';
    case 'unavailable':
      return 'Cannot run: its code is missing.';
    default:
      return 'State not reported.';
  }
}

/** What the supervisor does about a diagnosed problem, and whether it is doing it or only would. */
export function planText(plan: Plan | null | undefined, autonomousOn: boolean): string {
  const prefix = autonomousOn ? '' : 'Autonomous mode is off, so this is what it would do: ';
  switch (plan) {
    case 'would_run':
      return `${prefix}re-run it as a tracked run.`;
    case 'would_repair':
      return `${prefix}repair the cause (restart the pipeline worker, put it back on the schedule, or continue a cut-off cycle from the stage it stopped at).`;
    case 'wait':
      return `${prefix}wait: the worker is probably busy, or it was just repaired.`;
    case 'escalate':
      return 'It cannot fix this by itself. A person needs to act.';
    case 'ok':
      return 'Nothing to do.';
    default:
      return 'Not watched by the supervisor (it runs on request).';
  }
}

export interface Requirement {
  n: number;
  title: string;
  state: 'done' | 'partly' | 'not_yet';
  built: string;
  missing: string;
}

/**
 * The seven expectations, each checked against what exists. Written by hand from the code and kept short; update it when something
 * is built. It never says "done" for something that has only been tested with a simulated backend.
 */
export const REQUIREMENTS: readonly Requirement[] = [
  {
    n: 1,
    title: 'Find out why an agent stopped',
    state: 'partly',
    built: 'For the module pipelines the supervisor diagnoses the cause (worker not running, missing from the schedule, no stored credentials, repair budget used, overdue) and this view shows it per agent. Task failures show their error text in the run, and every failed task now gets a named cause (missing input, no data, quota, model unavailable, bad credential, gate failed, hand-off, timeout, expired state) with the recovery that is safe.',
    missing: 'The named cause is derived from the error text the agent reported, so an error nobody has seen before is shown as “unknown” with the original message. Queue-worker and stuck-run causes come from the supervisor, not from this classifier.',
  },
  {
    n: 2,
    title: 'Restart and recover from the last checkpoint',
    state: 'partly',
    built: 'Orchestrated runs save state after every step. A dead worker’s run is put back in the queue and resumes from its checkpoint, running only unfinished tasks. Temporary failures retry with a delay. The pipeline worker is restarted and a missing schedule entry is repaired. The Fees five-agent stack and the nine module pipelines now run stage by stage under the orchestrator: every stage is saved, and a resume (even after the cache is lost) continues at the stage that stopped without repeating finished stages or sending twice.',
    missing: 'Stage-by-stage resume is implemented for the Fees stack and for the nine module pipelines (Users, Attendance, Fees Flow, Exam, Exam Assessment Flow, Time Table, Admission, Transport, Inventory) when run through the orchestrator, and is tested with a fake pipeline only; it has not been run against live data. Fees Governed (one stage per governed agent) and Teach/Learn (one stage per standard) are checkpointed the same way, tested with fakes only. PAL, Engagement and Curriculum Planning keep three agents in one method with shared in-memory state, so they have no safe boundary and still run as one call (restarted, not resumed mid-cycle); LMS Exam Assessment and Course Catalogue are likewise single-call or observe-only. Observe-only agents can only be escalated. Recovery only runs while the orchestrator timer is on.',
  },
  {
    n: 3,
    title: 'Ask the user for missing information and continue',
    state: 'partly',
    built: 'Goal mode can pause a run as “awaiting input” with a question and resume it with the answer. Autonomous Development asks clarifying questions in its tab and continues. A Fees stage that cannot proceed without an academic year now pauses only that workflow, shows the question on this tab, stores your answer against that run and task, and resumes from its checkpoint.',
    missing: 'Only the academic-year question exists so far, and only for the Fees stack. Goal mode (chat) is still off by default.',
  },
  {
    n: 4,
    title: 'Show live execution for every module',
    state: 'partly',
    built: 'This tab: module, status, what it is doing, last and next run, the cause when it stopped, what the supervisor will do, and each module’s full flow. Refreshes every 8 seconds. “Workflows in progress” shows each orchestrated Fees run stage by stage, the next agent, the cause of any failure, the question it waits on and the approval it needs.',
    missing: 'Agents that are not run stage by stage (PAL, Engagement, Curriculum Planning, LMS Exam Assessment, Course Catalogue) do not report which stage they are on or how much work is left, so those two are shown as “not reported” rather than invented.',
  },
  {
    n: 5,
    title: 'Show the full workflow, agent to agent',
    state: 'done',
    built: 'Module walkthroughs: for each module, every agent in order with what it receives, what it produces, where it is stored and who gets it next.',
    missing: '',
  },
  {
    n: 6,
    title: 'Take one requirement, split it, distribute it, finish it',
    state: 'partly',
    built: 'A queued request is split into tasks, agents are chosen, independent tasks run in parallel waves, results are handed on, progress is checkpointed, and a final summary is recorded.',
    missing: 'The re-planning loop that keeps going until the goal is met (goal mode) is off by default. A request with too little text (a letter or two) cannot be matched to any agent.',
  },
  {
    n: 7,
    title: 'Manage the whole lifecycle through one orchestrator',
    state: 'partly',
    built: 'One registry lists every agent, one console watches them, one queue and one supervisor recover them, and every action is audited.',
    missing: 'Module agents still run on their own module schedules; the orchestrator watches and repairs them rather than driving them. Making it the single driver would change how every module runs and needs your decision.',
  },
] as const;
