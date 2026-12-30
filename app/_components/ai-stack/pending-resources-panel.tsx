'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, RotateCcw, TriangleAlert } from 'lucide-react';

import type { IntelligenceContext } from '@/lib/intelligence/client';
import { pendingSummary, type PendingProgress } from '@/lib/teach-learn/pending-summary';
import { resourceKey } from '@/lib/teach-learn/pending-store';
import { getResourceStatusWithQueue, retryResource, type PendingResource, type ResourceQueue, type ResourceStatusItem } from '@/lib/teach-learn/catalogue-agent-client';
import { examAssessmentAgentsHref } from '@/lib/exam-assessment/exam-assessment-ai-stack';
import { ExecutionTracker } from './execution-tracker';
import { QueueSummary } from './queue-summary';
import { ChapterQuestionsList } from './chapter-questions-list';

/** What a card is called on screen: the Assessment resource is the chapter's questions in the Question Master. */
const resourceLabel = (r: PendingResource) => (r.document_kind === 'assessment' || r.resource_type === 'Assessment' ? 'Questions' : r.resource_type);

/** Where the finished resource is stored: a teacher training deck is Teacher Workspace, everything else Classroom Resource. */
const destination = (r: PendingResource) => (r.document_kind?.startsWith('teacher_training') ? 'Teacher Workspace' : 'Classroom Resource');

const POLL_MS = 8000;
// A deck or document takes minutes; stop asking after this long and say so rather than spin for ever.
const GIVE_UP_MS = 45 * 60 * 1000;
// A task that failed only because no worker took it is retried by itself this many times, this far apart (times the attempt number).
const AUTO_RETRY_MAX = 2;
const AUTO_RETRY_DELAY_MS = 15000;

const keyOf = resourceKey;

/** Where the finished resource is read: the chapter's Classroom Resource list. */
function classroomResourceHref(r: PendingResource): string | null {
  if (!r.subject_id || !r.standard_id) return null;
  // A teacher training deck is read in the Teacher Workspace lane of the same chapter list.
  const lane = r.document_kind?.startsWith('teacher_training') ? 'teacher' : 'classroom';
  return `/course-master/${r.subject_id}-${r.standard_id}/chapters?view=content&resourceType=${lane}&chapterId=${r.chapter_id}&expandedChapterId=${r.chapter_id}`;
}

interface Props {
  resources: PendingResource[];
  readContext: () => IntelligenceContext;
  /** Called whenever the counts change, so the execution summary can say what is really stored. */
  onSummary?: (text: string, progress: PendingProgress) => void;
  /** The heading above the cards. */
  title?: string;
  /** A retried presentation is a NEW draft (new run id): the page swaps it in so a refresh tracks the new run, not the failed one. */
  onReplace?: (previous: PendingResource, next: PendingResource) => void;
}

/**
 * Presentations and study documents AI Stack started in the background. Nothing here asks a teacher to approve anything: each
 * resource is stored by the server once it passes generation and validation, and this panel only reports the truth, asking the
 * server every few seconds until each one is stored (with a link) or failed (with the reason).
 */
