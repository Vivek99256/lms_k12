'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Loader2 } from 'lucide-react';

import { answerAutomationInput, getModuleWorkflow, recoverAutomation, type FleetAgent, type ModuleWorkflow } from '@/lib/intelligence/client';
import { STATE_LABEL, doingNow, type AutomationState } from '@/lib/intelligence/live-status';
import { MODULE_STATUS_LABEL, buildCards, canRecover, recoveryChecklist, recoverySummary, recoveryTimeline, type CardAgent, type ModuleCard, type ModuleStatus } from '@/lib/intelligence/orchestrator-view';
import { MODULE_STORIES, orderEntries } from '@/lib/intelligence/module-stories';
import { workflowCards } from '@/lib/intelligence/workflow-board';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { Badge, Notice } from '../../orchestration/_components/ui';
import { aiStackRoute, humanise, isK12, when } from '../../orchestration/_components/modules';
import { errorMessage, useOrchestration } from '../../orchestration/_components/useOrchestration';
import { WorkflowBoard } from './WorkflowBoard';
import { WorkflowChain } from './WorkflowChain';

/** One module's full flow (every agent, what it receives, what it hands on), read from the module-workflow endpoint when opened. */
function ModuleFlow({ moduleKey, product }: { moduleKey: string; product: string }) {
  const [wf, setWf] = useState<ModuleWorkflow | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let off = false;
    getModuleWorkflow(readModuleWorkspaceSession(), moduleKey, product)
      .then((r) => !off && setWf(r.workflow))
      .catch((c) => !off && setError(errorMessage(c)));
    return () => {
      off = true;
    };
  }, [moduleKey, product]);

  const ordered = useMemo(() => (wf ? orderEntries([...wf.governed, ...wf.automations]) : []), [wf]);
  if (error) return <Notice>{error}</Notice>;
  if (!wf || wf.module !== moduleKey)
    return (
      <p className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" /> Reading the flow…
      </p>
    );
  return (
    <div className="space-y-2 p-3">
      <p className="flex flex-wrap items-center gap-1.5 text-xs">
        {ordered.map((e, i) => (
          <Fragment key={e.agent_key}>
            {i > 0 && <ArrowRight className="size-3 text-muted-foreground" aria-hidden />}
            <span className="inline-flex items-center gap-1 rounded border border-border px-2 py-1">
              {e.name} <Badge health={e.health} />
            </span>
          </Fragment>
        ))}
      </p>
      <ul className="space-y-1.5 text-xs">
        {ordered.map((e) => (
          <li key={e.agent_key} className="rounded border border-border p-2">
            <span className="font-semibold">{e.name}</span>
            <span className="block text-muted-foreground"><b className="text-foreground">Receives:</b> {e.receives || 'not described'}</span>
            <span className="block text-muted-foreground"><b className="text-foreground">Then (hand-off):</b> {e.on_completion || 'not described'}</span>
            <span className="block text-muted-foreground">
              <b className="text-foreground">Stored in:</b> {e.stores.length ? e.stores.map((s) => `${s.what} → ${s.where}`).join('; ') : 'not described'}
            </span>
            <span className="block text-muted-foreground">
              <b className="text-foreground">Next agent:</b> {e.feeds.length ? e.feeds.map((f) => f.name).join(', ') : 'none: its result goes to a person to review'}
            </span>
            {e.internal_agents.length > 0 && (
              <span className="block text-muted-foreground">
                <b className="text-foreground">Steps inside:</b> {e.internal_agents.map((a) => a.name).join(' → ')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATE_CLS: Record<AutomationState, string> = {
  running: 'border-primary/40 bg-primary/10 text-primary',
  scheduled: 'border-border bg-muted text-muted-foreground',
  on_demand: 'border-border bg-muted text-muted-foreground',
  awaiting_input: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  awaiting_approval: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  stalled_recoverable: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  recovering: 'border-primary/40 bg-primary/10 text-primary',
  worker_stopped: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  stalled: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  failed: 'border-destructive/50 bg-destructive/10 text-destructive',
  stopped: 'border-border bg-muted text-muted-foreground',
  no_telemetry: 'border-border bg-muted text-muted-foreground',
};

const MODULE_CLS: Record<ModuleStatus, string> = {
  running: 'border-primary/40 bg-primary/10 text-primary',
  paused: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  stopped: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  attention: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  failed: 'border-destructive/50 bg-destructive/10 text-destructive',
  recovering: 'border-primary/40 bg-primary/10 text-primary',
  waiting: 'border-border bg-muted text-muted-foreground',
};

const RECOVERY_LABEL: Record<string, string> = {
  required: 'Recovery required',
  eligible: 'Recovery eligible — a safe automatic route exists',
  verifying: 'Recovery action done — verifying (not yet confirmed)',
  in_progress: 'Recovery in progress',
  succeeded: 'Recovery succeeded',
  failed: 'Recovery failed',
  awaiting_admin: 'Waiting for Admin intervention',
};

const ACTION_LABEL: Record<string, string> = {
  resume_cycle: 'Continued the cycle from its last finished stage',
  restart_worker: 'Restarted the pipeline worker',
  repair_schedule_index: 'Put the automation back on the schedule',
  recovery_run: 'Re-ran it as a tracked run',
  escalated: 'Escalated to a person',
  manual_resume: 'Admin continued the cycle from its last finished stage',
  manual_start_worker: 'Admin started the pipeline worker',
  manual_clear_lease: 'Admin released the unused lease',
};

/** The question an automation is paused on. The answer is saved against that automation; its own schedule then continues it. */
export function InputBox({ a, q, onSaved }: { a: FleetAgent; q: NonNullable<NonNullable<FleetAgent['execution']>['pending_input']>; onSaved: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function save() {
    setBusy(true);
    setMsg('');
    try {
      await answerAutomationInput(readModuleWorkspaceSession(), { agent_key: a.agent_key, field: q.field, value: value.trim() });
      setValue('');
      setMsg('Saved. The automation continues with it on its next scheduled cycle; this page shows it running only once the backend confirms.');
      onSaved();
    } catch (c) {
      setMsg(errorMessage(c));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
      <b className="block text-sm text-foreground">Admin Input Required</b>
      <b className="mt-1 block text-foreground">{q.question}</b>
      <span className="block text-muted-foreground">Missing: {q.field.replace(/_/g, ' ')}. {q.why}</span>
      <span className="block text-[11px] text-muted-foreground">Enter it below and press Save answer; the same workflow then continues from where it stopped.</span>
      <span className="mt-1 flex items-center gap-1">
        <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" maxLength={4} placeholder="e.g. 2025" aria-label={q.question} className="w-24 rounded border border-border bg-background px-2 py-1 text-xs" />
        <button type="button" disabled={busy || !/^(19|20)\d{2}$/.test(value.trim())} onClick={save} className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-50">
          {busy ? 'Saving…' : 'Save answer'}
        </button>
      </span>
      {msg && <span className="mt-1 block text-muted-foreground">{msg}</span>}
    </div>
  );
}

/** The four-line view: one sentence and four checks, each mark taken from the full timeline. */
function Checklist({ a }: { a: FleetAgent }) {
  const items = recoveryChecklist(a);
  const summary = recoverySummary(a);
  if (!items) return null;
  const mark = { done: '✓', current: '●', pending: '○', unknown: '?' } as const;
  const cls = { done: 'text-emerald-700', current: 'text-amber-700', pending: 'text-muted-foreground', unknown: 'text-muted-foreground' } as const;
  return (
    <>
      {summary && <p className="mt-1 text-muted-foreground">{summary}</p>}
      <ul aria-label="Recovery checklist" className="mt-1 space-y-0.5">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2">
            <span aria-hidden="true" className={`inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px] ${cls[i.state]}`}>{mark[i.state]}</span>
            <span className={i.state === 'pending' ? 'text-muted-foreground' : 'text-foreground'}>{i.label}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The nine recovery steps, each marked only from evidence the backend reports. */
function Timeline({ a }: { a: FleetAgent }) {
  const steps = recoveryTimeline(a);
  if (!steps) return null;
  const mark = { done: '✓', current: '●', pending: '○', unknown: '?' } as const;
  return (
    <ol aria-label="Recovery steps" className="mt-1 space-y-0.5">
      {steps.map((t) => (
        <li key={t.key} className={t.state === 'done' ? 'text-foreground' : 'text-muted-foreground'}>
          <span aria-hidden="true">{mark[t.state]}</span> {t.label}
          {t.state === 'unknown' ? ' — not recorded by this automation' : ''}
          {t.note ? <span className="text-muted-foreground"> — {t.note}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Recovery, in plain words and only from what the backend reports: cause, last good stage, the route, and what was actually done. */
export function RecoveryPanel({ a }: { a: FleetAgent }) {
  const r = a.recovery;
  if (!r || r.status === 'none') return null;
  return (
    <div className="rounded border border-border bg-muted/30 p-2 text-xs">
      <b className="text-foreground">{RECOVERY_LABEL[r.status] ?? r.status}</b>
      <Checklist a={a} />
      <details className="mt-2">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Details and full recovery timeline</summary>
      {r.cause_label && <span className="block text-muted-foreground"><b className="text-foreground">Cause:</b> {r.cause_label}{r.reason ? ` — ${r.reason}` : ''}</span>}
      {r.failed_stage && <span className="block text-muted-foreground"><b className="text-foreground">Stopped at stage:</b> {r.failed_stage}</span>}
      {r.last_completed_stage && <span className="block text-muted-foreground"><b className="text-foreground">Last completed stage:</b> {r.last_completed_stage}</span>}
      {r.last_progress_at && <span className="block text-muted-foreground"><b className="text-foreground">Last progress:</b> {when(r.last_progress_at)}</span>}
      {r.checking && <span className="block text-muted-foreground"><b className="text-foreground">Orchestrator is:</b> {r.checking}</span>}
      {r.verification && (
        <ul aria-label="Recovery verification" className="mt-1 text-muted-foreground">
          {r.verification.checks.map((k) => (
            <li key={k.name}>{k.ok === true ? '✓' : k.ok === false ? '✗' : '…'} {k.name}</li>
          ))}
          <li>{r.verification.reason}</li>
        </ul>
      )}
      {r.action && <span className="block text-muted-foreground"><b className="text-foreground">Recovery route:</b> {r.action}</span>}
      <Timeline a={a} />
      {r.history.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          {r.history.map((h, i) => (
            <li key={`${h.at}-${i}`}>
              {when(h.at)} — {ACTION_LABEL[h.action ?? ''] ?? h.action}: <b className="text-foreground">{h.status}</b>
              {h.stages_run?.length ? ` (stages ${h.stages_run.join(', ')} ran)` : ''}
              {h.error ? ` — ${h.error}` : ''}
            </li>
          ))}
        </ul>
      )}
      </details>
    </div>
  );
}

/** One administrator press: continue a cut-off cycle from its last finished stage, or start the existing pipeline worker. */
export function RecoverButton({ c, onDone }: { c: CardAgent; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const p = c.agent.recovery?.proposed ?? null;
  const kind = p?.kind ?? (c.state === 'worker_stopped' ? 'start_worker' : 'resume');
  const worker = kind === 'start_worker';
  const label = p?.label ?? (worker ? 'Start the pipeline worker' : 'Continue from last finished stage');
  const impact = p?.impact ?? (worker ? 'Starts the existing background worker for all modules.' : 'Finished stages are not repeated.');
  const env = p?.environment ? ` Environment: ${p.environment.os}, ${p.environment.where}.` : '';
  async function press() {
    const ok = window.confirm(`${label}?\n\n${impact}${env}\n\nIt is marked recovered only after the backend shows real progress.`);
    if (!ok) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await recoverAutomation(readModuleWorkspaceSession(), { agent_key: c.agent.agent_key });
      setMsg(r.result.reason);
      onDone();
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded border border-primary/30 bg-primary/5 p-2 text-xs">
      <button type="button" disabled={busy} onClick={press} className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-50">
        {busy ? 'Working…' : label}
      </button>
      <span className="ml-2 text-muted-foreground">{impact}{env} Asks for your confirmation first.</span>
      {msg && <span className="mt-1 block text-muted-foreground">{msg}</span>}
    </div>
  );
}

function AgentBlock({ c, refresh }: { c: CardAgent; refresh: () => void }) {
  const a = c.agent;
  const x = a.execution ?? null;
  const auto = (a.automation ?? {}) as Record<string, unknown>;
  const s = c.summary;
  const lastGood = s?.lastDone ? `${s.lastDone.name}${s.lastDone.finishedAt ? ` (${when(s.lastDone.finishedAt)})` : ''}` : null;
  const lastCycle = auto.last_cycle_at ? `${when(auto.last_cycle_at)}${auto.last_cycle_status ? ` (${String(auto.last_cycle_status)})` : ''}` : null;
  return (
    <div className="space-y-2 border-t border-border p-3 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{a.name}</span>
        <span className={`rounded border px-1.5 py-0.5 text-[11px] ${STATE_CLS[c.state]}`}>{STATE_LABEL[c.state]}</span>
      </div>
      <p className="text-xs text-muted-foreground">{doingNow(a)}</p>

      {c.chain && c.chainKind && <WorkflowChain chain={c.chain} kind={c.chainKind} />}
      {c.chainKind === 'live' && x?.pass && x.pass > 1 && <p className="text-[11px] text-muted-foreground">Pass {x.pass}: these agents run again for each standard in the sweep.</p>}
      {!c.chain && <p className="text-xs text-muted-foreground">Execution data unavailable: this agent does not report its stages.</p>}

      <dl className="grid gap-x-6 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
        <div><b className="text-foreground">Working now:</b> {s?.current ? s.current.name : '—'}</div>
        <div><b className="text-foreground">Next agent:</b> {s?.next ? s.next.name : '—'}</div>
        <div><b className="text-foreground">Last successful stage:</b> {lastGood ?? '—'}</div>
        <div><b className="text-foreground">Last cycle:</b> {lastCycle ?? '—'}</div>
        <div><b className="text-foreground">Next scheduled cycle:</b> {auto.next_run_at ? when(auto.next_run_at) : '—'}</div>
        {x && x.total > 0 && <div><b className="text-foreground">Progress:</b> {s?.done ?? 0} of {s?.total ?? x.total} agents done</div>}
      </dl>

      {c.cause && c.state !== 'running' && c.state !== 'scheduled' && (
        <p className="text-xs"><b>Why:</b> <span className="text-muted-foreground">{c.cause}</span></p>
      )}
      {x?.pending_input && <InputBox a={a} q={x.pending_input} onSaved={refresh} />}
      {x?.pending_approval && (
        <div className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
          <b className="block text-foreground">Approval required at stage {x.pending_approval.stage}: {x.pending_approval.agent}</b>
          <span className="text-muted-foreground">Nothing is sent until a person approves it on the module’s own delivery screen (or in the workflow card above). This page never approves for you.</span>
        </div>
      )}
      <RecoveryPanel a={a} />
      {canRecover(c) && <RecoverButton c={c} onDone={refresh} />}
      {x?.opaque && x.resume_note && x.interrupted && <p className="text-[11px] text-muted-foreground">{x.resume_note}</p>}
    </div>
  );
}

export function ModuleCardView({ m, open, onToggle, refresh }: { m: ModuleCard; open: boolean; onToggle: () => void; refresh: () => void }) {
  return (
    <section className="rounded-lg border border-border bg-card" aria-label={`${m.label} workflow`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{m.label}</span>
            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${MODULE_CLS[m.status]}`}>{MODULE_STATUS_LABEL[m.status]}</span>
            {MODULE_STORIES[m.key] && <span className="hidden text-xs text-muted-foreground md:inline">{MODULE_STORIES[m.key].who}</span>}
          </span>
          <span className="text-xs text-muted-foreground">{m.headline}</span>
        </span>
        <span className="flex items-center gap-3 text-xs">
          <button type="button" onClick={onToggle} className="font-medium text-primary hover:underline">{open ? 'Hide handoffs' : 'Show handoffs'}</button>
          {aiStackRoute(m.key, m.product) && <Link href={aiStackRoute(m.key, m.product)!} className="text-primary hover:underline" title="Start or stop this module's own automation there, then come back here">Open module screen</Link>}
          <Link href={`/ai/system?tab=modules&module=${encodeURIComponent(m.key)}`} className="text-primary hover:underline">Walkthrough</Link>
        </span>
      </div>
      {m.agents.map((c) => (
        <AgentBlock key={c.agent.agent_key} c={c} refresh={refresh} />
      ))}
      {m.hidden > 0 && <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">{m.hidden} other agent(s) in this module are idle, scheduled, switched off or on-request, so they are not listed. Use “Show all”.</p>}
      {open && <div className="border-t border-border bg-muted/20"><ModuleFlow moduleKey={m.key} product={m.product} /></div>}
    </section>
  );
}

/** The module cards, or the honest empty state. Presentational: everything it shows comes in as props. */
export function CardsSection({ loaded, cards, showAll, onToggleAll, open, onOpen, refresh }: {
  loaded: boolean;
  cards: ModuleCard[];
  showAll: boolean;
  onToggleAll: () => void;
  open: string | null;
  onOpen: (key: string | null) => void;
  refresh: () => void;
}) {
  return (
    <section aria-label="Module workflows" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{showAll ? 'Every module and agent' : 'Agents working now, or needing attention'}</h2>
        <button type="button" onClick={onToggleAll} className="text-xs font-medium text-primary hover:underline">
          {showAll ? 'Show only working / needing attention' : 'Show all'}
        </button>
      </div>
      {!loaded && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Reading the agents…</p>}
      {loaded && cards.length === 0 && (
        <SectionCard title="No agent is working right now">
          <p className="text-sm text-muted-foreground">
            No existing agent has a live cycle, a pause, a stall or a failure. Agents that are only enabled and waiting for their next scheduled cycle are not listed; use “Show all” to see them.
          </p>
        </SectionCard>
      )}
      {cards.map((m) => (
        <ModuleCardView key={`${m.product}-${m.key}`} m={m} open={open === m.key} onToggle={() => onOpen(open === m.key ? null : m.key)} refresh={refresh} />
      ))}
    </section>
  );
}

/**
 * The Orchestrator: the existing module agents that are working or genuinely need attention, as one card per module with the agents
 * in their own order, what each is doing, why anything stopped, and how it is being recovered. Read-only except the Admin answer.
 */
export function LiveExecution() {
  const { data, loading, error, updatedAt, refresh } = useOrchestration();
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [names, setNames] = useState<Record<string, string[]>>({});
  const fleet = data.fleet;
  const auto = data.autonomous.state;
  const agents = useMemo(() => (fleet?.agents ?? []).filter(isK12), [fleet]);
  const cards = useMemo(() => buildCards(agents, { showAll, label: humanise, names }), [agents, showAll, names]);
  const board = useMemo(() => workflowCards(data.runs), [data.runs]);

  // Each automation's own agent names, from the existing module-workflow endpoint, for the modules that are listed.
  const wanted = useMemo(() => cards.map((c) => `${c.product}:${c.key}`).join('|'), [cards]);
  useEffect(() => {
    let off = false;
    for (const k of wanted.split('|').filter(Boolean)) {
      const [product, module] = k.split(':');
      getModuleWorkflow(readModuleWorkspaceSession(), module, product)
        .then((r) => {
          if (off) return;
          const add: Record<string, string[]> = {};
          for (const e of [...r.workflow.governed, ...r.workflow.automations]) if (e.internal_agents.length) add[e.agent_key] = e.internal_agents.map((i) => i.name);
          setNames((prev) => ({ ...prev, ...add }));
        })
        .catch(() => undefined);
    }
    return () => {
      off = true;
    };
  }, [wanted]);

  return (
    <div className="space-y-4">
      {error && <Notice>{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-xs">
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span>Pipeline worker: <b>{fleet ? (fleet.worker.alive ? 'Running' : 'Not running') : '…'}</b></span>
          <span>Autonomous mode: <b>{auto ? (auto.active ? 'On' : 'Off') : '…'}</b>{auto?.active && auto.last_cycle_at ? <span className="text-muted-foreground"> (last cycle {when(auto.last_cycle_at)})</span> : null}</span>
        </span>
        <span className="text-muted-foreground">{updatedAt ? `Read ${updatedAt.toLocaleTimeString()} · refreshes every 8 s` : loading ? 'Reading…' : ''}</span>
      </div>

      {board.length > 0 && <WorkflowBoard runs={data.runs} loading={loading} onChanged={() => void refresh()} />}

      <CardsSection
        loaded={!!fleet}
        cards={cards}
        showAll={showAll}
        onToggleAll={() => setShowAll((v) => !v)}
        open={open}
        onOpen={setOpen}
        refresh={() => void refresh()}
      />
    </div>
  );
}
