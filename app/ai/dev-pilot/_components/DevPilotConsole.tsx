'use client';

import { useCallback, useState } from 'react';
import { CheckCircle2, Loader2, Play, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

import OrchestrationProgress from '@/app/components/OrchestrationProgress';
import {
  decideDevPilotApproval,
  getDevPilotWorkspace,
  getOrchestrationRun,
  resumeOrchestrationRun,
  startDevPilot,
} from '@/lib/intelligence/client';
import { kindLabel, pendingApprovals, pilotPhase, type DevApproval } from '@/lib/intelligence/dev-pilot';
import { orchestrationFromRun } from '@/lib/intelligence/orchestration';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

const PHASE_TEXT: Record<ReturnType<typeof pilotPhase>, string> = {
  idle: 'Ready',
  running: 'Running',
  needs_approval: 'Waiting for your decision',
  ready_to_resume: 'Decision recorded: continue the run',
  done: 'Finished',
  failed: 'Stopped on a failure',
};

function message(cause: unknown): string {
  const text = cause instanceof Error ? cause.message : 'The request failed.';
  if (/switched off/i.test(text)) return 'Autonomous Development is switched off for this installation.';
  if (/\b403\b|administrators only/i.test(text)) return 'Autonomous Development is for administrators only.';
  return text;
}

export function DevPilotConsole() {
  const [requirement, setRequirement] = useState('');
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [run, setRun] = useState<Record<string, unknown> | null>(null);
  const [approvals, setApprovals] = useState<DevApproval[]>([]);
  const [audit, setAudit] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const phase = pilotPhase(run, approvals);
  const reference = typeof run?.run_reference === 'string' ? run.run_reference : null;

  const reload = useCallback(async (ws: string, ref: string | null) => {
    const context = readModuleWorkspaceSession();
    const [w, r] = await Promise.all([getDevPilotWorkspace(context, ws), ref ? getOrchestrationRun(context, ref) : null]);
    setApprovals(w.approvals);
    setAudit(w.audit ?? []);
    if (r) setRun(r.run);
  }, []);

  async function start() {
    if (busy || requirement.trim().length < 5) return;
    setBusy('start');
    setError('');
    try {
      const result = await startDevPilot(readModuleWorkspaceSession(), requirement.trim());
      setWorkspace(result.workspace);
      setRun(result.run);
      setApprovals(result.approvals);
      await reload(result.workspace, typeof result.run.run_reference === 'string' ? result.run.run_reference : null);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }

  async function decide(approval: DevApproval, decision: 'approve' | 'reject') {
    if (busy || !workspace) return;
    setBusy(approval.id);
    setError('');
    try {
      await decideDevPilotApproval(readModuleWorkspaceSession(), workspace, approval.id, decision, notes[approval.id]?.trim() || undefined);
      await reload(workspace, reference);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }

  async function resume() {
    if (busy || !workspace || !reference) return;
    setBusy('resume');
    setError('');
    try {
      const result = await resumeOrchestrationRun(readModuleWorkspaceSession(), reference);
      setRun(result.run);
      await reload(workspace, reference);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }

  const pending = pendingApprovals(approvals);
  const decided = approvals.filter((a) => a.status !== 'pending');
  const view = run ? orchestrationFromRun(run) : null;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <label htmlFor="dev-requirement" className="text-sm font-medium text-foreground">What should be built?</label>
        <textarea
          id="dev-requirement"
          value={requirement}
          onChange={(e) => setRequirement(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="e.g. Add multiply and divide to the Calculator class. Divide by zero must throw."
          className="mt-2 w-full rounded-md border border-border bg-background p-2 text-sm"
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={start}
            disabled={!!busy || requirement.trim().length < 5}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Start in sandbox
          </button>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" /> Isolated scratch repository · recorded GitHub only
          </span>
        </div>
      </section>

      {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

      {run ? (
        <section className="space-y-3" aria-label="Run status">
          <p className="text-sm text-foreground">
            <span className="font-medium" data-testid="pilot-phase">{PHASE_TEXT[phase]}</span>
            {workspace ? <span className="ml-2 text-xs text-muted-foreground">workspace {workspace}</span> : null}
          </p>

          {pending.length ? (
            <ul className="space-y-3" aria-label="Approvals waiting for you">
              {pending.map((a) => (
                <li key={a.id} className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3">
                  <p className="text-sm font-medium text-foreground">{kindLabel(a.kind)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{a.summary}</p>
                  {Object.keys(a.details ?? {}).length ? (
                    <pre className="mt-2 max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(a.details, null, 2)}</pre>
                  ) : null}
                  <input
                    aria-label={`Note for ${a.id}`}
                    value={notes[a.id] ?? ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                    maxLength={300}
                    placeholder="Optional note"
                    className="mt-2 w-full rounded-md border border-border bg-background p-1.5 text-sm"
                  />
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={!!busy} onClick={() => decide(a, 'approve')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-sm text-white disabled:opacity-50">
                      <CheckCircle2 className="size-4" /> Approve
                    </button>
                    <button type="button" disabled={!!busy} onClick={() => decide(a, 'reject')}
                      className="inline-flex items-center gap-1 rounded-md bg-destructive px-3 py-1 text-sm text-white disabled:opacity-50">
                      <XCircle className="size-4" /> Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {phase === 'ready_to_resume' ? (
            <button type="button" onClick={resume} disabled={!!busy}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
              {busy === 'resume' ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Continue the run
            </button>
          ) : null}

          {decided.length ? (
            <ul className="space-y-1 text-xs text-muted-foreground" aria-label="Decisions">
              {decided.map((a) => (
                <li key={a.id}>{kindLabel(a.kind)}: <strong>{a.status}</strong>{a.note ? ` (${a.note})` : ''}</li>
              ))}
            </ul>
          ) : null}

          {audit.length ? (
            <details className="rounded-lg border border-border bg-card p-3" data-testid="audit-trail">
              <summary className="cursor-pointer text-sm font-medium text-foreground">Audit trail ({audit.length} events)</summary>
              <ol className="mt-2 max-h-72 space-y-1 overflow-auto text-xs text-muted-foreground">
                {audit.map((e, i) => (
                  <li key={i}><span className="font-mono">{String(e.event ?? '')}</span>{e.at ? ` · ${String(e.at)}` : ''}</li>
                ))}
              </ol>
            </details>
          ) : null}

          {reference ? (
            <p className="text-xs text-muted-foreground">
              Run <span className="font-mono">{reference}</span> · full detail, checkpoints and graph sync:{' '}
              <a className="underline" href={`/ai/orchestration?view=queue&run=${encodeURIComponent(reference)}`}>open in AI Orchestration</a>
            </p>
          ) : null}

          {view ? <OrchestrationProgress key={`${view.status}-${view.tasks.length}-${view.tasks.map((t) => t.status).join('')}`} view={view} live={false} context={readModuleWorkspaceSession()} /> : null}
        </section>
      ) : null}
    </div>
  );
}