export function PendingResourcesPanel({ resources, readContext, onSummary, title = 'Generating and storing automatically', onReplace }: Props) {
  const [states, setStates] = useState<Record<string, ResourceStatusItem>>({});
  const [gaveUp, setGaveUp] = useState(false);
  // The whole line of open tasks as the server last read it, and the server's clock at that moment.
  const [queue, setQueue] = useState<{ queue: ResourceQueue; serverTime: string } | null>(null);
  // Bumped by a retry so the poll loop, which stops once nothing is open, starts again.
  const [pollRound, setPollRound] = useState(0);
  const [retrying, setRetrying] = useState<Record<string, boolean>>({});
  const [retryError, setRetryError] = useState<Record<string, string>>({});
  // A retried presentation's new run, by the key of the run it replaces.
  const [replaced, setReplaced] = useState<Record<string, PendingResource>>({});
  const startedAt = useRef(0);
  // Read inside the poll loop and the summary effect, which outlive the render that started them (refs are written in effects).
  const statesRef = useRef(states);
  const summaryRef = useRef(onSummary);
  useEffect(() => {
    statesRef.current = states;
    summaryRef.current = onSummary;
  });

  const watched = useMemo(
    () =>
      resources.map((original) => {
        const r = replaced[keyOf(original)] ?? original;
        return { r, key: keyOf(r), originalKey: keyOf(original) };
      }),
    [resources, replaced]
  );

  // The poll is tied to WHICH resources are watched, not to the array that lists them. The parent builds that array again on every render
  // (and re-renders every second while a run is live), so depending on the array restarted the poll each time and threw away every
  // answer before it arrived: the cards then stayed on "Generating" for ever.
  const watchedRef = useRef(watched);
  const watchedKey = watched.map(({ key }) => key).join('|');
  useEffect(() => {
    watchedRef.current = watched;
  });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    startedAt.current = Date.now();

    const tick = async () => {
      // Queued and running both still change on their own; only stored and failed are final.
      const open = watchedRef.current.filter(({ key }) => ['running', 'queued'].includes(statesRef.current[key]?.state ?? 'running'));
      if (stopped || open.length === 0) return;
      // After a long wait the card says so, but the status keeps being read (more slowly): a task can legitimately wait hours for a
      // worker, and freezing the screen on its last answer would show stale data as if it were current.
      const slow = Date.now() - startedAt.current > GIVE_UP_MS;
      if (slow) setGaveUp(true);
      try {
        const { items, queue: line, serverTime } = await getResourceStatusWithQueue(
          readContext(),
          open.map(({ r }) => ({ kind: r.kind, chapter_id: r.chapter_id, run: r.run, document_kind: r.document_kind }))
        );
        if (stopped) return;
        if (line) setQueue({ queue: line, serverTime: serverTime ?? new Date().toISOString() });
        setStates((prev) => {
          const next = { ...prev };
          for (const item of items) {
            next[keyOf({ kind: item.kind as PendingResource['kind'], chapter_id: item.chapter_id, run: item.run, document_kind: item.document_kind })] = item;
          }
          return next;
        });
      } catch {
        // A failed read is not a failed resource: ask again on the next tick.
      }
      if (!stopped) timer = setTimeout(tick, slow ? POLL_MS * 4 : POLL_MS);
    };
    void tick();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
    // Restart only when the set of watched resources changes or a retry asks for it; `readContext` is read fresh at each tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedKey, pollRound]);

  const retry = async (r: PendingResource, key: string, originalKey: string) => {
    setRetrying((p) => ({ ...p, [key]: true }));
    setRetryError((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== key)));
    try {
      const item = await retryResource(readContext(), r);
      if (item?.kind === 'presentation' && item.run && item.run !== r.run) {
        const next: PendingResource = { ...r, run: item.run };
        setReplaced((p) => ({ ...p, [originalKey]: next }));
        setStates((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== key)));
        onReplace?.(r, next);
      } else if (item) {
        setStates((p) => ({ ...p, [key]: item }));
      }
      setGaveUp(false);
      setPollRound((n) => n + 1);
    } catch (e) {
      setRetryError((p) => ({ ...p, [key]: e instanceof Error ? e.message : 'The retry could not be started.' }));
    } finally {
      setRetrying((p) => ({ ...p, [key]: false }));
    }
  };

  // Nobody should have to press Retry for a task that failed only because no worker took it: try again by itself, a bounded number of
  // times and a little apart, so a real fault still ends on the failed card with its reason instead of looping for ever.
  const autoRetries = useRef<Record<string, number>>({});
  const autoTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Pending retries must outlive the re-runs of the effect below (every poll answer changes `states`); only leaving the panel cancels them.
  useEffect(() => () => autoTimers.current.forEach(clearTimeout), []);
  useEffect(() => {
    for (const { r, key, originalKey } of watched) {
      const st = states[key];
      if (st?.state !== 'failed' || !st.retryable || retrying[key]) continue;
      const done = autoRetries.current[key] ?? 0;
      if (done >= AUTO_RETRY_MAX) continue;
      autoRetries.current[key] = done + 1;
      autoTimers.current.push(setTimeout(() => void retry(r, key, originalKey), AUTO_RETRY_DELAY_MS * (done + 1)));
    }
    // `retry` only reads state through setters and refs; the effect should run when the answers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [states, watchedKey]);

  const counts = useMemo(() => {
    let stored = 0;
    let failed = 0;
    const failures: { label: string; reason: string }[] = [];
    const finishedKeys: string[] = [];
    let queued = 0;
    for (const { r, key } of watched) {
      const s = states[key]?.state;
      if (s === 'queued') queued += 1;
      if (s === 'stored') {
        stored += 1;
        finishedKeys.push(key);
      } else if (s === 'failed') {
        finishedKeys.push(key);
        failed += 1;
        failures.push({ label: resourceLabel(r), reason: states[key]?.error || 'It could not be generated.' });
      }
    }
    return { stored, failed, failures, finishedKeys, queued };
  }, [watched, states]);

  // Reported to the page (badge, Agent 3 box, counters, summary) whenever the numbers, a failure reason or the give-up changes.
  const failuresKey = counts.failures.map((f) => `${f.label}:${f.reason}`).join('|');
  const finishedKey = counts.finishedKeys.join('|');
  useEffect(() => {
    summaryRef.current?.(pendingSummary(watched.length, counts.stored, counts.failed, counts.failures, counts.queued), {
      total: watched.length,
      stored: counts.stored,
      failed: counts.failed,
      queued: counts.queued,
      gaveUp,
      failures: counts.failures,
      finishedKeys: counts.finishedKeys,
    });
    // `failuresKey` stands for the contents of `counts.failures`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched.length, counts.stored, counts.failed, counts.queued, gaveUp, failuresKey, finishedKey]);

  if (watched.length === 0) return null;

  return (
    <div className="space-y-2" data-testid="pending-resources">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</p>
      {queue ? (
        <QueueSummary
          queue={queue.queue}
          serverTime={queue.serverTime}
          total={watched.length}
          items={watched.map(({ r, key }) => ({ label: resourceLabel(r), chapter: r.chapter_name || `Chapter ${r.chapter_id}`, status: states[key] }))}
        />
      ) : null}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {watched.map(({ r, key, originalKey }) => {
          const state = states[key]?.state ?? 'running';
          const status = states[key];
          // A teacher training deck is a .pptx: its file URL makes the browser download it, so it links to the Teacher Workspace page.
          const href = r.document_kind?.startsWith('teacher_training') ? classroomResourceHref(r) || status?.url : status?.url || classroomResourceHref(r);
          return (
            <div key={key} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {resourceLabel(r)}
                    {r.format_label ? ` · ${r.format_label}` : ''}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{r.chapter_name || `Chapter ${r.chapter_id}`}</p>
                </div>
                {state === 'stored' ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="size-3" aria-hidden="true" /> Completed
                  </span>
                ) : state === 'failed' ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    <TriangleAlert className="size-3" aria-hidden="true" /> Failed
                  </span>
                ) : state === 'queued' || status?.progress?.phase === 'waiting_for_turn' || status?.progress?.phase === 'waiting_to_retry' ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    <Clock className="size-3" aria-hidden="true" />{' '}
                    {status?.progress?.phase === 'waiting_for_turn' ? 'Waiting its turn' : status?.progress?.phase === 'waiting_to_retry' ? 'Retrying later' : 'Queued'}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                    <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />{' '}
                    {status?.progress?.phase === 'loading' ? 'Processing started' : status?.progress?.phase === 'saving' ? 'Saving' : 'Generating'}
                  </span>
                )}
              </div>
              {state === 'failed' ? (
                <>
                  <p className="text-[11px] leading-4 text-rose-700">{status?.error || 'It could not be generated.'}</p>
                  {status?.retryable ? (
                    <button
                      type="button"
                      onClick={() => void retry(r, key, originalKey)}
                      disabled={retrying[key]}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" /> {retrying[key] ? 'Retrying' : 'Retry'}
                    </button>
                  ) : null}
                  {retryError[key] ? <p className="text-[11px] leading-4 text-rose-700">{retryError[key]}</p> : null}
                </>
              ) : state === 'stored' && r.document_kind === 'assessment' ? (
                <p className="text-[11px] leading-4 text-slate-600">
                  The questions are saved in the Question Master for this chapter. Next: Create Question Paper continues in Exam &amp; Assessment, where its agents check every question type, generate what is still missing, in batches of 10, and build the paper.
                </p>
              ) : state === 'stored' ? (
                <p className="text-[11px] leading-4 text-slate-600">{`Available in ${destination(r)}.`}</p>
              ) : status?.progress ? null : state === 'queued' ? (
                <p className="text-[11px] leading-4 text-slate-600">
                  Waiting for a worker to pick it up. It starts by itself; if it waits more than 30 minutes you can retry it here.
                </p>
              ) : (
                <p className="text-[11px] leading-4 text-slate-600">
                  {gaveUp ? `Still not finished after a long wait. It may still appear in ${destination(r)}; check there.` : 'It is stored automatically once it passes validation.'}
                </p>
              )}
              {status?.progress && state !== 'failed' && gaveUp && state !== 'stored' ? (
                <p className="text-[11px] leading-4 text-slate-600">{`Still not finished after a long wait. It may still appear in ${destination(r)}; check there.`}</p>
              ) : null}
              {status?.progress ? <ExecutionTracker progress={status.progress} state={state} /> : null}
              {state === 'stored' && r.document_kind === 'assessment' ? (
                <div className="space-y-2">
                  <ChapterQuestionsList chapterId={r.chapter_id} readContext={readContext} />
                  <a
                    href={examAssessmentAgentsHref(r.chapter_id)}
                    className="inline-flex items-center rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
                    title="Continue in Exam & Assessment: its agents check every question type, generate what is missing and build the paper"
                  >
                    Create Question Paper
                  </a>
                </div>
              ) : state === 'stored' && href ? (
                <a
                  href={href}
                  className="inline-flex items-center rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
                >
                  {`Open in ${destination(r)}`}
                </a>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
