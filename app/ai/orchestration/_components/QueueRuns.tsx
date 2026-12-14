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
import { looksLikeTestEntry, modulesOf, planHint, progressOf, purposeOf, queueResult, requestTitle, runResult, runningFor, tasksOf, type Result, type RunTask } from './run-view';
import { errorMessage, type OrchestrationData, type RunSummary } from './useOrchestration';

const queueHealth = (s: string) => (s === 'completed' ? 'active' : s === 'failed' ? 'failing' : s === 'running' ? 'running' : 'idle');
// A queued or cancelled request has no run to be "stalled"; only a started run that stopped moving is.
const runHealth = (s?: string) =>
  s === 'completed' ? 'active' : s === 'failed' ? 'failing' : s === 'running' ? 'running' : s === 'pending' || s === 'queued' ? 'queued' : s === 'cancelled' ? 'cancelled' : 'stalled';


const TONE: Record<Result['tone'], string> = { ok: 'text-emerald-700', bad: 'text-destructive', wait: 'text-muted-foreground' };
const TASK_COLOUR = (s: string) => (s === 'completed' ? 'text-emerald-700' : ['failed', 'unavailable', 'error'].includes(s) ? 'text-destructive' : s === 'awaiting_approval' ? 'text-amber-600' : 'text-muted-foreground');

/** Module chips and the agents of a plan, each with how it ended. Shown only when the request has a plan. */
function PlanFacts({ tasks, status = '', tiny = false }: { tasks: RunTask[]; status?: string; tiny?: boolean }) {
  if (!tasks.length) return <p className="text-xs text-muted-foreground"><span className="font-medium">Module and agents:</span> {planHint(status, false, tiny)}</p>;
  return (
    <div className="space-y-1 text-xs">
      <p>
        <span className="text-muted-foreground">Module: </span>
        {modulesOf(tasks).map((m) => (
          <span key={m} className="mr-1 rounded bg-muted px-1.5 py-0.5 font-medium">{m}</span>
        ))}
        <span className="ml-1 text-muted-foreground">{progressOf(tasks)}</span>
      </p>
      <p>
        <span className="text-muted-foreground">Agents: </span>
        {tasks.map((t, i) => (
          <span key={`${t.agent_key}-${i}`} className="mr-2 whitespace-nowrap">
            {t.agent_name} <span className={TASK_COLOUR(t.status)}>({t.status.replace('_', ' ')})</span>
          </span>
        ))}
      </p>
    </div>
  );
}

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
          {data.queue.items.filter((q) => looksLikeTestEntry(q.request)).length > 0 && (
            <p className="w-full rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs text-amber-800">
              {data.queue.items.filter((q) => looksLikeTestEntry(q.request)).length} entr{data.queue.items.filter((q) => looksLikeTestEntry(q.request)).length === 1 ? 'y has' : 'ies have'} only a letter or two as text (for example “q”, “x”, “z”). They are test entries, not real school work. Waiting ones can be cancelled; finished and failed ones stay as history.
            </p>
          )}
          <p className="text-xs text-muted-foreground">{counts || 'Queue is empty: nobody has submitted a request yet. Agents run on their own schedules and do not use this queue. Submitting a request above creates a ticket here, which then becomes a run.'}</p>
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
            {data.queue.items.map((q) => {
              const linked = data.runs.find((r) => r.run_reference === q.run_reference);
              const outcome = queueResult(q, linked);
              const heading = requestTitle(q.request);
              const running = q.status === 'running' ? runningFor(q.started_at ?? q.submitted_at) : null;
              return (
                <li key={q.ticket} className="space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge health={queueHealth(q.status)} />
                    <span className="min-w-0 flex-1 font-medium">{heading.title}</span>
                    <span className="text-xs text-muted-foreground">Submitted {when(q.submitted_at)}</span>
                  </div>
                  {heading.note && <p className="text-xs text-amber-700">{heading.note}</p>}
                  <PlanFacts tasks={tasksOf(linked)} status={q.status} tiny={looksLikeTestEntry(q.request)} />
                  <p className={`text-xs ${TONE[outcome.tone]}`}>
                    <span className="font-medium">Result:</span> {outcome.text}
                  </p>
                  {running && (
                    <p className={`text-xs ${running.stuck ? 'text-destructive' : 'text-muted-foreground'}`}>
                      Running for {running.text}.
                      {running.stuck && ' A normal run ends within about 15 minutes, so this is probably stuck. The supervisor re-queues stuck runs while the timer is on; open the run to see where it stopped.'}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>Reference {q.ticket}</span>
                    {q.run_reference && (
                      <button type="button" className="underline" onClick={() => setOpenRun(q.run_reference)}>
                        view run
                      </button>
                    )}
                    {q.status === 'queued' && (
                      <button type="button" className="text-destructive underline" onClick={() => void cancel(q)}>
                        cancel
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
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
            {data.runs.map((r: RunSummary) => {
              const tasks = tasksOf(r);
              const outcome = runResult(r);
              return (
                <li key={r.run_reference}>
                  <button
                    type="button"
                    onClick={() => setOpenRun(r.run_reference)}
                    className="block w-full space-y-1 px-3 py-2 text-left hover:bg-muted/50"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge health={runHealth(r.status)} />
                      <span className="min-w-0 flex-1 font-medium">{purposeOf(r, data.queue.items)}</span>
                      <span className="text-xs text-muted-foreground">
                        {when(r.started_at)}
                        {typeof r.duration_ms === 'number' ? ` · ${(r.duration_ms / 1000).toFixed(1)} s` : ''}
                      </span>
                    </span>
                    <PlanFacts tasks={tasks} />
                    <span className={`block text-xs ${TONE[outcome.tone]}`}>
                      <span className="font-medium">Result:</span> {outcome.text}
                    </span>
                    <span className="block text-xs text-muted-foreground">Run {r.run_reference}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
