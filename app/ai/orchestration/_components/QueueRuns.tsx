'use client';

import { useState } from 'react';
import { Loader2, Play, Send } from 'lucide-react';

import { cancelOrchestration, runOrchestrationQueue, submitOrchestration, type OrchestrationQueueItem } from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { SectionCard } from '../../_components/console-ui';
import { RunDetail } from './RunDetail';
import { StatusBar, queueTone } from './FlowViews';
import { Badge } from './ui';
import { when } from './modules';
import { errorMessage, type OrchestrationData, type RunSummary } from './useOrchestration';

const queueHealth = (s: string) => (s === 'completed' ? 'active' : s === 'failed' ? 'failing' : s === 'running' ? 'running' : 'idle');
// A queued or cancelled request has no run to be "stalled"; only a started run that stopped moving is.
const runHealth = (s?: string) =>
  s === 'completed' ? 'active' : s === 'failed' ? 'failing' : s === 'running' ? 'running' : s === 'pending' || s === 'queued' ? 'queued' : s === 'cancelled' ? 'cancelled' : 'stalled';

export function QueueRuns({
  data,
  openRun,
  setOpenRun,
  refresh,
}: {
  data: OrchestrationData;
  openRun: string | null;
  setOpenRun: (ref: string | null) => void;
  refresh: () => Promise<void>;
}) {
  const [request, setRequest] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [starting, setStarting] = useState(false);
  const [startedNote, setStartedNote] = useState('');

  // Administrators only: the server answers 403 for anyone else and errorMessage words it for a person.
  async function runNow() {
    setStarting(true);
    setActionError('');
    setStartedNote('');
    try {
      await runOrchestrationQueue(readModuleWorkspaceSession());
      setStartedNote('Run started. Queued requests begin within seconds; this list refreshes by itself.');
      await refresh();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setStarting(false);
    }
  }

  async function submit() {
    if (!request.trim()) return;
    setSubmitting(true);
    setActionError('');
    try {
      await submitOrchestration(readModuleWorkspaceSession(), { request: request.trim() });
      setRequest('');
      await refresh();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function cancel(item: OrchestrationQueueItem) {
    setActionError('');
    try {
      await cancelOrchestration(readModuleWorkspaceSession(), item.ticket);
      await refresh();
    } catch (cause) {
      setActionError(errorMessage(cause));
    }
  }

  const counts = Object.entries(data.queue.counts)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${k}`)
    .join(' · ');

  return (
    <div className="space-y-4">
      <SectionCard title="Queue" description="Requests waiting for, or being run by, the autonomous supervisor (checked every minute).">
        <div className="mb-3 flex gap-2">
          <label className="sr-only" htmlFor="orch-request">
            Request for the orchestrator
          </label>
          <input
            id="orch-request"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
            maxLength={2000}
            placeholder="Describe what the agents should work out, e.g. compare attendance with exam results"
            className="min-w-0 flex-1 rounded border border-border bg-background px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            disabled={submitting || !request.trim()}
            onClick={() => void submit()}
            className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Queue
          </button>
        </div>
        {actionError && <p role="alert" className="mb-2 text-sm text-destructive">{actionError}</p>}
        <p className="mb-2 text-xs text-muted-foreground">
          Queued items are picked up by the supervisor tick (ai:orchestrator-tick), not run immediately; expect up to a minute before one starts.
        </p>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <p className="text-xs text-muted-foreground">{counts || 'Queue is empty.'}</p>
          <button
            type="button"
            disabled={starting || !data.queue.items.some((q) => q.status === 'queued')}
            onClick={() => void runNow()}
            title="Administrators only: start the queued requests now instead of waiting for the scheduler"
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs disabled:opacity-50"
          >
            {starting ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />} Run now
          </button>
          {startedNote && <span className="text-xs text-emerald-600">{startedNote}</span>}
        </div>
        <div className="mb-3">
          <StatusBar
            caption="Requests by state"
            parts={['queued', 'running', 'completed', 'failed', 'cancelled'].map((s) => ({ label: s, value: data.queue.counts[s] ?? 0, tone: queueTone(s) }))}
          />
        </div>
        {data.queue.items.length > 0 && (
          <ul className="divide-y divide-border rounded border border-border text-sm">
            {data.queue.items.map((q) => (
              <li key={q.ticket} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Badge health={queueHealth(q.status)} />
                <span className="min-w-0 flex-1 truncate">{q.request}</span>
                <span className="text-xs text-muted-foreground">
                  {q.status}
                  {q.attempts ? ` · attempt ${q.attempts}` : ''} · {when(q.submitted_at)}
                </span>
                {q.run_reference && (
                  <button type="button" className="text-xs underline" onClick={() => setOpenRun(q.run_reference)}>
                    view run
                  </button>
                )}
                {q.status === 'queued' && (
                  <button type="button" className="text-xs text-destructive underline" onClick={() => void cancel(q)}>
                    cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Run history" description="Completed and in-flight orchestration runs.">
        {openRun && (
          <div className="mb-3">
            <RunDetail runReference={openRun} onClose={() => setOpenRun(null)} />
          </div>
        )}
        {data.runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No orchestration runs yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded border border-border text-sm">
            {data.runs.map((r: RunSummary) => (
              <li key={r.run_reference}>
                <button
                  type="button"
                  onClick={() => setOpenRun(r.run_reference)}
                  className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-muted/50"
                >
                  <Badge health={runHealth(r.status)} />
                  <span className="min-w-0 flex-1 truncate">{String(r.request || r.run_reference)}</span>
                  <span className="text-xs text-muted-foreground">
                    {String(r.task_count ?? 0)} task(s) · {when(r.started_at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
