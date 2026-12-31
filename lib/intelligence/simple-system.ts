/**
 * The simple Module Automation dashboard as plain data. Every value is derived from what the backend reports for each module's
 * existing agents (the same ModuleCard the Orchestrator view uses); nothing is invented. Where an automation does not report a
 * figure, the field is null and the screen says "Not reported", never a guess.
 */
import type { AutonomousPreview, AutonomousState, FleetAgent, ModuleOption } from './client';
import { MODULE_STORIES } from './module-stories';
import type { CardAgent, ChainItem, ModuleCard } from './orchestrator-view';

export type SimpleStatus = 'running' | 'completed' | 'waiting' | 'failed' | 'recovering' | 'needs_input' | 'not_started';

export const SIMPLE_LABEL: Record<SimpleStatus, string> = {
  running: 'Running', completed: 'Completed', waiting: 'Waiting', failed: 'Failed', recovering: 'Recovering', needs_input: 'Needs Input', not_started: 'Not Started',
};

export interface ModuleSummary {
  key: string;
  product: string;
  label: string;
  description: string;
  status: SimpleStatus;
  statusLabel: string;
  totalAgents: number;
  /** Agents that are running at this moment. */
  workingAgents?: number;
  completedAgents: number;
  pendingAgents: number;
  runningAgent: string | null;
  /** 0-100, or null when no agent of the module reports its stages. */
  progressPct: number | null;
  lastExecution: string | null;
  nextExecution: string | null;
  needsInput: boolean;
  /** Why it failed or stopped, in the backend's words. */
  issue: string | null;
  /** What state the module's agents are really in, e.g. 7 × "runs when started". Explains the headline status. */
  breakdown?: Array<{ state: string; label: string; count: number }>;
  /** The sidebar group (Level 1 menu item) the module sits under, when known. */
  group?: string | null;
  /** False for a module that is in the menu but has no agent yet: it is shown as Not Started with a way to create one. */
  hasAgents?: boolean;
}

/** A module as the sidebar lists it (Level 2 under a Level 1 group). */
export interface MenuModule { label: string; group: string; href?: string }

const norm = (v: string) => v.toLowerCase().replace(/&|\band\b/g, ' ').replace(/[^a-z0-9]/g, '').replace(/s$/, '');

/** True when a menu label and a fleet module (key or label) name the same module. */
export function sameModule(menuLabel: string, ...names: string[]): boolean {
  const a = norm(menuLabel);
  if (!a) return false;
  return names.some((n) => {
    const b = norm(n);
    return !!b && (a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a))));
  });
}

/**
 * Every module of the sidebar that no existing card covers, as a Not Started summary. The list comes from the live menu, so a module
 * added to the menu later shows up here by itself, and it disappears from here the moment it gets its first agent.
 */
export function menuOnlySummaries(menu: MenuModule[], cards: ModuleCard[], product = 'k12'): ModuleSummary[] {
  const seen = new Set<string>();
  const out: ModuleSummary[] = [];
  for (const m of menu) {
    const label = m.label.trim().replace(/\s+/g, ' ');
    const id = norm(label);
    if (!id || seen.has(id) || cards.some((c) => sameModule(label, c.key, c.label))) continue;
    seen.add(id);
    out.push({
      key: `menu:${id}`, product, label, group: m.group,
      description: 'No automation agents exist for this module yet. Create one to start.',
      status: 'not_started', statusLabel: SIMPLE_LABEL.not_started, hasAgents: false,
      totalAgents: 0, completedAgents: 0, pendingAgents: 0, runningAgent: null, progressPct: null,
      lastExecution: null, nextExecution: null, needsInput: false, issue: null,
    });
  }
  return out;
}

/** Flatten the sidebar tree into its modules (Level 2 items). */
export function menuModulesOf(items: Array<{ label: string; submenus?: Array<{ label: string; href?: string }> }>): MenuModule[] {
  return items.flatMap((g) => (g.submenus ?? []).map((s) => ({ label: s.label, group: g.label, href: s.href })));
}

