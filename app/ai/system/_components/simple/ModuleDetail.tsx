'use client';

import type { ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, CircleDashed, Loader2, PauseCircle, XCircle } from 'lucide-react';

import type { ModuleWorkflow, WorkflowEntry } from '@/lib/intelligence/client';
import { canRecover, recoveryTimeline, type CardAgent, type ChainItem, type ChainState, type ModuleCard } from '@/lib/intelligence/orchestrator-view';
import type { AutonomousPreview, AutonomousState } from '@/lib/intelligence/client';
import { agentOrchestration, lastExecutionOf, nextExecutionOf, orchestratorFacts, REPAIR_BUDGET, REPAIR_WINDOW_HOURS, type ModuleSummary } from '@/lib/intelligence/simple-system';

import { when } from '../../../orchestration/_components/modules';
import { InputBox, RecoverButton } from '../LiveExecution';
import { StatusPill, toneOf } from './OverviewGrid';

const STEP: Record<ChainState, { Icon: typeof CheckCircle2; cls: string; label: string }> = {
  done: { Icon: CheckCircle2, cls: 'text-emerald-600', label: 'Completed' },
  current: { Icon: Loader2, cls: 'text-primary animate-spin', label: 'Running' },
  next: { Icon: CircleDashed, cls: 'text-primary', label: 'Next' },
  waiting: { Icon: CircleDashed, cls: 'text-muted-foreground', label: 'Pending' },
  failed: { Icon: XCircle, cls: 'text-destructive', label: 'Stopped' },
  paused: { Icon: PauseCircle, cls: 'text-amber-600', label: 'Waiting for you' },
  unknown: { Icon: CircleDashed, cls: 'text-muted-foreground', label: 'Not reported' },
};

const PROBLEM = new Set(['failed', 'awaiting_input', 'awaiting_approval', 'stalled', 'stalled_recoverable', 'worker_stopped', 'recovering']);

function entryFor(wf: ModuleWorkflow | null, key: string): WorkflowEntry | undefined {
  return wf ? [...wf.governed, ...wf.automations].find((e) => e.agent_key === key) : undefined;
}

