/**
 * The simple Orchestrator view, as plain data: one card per module that has real work or a real problem, each showing its existing
 * agents as a chain in their own order. Everything here is read from what the backend reports for the existing agents; nothing is
 * invented. A stage the automation does not report stays "unknown", never "done" or "running".
 */
import type { AgentExecution, FleetAgent } from './client';
import { STATE_LABEL, automationState, needsAttentionOrWorking, type AutomationState } from './live-status';

export type ChainState = 'done' | 'current' | 'next' | 'waiting' | 'failed' | 'paused' | 'unknown';

export interface ChainItem {
  key: string;
  name: string;
  state: ChainState;
  note: string | null;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ChainSummary {
  total: number;
  done: number;
  current: ChainItem | null;
  next: ChainItem | null;
  lastDone: ChainItem | null;
}

const item = (key: string, name: string, state: ChainState, o: Partial<ChainItem> = {}): ChainItem => ({
  key, name, state, note: null, durationMs: null, startedAt: null, finishedAt: null, ...o,
});

/** The automation's own stages for the cycle in flight. Null when it reports none (nothing is made up). */
export function chainFromExecution(x: AgentExecution | null | undefined): ChainItem[] | null {
  if (!x || !x.reported || !x.stages || x.stages.length === 0) return null;
  const out = x.stages.map((st): ChainItem => {
    const base = { durationMs: st.duration_ms ?? null, startedAt: st.started_at ?? null, finishedAt: st.finished_at ?? null };
    const k = `${st.step}`;
    const stageName = st.name ?? st.agent_name ?? `Stage ${st.step}`;
    switch (st.status) {
      case 'completed':
        return item(k, stageName, 'done', base);
      case 'running':
        return item(k, stageName, 'current', base);
      case 'interrupted':
        return item(k, stageName, 'failed', { ...base, note: 'Cycle was cut off before this agent finished' });
      case 'failed':
        return item(k, stageName, 'failed', { ...base, note: 'This agent reported a failure' });
      default:
        return item(k, stageName, 'waiting', base);
    }
  });
  // The next agent to run, when none is running yet, is the first one still waiting.
  if (!out.some((c) => c.state === 'current' || c.state === 'failed')) {
    const first = out.find((c) => c.state === 'waiting');
    if (first && x.active_cycle) first.state = 'next';
  }
  if (x.pending_approval) {
    const at = out.find((c) => c.key === String(x.pending_approval?.stage));
    if (at) Object.assign(at, { state: 'paused' as const, note: 'Waiting for approval. Nothing is sent before a person approves.' });
  } else if (x.pending_input && out[0]) {
    Object.assign(out[0], { state: 'paused' as const, note: x.pending_input.question });
  }
  return out;
}

/** The last whole cycle of an automation that reports only a whole-cycle result: what each agent returned, nothing more. */
export function chainFromLastCycle(x: AgentExecution | null | undefined): ChainItem[] | null {
  const c = x?.last_cycle;
  if (!c || !c.stages?.length) return null;
  return c.stages.map((st, i) => item(String(i + 1), st.name, st.status === 'completed' ? 'done' : 'failed', { note: st.status === 'completed' ? null : st.status }));
}

/** Names the module itself lists, with no state: progress is shown as "not reported", never guessed. */
export function chainFromNames(names: string[]): ChainItem[] | null {
  return names.length ? names.map((n, i) => item(String(i + 1), n, 'unknown', { note: 'Progress is not reported by this automation' })) : null;
}

export function chainSummary(chain: ChainItem[] | null): ChainSummary | null {
  if (!chain) return null;
  const idx = chain.findIndex((c) => c.state === 'current' || c.state === 'paused' || c.state === 'failed');
  const current = idx >= 0 ? chain[idx] : null;
  const after = idx >= 0 ? chain.slice(idx + 1) : chain;
  const next = after.find((c) => c.state === 'next' || c.state === 'waiting') ?? null;
  const done = chain.filter((c) => c.state === 'done');
  return { total: chain.length, done: done.length, current, next, lastDone: done[done.length - 1] ?? null };
}

export type ModuleStatus = 'running' | 'paused' | 'stopped' | 'attention' | 'failed' | 'recovering' | 'waiting';

export const MODULE_STATUS_LABEL: Record<ModuleStatus, string> = {
  running: 'Running',
  paused: 'Paused',
  stopped: 'Stopped',
  attention: 'Needs attention',
  failed: 'Failed',
  recovering: 'Recovering',
  waiting: 'Waiting for next cycle',
};

/** One word for the module: the most urgent honest state among its agents. */
export function moduleStatus(states: AutomationState[]): ModuleStatus {
  const has = (...s: AutomationState[]) => states.some((x) => s.includes(x));
  if (has('failed')) return 'failed';
  if (has('recovering')) return 'recovering';
  if (has('awaiting_input', 'awaiting_approval')) return 'paused';
  if (has('worker_stopped')) return 'stopped';
  if (has('stalled', 'stalled_recoverable')) return 'attention';
  if (has('running')) return 'running';
  return 'waiting';
}

export type ChainKind = 'live' | 'last_cycle' | 'names' | null;

export interface CardAgent {
  agent: FleetAgent;
  state: AutomationState;
  stateLabel: string;
  chain: ChainItem[] | null;
  chainKind: ChainKind;
  summary: ChainSummary | null;
  /** Why it stopped or failed, in the backend's own words. */
  cause: string | null;
}

export interface ModuleCard {
  key: string;
  product: string;
  label: string;
  status: ModuleStatus;
  statusLabel: string;
  headline: string;
  agents: CardAgent[];
  /** Agents of this module that are not shown (idle, scheduled, switched off, on-request). */
  hidden: number;
}

export function causeOf(a: FleetAgent): string | null {
  const run = a.last_run as Record<string, unknown> | null | undefined;
  const runError = typeof run?.error_message === 'string' && run.error_message ? run.error_message : null;
  return a.recovery?.reason || a.execution?.last_outcome?.diagnosis?.reason || a.execution?.last_outcome?.error || (a.health === 'failing' || a.health === 'stalled' ? a.detail ?? runError : null) || null;
}

/** Can an administrator press "Recover" for this agent? Only where a safe step exists: a cut-off cycle, or a stopped worker. */
export function canRecover(c: Pick<CardAgent, 'state' | 'agent'>): boolean {
  // A running or merely scheduled agent has nothing to recover, whatever the worker heartbeat says.
  if (c.state === 'running' || c.state === 'scheduled' || c.state === 'on_demand') return false;
  const r = c.agent.recovery;
  // While a recovery is being verified or is running, a second press could duplicate it.
  if (r && (r.status === 'verifying' || r.status === 'in_progress')) return false;
  const k = r?.proposed?.kind;
  if (k === 'resume' || k === 'start_worker' || k === 'clear_lease') return true;
  return c.state === 'worker_stopped' || c.state === 'stalled_recoverable';
}

export function cardAgent(a: FleetAgent, internalNames: string[] = []): CardAgent {
  const state = automationState(a);
  const live = chainFromExecution(a.execution);
  const last = live ? null : a.execution && !a.execution.active_cycle ? chainFromLastCycle(a.execution) : null;
  const named = live || last ? null : chainFromNames(internalNames);
  const chain = live ?? last ?? named;
  return {
    agent: a,
    state,
    stateLabel: STATE_LABEL[state],
    chain,
    // A chain from a cycle that is no longer active is the last finished cycle, not "this cycle".
    chainKind: live ? (a.execution?.active_cycle ? 'live' : 'last_cycle') : last ? 'last_cycle' : named ? 'names' : null,
    summary: chainSummary(chain),
    cause: causeOf(a),
  };
}

const STATE_URGENCY: Record<AutomationState, number> = {
  failed: 0, recovering: 1, awaiting_input: 2, awaiting_approval: 3, worker_stopped: 4, stalled_recoverable: 5, stalled: 6, running: 7, scheduled: 8, on_demand: 8, stopped: 9, no_telemetry: 10,
};

export function headlineOf(all: CardAgent[]): string {
  // The most urgent agent speaks for the module, so a failure is never hidden behind a silent agent listed first.
  const cards = [...all].sort((a, b) => STATE_URGENCY[a.state] - STATE_URGENCY[b.state]);
  const running = cards.find((c) => c.state === 'running' && c.summary?.current);
  if (running?.summary?.current) {
    const s = running.summary;
    return `${running.agent.name}: ${s.current!.name} is working (${s.done} of ${s.total} done${s.next ? `, next: ${s.next.name}` : ''}).`;
  }
  const first = cards[0];
  return first ? `${first.agent.name}: ${first.stateLabel}.` : 'No agent in this module has live work.';
}

const URGENCY: Record<ModuleStatus, number> = { failed: 0, recovering: 1, paused: 2, stopped: 3, attention: 3, running: 4, waiting: 5 };

/**
 * Cards for the Orchestrator view. By default only modules with an agent that is working or genuinely needs attention are listed,
 * and only those agents; `showAll` lists every agent of every module. `names` supplies each automation's own agent names (from the
 * module-workflow endpoint) for the idle chain; without them the chain is simply absent.
 */
export function buildCards(
  agents: FleetAgent[],
  opts: { showAll?: boolean; label: (moduleKey: string) => string; names?: Record<string, string[]> }
): ModuleCard[] {
  const byModule = new Map<string, FleetAgent[]>();
  for (const a of agents) byModule.set(a.module || 'other', [...(byModule.get(a.module || 'other') ?? []), a]);

  const cards: ModuleCard[] = [];
  for (const [key, list] of byModule) {
    const shown = opts.showAll ? list : list.filter((a) => needsAttentionOrWorking(a));
    if (shown.length === 0) continue;
    const rows = shown.map((a) => cardAgent(a, opts.names?.[a.agent_key] ?? []));
    const status = moduleStatus(rows.map((r) => r.state));
    cards.push({
      key,
      product: list[0]?.product ?? 'k12',
      label: opts.label(key),
      status,
      statusLabel: MODULE_STATUS_LABEL[status],
      headline: headlineOf(rows),
      agents: rows,
      hidden: list.length - shown.length,
    });
  }
  return cards.sort((x, y) => URGENCY[x.status] - URGENCY[y.status] || x.label.localeCompare(y.label));
}

export type TimelineState = 'done' | 'current' | 'pending' | 'unknown';
export interface TimelineStep {
  key: 'was_running' | 'stopped' | 'detected' | 'reason' | 'resolving' | 'resolved' | 'resumed' | 'running_again' | 'finished';
  label: string;
  state: TimelineState;
  /** The fact that makes it done, or why it is not. */
  note: string | null;
}

/**
 * The recovery story in the nine steps the administrator asked to see. Every step is derived from what the backend reports.
 * A step is `done` only on evidence, `current` when it is what is happening now, `pending` when it has not happened, and
 * `unknown` when this automation keeps no record that could prove it. Null when there is nothing to tell.
 */
export function recoveryTimeline(a: FleetAgent): TimelineStep[] | null {
  const r = a.recovery;
  if (!r || r.status === 'none') return null;
  const x = a.execution ?? null;
  const last = r.history[0] ?? null;
  const acted = r.history.some((h) => h.action && h.action !== 'escalated');
  const verified = r.verification?.state === 'verified' || r.status === 'succeeded';
  const inFlight = r.status === 'verifying' || r.status === 'in_progress';
  const resumed = r.history.some((h) => (h.stages_run?.length ?? 0) > 0) || r.verification?.state === 'verified' || !!x?.recovery_in_progress;
  const runningNow = !!x?.running && !!x?.active_cycle;
  const finished = r.history.some((h) => h.finished) || (verified && !runningNow && ['completed', 'success'].includes(x?.last_outcome?.status ?? ''));
  const had = (x?.completed ?? 0) > 0 || !!r.last_completed_stage || !!(a.automation as Record<string, unknown> | undefined)?.last_cycle_at;
  const reasonKnown = !!r.cause && r.cause !== 'unknown';

  const mk = (key: TimelineStep['key'], label: string, done: boolean, current: boolean, note: string | null, canKnow = true): TimelineStep => ({
    key, label, note,
    state: done ? 'done' : current ? 'current' : canKnow ? 'pending' : 'unknown',
  });
  return [
    mk('was_running', 'Agent was running', had, false, r.last_completed_stage ? `Last completed stage: ${r.last_completed_stage}` : null, false),
    mk('stopped', 'Agent failed or stopped', true, false, r.failed_stage ? `At stage: ${r.failed_stage}` : r.cause_label),
    mk('detected', 'Orchestrator detected the problem', true, false, last?.at ? `First recorded ${last.at}` : null),
    mk('reason', 'Orchestrator identified the reason', reasonKnown, !reasonKnown, reasonKnown ? r.cause_label : 'The agent reported no usable reason'),
    mk('resolving', 'Orchestrator started resolving it', acted || inFlight, r.status === 'awaiting_admin', r.status === 'awaiting_admin' ? 'Waiting for an Admin; it will not be bypassed' : (r.checking ?? null)),
    mk('resolved', 'Problem resolved', verified, inFlight, verified ? r.verification?.reason ?? 'Confirmed by evidence' : r.status === 'failed' ? r.verification?.reason ?? last?.error ?? 'The recovery did not work' : null),
    mk('resumed', 'Workflow resumed', resumed && verified, resumed && !verified, null),
    mk('running_again', 'Agent running again', runningNow && (verified || resumed), false, runningNow ? 'A cycle is executing now' : null),
    mk('finished', 'Entire cycle finished', finished, false, null),
  ];
}

export interface ChecklistItem {
  label: string;
  state: TimelineState;
}

/**
 * The four lines an administrator needs at a glance, derived from the full timeline so they can never disagree with it:
 * problem detected, root cause identified, recovery (verification), workflow resumed.
 */
export function recoveryChecklist(a: FleetAgent): ChecklistItem[] | null {
  const t = recoveryTimeline(a);
  if (!t) return null;
  const by = (k: TimelineStep['key']) => t.find((s) => s.key === k)!;
  const r = a.recovery!;
  const resolved = by('resolved').state;
  const waiting = r.status === 'awaiting_admin';
  const recovery: ChecklistItem =
    resolved === 'done' ? { label: 'Recovery verified', state: 'done' }
    : r.status === 'failed' ? { label: 'Recovery failed', state: 'current' }
    : r.status === 'verifying' || r.status === 'in_progress' ? { label: 'Recovery verification in progress', state: 'current' }
    : waiting ? { label: 'Waiting for Admin', state: 'current' }
    : { label: 'Recovery not started', state: 'pending' };
  return [
    { label: 'Problem detected', state: by('detected').state },
    { label: 'Root cause identified', state: by('reason').state },
    recovery,
    { label: 'Workflow resumed', state: by('resumed').state },
  ];
}

/** One sentence, e.g. "Agent stopped → Orchestrator found the cause → recovery in progress → waiting to resume". */
export function recoverySummary(a: FleetAgent): string | null {
  const t = recoveryTimeline(a);
  if (!t) return null;
  const st = (k: TimelineStep['key']) => t.find((s) => s.key === k)!.state;
  const r = a.recovery!;
  const parts = ['Agent stopped'];
  parts.push(st('reason') === 'done' ? 'Orchestrator found the cause' : 'cause not reported');
  if (st('resolved') === 'done') parts.push('recovery verified');
  else if (r.status === 'failed') parts.push('recovery failed');
  else if (r.status === 'verifying' || r.status === 'in_progress') parts.push('recovery in progress');
  else if (r.status === 'awaiting_admin') parts.push('waiting for an Admin');
  else parts.push('recovery not started');
  parts.push(st('running_again') === 'done' ? 'agent running again' : st('resumed') === 'done' ? 'workflow resumed' : 'waiting to resume');
  return parts.join(' → ');
}