export const STATE_SHORT: Record<string, string> = {
  running: 'running', scheduled: 'scheduled, waiting for next cycle', on_demand: 'not automated, runs when started', awaiting_input: 'needs your input', awaiting_approval: 'needs approval',
  stalled_recoverable: 'stalled, safe to recover', recovering: 'being recovered', worker_stopped: 'worker stopped', stalled: 'stalled', failed: 'failed', stopped: 'switched off', no_telemetry: 'no live report',
};

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** The newest timestamp among the keys an automation or its last run may carry. */
export function lastExecutionOf(a: FleetAgent): string | null {
  const auto = (a.automation ?? {}) as Record<string, unknown>;
  const run = (a.last_run ?? {}) as Record<string, unknown>;
  const all = [auto.last_cycle_at, auto.last_run_at, run.finished_at, run.completed_at, run.ended_at, run.started_at, run.created_at].map(text).filter((x): x is string => !!x);
  return all.sort().at(-1) ?? null;
}

export function nextExecutionOf(a: FleetAgent): string | null {
  const auto = (a.automation ?? {}) as Record<string, unknown>;
  return auto.active === false ? null : text(auto.next_run_at);
}

const items = (c: CardAgent): ChainItem[] => c.chain ?? [];

const OK_OUTCOME = ['completed', 'success', 'succeeded', 'ok', 'finished'];
/** Did the agent's own last run or last cycle finish well? Only what it reported; nothing assumed. */
export function lastRunSucceeded(a: FleetAgent): boolean {
  const run = (a.last_run ?? {}) as Record<string, unknown>;
  const status = String(run.status ?? a.execution?.last_outcome?.status ?? '').toLowerCase();
  return OK_OUTCOME.includes(status);
}

export function summariseModule(card: ModuleCard): ModuleSummary {
  let total = 0;
  let done = 0;
  let reported = false;
  let running: string | null = null;
  for (const c of card.agents) {
    const chain = items(c);
    if (chain.length === 0) { total += 1; continue; }
    total += chain.length;
    if (c.chainKind !== 'names') reported = true;
    done += chain.filter((i) => i.state === 'done').length;
    running ??= chain.find((i) => i.state === 'current')?.name ?? null;
  }
  const states = card.agents.map((c) => c.state);
  const has = (...s: string[]) => states.some((x) => s.includes(x));
  const ranAgents = card.agents.filter((c) => !!lastExecutionOf(c.agent));
  const ranOk = ranAgents.filter((c) => lastRunSucceeded(c.agent)).length;
  const everRan = card.agents.some((c) => !!lastExecutionOf(c.agent) || c.agent.health === 'failing');

  let status: SimpleStatus;
  if (has('failed')) status = 'failed';
  else if (has('awaiting_input', 'awaiting_approval')) status = 'needs_input';
  else if (has('recovering')) status = 'recovering';
  else if (has('running')) status = 'running';
  else if (!everRan) status = 'not_started';
  else if (reported && total > 0 && done === total) status = 'completed';
  // Agents that run when asked and whose last run finished well are done, not "waiting"; only a real schedule makes a module wait.
  else if (!reported && !has('scheduled') && ranAgents.length > 0 && ranAgents.every((c) => lastRunSucceeded(c.agent))) status = 'completed';
  else status = 'waiting';

  const dates = card.agents.map((c) => lastExecutionOf(c.agent)).filter((x): x is string => !!x).sort();
  const next = card.agents.map((c) => nextExecutionOf(c.agent)).filter((x): x is string => !!x).sort();
  const story = MODULE_STORIES[card.key];

  return {
    key: card.key, product: card.product, label: card.label, hasAgents: true,
    breakdown: Object.entries(card.agents.reduce<Record<string, number>>((n, c) => ({ ...n, [c.state]: (n[c.state] ?? 0) + 1 }), {})).map(([state, count]) => ({ state, label: STATE_SHORT[state] ?? state, count })),
    description: story?.why ?? card.agents[0]?.agent.purpose ?? 'AI agents for this module.',
    status, statusLabel: SIMPLE_LABEL[status],
    workingAgents: card.agents.filter((c) => c.state === 'running').length,
    totalAgents: total, completedAgents: reported ? done : ranOk,
    pendingAgents: reported ? Math.max(0, total - done - (running ? 1 : 0)) : Math.max(0, total - ranOk),
    runningAgent: running ?? (status === 'running' ? card.agents.find((c) => c.state === 'running')?.agent.name ?? null : null),
    progressPct: reported && total > 0 ? Math.round((done / total) * 100) : ranOk > 0 && total > 0 ? Math.round((ranOk / total) * 100) : null,
    lastExecution: dates.at(-1) ?? null,
    nextExecution: next[0] ?? null,
    needsInput: status === 'needs_input',
    issue: status === 'failed' || status === 'needs_input' ? card.agents.find((c) => c.state === 'failed' || c.state === 'awaiting_input' || c.state === 'awaiting_approval')?.cause ?? null : null,
  };
}

