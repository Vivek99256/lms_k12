'use client';

/**
 * Autonomous Development for a module that has no automation yet.
 *
 * Select the module → describe the work → the server analyses that module's real routes, code and tables and proposes the
 * agents → they are tested in isolation → an administrator approves → the agents are registered → the automation is started
 * through the central orchestrator. A generated agent is labelled "Proposed" until it is registered, and only "Active" once
 * the server says so; nothing on this screen marks an agent active by itself.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Loader2, PlayCircle, ShieldCheck, XCircle } from 'lucide-react';

import {
  activateModuleAutomation, adviseModuleAutomation, analyzeModuleForAutomation, approveModuleAutomation, listModuleAutomationProposals, startModuleAutomation, testModuleAutomation,
  type ModuleAdvice, type ModuleAutomationProposal,
} from '@/lib/intelligence/client';
import type { ModuleCard } from '@/lib/intelligence/orchestrator-view';
import { sameModule, type MenuModule } from '@/lib/intelligence/simple-system';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { GeneratedAutomationDashboard } from '@/app/_components/ai-stack/generated-automation-dashboard';

import { SectionCard } from '../../_components/console-ui';
import { AutomationManageActions } from './AutomationManageActions';
import { ScheduleSelect } from './AutomationSchedule';
import { BackgroundJobMonitorCard } from './BackgroundJobMonitorCard';
import { ModuleAgentsHealth } from '../../system/_components/simple/ModuleAgentsHealth';
import { type AutomationSuggestion, createActivateAndRun, isAutomationSuggestion, runExistingRequirement } from '@/lib/intelligence/auto-create-automation';
import { AdvicePanel, ExistingAgentsPanel } from './ModuleUnderstanding';
import { useAutomationModules } from './useAutomationModules';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage } from '../../orchestration/_components/useOrchestration';

const STATUS_LABEL: Record<ModuleAutomationProposal['status'], string> = {
  proposed: 'Proposed (not tested)', rejected: 'Did not pass validation', tested: 'Tested, waiting for approval', approved: 'Approved, not active yet', active: 'Active', paused: 'Paused', superseded: 'Replaced by a newer version',
};
const STATUS_CLASS: Record<ModuleAutomationProposal['status'], string> = {
  proposed: 'border-border bg-muted text-muted-foreground', rejected: 'border-destructive/40 bg-destructive/10 text-destructive',
  tested: 'border-amber-500/40 bg-amber-500/10 text-amber-800', approved: 'border-primary/40 bg-primary/10 text-primary', active: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700',
  paused: 'border-amber-500/40 bg-amber-500/10 text-amber-800', superseded: 'border-border bg-muted text-muted-foreground',
};
const STEPS = ['Select module', 'Describe the work', 'Analyze', 'Proposed agents', 'Test results', 'Approve', 'Activate'] as const;

/** Which of the seven steps are done, from what the server has actually returned. */
export function stepsDone(module: string, instruction: string, proposal: ModuleAutomationProposal | null): boolean[] {
  const ok = !!proposal && proposal.blueprint.mode === 'generate';
  return [
    !!module, instruction.trim().length >= 10, !!proposal, ok,
    !!proposal?.test?.passed, proposal?.status === 'approved' || proposal?.status === 'active', proposal?.status === 'active',
  ];
}

