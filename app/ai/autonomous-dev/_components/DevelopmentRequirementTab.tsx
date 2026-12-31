'use client';

/**
 * Development Requirements: pick any sidebar module, describe the change in plain words, and the development agents analyse that
 * module, plan, implement and test. This screen only relays and displays what the server reports; success is shown only when the
 * server says Done AND a testing task completed (see dev-requirement.ts). The change is made in the requirement's sandbox
 * workspace and reaches the live module through the approval-gated commit/pull request, which this screen also shows.
 */

import { useCallback, useEffect, useState, type FormEvent, type ReactElement } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';

import { autonomousDev as api, type DevGitPlan, type DevGitPublished, type DevLiveApplied, type DevLiveChanges, type DevMigrationRan, type DevMigrations, type DevProgress, type DevRow } from '@/lib/intelligence/client';
import { MIN_REQUIREMENT, mentionedModules, outcomeOf, requirementBody, requirementTitle, stagesOf, type StageState } from '@/lib/intelligence/dev-requirement';
import { isFinished, nextAction } from '@/lib/intelligence/dev-workflow';
import type { ModuleCard } from '@/lib/intelligence/orchestrator-view';
import type { MenuModule } from '@/lib/intelligence/simple-system';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage } from '../../orchestration/_components/useOrchestration';
import { ChangeReview, LivePreview, PushSteps, FlowSteps, addedTextHints, previewPathFor } from './ChangeReview';
import { useAutomationModules } from './useAutomationModules';

const btn = 'inline-flex h-9 items-center gap-1.5 rounded border border-border bg-background px-3 text-sm font-medium hover:bg-muted disabled:opacity-50';
const primary = 'inline-flex h-9 items-center gap-1.5 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50';

const ICON: Record<StageState, ReactElement> = {
  waiting: <Circle className="size-4 text-muted-foreground" aria-hidden />,
  active: <Loader2 className="size-4 animate-spin text-primary" aria-hidden />,
  done: <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />,
  failed: <XCircle className="size-4 text-destructive" aria-hidden />,
};