/** Failed and input-needing modules first, then running, then the rest by name. */
export function sortSummaries(list: ModuleSummary[]): ModuleSummary[] {
  const rank: Record<SimpleStatus, number> = { failed: 0, needs_input: 1, recovering: 2, running: 3, waiting: 4, completed: 5, not_started: 6 };
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || a.label.localeCompare(b.label));
}

export type WizardModule = ModuleOption & { group?: string; href?: string; disabled?: boolean };

/**
 * The modules offered when creating an automation: the sidebar's own modules (what the administrator knows), each tied to the
 * backend's module key when one matches, otherwise to a slug of its name. Backend entries that are neither in the sidebar nor
 * already automated (raw route names such as "Ajax Sendmail" or "Bar Chart") are left out.
 */
export function wizardModules(menu: MenuModule[], backend: ModuleOption[], cards: ModuleCard[] = []): WizardModule[] {
  const used = new Set<string>();
  const out: WizardModule[] = [];
  for (const m of menu) {
    const label = m.label.trim().replace(/\s+/g, ' ');
    const hit = backend.find((b) => sameModule(label, b.module, b.label));
    const card = cards.find((c) => sameModule(label, c.key, c.label));
    // The live fleet is the truth about which agents exist; the backend list only adds the module key.
    const cardAgents = (card?.agents ?? []).map((c) => ({ agent_key: c.agent.agent_key, name: c.agent.name, generated: false }));
    const value = hit?.module ?? card?.key ?? (label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'module');
    if (used.has(value)) continue;
    used.add(value);
    out.push({ module: value, label, group: m.group, href: m.href, has_agents: (hit?.has_agents ?? false) || cardAgents.length > 0, agents: (hit?.agents?.length ? hit.agents : cardAgents) });
  }
  for (const b of backend) if (b.has_agents && !used.has(b.module)) out.push({ ...b, group: 'Other modules with agents' });
  return out;
}

/** The supervisor's own limits (AutonomousSupervisor::RECOVERY_BUDGET and RECOVERY_WINDOW): after this many repair attempts it hands the case to a person. */
export const REPAIR_BUDGET = 3;
export const REPAIR_WINDOW_HOURS = 6;

export const PLAN_TEXT: Record<'ok' | 'would_run' | 'would_repair' | 'wait' | 'escalate', string> = {
  ok: 'Healthy; nothing to do',
  would_run: 'Will be started on the next check',
  would_repair: 'Will be repaired on the next check',
  wait: 'Waiting: repaired recently or already running',
  escalate: 'Needs a person; the orchestrator will not act on it',
};

export interface OrchestratorFacts {
  /** null when the backend did not report the mode at all. */
  active: boolean | null;
  intervalMinutes: number | null;
  nextCheck: string | null;
  lastCheck: string | null;
  cycles: number;
  workerAlive: boolean | null;
}

export function orchestratorFacts(state: AutonomousState | null, preview: AutonomousPreview | null): OrchestratorFacts {
  return {
    active: state ? state.active : null,
    intervalMinutes: state && state.interval_seconds > 0 ? Math.round(state.interval_seconds / 60) : null,
    nextCheck: state?.active ? state.next_run_at : null,
    lastCheck: state?.last_cycle_at ?? null,
    cycles: state?.cycles ?? 0,
    workerAlive: preview ? preview.worker.alive : null,
  };
}

export interface AgentOrchestration {
  plan: string | null;
  planNote: string | null;
  nextRunAt: string | null;
  attemptsUsed: number;
  attemptsLeft: number;
  /** What the orchestrator did to this agent in its recorded cycles, newest first. */
  actions: Array<{ at: string; text: string }>;
}

