'use client';

/**
 * Requirements: the LangGraph.js workflow. A person writes a requirement; the Development Manager classifies it, the
 * Requirement Analyst writes acceptance criteria, the Task Planner breaks it into tickets, and the graph then STOPS
 * until a person approves or rejects. Nothing is built from here; approval only records the decision.
 */

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';

import {
  answerRequirement,
  decideRequirement,
  getRequirement,
  recordRequirement,
  startRequirement,
  type RequirementStatus,
  type RequirementView,
} from '@/lib/intelligence/requirements';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { errorMessage } from './useOrchestration';
import { Notice } from './ui';

const STEPS = [
  { node: 'manager', label: 'Development Manager', hint: 'classifies the requirement' },
  { node: 'analyst', label: 'Requirement Analyst', hint: 'writes acceptance criteria' },
  { node: 'planner', label: 'Task Planner', hint: 'breaks it into tickets' },
  { node: 'approval', label: 'Human approval', hint: 'a person decides' },
] as const;

const STATUS_TEXT: Record<RequirementStatus, string> = {
  running: 'Running',
  awaiting_clarification: 'Waiting for your answers',
  awaiting_approval: 'Waiting for your approval',
  approved: 'Approved',
  rejected: 'Rejected',
  failed: 'Failed',
};

const STORAGE_KEY = 'orch.requirement.last';

