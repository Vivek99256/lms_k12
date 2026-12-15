'use client';

import type { ResourceQueue, QueueTask, ResourceStatusItem } from '@/lib/teach-learn/catalogue-agent-client';

import { clock, formatDuration, useServerNow } from './execution-tracker';

interface FinishedTask {
  label: string;
  chapter: string;
  state: 'stored' | 'failed';
  seconds: number | null;
  finishedAt: string | null;
}

function where(t: Pick<QueueTask, 'standard' | 'subject' | 'chapter_name' | 'chapter_id'>): string {
  return [t.standard ? `Std ${t.standard}` : null, t.subject, t.chapter_name || `Chapter ${t.chapter_id}`].filter(Boolean).join(' · ');
}

/**
 * The whole line of generation tasks in one place: whether anything is really being processed, which task is running now, the order
 * the rest will run in (one at a time), how many are finished or failed, how long the finished ones took, and when the line is
 * expected to be done. Every figure is read from the worker and the database by the server; a value it could not measure shows as
 * "—" with the reason.
 */
export function QueueSummary({
  queue,
  serverTime,
  items,
  total,
}: {
  queue: ResourceQueue;
  serverTime: string;
  /** Every watched item's latest status (finished ones included), for the counts and the time each took. */
  items: Array<{ label: string; chapter: string; status: ResourceStatusItem | undefined }>;
  total: number;
}) {
  const open = queue.open_tasks > 0;
  const now = useServerNow(serverTime, open);

  const finished: FinishedTask[] = [];
  let startedAt: number | null = null;
  for (const { label, chapter, status } of items) {
    const p = status?.progress;
    if (p?.started_at) {
      const t = Date.parse(p.started_at);
      startedAt = startedAt === null ? t : Math.min(startedAt, t);
    }
    if (status?.state === 'stored' || status?.state === 'failed') {
      finished.push({ label, chapter, state: status.state, seconds: p?.elapsed_seconds ?? null, finishedAt: p?.finished_at ?? null });
    }
  }
  for (const t of queue.tasks) {
    if (t.started_at) {
      const ms = Date.parse(t.started_at);
      startedAt = startedAt === null ? ms : Math.min(startedAt, ms);
    }
  }
  const done = finished.filter((f) => f.state === 'stored').length;
  const failed = finished.length - done;

  const noWorker = queue.worker.applicable && !queue.worker.seen_recently && queue.running_tasks === 0 && queue.waiting_tasks > 0;
  const current = queue.current;
  const runningFor = current?.started_at ? Math.max(0, (now - Date.parse(current.started_at)) / 1000) : null;
  const allDoneIn = queue.expected_completion_at ? Math.max(0, (Date.parse(queue.expected_completion_at) - now) / 1000) : null;
  const waiting = queue.tasks.filter((t) => t.state === 'waiting');

  return (
    <div className={`space-y-2 rounded-xl border p-3 ${noWorker ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white'}`} data-testid="queue-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-bold text-slate-900">Generation queue</p>
        <p className="text-[10px] text-slate-500">Tasks run one at a time, in the order they were queued</p>
      </div>

      <p className="text-[11px] font-semibold text-slate-800">
        {done} of {total} finished
        {failed > 0 ? ` · ${failed} failed` : ''}
        {queue.running_tasks > 0 ? ` · ${queue.running_tasks} running` : ''}
        {queue.waiting_tasks > 0 ? ` · ${queue.waiting_tasks} waiting` : ''}
        {total - done - failed - queue.open_tasks > 0 ? ` · ${total - done - failed - queue.open_tasks} not reported yet` : ''}
      </p>

      {noWorker ? (
        <p className="text-[11px] leading-4 text-amber-900" data-testid="queue-no-worker">
          Nothing is being generated. No generation worker has picked up any task
          {queue.worker.last_activity_at ? ` since ${clock(queue.worker.last_activity_at)} (its last activity)` : ''}, so these tasks are only waiting in the queue. They start
          by themselves as soon as a worker is running on the server.
        </p>
      ) : queue.worker.applicable ? (
        <p className="text-[11px] leading-4 text-slate-600">
          A worker is active{queue.worker.last_activity_at ? ` (last activity ${clock(queue.worker.last_activity_at)})` : ''}.
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Processing actually started</dt>
          <dd className="text-[11px] font-bold text-slate-800">{startedAt ? clock(new Date(startedAt).toISOString()) : 'Not started'}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Running now</dt>
          <dd className="text-[11px] font-bold text-slate-800">{current ? `${current.kind}` : 'Nothing'}</dd>
          {current ? (
            <p className="text-[10px] leading-3.5 text-slate-600">
              {where(current)}
              {runningFor !== null ? ` · running for ${formatDuration(runningFor)}` : ''}
            </p>
          ) : null}
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Whole queue done in</dt>
          <dd className="text-[11px] font-bold text-slate-800">{allDoneIn !== null ? formatDuration(allDoneIn) : '—'}</dd>
          {allDoneIn === null && queue.expected_completion_reason ? <p className="text-[10px] leading-3.5 text-slate-500">{queue.expected_completion_reason}</p> : null}
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Expected completion</dt>
          <dd className="text-[11px] font-bold text-slate-800">{allDoneIn !== null ? clock(queue.expected_completion_at) : '—'}</dd>
        </div>
      </dl>

      {waiting.length > 0 ? (
        <details open className="text-[10px]">
          <summary className="cursor-pointer font-semibold text-slate-600">Order of the waiting tasks ({waiting.length})</summary>
          <ol className="mt-1 space-y-1">
            {waiting.map((t) => (
              <li key={t.key} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
                <p className="text-[11px] font-bold text-slate-800">
                  #{t.position} {t.kind} <span className="font-normal text-slate-500">· {where(t)}</span>
                </p>
                <p className="text-[10px] leading-3.5 text-slate-600">
                  Queued {clock(t.queued_at)}
                  {t.expected_completion_at
                    ? ` · expected to start about ${clock(t.expected_start_at)}, done about ${clock(t.expected_completion_at)}`
                    : t.reason
                      ? ` · no time given: ${t.reason}`
                      : ''}
                  {t.typical_seconds ? ` · usually ${formatDuration(t.typical_seconds)} (${t.based_on_runs} earlier run${t.based_on_runs === 1 ? '' : 's'})` : ''}
                </p>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      {finished.length > 0 ? (
        <details className="text-[10px]">
          <summary className="cursor-pointer font-semibold text-slate-600">Time taken by finished tasks ({finished.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {finished.map((f, i) => (
              <li key={`${f.label}-${f.chapter}-${i}`} className="text-[10px] leading-3.5 text-slate-600">
                {f.state === 'stored' ? 'Completed' : 'Failed'}: {f.label} · {f.chapter} · {f.seconds !== null ? formatDuration(f.seconds) : 'time not recorded'}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