export function agentOrchestration(agent: FleetAgent, state: AutonomousState | null, preview: AutonomousPreview | null): AgentOrchestration {
  const w = preview?.watching.find((x) => x.agent_key === agent.agent_key) ?? null;
  const since = Date.now() - REPAIR_WINDOW_HOURS * 3600_000;
  const used = (agent.recovery?.history ?? []).filter((h) => h.by !== 'user' && h.at && Date.parse(h.at) >= since && h.action && h.action !== 'escalated').length;
  const actions: Array<{ at: string; text: string }> = [];
  for (const cycle of state?.history ?? []) {
    for (const a of cycle.actions ?? []) if (a.agent_key === agent.agent_key) actions.push({ at: cycle.at, text: `${a.action}${a.status ? ` → ${a.status}` : ''}${a.error ? ` (${a.error})` : ''}` });
    for (const e of cycle.escalations ?? []) if (e.agent_key === agent.agent_key) actions.push({ at: cycle.at, text: `handed to a person: ${e.reason}` });
  }
  return {
    plan: w ? PLAN_TEXT[w.plan] : null,
    planNote: w?.note ?? null,
    nextRunAt: w?.next_run_at ?? null,
    attemptsUsed: used,
    attemptsLeft: Math.max(0, REPAIR_BUDGET - used),
    actions: actions.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8),
  };
}

export type HealthKind = 'error' | 'stopped' | 'needs_you' | 'recovering' | 'working' | 'automatic' | 'manual' | 'off' | 'unknown';

export interface ModuleHealth {
  key: string;
  label: string;
  kind: HealthKind;
  /** One plain line: what is going on. */
  says: string;
  /** What the person should do; null when nothing is needed. */
  todo: string | null;
  agents: number;
  /** Agents of this module that run by themselves (on a schedule, or running or being recovered right now). */
  automatic: number;
  lastExecution: string | null;
  issue: string | null;
}

const HEALTH: Record<HealthKind, { says: string; todo: string | null }> = {
  error: { says: 'Stopped with an error', todo: 'Open it, read the reason, then recover or run it again.' },
  stopped: { says: 'Stopped before finishing', todo: 'Open it and press Recover.' },
  needs_you: { says: 'Waiting for you', todo: 'Open it and answer or approve.' },
  recovering: { says: 'Being fixed automatically', todo: null },
  working: { says: 'Working now', todo: null },
  automatic: { says: 'Runs by itself', todo: null },
  manual: { says: 'Runs only when someone starts it', todo: 'Open it to run it, or put a repeat time on it.' },
  off: { says: 'Switched off', todo: 'Open it to switch it on.' },
  unknown: { says: 'No live report', todo: 'Open it to check.' },
};

const HEALTH_RANK: HealthKind[] = ['error', 'stopped', 'needs_you', 'recovering', 'working', 'automatic', 'manual', 'off', 'unknown'];

/** Is each module's set of agents all right? The worst state among its agents decides, so a problem is never hidden by a healthy one. */
export function moduleHealth(cards: ModuleCard[]): ModuleHealth[] {
  return cards
    .map((card) => {
      const states: string[] = card.agents.map((c) => c.state);
      const has = (...s: string[]) => states.some((x) => s.includes(x));
      const kind: HealthKind = has('failed') ? 'error'
        : has('worker_stopped', 'stalled', 'stalled_recoverable') ? 'stopped'
          : has('awaiting_input', 'awaiting_approval') ? 'needs_you'
            : has('recovering') ? 'recovering'
              : has('running') ? 'working'
                : has('scheduled') ? 'automatic'
                  : has('on_demand') ? 'manual'
                    : has('stopped') ? 'off' : 'unknown';
      const dates = card.agents.map((c) => lastExecutionOf(c.agent)).filter((x): x is string => !!x).sort();
      return {
        key: card.key, label: card.label, kind, ...HEALTH[kind],
        agents: card.agents.length,
        automatic: states.filter((s) => s === 'scheduled' || s === 'running' || s === 'recovering').length,
        lastExecution: dates.at(-1) ?? null,
        issue: kind === 'error' || kind === 'stopped' || kind === 'needs_you' ? card.agents.find((c) => !!c.cause)?.cause ?? null : null,
      };
    })
    .sort((a, b) => HEALTH_RANK.indexOf(a.kind) - HEALTH_RANK.indexOf(b.kind) || a.label.localeCompare(b.label));
}