export function WizardStepper({ done }: { done: boolean[] }) {
  const current = done.findIndex((d) => !d);
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Steps">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === current ? 'step' : undefined} className={`flex items-center gap-1.5 ${done[i] ? 'text-emerald-700' : i === current ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
          <span className={`grid size-5 place-items-center rounded-full border text-[11px] ${done[i] ? 'border-emerald-500 bg-emerald-500/10' : i === current ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}>{done[i] ? '✓' : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** The three things a person actually does. The checks, tests and approvals happen by themselves behind step 3. */
export function SimpleSteps({ module, ready, running, finished }: { module: boolean; ready: boolean; running: boolean; finished: boolean }) {
  const items = [
    { n: 1, title: 'Choose a module', hint: 'Where the manual work happens today', done: module },
    { n: 2, title: 'Say what to automate', hint: 'In your own words, like telling a colleague', done: ready },
    { n: 3, title: 'Create & run', hint: 'We build, test and start it for you', done: finished },
  ];
  const current = items.findIndex((i) => !i.done);
  return (
    <ol className="grid gap-2 sm:grid-cols-3" aria-label="Steps">
      {items.map((it, i) => {
        const active = i === current;
        const tone = it.done ? 'border-emerald-500/40 bg-emerald-500/5' : active ? 'border-primary bg-primary/5' : 'border-border bg-background';
        const dot = it.done ? 'border-emerald-500 bg-emerald-500 text-white' : active ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground';
        return (
          <li key={it.n} aria-current={active ? 'step' : undefined} className={'flex items-start gap-3 rounded-lg border p-3 ' + tone}>
            <span className={'grid size-7 shrink-0 place-items-center rounded-full border text-sm font-semibold ' + dot}>
              {it.done ? '✓' : active && running && it.n === 3 ? <Loader2 className="size-4 animate-spin" /> : it.n}
            </span>
            <span className="min-w-0">
              <span className={'block text-sm font-medium ' + (active || it.done ? 'text-foreground' : 'text-muted-foreground')}>{it.title}</span>
              <span className="block text-xs text-muted-foreground">{it.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What the one click is doing right now: finished lines are ticked, the last one spins. */
export function AutoProgress({ steps, failed }: { steps: string[]; failed?: boolean }) {
  if (steps.length === 0) return null;
  return (
    <ol className="space-y-1 rounded-lg border border-border bg-muted/30 p-3 text-sm" role="status" aria-label="Progress">
      {steps.map((t, i) => {
        const last = i === steps.length - 1;
        return (
          <li key={i + t} className="flex items-center gap-2">
            {last && !failed ? <Loader2 className="size-4 shrink-0 animate-spin text-primary" /> : last && failed ? <XCircle className="size-4 shrink-0 text-destructive" /> : <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
            <span className={last ? 'font-medium text-foreground' : 'text-muted-foreground'}>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}

const EXAMPLE = 'Analyze this module’s existing manual workflow and implement the same functionality through sequential automation agents. The agents must read and process the actual module data and produce the same expected outputs as the manual workflow.';
const STARTED_KEY = 'modauto:started';
/** Ready sentences a first-time user can press instead of facing an empty box. */
const TRY_THESE = ['Show students absent 3 days in a row', 'List fees that are overdue', 'Show books not returned after the due date'];

/** For someone seeing this screen for the first time: what it is for, what to do, and what happens next. */
export function NewHereGuide() {
  return (
    <details open className="rounded-lg border border-border bg-muted/30 p-3 text-xs" aria-label="How to use this screen">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">New here? How this works</summary>
      <p className="mt-2 text-muted-foreground">Use this for work you check again and again by hand, such as finding absent students or overdue fees. The system then does that checking for you.</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-foreground">
        <li>Choose the module where you do that work today.</li>
        <li>Write what you want to find or do, in one plain sentence.</li>
        <li>Choose how often it should repeat, then press <b>Create &amp; run automatically</b>.</li>
      </ol>
      <p className="mt-2 text-muted-foreground"><b className="text-foreground">What happens next:</b> the result appears on this page. If it would change your data, it stops and asks you first. You can pause or delete it later under History.</p>
    </details>
  );
}
function startedIds(): Record<string, string> {
  try {
    const v = JSON.parse(window.localStorage.getItem(STARTED_KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch { return {}; }
}
function markStarted(id: string, status: string) {
  try {
    const cur = startedIds();
    cur[id] = status;
    window.localStorage.setItem(STARTED_KEY, JSON.stringify(cur));
  } catch { /* storage may be unavailable */ }
}

export function ModuleAutomationWizard({ preselect, menu, cards }: { preselect?: string | null; menu?: MenuModule[]; cards?: ModuleCard[] } = {}) {
  const context = readModuleWorkspaceSession();
  const { modules, error: moduleError } = useAutomationModules(menu, cards, { tools: true });
  const [module, setModule] = useState('');
  const [instruction, setInstruction] = useState('');
  const [scheduleMinutes, setScheduleMinutes] = useState<number | null>(null);
  const [proposal, setProposal] = useState<ModuleAutomationProposal | null>(null);
  const [recent, setRecent] = useState<ModuleAutomationProposal[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setError] = useState('');
  const error = localError || moduleError;
  const [started, setStarted] = useState<string | null>(null);
  const [advice, setAdvice] = useState<ModuleAdvice | null>(null);
  const [completedNotice, setCompletedNotice] = useState<{ id: string; label: string } | null>(null);
  /** What was just asked and ran: shown with its output until the next requirement is started. */
  const [result, setResult] = useState<{ id: string; module: string; label: string; instruction: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [autoSteps, setAutoSteps] = useState<string[]>([]);
  const [autoFailed, setAutoFailed] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [autoNote, setAutoNote] = useState('');
  const [suggestion, setSuggestion] = useState<AutomationSuggestion | null>(null);

  const loadRecent = useCallback(async () => {
    const list = await listModuleAutomationProposals(readModuleWorkspaceSession()).catch(() => []);
    setRecent(Array.isArray(list) ? list : []);
  }, []);
  useEffect(() => { void loadRecent(); }, [loadRecent]);

  // Arriving from a module card: pick that module once the choices are known.
  useEffect(() => {
    const hit = preselect && !module ? modules.find((m) => sameModule(preselect, m.label, m.module)) : null;
    if (hit) choose(hit.module);
  }, [preselect, modules]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = useCallback(async (label: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const selected = modules.find((m) => m.module === module);

  const card = selected ? (cards ?? []).find((c) => sameModule(selected.label, c.key, c.label)) ?? null : null;

  /** Studying a module reads and describes it only. Choosing a module with no agents does it at once; the proposal comes after the user picks an instruction. */
  function study(value: string) {
    void act('advise', async () => { setAdvice(await adviseModuleAutomation(context, { module: value })); });
  }

  function choose(value: string) {
    setModule(value);
    setProposal(null);
    setStarted(null);
    setAdvice(null);
    setCompletedNotice(null);
    setResult(null);
    const m = modules.find((x) => x.module === value);
    if (value && m && !m.has_agents) study(value);
  }

  function viewProposal(p: ModuleAutomationProposal) {
    const modOption = modules.find((m) => sameModule(m.label, p.module) || sameModule(m.module, p.module));
    setCompletedNotice(null);
    setError('');
    setAdvice(null);
    setModule(modOption?.module ?? p.module);
    setInstruction(p.blueprint?.instruction ?? '');
    setProposal(p);
    setStarted(startedIds()[p.id] ?? (p.status === 'active' ? 'active' : null));
  }

  /**
   * One click: analyze → isolated test → approve → activate → run, stopping at the first step that does not pass and saying why.
   * The click is the administrator's approval of the PROPOSAL. A run that would change data still stops at its own approval gate
   * and waits for the exact draft to be approved (module's AI Stack → Automations), so nothing is changed unseen.
   */
  async function createAndRun(extendOf?: string) {
    await act('auto', async () => {
      setStarted(null); setCompletedNotice(null); setResult(null); setAutoNote(''); setSuggestion(null); setAutoSteps([]); setAutoFailed(false);
      let done;
      try {
        done = await createActivateAndRun(context, { module, instruction, extendOf, ...(scheduleMinutes ? { scheduleMinutes } : {}) }, {
          onStep: (t) => setAutoSteps((cur) => (cur[cur.length - 1] === t ? cur : [...cur, t])),
          onProposal: (x) => { setProposal(x); void loadRecent(); },
        });
      } catch (e) {
        // The module already has something for this: ask the person, do not build a second agent set.
        if (isAutomationSuggestion(e)) { setSuggestion(e); setProposal(null); setAutoSteps([]); return; }
        setAutoFailed(true);
        throw e;
      }
      const { proposal: p, runStatus } = done;
      markStarted(p.id, runStatus);
      void loadRecent();
      setResult({ id: p.id, module: p.module, label: p.module === module ? (selected?.label ?? p.module.replace(/_/g, ' ')) : p.module.replace(/_/g, ' '), instruction: instruction.trim() });
      if (runStatus === 'completed') {
        setCompletedNotice({ id: p.id, label: selected?.label ?? p.module.replace(/_/g, ' ') });
        closeProposal();
      } else if (runStatus === 'awaiting_approval') {
        setStarted(runStatus);
        setAutoNote(`${p.id} is active and has prepared its work. It changes data, so it is waiting for you to approve the exact draft: open this module's AI Stack → Automations.`);
      } else {
        setStarted(runStatus);
        setAutoNote(`${p.id} is active; the run ended as “${runStatus.replace(/_/g, ' ')}”. See the run log in the module's AI Stack → Automations.`);
      }
    });
  }

  function closeProposal() {
    setProposal(null);
    setStarted(null);
    setAdvice(null);
    setModule('');
    setInstruction('');
  }

  return (
    <div className="space-y-4">
    <SectionCard title="Create automation for a module" description="Pick a module, describe the manual work in your own words, and press one button. We build the agents, test them safely and run them on your data. Anything that would change your data waits for your approval first.">
      <div className="space-y-4">
        <NewHereGuide />
        <SimpleSteps module={!!module || !!completedNotice} ready={!!completedNotice || (!!module && instruction.trim().length >= 10)} running={busy === 'auto'} finished={!!completedNotice || started === 'completed' || proposal?.status === 'active'} />
        <div className="grid gap-3 md:grid-cols-[16rem_1fr]">
          <label className="text-xs font-medium text-foreground">
            Step 1 · Which module?
            <select value={module} onChange={(e) => choose(e.target.value)} className="mt-1 h-9 w-full rounded border border-border bg-background px-2 text-sm">
              <option value="">Select a module…</option>
              {[...new Set(modules.map((m) => m.group ?? ''))].map((g) => {
                const opts = modules.filter((m) => (m.group ?? '') === g).map((m) => <option key={m.module} value={m.module} disabled={m.disabled}>{m.label}{m.disabled ? ' (no school data to work on)' : m.has_agents ? ` (${m.agents.length} agent${m.agents.length === 1 ? '' : 's'})` : ' (no agents yet)'}</option>);
                return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
              })}
            </select>

          </label>
          <label className="text-xs font-medium text-foreground">
            Step 2 · What work should the agent do for you?
            <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={3} maxLength={2000} placeholder={EXAMPLE} className="mt-1 w-full rounded border border-border bg-background p-2 text-sm font-normal" />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Example: “Show students absent 3 days in a row”. Write at least 10 characters.</span>
            <button type="button" className="mt-1 text-xs font-normal underline" onClick={() => setInstruction(EXAMPLE)}>Not sure? Use the standard instruction</button>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 font-normal text-muted-foreground">
              Or try:
              {TRY_THESE.map((t) => <button key={t} type="button" className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-foreground hover:bg-muted" onClick={() => setInstruction(t)}>{t}</button>)}
            </span>
          </label>
        </div>

        {selected && selected.has_agents && card && <ExistingAgentsPanel card={card} label={selected.label} />}
        {selected && selected.has_agents && !card && <p className="text-xs text-muted-foreground">Already automated by: {selected.agents.map((x) => x.name).join(', ')}. These are reused, never duplicated.</p>}
        {selected && selected.has_agents && !advice && (
          <button type="button" disabled={busy !== null} onClick={() => study(module)} className="h-8 rounded border border-border bg-background px-3 text-xs font-medium hover:bg-muted disabled:opacity-50">Study this module’s data and suggest more automation</button>
        )}
        {busy === 'advise' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Reading this module’s screens and tables…</p>}
        {advice && <AdvicePanel advice={advice} onPick={(p) => setInstruction(p)} />}

        <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
          <p className="text-xs font-medium text-foreground">Step 3 · Create &amp; run</p>
          <ScheduleSelect value={scheduleMinutes} onChange={setScheduleMinutes} disabled={busy !== null} />
          {!scheduleMinutes && <p className="text-xs text-amber-800">It will run once now and not again. Pick a time above if it should keep running.</p>}
          {(!module || instruction.trim().length < 10) && <p className="text-xs text-muted-foreground">To turn the button on: {!module ? 'choose a module in step 1' : 'write at least 10 characters in step 2'}.</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!module || instruction.trim().length < 10 || busy !== null}
              onClick={() => void createAndRun(undefined)}
              className="inline-flex h-10 items-center gap-2 rounded bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-50"
              title="Checks what the module already has, builds and tests the agents, activates them and runs them once."
            >
              {busy === 'auto' ? <Loader2 className="size-4 animate-spin" /> : <PlayCircle className="size-4" />} Create &amp; run automatically
            </button>
            <button type="button" className="text-xs text-muted-foreground underline hover:text-foreground" onClick={() => setShowSteps((v) => !v)}>
              {showSteps ? 'Hide manual steps' : 'I want to review each step myself'}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">If this module already has an agent for the same work, we will tell you and reuse it. We never build the same thing twice.</p>
          {showSteps && (
            <button
              type="button"
              disabled={!module || instruction.trim().length < 10 || busy !== null}
              onClick={() => void act('analyze', async () => {
                setStarted(null); setCompletedNotice(null);
                const created = await analyzeModuleForAutomation(context, { module, instruction: instruction.trim() });
                setProposal(created);
                void loadRecent();
              })}
              className="inline-flex h-9 items-center gap-2 rounded border border-border bg-background px-4 text-sm disabled:opacity-50"
            >
              {busy === 'analyze' ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />} Analyze the module (then test, approve and start one by one)
            </button>
          )}
        </div>
        {(busy === 'auto' || autoFailed) && <AutoProgress steps={autoSteps} failed={autoFailed} />}

        {autoNote && <Notice tone="info">{autoNote}</Notice>}
        {suggestion && (() => {
          const m = suggestion.match;
          const auto = m.automation;
          const paused = auto?.status === 'paused';
          return (
            <section aria-label="This module already has automation" className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
              {m.kind === 'covered' ? (
                <>
                  <p className="font-medium text-foreground">This is already done — no new agent is needed.</p>
                  <p className="text-xs text-muted-foreground">{auto?.id} already does: <b>{m.job?.title}</b>. Run it to get the result.</p>
                </>
              ) : (
                <>
                  <p className="font-medium text-foreground">This module already has an automation ({auto?.id}). Add this requirement to it instead of building another.</p>
                  <ul className="list-disc pl-5 text-xs text-muted-foreground">
                    {(m.jobs ?? []).map((j) => <li key={j.id}>Already does: {j.title}</li>)}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    {(m.shared_tables ?? []).length > 0 ? `Both work on ${(m.shared_tables ?? []).join(', ')}. ` : ''}One set of agents will do both, tested together. What it already does is not changed.
                  </p>
                </>
              )}
              {paused && <p className="text-xs text-amber-800">It is paused. Resume it in this module&apos;s AI Stack → Automations first.</p>}
              <div className="flex flex-wrap gap-2">
                {m.kind === 'covered' ? (
                  <button type="button" disabled={busy !== null || paused || !auto} className="inline-flex h-8 items-center rounded bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
                    onClick={() => void act('auto', async () => {
                      const status = await runExistingRequirement(context, String(auto?.id), m.job?.id);
                      setSuggestion(null);
                      setAutoNote(status === 'awaiting_approval' ? `${auto?.id} prepared its work and waits for you to approve the exact draft in this module's AI Stack → Automations.` : `${auto?.id} ran (${status.replace(/_/g, ' ')}). See the dashboard and run log in this module's AI Stack → Automations.`);
                      void loadRecent();
                    })}>
                    Run the existing automation
                  </button>
                ) : (
                  <button type="button" disabled={busy !== null || paused || !auto} className="inline-flex h-8 items-center rounded bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
                    onClick={() => void createAndRun(auto?.id)}>
                    Add to the existing automation &amp; run
                  </button>
                )}
                <button type="button" className="inline-flex h-8 items-center rounded border border-border bg-background px-3 text-xs font-medium hover:bg-muted" onClick={() => setSuggestion(null)}>Dismiss</button>
              </div>
            </section>
          );
        })()}
        {error && <Notice>{error}</Notice>}

        {completedNotice && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-900">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
              <span><b>{completedNotice.id}</b> ({completedNotice.label}) is created and has run once. What happened is shown below.</span>
            </p>
            <button type="button" className="rounded border border-emerald-600/30 bg-white px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-50" onClick={() => setCompletedNotice(null)}>Dismiss</button>
          </div>
        )}

        {proposal && (
          <ProposalView proposal={proposal} busy={busy} started={started}
            onClose={closeProposal}
            onTest={() => void act('test', async () => { const u = await testModuleAutomation(context, proposal.id); setProposal(u); void loadRecent(); })}
            onApprove={() => void act('approve', async () => { const u = await approveModuleAutomation(context, proposal.id); setProposal(u); void loadRecent(); })}
            onActivate={() => void act('activate', async () => { const u = scheduleMinutes ? await activateModuleAutomation(context, proposal.id, scheduleMinutes) : await activateModuleAutomation(context, proposal.id); setProposal(u); void loadRecent(); })}
            onStart={() => void act('start', async () => {
              const r = await startModuleAutomation(context, proposal.id);
              const runStatus = String(r.run?.status ?? 'completed');
              markStarted(proposal.id, runStatus);
              if (runStatus === 'completed') {
                const modLabel = selected?.label ?? proposal.module.replace(/_/g, ' ');
                setCompletedNotice({ id: proposal.id, label: modLabel });
                closeProposal();
              } else {
                setStarted(runStatus);
              }
              void loadRecent();
            })}
          />
        )}

        {result && (
          <section aria-label="Result of your requirement" className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your requirement · {result.label}</p>
            <p className="text-xs text-muted-foreground">Automation {result.id}. You can switch it off or delete it under History below.</p>
            <GeneratedAutomationDashboard module={result.module} />
          </section>
        )}

        {recent.length > 0 && (() => {
          const runMap = startedIds();
          return (
            <section aria-label="Automation history" className="space-y-2 rounded-lg border border-dashed border-border bg-muted/20 p-3 text-sm">
              <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left">
                <span>
                  <span className="font-medium text-foreground">History ({recent.length})</span>
                  <span className="block text-xs text-muted-foreground">Automations created earlier. Active ones keep running in their module&apos;s AI Stack.</span>
                </span>
                <span className="text-xs underline">{showHistory ? 'Hide' : 'Show'}</span>
              </button>
              {showHistory && <ul className="space-y-1.5">
                {recent.slice(0, 20).map((p) => {
                  const ranStatus = runMap[p.id];
                  const isDone = p.status === 'active';
                  const isCurrent = proposal?.id === p.id;
                  const modLabel = modules.find((m) => sameModule(m.label, p.module) || sameModule(m.module, p.module))?.label ?? p.module.replace(/_/g, ' ');
                  return (
                    <li key={p.id} className={`flex flex-wrap items-center gap-2 rounded-md px-2.5 py-1.5 text-xs ${isDone ? 'border border-emerald-500/30 bg-emerald-500/10' : 'hover:bg-muted/40'}`}>
                      {isDone && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden />}
                      <b className={isDone ? 'text-emerald-950' : undefined}>{p.id}</b>
                      <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] font-medium capitalize">{modLabel}</span>
                      <span className={`min-w-0 flex-1 truncate ${isDone ? 'text-emerald-900/80' : 'text-muted-foreground'}`}>{p.blueprint?.instruction ?? ''}</span>
                      <span className={`rounded px-1.5 py-0.5 font-medium ${isDone ? 'bg-emerald-500/20 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>
                        {isDone ? (ranStatus ? `active · ${ranStatus}` : 'active') : STATUS_LABEL[p.status]}
                      </span>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => viewProposal(p)}
                        className="inline-flex h-7 items-center rounded border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                      >
                        {isCurrent ? 'Viewing' : (isDone ? 'View' : 'Open')}
                      </button>
                      <AutomationManageActions proposal={p} disabled={busy !== null} onChanged={async () => { if (proposal?.id === p.id) setProposal(null); await loadRecent(); }} />
                    </li>
                  );
                })}
              </ul>}
            </section>
          );
        })()}
      </div>
    </SectionCard>
    {/* Not shown twice: a watcher just created is already in the result above. Remounts so a new one appears without a reload. */}
    {result?.module !== 'system_health' && <BackgroundJobMonitorCard key={`${proposal?.id ?? ''}-${proposal?.status ?? ''}`} />}
    {cards && <ModuleAgentsHealth cards={cards} menu={menu} />}
    </div>
  );
}

/** The proposal exactly as the server returned it. Presentational only: it decides nothing and marks nothing active by itself. */
export function ProposalView({ proposal, busy, started, onClose, onTest, onApprove, onActivate, onStart }: {
  proposal: ModuleAutomationProposal;
  busy: string | null;
  started: string | null;
  onClose?: () => void;
  onTest: () => void;
  onApprove: () => void;
  onActivate: () => void;
  onStart: () => void;
}) {
  const bp = proposal.blueprint;
  const canTest = proposal.validation.valid && bp.mode === 'generate' && proposal.status !== 'active';
  return (
    <div className="space-y-4 border-t border-border pt-4" aria-label="Proposed automation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Proposal for {proposal.module}</h3>
          <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${STATUS_CLASS[proposal.status]}`}>{STATUS_LABEL[proposal.status]}</span>
          <span className="text-xs text-muted-foreground">{proposal.id}</span>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="inline-flex h-7 items-center rounded border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted">
            Close
          </button>
        )}
      </div>

      <div className="rounded border border-border bg-muted/30 p-3 text-xs">
        <p className="font-semibold text-foreground">What the analysis found in this module</p>
        <p className="mt-1 text-muted-foreground">
          {proposal.analysis.routes_found} route(s) across {proposal.analysis.controllers.length} controller(s): {proposal.analysis.manual_workflow.views} screen/read action(s) and {proposal.analysis.manual_workflow.mutations} that change data.
          {proposal.analysis.tenant_isolated ? ' Every table is separated per institute.' : ' Some tables are not separated per institute; agents only use the ones that are.'}
        </p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {proposal.analysis.tables.slice(0, 24).map((t) => (
            <li key={t.name} className="rounded border border-border bg-background px-1.5 py-0.5">{t.name} <span className="text-muted-foreground">· {t.access.replace('_', '/')}{t.tenant_column ? '' : ' · no institute column'}</span></li>
          ))}
        </ul>
        {proposal.analysis.unresolved_tables.length > 0 && <p className="mt-1 text-muted-foreground">Mentioned in code but not in the database (ignored): {proposal.analysis.unresolved_tables.join(', ')}</p>}
      </div>

      {bp.mode === 'reuse_existing' && (
        <Notice tone="info">
          This module already has automation that covers your request, so nothing new was generated: {bp.reused_agents.map((a) => `${a.name} (${a.agent_key})`).join(', ')}. Existing agents are listed in <Link href="/ai/system?tab=live" className="underline">Live execution</Link>.
        </Notice>
      )}
      {bp.mode === 'blocked' && <Notice>{bp.notes.join(' ')}</Notice>}

      {(proposal.analysis.existing_agents.length > 0 || bp.reused_agents.length > 0) && (
        <ul className="space-y-1 text-xs" aria-label="Existing agents of this module">
          {proposal.analysis.existing_agents.map((e) => {
            const reused = bp.reused_agents.some((r) => r.agent_key === e.agent_key);
            return (
              <li key={e.agent_key} className="flex items-center gap-2 rounded border border-border bg-background px-2 py-1">
                <span className="font-medium text-foreground">{e.name}</span>
                <span className={`rounded border px-1.5 py-0.5 ${reused ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>{reused ? 'Reused (existing)' : 'Existing'}</span>
              </li>
            );
          })}
        </ul>
      )}
      {bp.agents.length > 0 && (
        <ol className="space-y-2" aria-label="Proposed agent sequence">
          {bp.agents.map((a, i) => (
            <li key={a.key} className="rounded border border-border bg-background p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm">{i + 1}. {a.name}</span>
                <span className={`rounded border px-1.5 py-0.5 font-medium ${proposal.status === 'active' ? STATUS_CLASS.active : proposal.status === 'approved' ? STATUS_CLASS.approved : 'border-border bg-muted text-muted-foreground'}`}>
                  {proposal.status === 'active' ? 'Active (registered)' : proposal.status === 'approved' ? 'Approved · not active yet' : 'Proposed · not active'}
                </span>
                <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">New</span>
                {a.approval && <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-amber-800"><ShieldCheck className="size-3" /> Waits for your approval</span>}
              </div>
              <p className="mt-1 text-muted-foreground">{a.responsibility}</p>
              <p className="mt-1 text-muted-foreground">
                {a.reads.length > 0 && <>Reads: <b className="text-foreground">{a.reads.join(', ')}</b>. </>}
                {a.writes.length > 0 && <>Writes: <b className="text-foreground">{a.writes.join(', ')}</b>. </>}
                {a.requires.length > 0 && <>Receives from the previous agent: {a.requires.join(', ')}. </>}
                Passes on: {a.produces.join(', ')}. If it fails: {a.on_failure === 'ask_user' ? 'asks you' : 'retries within a limit, then asks you'}.
              </p>
            </li>
          ))}
        </ol>
      )}
      {bp.notes.length > 0 && bp.mode === 'generate' && bp.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}

      <div>
        <p className="text-xs font-semibold text-foreground">Validation (before anything runs)</p>
        <ul className="mt-1 space-y-0.5 text-xs">
          {proposal.validation.checks.map((c) => (
            <li key={c.check} className="flex items-start gap-1.5">
              {c.passed ? <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-600" aria-label="passed" /> : <XCircle className="mt-0.5 size-3.5 text-destructive" aria-label="failed" />}
              <span><b className="text-foreground">{c.check.replace(/_/g, ' ')}:</b> <span className="text-muted-foreground">{c.detail}</span></span>
            </li>
          ))}
        </ul>
      </div>

      {proposal.test && (
        <div>
          <p className="text-xs font-semibold text-foreground">Isolated test results {proposal.test.passed ? '— all passed' : '— some failed'}</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {proposal.test.scenarios.map((s) => (
              <li key={s.scenario} className="flex items-start gap-1.5">
                {s.passed ? <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-600" aria-label="passed" /> : <XCircle className="mt-0.5 size-3.5 text-destructive" aria-label="failed" />}
                <span><b className="text-foreground">{s.scenario.replace(/_/g, ' ')}:</b> <span className="text-muted-foreground">{s.detail}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-muted-foreground">{proposal.test.isolation}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {canTest && proposal.status !== 'approved' && (
          <button type="button" disabled={busy !== null} onClick={() => onTest()} className="inline-flex h-9 items-center gap-2 rounded border border-border px-4 text-sm disabled:opacity-50">
            {busy === 'test' ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} 4 · Run isolated tests
          </button>
        )}
        {proposal.status === 'tested' && bp.agents.length > 0 && (
          <p className="basis-full text-xs text-muted-foreground">Approving registers exactly these {bp.agents.length} agents{bp.output_target ? ` and lets them store an approved draft in ${bp.output_target.table}` : ''}. They stay inactive until you press Register.</p>
        )}
        {proposal.status === 'tested' && (
          <button type="button" disabled={busy !== null} onClick={() => onApprove()} className="inline-flex h-9 items-center gap-2 rounded bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50">
            {busy === 'approve' ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} 6 · Approve this exact proposal
          </button>
        )}
        {proposal.status === 'approved' && (
          <button type="button" disabled={busy !== null} onClick={() => onActivate()} className="inline-flex h-9 items-center gap-2 rounded bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50">
            {busy === 'activate' ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} 6 · Register the agents
          </button>
        )}
        {proposal.status === 'active' && (
          <button type="button" disabled={busy !== null} onClick={() => onStart()} className="inline-flex h-9 items-center gap-2 rounded bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50">
            {busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : <PlayCircle className="size-4" />} 7 · Start the automation
          </button>
        )}
      </div>
      {started && (
        <Notice tone="info">
          The run ended with status “{started.replace(/_/g, ' ')}”. Follow its agents, outputs and any approval it is waiting for in <Link href="/ai/system?tab=live" className="underline">Live execution</Link>; it is listed there with the module’s other automation.
        </Notice>
      )}
    </div>
  );
}
