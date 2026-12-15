'use client';

import { useEffect, useRef, useState } from 'react';

import type { ResourceProgress, ResourceProgressOther } from '@/lib/teach-learn/catalogue-agent-client';

/** 1 min 05 s, 2 h 03 min: a duration a person can read at a glance. */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) return '—';
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (s < 3600) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

export function clock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * The server's clock, ticking once a second. Times are measured against the moment the server read the run (`generated_at`), so a
 * browser whose clock is wrong still shows the right elapsed time.
 */
export function useServerNow(generatedAt: string, live: boolean): number {
  const readAt = Date.parse(generatedAt);
  const [now, setNow] = useState(readAt);
  // A new read from the server resets the clock to the server's own time (adjusting state while rendering, as React documents).
  const [seen, setSeen] = useState(generatedAt);
  if (seen !== generatedAt) {
    setSeen(generatedAt);
    setNow(readAt);
  }
  // How far the browser's clock is from the server's, taken when the server read the run. Only an effect reads the clock.
  const offset = useRef(0);

  useEffect(() => {
    offset.current = readAt - Date.now();
    if (!live) return;
    const id = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(id);
  }, [readAt, live]);

  return now;
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-[11px] font-bold text-slate-800">{value}</dd>
      {hint ? <p className="text-[10px] leading-3 text-slate-500">{hint}</p> : null}
    </div>
  );
}

function OtherTask({ o, now }: { o: ResourceProgressOther; now: number }) {
  const where = [o.standard ? `Std ${o.standard}` : null, o.subject].filter(Boolean).join(' · ');
  const elapsed = o.started_at ? Math.max(0, (now - Date.parse(o.started_at)) / 1000) : null;
  const remaining = o.expected_completion_at ? Math.max(0, (Date.parse(o.expected_completion_at) - now) / 1000) : null;
  return (
    <li className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
      <p className="text-[11px] font-bold text-slate-800">
        {o.kind} <span className="font-normal text-slate-500">· {o.chapter_name || `Chapter ${o.chapter_id}`}</span>
      </p>
      <p className="text-[10px] leading-3.5 text-slate-600">
        {where ? `${where} · ` : ''}
        {o.state === 'running'
          ? `running for ${formatDuration(elapsed)}${remaining !== null ? `, about ${formatDuration(remaining)} left (done around ${clock(o.expected_completion_at)})` : o.typical_seconds ? `, usually ${formatDuration(o.typical_seconds)}` : ''}`
          : o.state === 'retrying'
            ? 'waiting to retry'
            : `queued since ${clock(o.queued_at)}${o.typical_seconds ? `, usually takes ${formatDuration(o.typical_seconds)}` : ''}`}
      </p>
    </li>
  );
}

/**
 * What a background generation is doing, from the server's own records: which agent has it, which step it is on, when it was queued and
 * started, how long it has been running, how long it should still take (from how long earlier runs really took) and what else is in the
 * queue. Nothing here is a fixed figure: a value the server could not measure is shown as "—" with the reason.
 */