const REMEMBER_KEY = 'dev-requirement:current';
/** Requirements already pushed live: highlighted in green in "Recent requirements" and opened in view mode. */
const LIVE_KEY = 'dev-requirement:live';
/** Fresh-test cutoff: requirements with an id up to this one (earlier trial runs) are not listed. Nothing is deleted. */
const HIDE_UP_TO_NUMBER = 0;
const referenceNumber = (r: DevRow) => Number(/(\d+)\s*$/.exec(String(r.reference ?? ''))?.[1] ?? Infinity);
function liveIds(): number[] {
  try { const v = JSON.parse(window.localStorage.getItem(LIVE_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : []; } catch { return []; }
}
function markLive(id: number) {
  try { window.localStorage.setItem(LIVE_KEY, JSON.stringify([...new Set([...liveIds(), id])].slice(-500))); } catch { /* storage may be unavailable */ }
}

export function DevelopmentRequirementTab({ menu, cards, preselect }: { menu?: MenuModule[]; cards?: ModuleCard[]; preselect?: string | null }) {
  const ctx = readModuleWorkspaceSession();
  const { modules, error: moduleError } = useAutomationModules(menu, cards);
  const [moduleKey, setModuleKey] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reqId, setReqId] = useState<number | null>(null);
  const [progress, setProgress] = useState<DevProgress | null>(null);
  const [tasks, setTasks] = useState<DevRow[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<{ label: string; href?: string } | null>(null);
  const [live, setLive] = useState<DevLiveChanges | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [mig, setMig] = useState<DevMigrations | null>(null);
  const [migPicked, setMigPicked] = useState<string[]>([]);
  const [migRan, setMigRan] = useState<DevMigrationRan | null>(null);
  const [applied, setApplied] = useState<DevLiveApplied | null>(null);
  const [git, setGit] = useState<DevGitPlan | null>(null);
  const [recent, setRecent] = useState<DevRow[]>([]);
  const [pushed, setPushed] = useState<DevGitPublished | null>(null);
  const [approved, setApproved] = useState(false);
  const [sourceKey, setSourceKey] = useState('');
  const [confirming, setConfirming] = useState<{ sourceKey: string } | null>(null);
  const [justPushed, setJustPushed] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [completedNotice, setCompletedNotice] = useState<{ reference: string; label: string } | null>(null);

  const selected = modules.find((m) => m.module === moduleKey) ?? modules.find((m) => preselect && m.label === preselect && !moduleKey) ?? null;
  const source = modules.find((m) => m.module === sourceKey && m.module !== selected?.module) ?? null;
  const mentioned = selected ? mentionedModules(text, modules, selected, source) : [];
  const tooShort = text.trim().length < MIN_REQUIREMENT;

  const load = useCallback(async (id: number) => {
    const [p, t] = await Promise.all([api.requirementProgress(ctx, id), api.requirementTasks(ctx, id)]);
    setProgress(p); setTasks(t); setAnswers(p.questions.map(() => ''));
    if (p.phase === 'done') {
      // The sandbox is finished: list what it changed against the real files, so the administrator can apply it.
      const l = await api.liveChanges(ctx, id).catch(() => null);
      setLive(l); setPicked((l?.files ?? []).filter((f) => !f.blocked).map((f) => f.path));
      const mg = await api.migrations(ctx, id).catch(() => null);
      setMig(mg); setMigPicked((mg?.migrations ?? []).filter((m) => !m.blocked).map((m) => m.path));
      setGit(await api.publishPreview(ctx, id).catch(() => null));
    } else if (['executing', 'awaiting_approval', 'blocked'].includes(p.phase)) {
      // Show the code as soon as some is written, without waiting for the tests.
      setLive(await api.liveChanges(ctx, id).catch(() => null)); setPicked([]);
    } else {
      setLive(null);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A refresh must not lose the requirement being followed: remember it in this browser and reopen it from the server.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(REMEMBER_KEY) ?? 'null') as { id: number; label: string; href?: string } | null;
      if (saved && Number.isInteger(saved.id)) {
        setReqId(saved.id); setSubmitted({ label: saved.label, href: saved.href });
        void load(saved.id).catch(() => { window.localStorage.removeItem(REMEMBER_KEY); setReqId(null); setSubmitted(null); });
      }
    } catch { /* a damaged note is ignored */ }
  }, [load]);
  useEffect(() => {
    if (reqId && submitted) {
      try { window.localStorage.setItem(REMEMBER_KEY, JSON.stringify({ id: reqId, label: submitted.label, href: submitted.href })); } catch { /* storage may be unavailable */ }
    }
  }, [reqId, submitted]);

  const loadRecent = useCallback(async () => {
    const page = await api.listRequirements(ctx, { per_page: 10 + HIDE_UP_TO_NUMBER }).catch(() => null);
    setRecent((page?.items ?? []).filter((r) => referenceNumber(r) > HIDE_UP_TO_NUMBER).slice(0, 8));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadRecent(); }, [loadRecent, reqId, progress?.phase]);

  // The page to open for this requirement: the screen that was changed, else the module's own link when it is a real path.
  const openPath = previewPathFor(live?.files ?? [], submitted?.href);

  // Every changed repository is already pushed (even if an earlier attempt failed and a retry worked): record it, show success, and clear the active run panel after finishing the final push.
  const changedRepos = (git?.repositories ?? []).filter((r) => r.files.length > 0);
  const allSent = changedRepos.length > 0 && changedRepos.every((r) => r.done);
  const resetActive = useCallback(() => {
    setReqId(null); setProgress(null); setTasks([]); setAnswers([]); setSubmitted(null);
    setLive(null); setPicked([]); setMig(null); setMigPicked([]); setMigRan(null);
    setApplied(null); setGit(null); setPushed(null); setApproved(false); setJustPushed(false);
    try { window.localStorage.removeItem(REMEMBER_KEY); } catch { /* storage may be unavailable */ }
  }, []);
  useEffect(() => {
    if (!allSent || !reqId) return;
    markLive(reqId);
    if (justPushed) {
      setCompletedNotice({ reference: String(progress?.requirement.reference ?? `#${reqId}`), label: submitted?.label ?? 'module' });
      setModuleKey(''); setSourceKey(''); setText('');
      resetActive();
    }
    void loadRecent();
  }, [allSent, reqId, justPushed, progress?.requirement.reference, submitted?.label, resetActive, loadRecent]);

  /** Reopen an earlier requirement (for example to apply it, commit it, or view a completed run). */
  function reopen(row: DevRow) {
    const title = String(row.title ?? '');
    const label = /^\[([^\]←]+?)\s*(?:←[^\]]*)?\]/.exec(title)?.[1]?.trim() ?? 'module';
    const mod = modules.find((m) => m.label === label);
    setCompletedNotice(null);
    setJustPushed(false);
    setLive(null); setMig(null); setGit(null); setApplied(null); setMigRan(null); setPushed(null); setApproved(false);
    setReqId(row.id); setSubmitted({ label, href: mod?.href });
    void act('open', async () => { await load(row.id); });
  }

  const act = useCallback(async (label: string, work: () => Promise<void>) => {
    setBusy(label); setError('');
    try { await work(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }, []);

  /** A chosen or named source module means two modules are involved: show the roles and wait for a yes before anything is created. */
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected || tooShort) return;
    if (source || mentioned.length > 0) { setConfirming({ sourceKey: source?.module ?? mentioned[0].module }); return; }
    void create(null);
  }

  function create(src: typeof source) {
    if (!selected) return;
    setConfirming(null);
    setCompletedNotice(null);
    setJustPushed(false);
    void act('submit', async () => {
      // The server builds the seed from the module's real files and files the requirement under its own project and repository.
      const row = await api.createModuleRequirement(ctx, {
        title: requirementTitle(selected, text, src), body: requirementBody(selected, text, src),
        target: { module: selected.module, label: selected.label, href: selected.href }, source: src ? { module: src.module, label: src.label, href: src.href } : null,
      });
      setReqId(row.id); setSubmitted({ label: selected.label, href: selected.href });
      await api.startRequirement(ctx, row.id);
      await load(row.id);
    });
  }

  const run = (label: string, call: () => Promise<unknown>) => void act(label, async () => { await call(); if (reqId) await load(reqId); });

  const outcome = outcomeOf(progress, tasks, submitted?.label ?? 'selected');
  const next = progress ? nextAction(progress.phase) : null;
  const stages = stagesOf(progress, tasks);

  return (
    <SectionCard title="Development requirements" description="Choose a module, describe what to add or change, and the development agents study that module, plan the change, build it and test it. You approve the plan and the final change.">
      <div className="space-y-5">
        {(error || moduleError) && <Notice>{error || moduleError}</Notice>}

        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-[16rem_1fr]">
            <label className="text-xs font-medium text-foreground">
              1 · Module
              <select value={selected?.module ?? ''} onChange={(e) => setModuleKey(e.target.value)} className="mt-1 h-9 w-full rounded border border-border bg-background px-2 text-sm">
                <option value="">Choose a module…</option>
                {[...new Set(modules.map((m) => m.group ?? ''))].map((g) => {
                  const opts = modules.filter((m) => (m.group ?? '') === g).map((m) => <option key={m.module} value={m.module}>{m.label}</option>);
                  return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
                })}
              </select>
              <span className="mt-3 block">Source module <span className="font-normal text-muted-foreground">(optional)</span></span>
              <select value={sourceKey} onChange={(e) => setSourceKey(e.target.value)} className="mt-1 h-9 w-full rounded border border-border bg-background px-2 text-sm">
                <option value="">None: change only the module</option>
                {[...new Set(modules.map((m) => m.group ?? ''))].map((g) => {
                  const opts = modules.filter((m) => (m.group ?? '') === g && m.module !== selected?.module).map((m) => <option key={m.module} value={m.module}>{m.label}</option>);
                  return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
                })}
              </select>
              <span className="mt-1 block text-[11px] font-normal text-muted-foreground">Use when a field or operation should be reused from another existing module.</span>
            </label>
            <label className="text-xs font-medium text-foreground">
              2 · What should be added or changed{selected ? ` in ${selected.label}` : ''}?
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={2000} placeholder="Example: Add an Edit option to the Add Inward list and an extra field on the form, saved with the record."
                className="mt-1 w-full rounded border border-border bg-background p-2 text-sm font-normal" />
              <span className="text-[11px] font-normal text-muted-foreground">{text.trim().length}/2000 · at least {MIN_REQUIREMENT} characters</span>
            </label>
          </div>
          <button className={primary} disabled={!selected || tooShort || !!busy || (!!reqId && !isFinished(progress?.phase ?? 'draft'))}>
            {busy === 'submit' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowRight className="size-4" aria-hidden />} Submit requirement
          </button>
        </form>

        {confirming && selected && (() => {
          const src = modules.find((m) => m.module === confirming.sourceKey) ?? null;
          return (
            <section aria-label="Confirm modules" className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
              <h3 className="font-semibold text-foreground">Confirm the modules before the agents start</h3>
              <p>Changes will be made in <b>{selected.label}</b> (target).</p>
              <label className="block text-xs font-medium">Reuse from (source, never changed)
                <select value={confirming.sourceKey} onChange={(e) => setConfirming({ sourceKey: e.target.value })} className="mt-1 h-9 w-full max-w-sm rounded border border-border bg-background px-2 text-sm">
                  <option value="">No source module</option>
                  {modules.filter((m) => m.module !== selected.module).map((m) => <option key={m.module} value={m.module}>{m.label}</option>)}
                </select>
              </label>
              {!source && mentioned.length > 0 && <p className="text-xs text-muted-foreground">Your text also names: {mentioned.map((m) => m.label).join(', ')}.</p>}
              <p className="text-xs text-muted-foreground">The agents then write a plan. Nothing is built until you approve that plan, and any database change is described in it first.</p>
              <div className="flex gap-2">
                <button type="button" className={primary} disabled={!!busy} onClick={() => { setSourceKey(confirming.sourceKey); create(src); }}>Confirm and submit</button>
                <button type="button" className={btn} onClick={() => setConfirming(null)}>Back</button>
              </div>
            </section>
          );
        })()}

        {completedNotice && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-900">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
              <span><b>{completedNotice.reference}</b> ({completedNotice.label}) completed successfully! All changes are tested, applied, and pushed to git. You can view it anytime from History.</span>
            </p>
            <button type="button" className={btn} onClick={() => setCompletedNotice(null)}>Dismiss</button>
          </div>
        )}

        {recent.length > 0 && (
          <button type="button" className={btn} aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? 'Hide history' : `History (${recent.length})`}
          </button>
        )}

        {showHistory && recent.length > 0 && (() => {
          const pushedIds = liveIds();
          return (
            <section aria-label="Requirement history" className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="font-medium text-foreground">History</p>
              <ul className="space-y-1.5">
                {recent.map((r) => {
                  const status = String(r.status ?? '');
                  const isCompleted = status === 'done' || pushedIds.includes(r.id);
                  const isPushed = pushedIds.includes(r.id);
                  return (
                    <li key={r.id} className={`flex flex-wrap items-center gap-2 rounded-md px-2.5 py-1.5 text-xs ${isCompleted ? 'border border-emerald-500/30 bg-emerald-500/10' : 'hover:bg-muted/40'}`}>
                      {isCompleted && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden />}
                      <b className={isCompleted ? 'text-emerald-950' : undefined}>{String(r.reference ?? r.id)}</b>
                      <span className={`min-w-0 flex-1 truncate ${isCompleted ? 'text-emerald-900/80' : 'text-muted-foreground'}`}>{String(r.title ?? '').slice(0, 90)}</span>
                      <span className={`rounded px-1.5 py-0.5 font-medium ${isCompleted ? 'bg-emerald-500/20 text-emerald-800' : 'bg-muted'}`}>
                        {isPushed ? 'completed & pushed' : status}
                      </span>
                      <button type="button" className={btn} disabled={!!busy} onClick={() => { setShowHistory(false); reopen(r); }}>
                        {r.id === reqId ? 'Refresh' : (isCompleted ? 'View' : 'Open')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })()}

        {reqId && progress && (
          <section aria-label="Implementation progress" className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{progress.requirement.reference} · {submitted?.label}</h3>
              <div className="flex items-center gap-2">
                <button type="button" className={btn} disabled={!!busy} onClick={() => run('refresh', async () => undefined)}>Refresh</button>
                {(allSent || isFinished(progress.phase)) && (
                  <button type="button" className={btn} disabled={!!busy} onClick={resetActive}>Close</button>
                )}
              </div>
            </div>

            {allSent && (
              <div role="status" className="flex items-center gap-2 rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-medium text-emerald-900">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
                <span>All steps completed successfully! Changes are tested, applied, and pushed to your git branch(es).</span>
              </div>
            )}

            <ol className="space-y-2">
              {stages.map((s) => (
                <li key={s.key} className="flex items-start gap-2 text-sm">
                  {ICON[s.state]}
                  <span><span className="font-medium text-foreground">{s.label}</span> <span className="text-xs text-muted-foreground">— {s.detail}</span></span>
                </li>
              ))}
            </ol>

            {busy && busy !== 'submit' && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Working…</p>}

            {next?.kind === 'clarify' && (
              <form onSubmit={(e) => { e.preventDefault(); run('clarify', () => api.answerClarifications(ctx, reqId, answers)); }} className="space-y-2">
                {progress.questions.map((q, i) => (
                  <label key={i} className="block text-xs font-medium">{q}
                    <input value={answers[i] ?? ''} required maxLength={1000} onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))} className="mt-1 h-9 w-full rounded border border-border bg-background px-2 text-sm" />
                  </label>
                ))}
                <button className={primary} disabled={!!busy}>Send answers</button>
              </form>
            )}

            {progress.pending_approvals.map((a) => (
              <div key={a.id} className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
                <p className="text-foreground"><b>{a.kind.replace('_', ' ')}:</b> {a.summary}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className={primary} disabled={!!busy} onClick={() => run('approve', async () => {
                    await api.decideApproval(ctx, a.id, 'approve');
                    // The last decision is what the run was waiting for, so carry on without a second click.
                    if (progress.pending_approvals.length === 1) await api.advanceRequirement(ctx, reqId);
                  })}>{progress.pending_approvals.length === 1 ? 'Approve and continue' : 'Approve'}</button>
                  <button type="button" className={btn} disabled={!!busy} onClick={() => run('reject', () => api.decideApproval(ctx, a.id, 'reject'))}>Reject</button>
                </div>
              </div>
            ))}

            {next && ['start', 'advance'].includes(next.kind) && progress.pending_approvals.length === 0 && (
              <button type="button" className={primary} disabled={!!busy} onClick={() => run('advance', () => (next.kind === 'start' ? api.startRequirement(ctx, reqId) : api.advanceRequirement(ctx, reqId)))}>Continue the run</button>
            )}
            {next?.kind === 'fix' && progress.pending_approvals.length === 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={primary} disabled={!!busy} onClick={() => run('advance', () => api.advanceRequirement(ctx, reqId))}>Retry the failed step</button>
                <span className="text-xs text-muted-foreground">If the AI provider was busy (503), wait a few minutes and try again.</span>
              </div>
            )}
            {next?.kind === 'decide' && progress.pending_approvals.length > 0 && <p className="text-xs text-muted-foreground">After you decide, continue the run.</p>}
            {next?.kind === 'decide' && progress.pending_approvals.length > 0 && (
              <button type="button" className={btn} disabled={!!busy} onClick={() => run('advance', () => api.advanceRequirement(ctx, reqId))}>Continue the run</button>
            )}

            {outcome.kind === 'verified' && (
              <div role="status" className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-900">
                <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4" aria-hidden /> Sandbox build finished and its tests passed</p>
                <p className="mt-1">{outcome.text}</p>
                {openPath !== '/' && <a href={openPath} target="_blank" rel="noreferrer" className={`${primary} mt-2`}>Open {submitted?.label ?? 'the module'} page <ArrowRight className="size-4" aria-hidden /></a>}
                    {!applied && !allSent && <p className="mt-1 text-xs">This opens the page as it is now. The change shows there only after you press Run below.</p>}
              </div>
            )}
            {outcome.kind === 'incomplete' && (
              <div role="alert" className="rounded border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <p className="flex items-center gap-2 font-medium text-destructive"><AlertTriangle className="size-4" aria-hidden /> Not complete</p>
                <p className="mt-1 text-foreground">{outcome.text}</p>
                {outcome.issues.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{outcome.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
              </div>
            )}
            {progress.phase === 'done' && mig && mig.migrations.length > 0 && (
              <div className="space-y-2 rounded border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                <p className="font-medium text-foreground">Database changes (run these first, then apply the files)</p>
                <p className="text-xs text-amber-800">{mig.warning}</p>
                <ul className="space-y-2">
                  {mig.migrations.map((m) => (
                    <li key={m.path} className="rounded border border-border bg-background p-2 text-xs">
                      <label className="flex items-start gap-2">
                        <input type="checkbox" disabled={m.blocked || !!migRan} checked={migPicked.includes(m.path)} onChange={(e) => setMigPicked((p) => (e.target.checked ? [...p, m.path] : p.filter((x) => x !== m.path)))} />
                        <span><b>{m.path}</b>{m.tables.length > 0 && <> · tables: {m.tables.join(', ')}</>}{m.columns.length > 0 && <> · adds: {m.columns.join(', ')}</>}{m.blocked && <span className="text-destructive"> · not run: {m.reason}</span>}</span>
                      </label>
                      <details className="mt-1"><summary className="cursor-pointer text-muted-foreground">Show the migration</summary><pre className="mt-1 max-h-64 overflow-auto rounded bg-muted/40 p-2">{m.source}</pre></details>
                    </li>
                  ))}
                </ul>
                {!mig.enabled && <p className="text-xs text-amber-700">Running migrations is switched off on the server (AI_DEV_PILOT_MIGRATE and AI_DEV_PILOT_LIVE_APPLY).</p>}
                {migRan ? (
                  <div role="status" className="rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-xs text-emerald-900">
                    <p className="font-medium">Database updated: {migRan.ran.map((r) => r.path).join(', ')}</p>
                    <p>{migRan.undo_hint}</p>
                  </div>
                ) : (
                  <button type="button" className={primary} disabled={!!busy || !mig.enabled || migPicked.length === 0}
                    onClick={() => { if (window.confirm('This changes the shared database by adding the columns/tables shown. The structure of each affected table is saved first. Continue?')) void act('migrate', async () => { setMigRan(await api.applyMigrations(ctx, reqId, migPicked)); }); }}>
                    Run the selected migration on the database
                  </button>
                )}
              </div>
            )}
            {progress.phase !== 'done' && live?.preview && live.files.length > 0 && (
              <div className="space-y-2 rounded border border-border p-3 text-sm">
                <p className="font-medium text-foreground">Code written so far</p>
                <p className="text-xs text-muted-foreground">The tests have not passed yet, so nothing can be applied. The code may still change.</p>
                <ChangeReview preview files={live.files} picked={[]} locked={false} onToggle={() => {}} />
              </div>
            )}
            {progress.phase === 'done' && live && (
              <div className="space-y-2 rounded border border-border p-3 text-sm">
                <p className="font-medium text-foreground">Changes made in the sandbox</p>
                <FlowSteps applied={!!applied || allSent} approved={approved || allSent} pushed={allSent} />
                {live.files.length === 0 && <p className="text-xs text-muted-foreground">The sandbox holds no change compared with its starting copy.</p>}
                <ChangeReview files={live.files} picked={picked} locked={!!applied} onToggle={(path, on) => setPicked((p) => (on ? [...p, path] : p.filter((x) => x !== path)))}
                  result={live.files.length > 0 ? (
                    <LivePreview key={`${reqId ?? 0}:${previewPathFor(live.files, submitted?.href)}`} initialUrl={previewPathFor(live.files, submitted?.href)} backendOnly={live.files.every((f) => f.repo === 'backend')}
                      asked={String(progress.requirement.title ?? '').replace(/^\[[^\]]*\]\s*/, '').slice(0, 300)} hints={addedTextHints(live.files)}
                      ready={!!applied} running={busy === 'apply'} canRun={!busy && live.live_apply_enabled && picked.length > 0}
                      onRun={() => { if (window.confirm(`Run this change on this machine? ${picked.length} file(s) are written into your local project (the old versions are backed up first). Nothing is committed or pushed.`)) void act('apply', async () => { setApplied(await api.applyLive(ctx, reqId, picked)); setGit(await api.publishPreview(ctx, reqId).catch(() => null)); }); }}
                      approved={approved} onApprove={() => setApproved(true)} onReject={() => setError('Not approved. Nothing was sent. Restore the backup shown above, or submit a new requirement describing what is wrong.')} />
                  ) : null} />
                {!live.live_apply_enabled && live.files.length > 0 && <p className="text-xs text-amber-700">Writing to the live application is switched off on the server (AI_DEV_PILOT_LIVE_APPLY). Turn it on to apply.</p>}
                {applied ? (
                  <div role="status" className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-900">
                    <p className="font-medium">Written to the live {submitted?.label} files: {applied.applied.join(', ')}</p>
                    <p className="text-xs">{applied.restore_hint}</p>
                    {applied.type_check && applied.type_check.status !== 'none' && (
                      <p className="text-xs">TypeScript check: {applied.type_check.status === 'passed' ? 'passed, the frontend file compiles.' : `not run (${applied.type_check.reason ?? 'unknown'}). Run npm run build before you deploy.`}</p>
                    )}
                    <p className="mt-1 text-xs">The sandbox tests passed, but they do not check real database records. Open the module and check the change yourself. Frontend (Next.js) files are not compiled by those tests: if any were changed, open the screen and make sure it builds.</p>
                    {openPath !== '/' && <a href={openPath} target="_blank" rel="noreferrer" className={`${primary} mt-2`}>Open {submitted?.label ?? 'the module'} page <ArrowRight className="size-4" aria-hidden /></a>}
                  </div>
                ) : null}
              </div>
            )}
            {progress.phase === 'done' && git && (
              <div className="space-y-2 rounded border border-border p-3 text-sm">
                <p className="font-medium text-foreground">Send the tested change to your git branch</p>
                {!git.repositories.some((r) => r.files.length > 0) && <p className="text-xs text-muted-foreground">Nothing to send yet. Press Run above, check the screen, approve it; then Commit and push appears here.</p>}
                <PushSteps git={git} pushed={pushed} busy={busy} locked={!!applied && !approved}
                  onPush={(kind) => {
                    const name = git.repositories.find((r) => r.kind === kind);
                    if (!reqId || !window.confirm(`Commit these files and push them to ${name?.name ?? kind}: ${name?.branch ?? 'your branch'}? Nothing else is committed.`)) return;
                    void act(`publish-${kind}`, async () => {
                      try {
                        setJustPushed(true);
                        const res = await api.publishToGit(ctx, reqId, kind);
                        setPushed((prev) => ({ repositories: [...(prev?.repositories ?? []).filter((x) => !res.repositories.some((y) => y.name === x.name)), ...res.repositories] }));
                      } finally { setGit(await api.publishPreview(ctx, reqId).catch(() => null)); }
                    });
                  }} />
                {!git.enabled && git.repositories.some((r) => r.files.length > 0) && <p className="text-xs text-amber-700">Committing to git is switched off on the server (AI_DEV_PILOT_GIT_PUBLISH). Turn it on to send.</p>}
              </div>
            )}
            {outcome.kind === 'needs_you' && <Notice tone="info">{outcome.text}</Notice>}
          </section>
        )}
      </div>
    </SectionCard>
  );
}
