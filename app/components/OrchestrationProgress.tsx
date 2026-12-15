'use client';

import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  GitBranch,
  Loader2,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  Save,
  SkipForward,
  XCircle,
} from 'lucide-react';
import {
  getOrchestrationRun,
  resumeOrchestrationRun,
  type IntelligenceContext,
} from '@/lib/intelligence/client';
import {
  orchestrationFromRun,
  taskCounts,
  type OrchestrationTaskStatus,
  type OrchestrationView,
} from '@/lib/intelligence/orchestration';

/**
 * The orchestrated run behind an answer, drawn from what the backend reported.
 *
 * Every row here comes from `view` — built from the streamed `orchestration` events and settled by the persisted
 * run record — or from a call to the real run/resume endpoints. There is no placeholder state: with no events and
 * no run reference, nothing renders at all.
 */

const STATUS_LABEL: Record<OrchestrationTaskStatus, string> = {
  pending: 'Waiting',
  dispatched: 'Queued',
  running: 'Running',
  retrying: 'Retrying',
  completed: 'Done',
  failed: 'Failed',
  timed_out: 'Timed out',
  blocked: 'Blocked',
  skipped: 'Skipped',
  awaiting_approval: 'Waiting for approval',
  awaiting_input: 'Waiting for your answer',
};

function StatusIcon({ status }: { status: OrchestrationTaskStatus }) {
  const cls = 'size-4 shrink-0';

  switch (status) {
    case 'completed':
      return <CheckCircle2 className={`${cls} text-emerald-600`} aria-hidden="true" />;
    case 'running':
    case 'dispatched':
      return <Loader2 className={`${cls} animate-spin text-blue-600`} aria-hidden="true" />;
    case 'retrying':
      return <RotateCcw className={`${cls} text-amber-600`} aria-hidden="true" />;
    case 'failed':
    case 'timed_out':
      return <XCircle className={`${cls} text-red-600`} aria-hidden="true" />;
    case 'awaiting_approval':
    case 'awaiting_input':
      return <PauseCircle className={`${cls} text-amber-600`} aria-hidden="true" />;
    case 'blocked':
      return <AlertCircle className={`${cls} text-amber-600`} aria-hidden="true" />;
    case 'skipped':
      return <SkipForward className={`${cls} text-gray-400`} aria-hidden="true" />;
    default:
      return <CircleDashed className={`${cls} text-gray-400`} aria-hidden="true" />;
  }
}