export function ExecutionTracker({ progress, state }: { progress: ResourceProgress; state: 'queued' | 'running' | 'stored' | 'failed' }) {
  const finished = state === 'stored' || state === 'failed';
  const now = useServerNow(progress.generated_at, !finished);

  const elapsed = progress.started_at && !progress.finished_at ? Math.max(0, (now - Date.parse(progress.started_at)) / 1000) : progress.elapsed_seconds;
  const waited = !progress.started_at && progress.queued_at && !finished ? Math.max(0, (now - Date.parse(progress.queued_at)) / 1000) : progress.queue_wait_seconds;
  const est = progress.estimate;
  const remaining = est.expected_completion_at ? Math.max(0, (Date.parse(est.expected_completion_at) - now) / 1000) : null;
  const waiting = progress.phase === 'waiting_for_worker' || progress.phase === 'waiting_to_retry';
  const noWorker = progress.phase === 'waiting_for_worker' && !progress.worker.seen_recently;
  const stepsLeft = progress.steps_total - progress.steps_done;

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5" data-testid="execution-tracker" data-phase={progress.phase}>
      <div>
        <p className={`text-[11px] font-bold ${noWorker ? 'text-amber-800' : 'text-slate-800'}`}>{progress.phase_label}</p>
        <p className="text-[10px] leading-3.5 text-slate-500">Executing agent: {progress.agent}</p>
        {/* A failed item already shows its own error above; repeating it here would only duplicate the text. */}
        {state !== 'failed' ? <p className={`mt-1 text-[11px] leading-4 ${noWorker ? 'text-amber-800' : 'text-slate-700'}`}>{progress.detail}</p> : null}
      </div>

      {state !== 'failed' ? (
        <div>
          <ol className="flex gap-1" aria-label="Steps">
            {progress.steps.map((step) => (
              <li
                key={step.key}
                title={step.label}
                className={`h-1.5 flex-1 rounded-full ${step.status === 'done' ? 'bg-emerald-500' : step.status === 'active' ? 'animate-pulse bg-sky-500 motion-reduce:animate-none' : 'bg-slate-200'}`}
              />
            ))}
          </ol>
          <p className="mt-1 text-[10px] leading-3.5 text-slate-600">
            {progress.steps_done} of {progress.steps_total} steps done, {stepsLeft} remaining
            {progress.phase !== 'completed' && progress.steps[progress.steps_done] ? ` · now: ${progress.steps[progress.steps_done].label}` : ''}
            {progress.model_calls_done ? ` · ${progress.model_calls_done} Gemini call(s) finished` : ''}
            {progress.attempt ? ` · attempt ${progress.attempt} of ${progress.max_attempts}` : ''}
          </p>
        </div>
      ) : null}

      {progress.question_master && state !== 'stored' ? (
        <div data-testid="question-master-progress">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-indigo-500"
              style={{ width: `${Math.min(100, Math.round((progress.question_master.valid / Math.max(1, progress.question_master.target)) * 100))}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] leading-3.5 text-slate-600">
            Question Master: {progress.question_master.valid} of {progress.question_master.target} valid questions for this chapter
            {progress.question_master.generated ? ` · ${progress.question_master.generated} generated in this run` : ''}
          </p>
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
        <Row label="Queued at" value={clock(progress.queued_at)} />
        <Row
          label="Worker picked it up"
          value={progress.started_at ? clock(progress.started_at) : progress.phase === 'waiting_for_turn' ? 'Not yet: waiting its turn' : 'Not yet: waiting for a worker'}
        />
        <Row
          label={progress.started_at ? (finished ? 'Ran for' : 'Running for') : 'Waiting for'}
          value={formatDuration(progress.started_at ? elapsed : waited)}
        />
        {!finished ? (
          <>
            <Row
              label="Estimated remaining"
              value={remaining !== null ? formatDuration(remaining) : '—'}
              hint={remaining === null ? est.reason : est.reason ?? (est.based_on_runs ? `From ${est.based_on_runs} earlier run(s), usually ${formatDuration(est.typical_seconds)}` : null)}
            />
            <Row label="Expected completion" value={remaining !== null ? clock(est.expected_completion_at) : '—'} />
          </>
        ) : (
          <Row label={state === 'stored' ? 'Completed at' : 'Failed at'} value={clock(progress.finished_at)} />
        )}
        {!finished && progress.queue_position ? (
          <Row
            label="Place in the queue"
            value={`${progress.queue_position.position} of ${progress.queue_position.of}`}
            hint={progress.queue_position.expected_start_at ? `Expected to start about ${clock(progress.queue_position.expected_start_at)}` : null}
          />
        ) : null}
        {waiting && progress.jobs_ahead !== null ? <Row label="Jobs ahead" value={String(progress.jobs_ahead)} /> : null}
        {progress.worker.last_activity_at ? <Row label="Worker last active" value={clock(progress.worker.last_activity_at)} /> : null}
      </dl>

      {state === 'stored' && progress.persisted ? (
        <p className="text-[10px] leading-3.5 text-emerald-800">
          Saved in the database
          {progress.persisted.content_master ? ` as content #${progress.persisted.content_master.id} (${progress.persisted.content_master.category})` : ''}
          {typeof progress.persisted.question_bank_valid === 'number'
            ? `; the Question Master holds ${progress.persisted.question_bank_valid} valid questions for this chapter`
            : ''}
          {typeof progress.persisted.question_bank_questions === 'number'
            ? `, and ${progress.persisted.question_bank_questions} of the paper's ${progress.persisted.paper_questions ?? progress.persisted.question_bank_questions} questions are in it`
            : ''}
          .
        </p>
      ) : null}

      {progress.others.length > 0 ? (
        <details className="text-[10px]">
          <summary className="cursor-pointer font-semibold text-slate-600">Other generation tasks for this school ({progress.others.length})</summary>
          <ul className="mt-1 space-y-1">
            {progress.others.map((o) => (
              <OtherTask key={`${o.kind}-${o.chapter_id}`} o={o} now={now} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