/** The orchestrator's repair, step by step: when the agent stopped, when it was noticed, what was done, when it started again. */
function RecoveryStory({ c }: { c: CardAgent }) {
  const steps = recoveryTimeline(c.agent);
  const history = c.agent.recovery?.history ?? [];
  if (!steps) return null;
  const mark = { done: '✓', current: '●', pending: '○', unknown: '?' } as const;
  const lastAt = history[0]?.at;
  return (
    <div aria-label="What the orchestrator did" className="rounded-lg border border-border bg-background p-3 text-xs">
      <p className="font-medium text-foreground">What the orchestrator did{lastAt ? ` · last action ${when(lastAt)}` : ''}</p>
      <ol className="mt-2 space-y-1">
        {steps.map((t) => (
          <li key={t.key} className={t.state === 'done' ? 'text-foreground' : t.state === 'current' ? 'font-medium text-primary' : 'text-muted-foreground'}>
            <span aria-hidden="true" className="mr-1">{mark[t.state]}</span>{t.label}
            {t.state === 'unknown' ? ' — not recorded' : t.note ? <span className="text-muted-foreground"> — {t.note}</span> : null}
          </li>
        ))}
      </ol>
      {history.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-border pt-2 text-muted-foreground">
          {history.map((h, i) => <li key={`${h.at}-${i}`}>{when(h.at)} — {h.action ?? 'action'}: <b className="text-foreground">{h.status}</b>{h.stages_run?.length ? ` (stages ${h.stages_run.join(', ')} ran)` : ''}{h.error ? ` — ${h.error}` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}

/** What went wrong, what is done, what is left and what to do: from the backend's own report only. */
/** Who is watching, how often, what happens next and how many repair attempts are left: the orchestrator's real state, not a guess. */
export function OrchestratorPanel({ c, state, preview }: { c: CardAgent; state: AutonomousState | null; preview: AutonomousPreview | null }) {
  const f = orchestratorFacts(state, preview);
  const o = agentOrchestration(c.agent, state, preview);
  return (
    <div aria-label="Orchestrator for this agent" className="rounded-lg border border-border bg-background p-3 text-xs">
      <p className="font-medium text-foreground">Orchestrator</p>
      <ul className="mt-1.5 space-y-1 text-muted-foreground">
        <li>
          <b className="text-foreground">Watching: </b>
          {f.active === null ? 'The orchestrator did not report its mode.' : f.active
            ? `On. It checks every ${f.intervalMinutes ?? '?'} min${f.nextCheck ? `, next check ${when(f.nextCheck)}` : ''}${f.lastCheck ? `, last check ${when(f.lastCheck)}` : ''}, ${f.cycles} check${f.cycles === 1 ? '' : 's'} so far.`
            : 'Off. Nothing is repaired or restarted automatically until autonomous mode is switched on.'}
        </li>
        {f.workerAlive !== null && <li><b className="text-foreground">Worker: </b>{f.workerAlive ? 'running' : 'not running'}</li>}
        {o.plan && <li><b className="text-foreground">For this agent: </b>{o.plan}{o.planNote ? ` — ${o.planNote}` : ''}</li>}
        {o.nextRunAt && <li><b className="text-foreground">Next run: </b>{when(o.nextRunAt)}</li>}
        <li><b className="text-foreground">Repair attempts: </b>{o.attemptsUsed} used of {REPAIR_BUDGET} allowed in {REPAIR_WINDOW_HOURS} h ({o.attemptsLeft} left); then it is handed to a person.</li>
      </ul>
      {o.actions.length > 0 && (
        <ul aria-label="What the orchestrator did in its checks" className="mt-2 space-y-0.5 border-t border-border pt-2 text-muted-foreground">
          {o.actions.map((a, i) => <li key={`${a.at}-${i}`}>{when(a.at)} — {a.text}</li>)}
        </ul>
      )}
    </div>
  );
}

export function IssuePanel({ moduleLabel, c, refresh, autonomous, preview }: { moduleLabel: string; c: CardAgent; refresh: () => void; autonomous?: AutonomousState | null; preview?: AutonomousPreview | null }) {
  const chain = c.chain ?? [];
  const reported = c.chainKind !== null && c.chainKind !== 'names';
  const done = reported ? chain.filter((i) => i.state === 'done').map((i) => i.name) : [];
  const left = reported ? chain.filter((i) => i.state !== 'done').map((i) => i.name) : [];
  const r = c.agent.recovery;
  const stoppedAt = r?.failed_stage ?? chain.find((i) => i.state === 'failed' || i.state === 'paused')?.name ?? c.agent.name;
  const input = c.agent.execution?.pending_input;
  const recoverable = canRecover(c);
  const attempts = r?.history ?? [];
  const last = attempts[0];
  const tone = c.state === 'failed' ? 'border-destructive/40 bg-destructive/5' : 'border-amber-500/40 bg-amber-500/5';

  return (
    <section className={`rounded-xl border p-4 text-sm ${tone}`} aria-label={`Issue in ${c.agent.name}`}>
      <h3 className="font-semibold text-foreground">{input ? 'Your input is needed' : c.state === 'recovering' ? 'Recovery in progress' : 'This automation stopped'}</h3>
      <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
        <div><dt className="inline font-medium text-foreground">Module: </dt><dd className="inline text-muted-foreground">{moduleLabel}</dd></div>
        <div><dt className="inline font-medium text-foreground">Stopped at: </dt><dd className="inline text-muted-foreground">{stoppedAt}</dd></div>
        <div className="sm:col-span-2"><dt className="inline font-medium text-foreground">Why: </dt><dd className="inline text-muted-foreground">{c.cause ?? c.stateLabel}</dd></div>
        <div><dt className="inline font-medium text-foreground">Work completed: </dt><dd className="inline text-muted-foreground">{reported ? (done.length ? done.join(', ') : 'None yet') : 'Not reported by this automation'}</dd></div>
        <div><dt className="inline font-medium text-foreground">Still to do: </dt><dd className="inline text-muted-foreground">{reported ? (left.length ? left.join(', ') : 'Nothing') : 'Not reported by this automation'}</dd></div>
        <div><dt className="inline font-medium text-foreground">Recovery attempts: </dt><dd className="inline text-muted-foreground">{attempts.length === 0 ? 'None yet' : `${attempts.length}${last ? ` (latest: ${last.status ?? 'unknown'}${last.error ? ` — ${last.error}` : ''})` : ''}`}</dd></div>
        <div><dt className="inline font-medium text-foreground">Automatic recovery: </dt><dd className="inline text-muted-foreground">{recoverable ? 'A safe step is available' : r?.in_progress ? 'Running now' : 'Not possible right now'}</dd></div>
      </dl>
      <p className="mt-2 text-xs"><b className="text-foreground">What you need to do: </b><span className="text-muted-foreground">{input ? 'Answer the question below; the work continues from where it stopped.' : recoverable ? 'Press the button below to continue from the last finished step.' : (r?.in_progress ? 'Nothing. The orchestrator is repairing it now; this page updates when it starts running again.' : 'Nothing you can safely do from here. The cause above needs fixing first.')}</span></p>
      <div className="mt-3 space-y-2">
        <OrchestratorPanel c={c} state={autonomous ?? null} preview={preview ?? null} />
        <RecoveryStory c={c} />
        {input && <InputBox a={c.agent} q={input} onSaved={refresh} />}
        {recoverable && !input && <RecoverButton c={c} onDone={refresh} />}
      </div>
    </section>
  );
}

function Timeline({ c, entry }: { c: CardAgent; entry?: WorkflowEntry }) {
  const chain: ChainItem[] | null = c.chain;
  const purposes = new Map((entry?.internal_agents ?? []).map((a) => [a.name, a.purpose]));
  const lastDone = [...(chain ?? [])].reverse().find((i) => i.state === 'done');
  if (!chain) {
    return <p className="text-xs text-muted-foreground">This automation reports only its overall result, so a step-by-step view is not available. Its state: <b className="text-foreground">{c.stateLabel}</b>.</p>;
  }
  return (
    <div>
      {c.chainKind === 'last_cycle' && <p className="mb-2 text-xs text-muted-foreground">Showing the last finished cycle.</p>}
      {c.chainKind === 'names' && <p className="mb-2 text-xs text-muted-foreground">The agents in order. Live progress is not reported by this automation.</p>}
      <ol className="relative space-y-3 border-l border-border pl-5" aria-label={`${c.agent.name} steps in order`}>
        {chain.map((s, i) => {
          const { Icon, cls, label } = STEP[s.state];
          const next = chain[i + 1];
          const purpose = purposes.get(s.name);
          return (
            <li key={s.key} className="relative">
              <span className="absolute -left-[1.9rem] top-0.5 rounded-full bg-background"><Icon className={`size-4 ${cls}`} aria-hidden /></span>
              <p className="text-sm font-medium text-foreground">{i + 1}. {s.name} <span className="ml-1 text-xs font-normal text-muted-foreground">{label}{s.durationMs != null && s.state === 'done' ? ` · ${(s.durationMs / 1000).toFixed(1)} s` : ''}</span></p>
              {purpose && <p className="text-xs text-muted-foreground">{purpose}</p>}
              {s.note && <p className="text-xs text-amber-800">{s.note}</p>}
              {next && <p className="text-[11px] text-muted-foreground">Hand-off to {next.name}: {s.state === 'done' ? 'passed on' : 'not yet'}</p>}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground"><b className="text-foreground">Last successful checkpoint:</b> {c.agent.recovery?.last_completed_stage ?? lastDone?.name ?? 'None yet'}</p>
    </div>
  );
}

export function ModuleDetailView({ card, summary, workflow, extra, onBack, refresh, autonomous, preview }: {
  autonomous?: AutonomousState | null;
  preview?: AutonomousPreview | null;
  card: ModuleCard;
  summary: ModuleSummary;
  workflow: ModuleWorkflow | null;
  /** Approval / answer cards for runs of this module (the existing workflow board). */
  extra?: ReactNode;
  onBack: () => void;
  refresh: () => void;
}) {
  const problems = card.agents.filter((c) => PROBLEM.has(c.state));
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All modules</button>

      <header className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold text-foreground">{summary.label}</h2>
          <StatusPill status={summary.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{summary.description}</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {([['Agents', summary.totalAgents], ['Completed', summary.progressPct === null ? '—' : summary.completedAgents], ['Pending', summary.progressPct === null ? '—' : summary.pendingAgents], ['Last execution', summary.lastExecution ? when(summary.lastExecution) : 'Never'], ['Next execution', summary.nextExecution ? when(summary.nextExecution) : 'No schedule']] as const).map(([k, v]) => (
            <div key={k}><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{k}</dt><dd className="font-semibold text-foreground">{v}</dd></div>
          ))}
        </dl>
      </header>

      <section aria-label="Agents in this module" className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-sm font-semibold text-foreground">Agents in this module ({card.agents.length})</h3>
        <ul className="mt-2 divide-y divide-border text-sm">
          {card.agents.map((c) => {
            const last = lastExecutionOf(c.agent);
            return (
              <li key={`list-${c.agent.agent_key}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="font-medium text-foreground">{c.agent.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className={`rounded-full border px-2 py-0.5 font-medium ${toneOf(c.state)}`}>{!last && ['on_demand', 'no_telemetry', 'stopped'].includes(c.state) ? 'Not started' : c.stateLabel}</span>
                  {last ? `last run ${when(last)}` : 'never run'}{nextExecutionOf(c.agent) ? ` · next ${when(nextExecutionOf(c.agent) as string)}` : ''}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {problems.map((c) => <IssuePanel key={c.agent.agent_key} moduleLabel={summary.label} c={c} refresh={refresh} autonomous={autonomous} preview={preview} />)}
      {card.agents.filter((c) => !PROBLEM.has(c.state) && recoveryTimeline(c.agent)).map((c) => (
        <section key={`story-${c.agent.agent_key}`} aria-label={`Recovery of ${c.agent.name}`} className="space-y-1"><p className="text-sm font-medium text-foreground">{c.agent.name} was repaired</p><RecoveryStory c={c} /></section>
      ))}
      {extra}

      {card.agents.map((c) => {
        const entry = entryFor(workflow, c.agent.agent_key);
        const outputs = Object.entries(c.agent.outputs ?? {}).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 8);
        const last = lastExecutionOf(c.agent);
        const next = nextExecutionOf(c.agent);
        return (
          <section key={c.agent.agent_key} className="rounded-xl border border-border bg-card p-4" aria-label={c.agent.name}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-foreground">{c.agent.name}</h3>
              <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">{c.stateLabel}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{entry?.responsibility || c.agent.purpose || 'No description is registered for this agent.'}</p>
            <div className="mt-3"><Timeline c={c} entry={entry} /></div>
            {outputs.length > 0 && (
              <p className="mt-3 flex flex-wrap gap-1.5 text-xs" aria-label="Latest output">
                {outputs.map(([k, v]) => <span key={k} className="rounded border border-border bg-muted/40 px-1.5 py-0.5">{k.replace(/_/g, ' ')}: <b>{String(v)}</b></span>)}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Last execution: {last ? when(last) : 'Never'} · Next: {next ? when(next) : 'no schedule'}</p>
          </section>
        );
      })}
    </div>
  );
}