function seconds(ms: number | null): string {
  if (ms === null) return '';

  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

const RUN_LABEL: Record<OrchestrationView['status'], string> = {
  planning: 'Planning',
  running: 'Running',
  completed: 'Completed',
  partial: 'Partly finished',
  failed: 'Failed',
  awaiting_input: 'Waiting for you',
  awaiting_approval: 'Waiting for your approval',
  abandoned: 'Stopped',
};

/**
 * Tasks grouped by the wave they ran in. A task that never entered a wave (blocked behind a failure, or not reached
 * yet) still has to be drawn, so it gets its own group rather than vanishing.
 */
function taskGroups(view: OrchestrationView): Array<{ key: string; title: string; ids: string[] }> {
  if (!view.waves.length) return [{ key: 'all', title: 'Tasks', ids: view.tasks.map((t) => t.taskId) }];

  const scheduled = new Set(view.waves.flatMap((w) => w.taskIds));
  const groups = view.waves.map((w) => ({ key: `w${w.wave}`, title: `Step ${w.wave}${w.parallel ? ' · in parallel' : ''}`, ids: w.taskIds }));
  const rest = view.tasks.filter((t) => !scheduled.has(t.taskId)).map((t) => t.taskId);

  return rest.length ? [...groups, { key: 'unscheduled', title: 'Not run', ids: rest }] : groups;
}

export interface OrchestrationProgressProps {
  view: OrchestrationView;
  /** True while this turn is still streaming, so a run with no end yet reads as live. */
  live: boolean;
  context: IntelligenceContext;
}

export default function OrchestrationProgress({ view, live, context }: OrchestrationProgressProps) {
  // What the person has done to this run (resume / reload) replaces the streamed view; until then the stream drives it.
  const [override, setOverride] = useState<OrchestrationView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = override ?? view;

  // Open while it runs, and whenever it needs a person (stopped, failed or waiting); collapsed once it simply finished.
  // Only an explicit click overrides that.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? (live || shown.resumable || shown.status === 'awaiting_approval');

  const counts = taskCounts(shown);
  const ref = shown.runReference;
  const finished = ['completed', 'partial', 'failed', 'abandoned'].includes(shown.status);

  async function resume() {
    if (!ref || busy) return;
    setBusy(true);
    setError(null);

    try {
      const response = await resumeOrchestrationRun(context, ref);
      // The resume response is the run's persisted state; the usage comes from the run record.
      let usage: Record<string, unknown> | null = null;

      try {
        usage = (await getOrchestrationRun(context, ref)).usage ?? null;
      } catch {
        usage = null;
      }

      setOverride(orchestrationFromRun(response.run, usage));
      setToggled(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The run could not be resumed.');
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (!ref || busy) return;
    setBusy(true);
    setError(null);

    try {
      const loaded = await getOrchestrationRun(context, ref);

      setOverride(orchestrationFromRun(loaded.run, loaded.usage ?? null));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The run could not be loaded.');
    } finally {
      setBusy(false);
    }
  }

  const failedTasks = shown.tasks.filter((t) => ['failed', 'timed_out', 'blocked'].includes(t.status));
  const t0 = shown.timeline[0]?.at ?? 0;

  return (
    <section
      aria-label="Agent orchestration"
      className="mt-3 rounded-2xl border border-gray-200 bg-white/80 text-sm shadow-[0_4px_14px_rgba(15,23,42,0.05)]"
      data-testid="orchestration-progress"
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        aria-expanded={open}
        onClick={() => setToggled(!open)}
      >
        <GitBranch className="size-4 text-blue-600" aria-hidden="true" />
        <span className="font-semibold text-gray-800">Agent workflow</span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            shown.status === 'completed'
              ? 'bg-emerald-50 text-emerald-700'
              : shown.status === 'running' || shown.status === 'planning'
                ? 'bg-blue-50 text-blue-700'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          {RUN_LABEL[shown.status]}
        </span>
        <span className="ml-auto text-xs text-gray-500">
          {counts.done}/{counts.total} done
          {counts.failed ? ` · ${counts.failed} failed` : ''}
          {counts.active ? ` · ${counts.active} running` : ''}
        </span>
        <ChevronDown className={`size-4 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-gray-100 px-3 py-3">
          {shown.intent ? <p className="text-gray-600">{shown.intent}</p> : null}

          {/* Tasks, grouped by wave so sequential and parallel execution is visible as it was run. */}
          <ol className="space-y-2">
            {taskGroups(shown).map((group) => (
              <li key={group.key}>
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">
                  {group.title}
                  {shown.waves.find((w) => `w${w.wave}` === group.key)?.done ? (
                    <Save className="size-3 text-gray-400" aria-label="Checkpoint saved" />
                  ) : null}
                </div>
                <ul className={`grid gap-1.5 ${group.ids.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                  {group.ids.map((id) => {
                    const t = shown.tasks.find((x) => x.taskId === id);

                    if (!t) return null;

                    return (
                      <li key={id} className="rounded-xl border border-gray-100 bg-gray-50/70 px-2.5 py-2" data-status={t.status}>
                        <div className="flex items-center gap-2">
                          <StatusIcon status={t.approval ? 'awaiting_approval' : t.status} />
                          <span className="font-medium text-gray-800">{t.agentKey || t.taskId}</span>
                          <span className="text-xs text-gray-500">{t.approval ? 'Waiting for your approval' : STATUS_LABEL[t.status]}</span>
                          {t.origin === 'delegation' ? (
                            <span className="rounded bg-violet-50 px-1.5 text-xs text-violet-700">requested by an agent</span>
                          ) : null}
                          <span className="ml-auto text-xs text-gray-400">{seconds(t.durationMs)}</span>
                        </div>
                        {t.dependsOn.length ? (
                          <div className="mt-0.5 text-xs text-gray-500">after {t.dependsOn.join(', ')}</div>
                        ) : null}
                        {t.summary ? <div className="mt-1 text-xs text-gray-600">{t.summary}</div> : null}
                        {t.attemptLog.length && !t.approval ? (
                          <div className="mt-1 space-y-0.5 text-xs text-amber-800">
                            {t.attemptLog.map((a) => (
                              <div key={a.attempt}>Attempt {a.attempt} failed{a.error ? `: ${a.error}` : ''}</div>
                            ))}
                          </div>
                        ) : null}
                        {t.error && !t.approval && ['failed', 'timed_out', 'blocked'].includes(t.status) ? (
                          <div className="mt-1 text-xs text-red-700">{t.error}</div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>

          {shown.handoffs.length ? (
            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Handoffs</div>
              <ul className="space-y-0.5 text-xs text-gray-700">
                {shown.handoffs.map((h, i) => (
                  <li key={`${h.from}-${h.to}-${i}`} className="flex items-center gap-1.5">
                    <span className="font-medium">{shown.tasks.find((t) => t.taskId === h.from)?.agentKey || h.from}</span>
                    <ArrowRight className="size-3 text-gray-400" aria-hidden="true" />
                    <span className="font-medium">{shown.tasks.find((t) => t.taskId === h.to)?.agentKey || h.to}</span>
                    {h.summary ? <span className="truncate text-gray-500">— {h.summary}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {shown.decisions.length ? (
            <div>
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Decisions</div>
              <ul className="space-y-0.5 text-xs text-gray-700">
                {shown.decisions.map((d, i) => (
                  <li key={i}>
                    {d.iteration !== null ? `Round ${d.iteration}: ` : ''}
                    <span className="font-medium">{d.decision}</span>
                    {d.reason ? ` — ${d.reason}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Human input: the run stopped on purpose and says what it needs. Nothing is approved implicitly. */}
          {shown.status === 'awaiting_input' && shown.question ? (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900" role="status">
              <PauseCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-medium">The run needs your input</div>
                <div className="text-xs">{shown.question}</div>
                <div className="mt-1 text-xs text-amber-800">Answer in the chat, then continue the run from where it stopped.</div>
              </div>
            </div>
          ) : null}

          {/* Recovery */}
          {ref && !live && shown.resumable ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={resume}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="size-3.5" aria-hidden="true" />}
                {failedTasks.length ? `Resume — rerun ${failedTasks.length} unfinished task(s)` : 'Resume from checkpoint'}
              </button>
              <span className="text-xs text-gray-500">Finished tasks are not run again.</span>
            </div>
          ) : null}

          {ref && !live && finished && !shown.resumable ? (
            <button
              type="button"
              onClick={refresh}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800"
            >
              <RefreshCw className={`size-3 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              Reload run record
            </button>
          ) : null}

          {error ? (
            <div className="flex items-center gap-1.5 text-xs text-red-700" role="alert">
              <AlertCircle className="size-3.5" aria-hidden="true" />
              {error}
            </div>
          ) : null}

          {/* Metrics: only what the backend measured. Cost is blank until model rates are configured. */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 border-t border-gray-100 pt-2 text-xs text-gray-600 sm:grid-cols-4">
            {shown.durationMs !== null ? (<><dt className="text-gray-400">Duration</dt><dd>{seconds(shown.durationMs)}</dd></>) : null}
            <dt className="text-gray-400">Checkpoints</dt><dd>{shown.checkpoints}{shown.resumes ? ` · resumed ${shown.resumes}×` : ''}</dd>
            {shown.usage?.calls != null ? (<><dt className="text-gray-400">Model calls</dt><dd>{shown.usage.calls}</dd></>) : null}
            {shown.usage?.inputTokens != null || shown.usage?.outputTokens != null ? (
              <><dt className="text-gray-400">Tokens</dt><dd>{(shown.usage?.inputTokens ?? 0) + (shown.usage?.outputTokens ?? 0)}</dd></>
            ) : null}
            {shown.usage?.costUsd != null ? (<><dt className="text-gray-400">Cost</dt><dd>${shown.usage.costUsd.toFixed(4)}</dd></>) : null}
            {ref ? (<><dt className="text-gray-400">Run</dt><dd className="truncate" title={ref}>{ref}</dd></>) : null}
          </dl>

          {/* Timeline: the backend's own event order. */}
          {shown.timeline.length ? (
            <details className="text-xs text-gray-600">
              <summary className="flex cursor-pointer items-center gap-1 text-gray-500">
                <Clock className="size-3" aria-hidden="true" /> Timeline ({shown.timeline.length})
              </summary>
              <ol className="mt-1 space-y-0.5 border-l border-gray-200 pl-2">
                {shown.timeline.map((e, i) => (
                  <li key={i} className={e.tone === 'bad' ? 'text-red-700' : e.tone === 'warn' ? 'text-amber-800' : e.tone === 'good' ? 'text-emerald-700' : ''}>
                    {t0 && e.at ? <span className="mr-1 text-gray-400">+{((e.at - t0) / 1000).toFixed(1)}s</span> : null}
                    {e.label}
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