export function RequirementPanel() {
  const [text, setText] = useState('');
  const [view, setView] = useState<RequirementView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState('');
  const [note, setNote] = useState('');
  const [openId, setOpenId] = useState('');
  const [reopening, setReopening] = useState(false);

  const ctx = () => readModuleWorkspaceSession();

  const run = useCallback(async (label: string, fn: () => Promise<RequirementView>) => {
    setBusy(label);
    setError('');
    try {
      const next = await fn();
      setView(next);
      try { localStorage.setItem(STORAGE_KEY, next.task_id); } catch { /* storage may be blocked */ }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, []);

  // Reopen the last requirement so a refresh does not lose a task that is waiting for a decision.
  useEffect(() => {
    let id: string | null = null;
    try { id = localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
    if (id) {
      setReopening(true);
      void run('load', () => getRequirement(readModuleWorkspaceSession(), id!)).finally(() => setReopening(false));
    }
  }, [run]);

  const reached = new Set((view?.trace ?? []).map((t) => t.node));
  const stepState = (node: string) => {
    if (view?.status === 'failed' && !reached.has(node) && STEPS.findIndex((s) => s.node === node) === [...STEPS].findIndex((s) => !reached.has(s.node))) return 'failed';
    if (reached.has(node)) return 'done';
    if (node === 'approval' && view?.status === 'awaiting_approval') return 'waiting';
    return 'todo';
  };

  return (
    <div className="space-y-4">
      <section className="rounded border border-border p-3">
        <h2 className="text-sm font-medium text-foreground">New requirement</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Write what you want built, in plain words. Three agents will analyse it and plan tickets, then wait for you. Nothing is built or changed.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={8000}
          rows={4}
          aria-label="Requirement"
          placeholder="Example: Show parents the fees that are due on their dashboard, with a pay-now button."
          className="mt-2 w-full rounded border border-border bg-background px-2 py-1 text-sm"
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            disabled={busy !== null || text.trim().length < 10}
            onClick={() => void run('start', () => startRequirement(ctx(), text.trim(), 'console'))}
            className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
          >
            {busy === 'start' && <Loader2 className="size-4 animate-spin" />} Analyse requirement
          </button>
          {busy === 'start' && <span className="text-xs text-muted-foreground">The agents are working; this can take up to a minute.</span>}
          {text.trim().length > 0 && text.trim().length < 10 && <span className="text-xs text-muted-foreground">At least 10 characters.</span>}
        </div>
      </section>

      {reopening && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Reopening your last requirement…</p>}

      <section className="flex flex-wrap items-center gap-2 text-xs">
        <label htmlFor="open-req" className="text-muted-foreground">Open an earlier requirement by id</label>
        <input id="open-req" value={openId} onChange={(e) => setOpenId(e.target.value)} placeholder="REQ-…" className="rounded border border-border bg-background px-2 py-1 font-mono" />
        <button type="button" disabled={busy !== null || !openId.trim()} onClick={() => void run('load', () => getRequirement(ctx(), openId.trim()))} className="rounded border border-border px-2 py-1 hover:bg-muted disabled:opacity-50">Open</button>
      </section>

      {error && <Notice>{error}</Notice>}

      {view && (
        <section className="space-y-3 rounded border border-border p-3" aria-label="Requirement progress">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">
              {STATUS_TEXT[view.status]} <span className="ml-2 font-mono text-xs text-muted-foreground">{view.task_id}</span>
            </p>
            <button type="button" disabled={busy !== null} onClick={() => void run('load', () => getRequirement(ctx(), view.task_id))} className="rounded border border-border px-2 py-1 text-xs hover:bg-muted">
              Refresh
            </button>
          </div>

          <ol className="grid gap-2 sm:grid-cols-4">
            {STEPS.map((s) => {
              const st = stepState(s.node);
              const cls = st === 'done' ? 'border-emerald-500/40 bg-emerald-500/10' : st === 'waiting' ? 'border-amber-500/40 bg-amber-500/10' : st === 'failed' ? 'border-destructive/40 bg-destructive/10' : 'border-border bg-muted/30';
              return (
                <li key={s.node} className={`rounded border p-2 text-xs ${cls}`}>
                  <p className="font-medium text-foreground">{s.label}</p>
                  <p className="text-muted-foreground">{s.hint}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">{st === 'todo' ? 'not reached' : st}</p>
                </li>
              );
            })}
          </ol>

          {view.error && <Notice>{view.error}</Notice>}

          {view.classification && (
            <p className="text-xs text-muted-foreground">
              Classified as <b className="text-foreground">{view.classification.type}</b>, complexity <b className="text-foreground">{view.classification.complexity}</b>, risk{' '}
              <b className="text-foreground">{view.classification.risk}</b>.
            </p>
          )}

          {view.status === 'awaiting_clarification' && (
            <div className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <p className="font-medium text-foreground">The Development Manager needs more detail</p>
              <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                {(view.pending?.questions ?? []).map((q) => <li key={q}>{q}</li>)}
              </ul>
              <textarea value={answers} onChange={(e) => setAnswers(e.target.value)} rows={3} maxLength={4000} aria-label="Your answers" className="mt-2 w-full rounded border border-border bg-background px-2 py-1 text-sm" />
              <button type="button" disabled={busy !== null || !answers.trim()} onClick={() => void run('answer', () => answerRequirement(ctx(), view.task_id, answers.trim()))} className="mt-2 inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
                {busy === 'answer' && <Loader2 className="size-3.5 animate-spin" />} Send answers
              </button>
            </div>
          )}

          {!!view.acceptance_criteria?.length && (
            <div>
              <h3 className="text-xs font-medium text-foreground">Acceptance criteria</h3>
              <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{view.acceptance_criteria.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}

          {!!view.tickets?.length && (
            <div className="overflow-x-auto">
              <h3 className="text-xs font-medium text-foreground">Planned tickets</h3>
              <table className="mt-1 w-full text-left text-xs">
                <thead className="text-muted-foreground"><tr><th className="py-1 pr-2">Id</th><th className="pr-2">Title</th><th className="pr-2">Type</th><th className="pr-2">Hours</th><th>After</th></tr></thead>
                <tbody>
                  {view.tickets.map((t) => (
                    <tr key={t.id} className="border-t border-border align-top">
                      <td className="py-1 pr-2 font-mono">{t.id}</td>
                      <td className="pr-2"><span className="font-medium text-foreground">{t.title}</span><br /><span className="text-muted-foreground">{t.description}</span></td>
                      <td className="pr-2">{t.type}</td>
                      <td className="pr-2">{t.estimate_hours}</td>
                      <td>{t.depends_on.join(', ') || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view.status === 'approved' && (
            view.recorded ? (
              <p className="text-xs text-emerald-700">Saved: this approved plan is kept in your institute&apos;s audit ledger. No ticket was created elsewhere and no work has started.</p>
            ) : (
              <div className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                <p className="text-foreground">Approved, but not saved to the audit ledger yet.{view.record_error ? ` ${view.record_error}` : ''}</p>
                <button type="button" disabled={busy !== null} onClick={() => void run('record', () => recordRequirement(ctx(), view.task_id))} className="mt-1 inline-flex items-center gap-1 rounded border border-border px-2 py-1 disabled:opacity-50">
                  {busy === 'record' && <Loader2 className="size-3.5 animate-spin" />} Save now
                </button>
              </div>
            )
          )}

          {view.status === 'awaiting_approval' && (
            <div role="group" aria-label="Approval" className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <p className="font-medium text-foreground">Approve this plan?</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {view.pending?.summary?.tickets ?? view.tickets?.length ?? 0} tickets, about {view.pending?.summary?.total_estimate_hours ?? 0} hours. Approving records your decision; it does not start any coding.
              </p>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Note" placeholder="Note (optional)" className="mt-2 w-full rounded border border-border bg-background px-2 py-1 text-xs" />
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={busy !== null} onClick={() => void run('approve', () => decideRequirement(ctx(), view.task_id, 'approve', note.trim() || undefined))} className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-50">
                  {busy === 'approve' ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Approve
                </button>
                <button type="button" disabled={busy !== null} onClick={() => void run('reject', () => decideRequirement(ctx(), view.task_id, 'reject', note.trim() || undefined))} className="inline-flex items-center gap-1 rounded border border-destructive/50 px-3 py-1 text-xs text-destructive disabled:opacity-50">
                  {busy === 'reject' ? <Loader2 className="size-3.5 animate-spin" /> : <XCircle className="size-3.5" />} Reject
                </button>
              </div>
            </div>
          )}

          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Step log ({view.trace.length})</summary>
            <ul className="mt-1 space-y-0.5 font-mono text-muted-foreground">
              {view.trace.map((t, i) => <li key={i}>{new Date(t.at).toLocaleTimeString()} {t.node}{t.note ? `: ${t.note}` : ''}</li>)}
            </ul>
          </details>
        </section>
      )}
    </div>
  );
}
