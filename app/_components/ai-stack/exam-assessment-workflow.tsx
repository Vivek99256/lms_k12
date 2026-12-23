'use client';

/**
 * AI Stack → Automations → Exam & Assessment: the agents that make the question papers of a chapter, chapter after chapter.
 *
 * For a chapter, one paper of 10 questions for every Paper Type of the school (read from config/exam_paper_types.php on the server).
 * Four agents, shown the way the other module pipelines show their agents:
 *   1 Question Bank Reader        reads the chapter, its Paper Types, its papers and its valid questions; sets 10 questions aside per missing paper
 *   2 Question Generator          generates only the questions still missing, in batches of 10, and checks them
 *   3 Paper Builder               assembles each paper
 *   4 Paper Validator & Publisher validates the papers and saves them in the Exam module
 *
 * THE RUN LIVES ON THE SERVER. Clicking Start Agent hands the chapters to the background worker, which runs the agents continuously
 * without manual approval, chapter after chapter, whether or not this page is open. Refreshing or closing the page changes nothing.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Workflow,
  XCircle,
} from 'lucide-react';

import {
  backfillMissingExamAssessmentPapers,
  getExamAssessmentQueue,
  getPipelineEso,
  getPipelineRun,
  getPipelineState,
  prioritizeExamAssessmentQueueChapter,
  startExamAssessmentQueue,
  stopExamAssessmentQueue,
  type ExamAssessmentQueue,
  type ExamAssessmentQueueProgress,
  type PipelineAgentSpec,
  type PipelineRunDetail,
  type PipelineState,
  type PipelineTable,
} from '@/lib/ai-pipeline/module-agent-pipeline-client';
import {
  chaptersForExamAssessmentQueue,
  filterExamAssessmentQueueCandidates,
} from '@/lib/exam-assessment/exam-assessment-queue-scope';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { AgentPanel, DataTable, Handoff, toStepState, type Status } from './module-agent-pipeline-card';

const MODULE = 'exam_assessment' as const;

type ChapterState = ExamAssessmentQueue['chapters'][number]['state'];

const CHAPTER_STYLE: Record<ChapterState, string> = {
  pending: 'bg-slate-100 text-slate-600',
  running: 'bg-amber-50 text-amber-700',
  done: 'bg-emerald-50 text-emerald-700',
  waiting: 'bg-amber-50 text-amber-700',
  failed: 'bg-red-50 text-red-700',
  skipped: 'bg-slate-100 text-slate-500',
};
const CHAPTER_LABEL: Record<ChapterState, string> = {
  pending: 'Pending',
  running: 'Processing',
  done: 'Completed',
  waiting: 'Processing',
  failed: 'Stopped',
  skipped: 'Skipped',
};
const QUEUE_LABEL: Record<ExamAssessmentQueue['status'], string> = {
  running: 'Continuous Loop Active',
  waiting: 'Continuous Loop Active',
  stopped: 'Stopped',
  completed: 'Completed',
  failed: 'Stopped at a problem',
};

const CHIP_TONE = ['bg-indigo-100 text-indigo-800', 'bg-violet-100 text-violet-800', 'bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800'];
const shortName = (n: string) => n.replace(/^(Question|Paper)\s+/i, '');

function fallbackProgress(chapters: ExamAssessmentQueue['chapters']): ExamAssessmentQueueProgress {
  let done = 0;
  let skipped = 0;
  let failed = 0;
  let processing = 0;
  let pending = 0;
  let papersSaved = 0;
  const byStd = new Map<string, { total: number; finished: number; processing: number; pending: number }>();

  for (const c of chapters) {
    papersSaved += c.papers;
    const key = String(c.standard_id ?? c.standard ?? 'unknown');
    const std = byStd.get(key) ?? { total: 0, finished: 0, processing: 0, pending: 0 };
    std.total += 1;

    if (c.state === 'done') {
      done += 1;
      std.finished += 1;
    } else if (c.state === 'skipped') {
      skipped += 1;
      std.finished += 1;
    } else if (c.state === 'failed') {
      failed += 1;
      std.finished += 1;
    } else if (c.state === 'running' || c.state === 'waiting') {
      processing += 1;
      std.processing += 1;
    } else {
      pending += 1;
      std.pending += 1;
    }
    byStd.set(key, std);
  }

  let stdCompleted = 0;
  let stdProcessing = 0;
  let stdPending = 0;
  for (const s of byStd.values()) {
    if (s.pending === 0 && s.processing === 0) stdCompleted += 1;
    else if (s.processing > 0 || s.finished > 0) stdProcessing += 1;
    else stdPending += 1;
  }

  return {
    chapters: {
      total: chapters.length,
      completed: done + skipped,
      done,
      skipped,
      failed,
      processing,
      pending,
      papers_saved: papersSaved,
    },
    standards: {
      total: byStd.size,
      completed: stdCompleted,
      processing: stdProcessing,
      pending: stdPending,
    },
  };
}

export function ExamAssessmentWorkflow({ onRan }: { onRan?: () => void }) {
  const preset = Number(useSearchParams().get('chapter') ?? 0);
  const context = useMemo(() => {
    const s = readModuleWorkspaceSession();
    return { token: s.token ?? undefined, instituteId: s.instituteId ?? undefined, academicYear: s.academicYear ?? undefined, baseUrl: s.baseUrl ?? undefined };
  }, []);

  const [agents, setAgents] = useState<PipelineAgentSpec[]>([]);
  const [live, setLive] = useState<PipelineState | null>(null);
  const [queue, setQueue] = useState<ExamAssessmentQueue | null>(null);
  const [serverRun, setServerRun] = useState<PipelineRunDetail | null>(null);
  const [priorityRun, setPriorityRun] = useState<PipelineRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const [standard, setStandard] = useState('');
  const [subject, setSubject] = useState('');
  const [chapterId, setChapterId] = useState<number | null>(() => (Number.isInteger(preset) && preset > 0 ? preset : null));
  const [easy, setEasy] = useState(30);
  const [hard, setHard] = useState(20);
  const [customMix, setCustomMix] = useState(false);
  const [followOn, setFollowOn] = useState(!(Number.isInteger(preset) && preset > 0));
  const [onlyReadyBank, setOnlyReadyBank] = useState(true);
  const [skipCompleted, setSkipCompleted] = useState(true);
  const [open, setOpen] = useState<Record<number, boolean>>({ 1: true });
  const [now, setNow] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);

  const onRanRef = useRef(onRan);
  useEffect(() => {
    onRanRef.current = onRan;
  }, [onRan]);
  const lastStatus = useRef<string | null>(null);
  const lastBackfillStatus = useRef<'queued' | 'running' | 'completed' | 'stopped' | null>(null);
  const pollInFlight = useRef(false);
  const pollFailures = useRef(0);
  const priorityRunFetchKey = useRef<string | null>(null);

  const syncQueueState = useCallback(async (q: ExamAssessmentQueue | null) => {
    setQueue(q);
    if (q) setOffset(new Date(q.server_time).getTime() - Date.now());
    if (q?.run_id) {
      try {
        setServerRun((await getPipelineRun(MODULE, context, q.run_id)).run);
      } catch {
        /* the queue table keeps working without the agent panels */
      }
    } else {
      setServerRun(null);
    }
    const priorityRunId = q?.priority?.run_id ?? null;
    if (!priorityRunId) {
      priorityRunFetchKey.current = null;
      setPriorityRun(null);
    } else {
      const fetchKey = `${priorityRunId}:${q?.priority?.state ?? ''}`;
      if (q?.priority?.state === 'running' || priorityRunFetchKey.current !== fetchKey) {
        try {
          setPriorityRun((await getPipelineRun(MODULE, context, priorityRunId)).run);
          priorityRunFetchKey.current = fetchKey;
        } catch {
          priorityRunFetchKey.current = null;
        }
      }
    }
    pollFailures.current = 0;
    setError(null);
  }, [context]);

  const refreshLive = useCallback(async () => {
    try {
      const state = await getPipelineState(MODULE, context);
      setLive(state);
      if (state.queue !== undefined) {
        await syncQueueState(state.queue);
        lastStatus.current = state.queue?.status ?? null;
      } else {
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the chapters.');
    }
  }, [context, syncQueueState]);

  const refreshQueue = useCallback(async (background = false) => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const q = await getExamAssessmentQueue(context);
      await syncQueueState(q);
      if (lastStatus.current !== null && lastStatus.current !== q?.status) {
        void refreshLive();
        onRanRef.current?.();
      }
      const backfillStatus = q?.backfill?.status ?? null;
      if (lastBackfillStatus.current !== null && lastBackfillStatus.current !== backfillStatus && ['completed', 'stopped'].includes(backfillStatus ?? '')) {
        void refreshLive();
        onRanRef.current?.();
      }
      lastStatus.current = q?.status ?? null;
      lastBackfillStatus.current = backfillStatus;
    } catch (e) {
      pollFailures.current += 1;
      if (!background || pollFailures.current >= 2) {
        setError(e instanceof Error ? e.message : 'Could not read the run.');
      }
    } finally {
      pollInFlight.current = false;
    }
  }, [context, refreshLive, syncQueueState]);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        setAgents((await getPipelineEso(MODULE, context)).agents);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the agents.');
      }
      await refreshLive();
    }, 0);
    return () => clearTimeout(t);
  }, [context, refreshLive]);

  // Follow the server sequentially: wait for each poll to finish before scheduling the next so requests never pile up.
  const status = queue?.status ?? null;
  const active = status === 'running' || status === 'waiting';
  const backfillPending = queue?.backfill?.status === 'queued' || queue?.backfill?.status === 'running';
  const workerActive = active || backfillPending;
  const priorityInProgress = queue?.priority?.state === 'queued' || queue?.priority?.state === 'running';
  const priorityFinished = queue?.priority !== null
    && queue?.priority !== undefined
    && ['completed', 'skipped', 'failed', 'cancelled'].includes(queue.priority.state);
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNext = () => {
      if (stopped) return;
      timer = setTimeout(async () => {
        await refreshQueue(true);
        scheduleNext();
      }, active || backfillPending ? 4000 : 15000);
    };
    scheduleNext();
    return () => {
      stopped = true;
      clearInterval(clock);
      if (timer) clearTimeout(timer);
    };
  }, [refreshQueue, active, backfillPending]);

  const chapters = useMemo(() => live?.chapters ?? [], [live]);
  const standards = useMemo(() => Array.from(new Set(chapters.map((c) => c.standard))), [chapters]);
  const subjects = useMemo(() => Array.from(new Set(chapters.filter((c) => !standard || c.standard === standard).map((c) => c.subject))), [chapters, standard]);
  const options = useMemo(() => chapters.filter((c) => (!standard || c.standard === standard) && (!subject || c.subject === subject)), [chapters, standard, subject]);
  const completedChapterIds = useMemo(() => {
    const ids = new Set<number>();
    for (const c of queue?.chapters ?? []) {
      if (c.state === 'done') ids.add(c.id);
    }
    return ids;
  }, [queue]);
  const readyOptionsCount = useMemo(
    () => filterExamAssessmentQueueCandidates(options, { onlyReadyBank: true }).length,
    [options],
  );
  const rawQueueSlice = useMemo(
    () => chaptersForExamAssessmentQueue(options, chapterId, followOn),
    [options, chapterId, followOn],
  );
  const queuePreview = useMemo(
    () => filterExamAssessmentQueueCandidates(rawQueueSlice, {
      onlyReadyBank,
      skipCompletedIds: skipCompleted ? completedChapterIds : undefined,
    }),
    [rawQueueSlice, onlyReadyBank, skipCompleted, completedChapterIds],
  );
  const effectiveChapterId = chapterId ?? queuePreview[0]?.id ?? rawQueueSlice[0]?.id ?? null;
  const chosen = chapters.find((c) => c.id === effectiveChapterId) ?? null;
  const completedQueueChapters = completedChapterIds.size;

  const act = useCallback(async (fn: () => Promise<ExamAssessmentQueue | null>) => {
    setActing(true);
    setError(null);
    try {
      const nextQueue = await fn();
      await syncQueueState(nextQueue);
      lastStatus.current = nextQueue?.status ?? null;
      lastBackfillStatus.current = nextQueue?.backfill?.status ?? null;
      onRanRef.current?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request failed.');
    } finally {
      setActing(false);
    }
  }, [syncQueueState]);

  const runSelectedChapter = useCallback(() => {
    if (chapterId === null || chosen?.id !== chapterId) {
      setError('Select a chapter from the current standard and subject first.');
      return;
    }
    if (onlyReadyBank && chosen.valid < chosen.target) {
      setError(`${chosen.name} has only ${chosen.valid} of ${chosen.target} valid questions. Uncheck "Only chapters with full question bank" to generate missing questions first.`);
      return;
    }

    return act(() => active
      ? prioritizeExamAssessmentQueueChapter(context, chapterId)
      : startExamAssessmentQueue(context, {
        chapter_ids: [chapterId],
        easy_pct: easy,
        hard_pct: hard,
        auto_approve: true,
      }));
  }, [act, active, chapterId, chosen, context, easy, hard, onlyReadyBank]);

  const start = useCallback(() => {
    if (queuePreview.length === 0) {
      setError(
        onlyReadyBank && readyOptionsCount === 0
          ? 'No chapters in this scope have their full question bank (e.g. 100 valid questions) ready yet. Uncheck "Only chapters with full question bank" to generate missing questions first.'
          : 'No uncompleted chapters match the selected standard, subject and filters.',
      );
      return;
    }

    return act(() =>
        startExamAssessmentQueue(context, {
          chapter_ids: queuePreview.map((c) => c.id),
          easy_pct: easy,
          hard_pct: hard,
          auto_approve: true,
        }),
    );
  }, [act, context, onlyReadyBank, queuePreview, readyOptionsCount, easy, hard]);

  // Clicking Run on one of the 4 tool agent cards below starts the automatic sequence.
  useEffect(() => {
    const onSweep = (e: Event) => {
      const detail = (e as CustomEvent<{ module?: string }>).detail;
      if (detail?.module === MODULE && !active && !acting && live !== null) {
        void start();
      }
    };
    window.addEventListener('pipeline:run-sweep', onSweep);
    return () => window.removeEventListener('pipeline:run-sweep', onSweep);
  }, [active, acting, live, start]);

  const stepOf = (n: number) => serverRun?.steps.find((s) => s.step === n);
  const queueAgentOf = (n: number) => queue?.agents?.find((a) => a.order === n);
  const statusOf = (n: number): Status => {
    const qa = queueAgentOf(n);
    if (active && queue?.current_agent === n) return 'running';
    if (qa && active) return qa.status;
    const s = stepOf(n);
    if (s) return s.status === 'completed' ? 'completed' : 'failed';
    if (qa && queue?.status !== 'stopped') return qa.status;

    return 'pending';
  };

  // The live Paper Type table: the newest one an agent produced (Agent 2 counts again after every batch).
  const typesTable: PipelineTable | null = useMemo(() => {
    for (const n of [4, 3, 2, 1]) {
      const t = serverRun?.steps.find((s) => s.step === n)?.tables?.find((x) => x.key === 'types');
      if (t) return t;
    }

    return null;
  }, [serverRun]);

  const progress = useMemo<ExamAssessmentQueueProgress | null>(
    () => (queue ? (queue.progress ?? fallbackProgress(queue.chapters)) : null),
    [queue],
  );
  const chapterMap = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const doneChapters = progress?.chapters.done ?? 0;
  const skippedChapters = progress?.chapters.skipped ?? 0;
  const failedChapters = progress?.chapters.failed ?? 0;
  const processingChapters = progress?.chapters.processing ?? 0;
  const pendingChapters = progress?.chapters.pending ?? 0;
  const processedChapters = doneChapters + skippedChapters + failedChapters;
  const papersSaved = progress?.chapters.papers_saved ?? 0;
  const laterMatchingChapters = Math.max(
    0,
    chaptersForExamAssessmentQueue(options, chapterId, true).length - (chapterId === null ? 0 : 1),
  );
  const currentChapter = queue?.current_chapter ?? (queue && queue.chapters.length > 0 ? queue.chapters[Math.min(queue.index, queue.chapters.length - 1)] : null);
  const currentMeta = currentChapter ? chapterMap.get(currentChapter.id) : null;
  const currentStd = currentChapter?.standard ?? currentMeta?.standard;
  const currentSub = currentChapter?.subject ?? currentMeta?.subject;
  const sinceUpdate = queue && active ? Math.max(0, Math.round((now + offset - new Date(queue.updated_at).getTime()) / 1000)) : 0;
  const workingAgent = active && queue?.current_agent ? agents.find((a) => a.order === queue.current_agent) ?? null : null;
  const chain = agents.map((a) => shortName(a.name)).join(' ➔ ');
  const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2';
  const finalNote = serverRun?.final?.headline ?? queue?.note ?? null;

  return (
    <section className="space-y-4" aria-label="Exam and Assessment agents">
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {/* Header & Start/Stop bar (matches other modules) */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="relative mt-1 flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-100">
              <Workflow className="size-6" />
              {active && (
                <span className="absolute -right-1 -top-1 flex size-4">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-4 rounded-full bg-emerald-500 ring-2 ring-white" />
                </span>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">Exam &amp; Assessment agents: make the question papers</h3>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold ${workerActive ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : queue?.status === 'completed' ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-slate-200 bg-slate-50 text-slate-600'}`}>
                  <span className={`size-2 rounded-full ${workerActive ? 'animate-pulse bg-emerald-500' : queue?.status === 'completed' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  {priorityInProgress
                    ? (queue?.priority?.state === 'queued' ? 'Selected chapter queued' : 'Selected chapter running · loop paused')
                    : backfillPending
                      ? (queue?.backfill?.status === 'queued' ? 'Missing papers queued' : 'Adding missing papers')
                      : queue ? QUEUE_LABEL[queue.status] : 'Stopped / Idle'}
                </span>
                {chain && <span className="rounded-md border border-indigo-100 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{chain}</span>}
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">
                Choose a chapter to run it by itself, or opt in to continuing through later matching chapters. Run selected now pauses the current loop, shows the selected chapter&apos;s progress, then resumes the loop automatically.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {workerActive ? (
              <button
                type="button"
                disabled={acting}
                onClick={() => void act(() => stopExamAssessmentQueue(context))}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-900 shadow-sm transition hover:bg-amber-100 disabled:opacity-60"
              >
                {acting ? <Loader2 className="size-3.5 animate-spin" /> : <Pause className="size-3.5" />}
                Stop Agent
              </button>
            ) : (
              (chapterId === null || followOn) && (
                <button
                  type="button"
                  disabled={live === null || acting || queuePreview.length === 0}
                  onClick={() => void start()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm shadow-emerald-200 transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {acting ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5 fill-current" />}
                  Start sequence ({queuePreview.length})
                </button>
              )
            )}
            {completedQueueChapters > 0 && (
              <button
                type="button"
                disabled={acting || backfillPending || priorityInProgress}
                onClick={() => void act(() => backfillMissingExamAssessmentPapers(context))}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 shadow-sm transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {acting || backfillPending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                {backfillPending ? 'Adding missing papers' : `Add missing papers (${completedQueueChapters} completed)`}
              </button>
            )}
            <button
              type="button"
              aria-label="Refresh current state"
              onClick={() => void Promise.all([refreshLive(), refreshQueue()])}
              title="Refresh current state"
              className="flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              <RefreshCw className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Agent Collaboration Pipeline bar & live activity */}
        <div className="space-y-3 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/60 via-purple-50/40 to-slate-50/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="size-5 shrink-0 text-indigo-600" />
            <span className="text-xs font-bold text-slate-900">Agent Collaboration Pipeline:</span>
            {agents.map((a, i) => {
              const st = statusOf(a.order);
              return (
                <span key={a.agent_id} className="inline-flex items-center gap-2">
                  <span
                    title={`${a.name}: ${st}`}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st === 'failed' ? 'bg-red-100 text-red-800' : CHIP_TONE[i % CHIP_TONE.length]} ${st === 'running' ? 'ring-2 ring-amber-400' : ''} ${st === 'pending' || st === 'skipped' ? 'opacity-70' : ''}`}
                  >
                    {st === 'running' ? <Loader2 className="size-3 animate-spin" /> : st === 'completed' ? <CheckCircle2 className="size-3" /> : st === 'failed' ? <XCircle className="size-3" /> : <Bot className="size-3" />}
                    Agent {a.order}: {shortName(a.name)}
                  </span>
                  {i < agents.length - 1 && <ArrowRight className="size-3.5 text-indigo-400" />}
                </span>
              );
            })}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2.5 text-xs text-slate-700">
            {active ? (
              <div className="flex items-start gap-2">
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-amber-600" />
                <div>
                  <p>
                    <b>{workingAgent ? `Agent ${workingAgent.order}: ${workingAgent.name}` : 'Server worker active'}</b>
                    {currentChapter ? ` · ${currentChapter.name}` : ''}
                    {currentStd || currentSub ? ` (${[currentStd, currentSub].filter(Boolean).join(' · ')})` : ''}
                    {sinceUpdate > 0 ? ` · ${sinceUpdate}s` : ''}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {queue?.current_activity || workingAgent?.tasks[0] || 'Processing chapters and paper types sequentially on the server.'}
                  </p>
                  {queue && (
                    <p className="mt-1 font-medium text-amber-800">
                      {priorityInProgress
                        ? 'The original loop is paused at a safe checkpoint. This view now tracks only the selected chapter; the original loop resumes automatically when it finishes.'
                        : 'Select a chapter and choose Run selected now. It runs only that chapter, then the original loop resumes automatically.'}
                    </p>
                  )}
                </div>
              </div>
            ) : queue?.status === 'completed' ? (
              <p className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                <span>{queue.current_activity || queue.note || 'All queued chapters and paper types are completed.'}</span>
              </p>
            ) : (
              <p className="flex items-center gap-2 text-slate-600">
                <Clock className="size-4 shrink-0 text-slate-400" />
                <span>
                  Ready. {chapterId !== null && !followOn
                    ? <>Click <b>Generate selected chapter</b> to run this chapter only.</>
                    : <>Click <b>Start sequence</b> to run the {queuePreview.length} chapter{queuePreview.length === 1 ? '' : 's'} in scope.</>}
                  {' '}The agents run in order and update the status below.
                </span>
              </p>
            )}
            {queue?.priority && (
              <p className={`mt-2 border-t border-slate-100 pt-2 font-medium ${queue.priority.state === 'failed' || queue.priority.state === 'cancelled' ? 'text-red-700' : queue.priority.state === 'completed' || queue.priority.state === 'skipped' ? 'text-emerald-800' : 'text-indigo-800'}`}>
                Priority chapter · {queue.priority.chapter_name} ({queue.priority.standard} · {queue.priority.subject}) · {queue.priority.state}
                {queue.priority.note ? ` — ${queue.priority.note}` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Scope & Difficulty Mix filters */}
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 md:grid-cols-3">
          <label className="text-xs font-medium text-slate-600">
            Standard
            <select className={`${field} mt-1 w-full`} value={standard} onChange={(e) => { setStandard(e.target.value); setSubject(''); setChapterId(null); setFollowOn(true); setError(null); }}>
              <option value="">All standards</option>
              {standards.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Subject
            <select className={`${field} mt-1 w-full`} value={subject} onChange={(e) => { setSubject(e.target.value); setChapterId(null); setFollowOn(true); setError(null); }}>
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Chapter to generate (optional)
            <select className={`${field} mt-1 w-full`} value={chapterId ?? ''} onChange={(e) => { const id = e.target.value ? Number(e.target.value) : null; setChapterId(id); setFollowOn(id === null); setError(null); }}>
              <option value="">First matching chapter</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.standard} · {c.subject} — {c.name} ({c.valid >= c.target ? `${c.valid}/${c.target} ready` : `${c.valid} of ${c.target} questions`}{completedChapterIds.has(c.id) ? ', Completed' : ''}{c.concepts === 0 ? ', no concepts' : ''})
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2 text-xs text-slate-700 md:col-span-2">
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={onlyReadyBank} onChange={(e) => { setOnlyReadyBank(e.target.checked); setError(null); }} />
              <span>Only chapters with full question bank ready (valid ≥ target, e.g. 100) · {live === null ? 'loading' : `${readyOptionsCount} of ${options.length} ready`}</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={skipCompleted} onChange={(e) => { setSkipCompleted(e.target.checked); setError(null); }} />
              <span>Skip chapters already completed in the current run{completedQueueChapters > 0 ? ` (${completedQueueChapters} completed)` : ''}</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5" checked={customMix} onChange={(e) => setCustomMix(e.target.checked)} />
              <span>Change the difficulty mix of each paper (now {easy}% easy, {hard}% hard, the rest medium)</span>
            </label>
            {customMix && (
              <div className="grid max-w-xs grid-cols-2 gap-2">
                <input aria-label="Easy %" type="number" min={0} max={100} className={`${field} w-full`} value={easy} onChange={(e) => setEasy(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
                <input aria-label="Hard %" type="number" min={0} max={100} className={`${field} w-full`} value={hard} onChange={(e) => setHard(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
              </div>
            )}
          </div>
          <div className="space-y-2 text-xs text-slate-700">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                checked={followOn}
                disabled={live === null || (chapterId !== null && laterMatchingChapters === 0)}
                onChange={(e) => setFollowOn(e.target.checked)}
              />
              <span>
                {chapterId !== null
                  ? `Also continue through ${laterMatchingChapters} later matching chapter${laterMatchingChapters === 1 ? '' : 's'}`
                  : 'Continue after the first matching chapter'}
                {' '}· {live === null ? 'loading' : `${queuePreview.length} chapter${queuePreview.length === 1 ? '' : 's'} in this run`}
              </span>
            </label>
          </div>
          <p className="text-[11px] leading-5 text-slate-500 md:col-span-3">
            Refreshing or closing this page does not stop the server worker. Papers are saved unscheduled (10 questions each from the chapter&apos;s bank, with PDF generation handled by the server): nothing is shown to students until a teacher schedules it. Use <b>Add missing papers</b> to fill missing paper types (Homework, Assignment, Project, Worksheet, etc.) for completed chapters without restarting from #1.
            {live ? ` School scope: ${live.standards_count ?? standards.length} standard(s), ${chapters.length} chapter(s).` : ''}
            {live?.live ? ` ${String(live.live.papers ?? 0)} question paper(s) this year (${String(live.live.agent_made ?? 0)} made by agents).` : ''}
            {live?.exam_types?.length ? ` Paper Types: ${live.exam_types.join(', ')}.` : ''}
            {' '}Run selected now always starts only the chosen chapter, regardless of the continuation setting.
          </p>
        </div>

        {chosen && (
          <div className="grid gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                {chapterId !== null ? 'Selected chapter' : 'Next chapter'}
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-slate-900">{chosen.name}</p>
              <p className="mt-0.5 text-xs text-slate-600">{chosen.standard} · {chosen.subject}</p>
              {chosen.concepts === 0 ? (
                <p className="mt-2 text-xs text-amber-800">No concepts are mapped to this chapter; the pipeline may skip generation until concepts are available.</p>
              ) : (
                <p className="mt-2 text-xs text-slate-600">
                  {chosen.valid} of {chosen.target} valid questions in the chapter bank
                  {chosen.valid >= chosen.target
                    ? ' · target met; existing questions are available for paper building'
                    : ` · ${Math.max(0, chosen.target - chosen.valid)} more needed to reach the target`}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-center">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Sequence scope</span>
                <span className="mt-0.5 block text-sm font-bold text-indigo-800">
                  {queuePreview.length} chapter{queuePreview.length === 1 ? '' : 's'}
                </span>
                <span className="block text-[10px] text-slate-500">{followOn ? 'sequential run' : 'selected only'}</span>
              </div>
              {chapterId !== null && (
                <button
                  type="button"
                  disabled={live === null || acting || backfillPending || (active && priorityInProgress)}
                  onClick={() => void runSelectedChapter()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {acting || backfillPending || (active && priorityInProgress)
                    ? <Loader2 className="size-3.5 animate-spin" />
                    : <Play className="size-3.5 fill-current" />}
                  {queue?.priority?.state === 'queued'
                    ? 'Selected chapter queued'
                    : queue?.priority?.state === 'running'
                      ? 'Selected chapter running'
                      : active
                        ? 'Run selected now'
                        : 'Generate this chapter'}
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </p>
        )}
      </div>

        {queue?.backfill && (
          <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-indigo-950">
                {backfillPending ? <Loader2 className="size-4 animate-spin text-indigo-700" /> : <CheckCircle2 className="size-4 text-indigo-700" />}
                Missing papers for completed chapters
              </p>
              <span className="text-xs text-indigo-900">
                {queue.backfill.progress.processed} of {queue.backfill.progress.total} checked · {queue.backfill.progress.papers_saved} new paper(s) saved
                {queue.backfill.progress.failed > 0 ? ` · ${queue.backfill.progress.failed} failed` : ''}
                {queue.backfill.progress.skipped > 0 ? ` · ${queue.backfill.progress.skipped} skipped` : ''}
              </span>
            </div>
            {queue.backfill.current_chapter?.state === 'running' && (
              <p className="text-xs text-indigo-900">
                Checking {queue.backfill.current_chapter.name}
                {queue.backfill.current_chapter.standard || queue.backfill.current_chapter.subject
                  ? ` (${[queue.backfill.current_chapter.standard, queue.backfill.current_chapter.subject].filter(Boolean).join(' · ')})`
                  : ''}
                {queue.backfill.current_chapter.missing_types.length > 0
                  ? ` · adding ${queue.backfill.current_chapter.missing_types.join(', ')}`
                  : ''}
              </p>
            )}
            {queue.backfill.progress.total > 0 && (
              <div className="h-1.5 overflow-hidden rounded-full bg-indigo-100" role="progressbar" aria-label="Missing-paper backfill progress" aria-valuemin={0} aria-valuemax={queue.backfill.progress.total} aria-valuenow={queue.backfill.progress.processed}>
                <div className="h-full rounded-full bg-indigo-600" style={{ width: `${(queue.backfill.progress.processed / queue.backfill.progress.total) * 100}%` }} />
              </div>
            )}
            {queue.backfill.note && <p className="text-xs text-indigo-900">{queue.backfill.note}</p>}
          </div>
        )}

      {queue?.paused_loop && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <Pause className="size-4" /> Continuous loop paused
            </p>
            <span className="text-xs text-amber-900">
              {queue.paused_loop.progress.completed + queue.paused_loop.progress.failed} of {queue.paused_loop.total} chapters processed · {queue.paused_loop.progress.papers_saved} paper(s) saved
              {queue.paused_loop.progress.failed > 0 ? ` · ${queue.paused_loop.progress.failed} failed` : ''}
            </span>
          </div>
          <p className="text-xs text-amber-900">
            {queue.paused_loop.current_chapter
              ? `Will resume at ${queue.paused_loop.current_chapter.name} (${queue.paused_loop.current_chapter.standard ?? 'Standard'} · ${queue.paused_loop.current_chapter.subject ?? 'Subject'}), chapter ${queue.paused_loop.index + 1} of ${queue.paused_loop.total}.`
              : `The original sequence will resume after this selected run (${queue.paused_loop.total} chapters in its queue).`}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-amber-100" role="progressbar" aria-label="Paused loop progress" aria-valuemin={0} aria-valuemax={queue.paused_loop.total} aria-valuenow={queue.paused_loop.progress.completed + queue.paused_loop.progress.failed}>
            <div className="h-full rounded-full bg-amber-500" style={{ width: `${((queue.paused_loop.progress.completed + queue.paused_loop.progress.failed) / Math.max(1, queue.paused_loop.total)) * 100}%` }} />
          </div>
        </div>
      )}

      {/* Standards & Chapters progress + Queue table */}
      {queue && progress && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Standards progress</p>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-slate-700">
                <span>Completed: <b className="text-emerald-700 tabular-nums">{progress.standards.completed}</b></span>
                <span>Processing: <b className="text-amber-700 tabular-nums">{progress.standards.processing}</b></span>
                <span>Pending: <b className="text-slate-900 tabular-nums">{progress.standards.pending}</b></span>
                <span className="text-slate-400">Total: {progress.standards.total}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Chapters progress</p>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-slate-700">
                <span>Completed: <b className="text-emerald-700 tabular-nums">{doneChapters}</b></span>
                <span>Processing: <b className="text-amber-700 tabular-nums">{processingChapters}</b></span>
                <span>Pending: <b className="text-slate-900 tabular-nums">{pendingChapters}</b></span>
                {skippedChapters > 0 && <span>Skipped: <b className="text-slate-600 tabular-nums">{skippedChapters}</b></span>}
                {failedChapters > 0 && <span>Failed: <b className="text-red-700 tabular-nums">{failedChapters}</b></span>}
                <span className="text-slate-400">Total: {progress.chapters.total} · {papersSaved} paper(s) saved</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-900">
              {QUEUE_LABEL[queue.status]} · {doneChapters} completed · {processingChapters} processing · {pendingChapters} pending
              {skippedChapters > 0 ? ` · ${skippedChapters} skipped` : ''}
              {failedChapters > 0 ? ` · ${failedChapters} failed` : ''}
              {' '}· {papersSaved} paper(s) saved
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Chapter processing progress"
            aria-valuemin={0}
            aria-valuemax={queue.chapters.length}
            aria-valuenow={Math.min(processedChapters, queue.chapters.length)}
          >
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(processedChapters / Math.max(1, queue.chapters.length)) * 100}%` }} />
          </div>
          {queue.note && <p className="text-xs text-slate-600">{queue.note}</p>}

          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-100">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  {['#', 'Standard', 'Subject', 'Chapter', 'Status', 'Papers saved', 'Result'].map((h) => (
                    <th key={h} className="px-2.5 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {queue.chapters.map((c, i) => {
                  const meta = chapterMap.get(c.id);
                  return (
                    <tr key={c.id} className="border-t border-slate-100 text-slate-700">
                      <td className="px-2.5 py-1.5 tabular-nums">{i + 1}</td>
                      <td className="px-2.5 py-1.5 text-slate-600">{c.standard || meta?.standard || '—'}</td>
                      <td className="px-2.5 py-1.5 text-slate-600">{c.subject || meta?.subject || '—'}</td>
                      <td className="px-2.5 py-1.5 font-medium text-slate-900">{c.name}</td>
                      <td className="px-2.5 py-1.5">
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${CHAPTER_STYLE[c.state]}`}>{CHAPTER_LABEL[c.state]}</span>
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums">{c.papers}</td>
                      <td className="px-2.5 py-1.5 text-slate-500">{c.note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {queue?.priority && (priorityInProgress || priorityFinished) && (
        <div className={`space-y-3 rounded-xl border p-4 ${queue.priority.state === 'failed' || queue.priority.state === 'cancelled' ? 'border-red-200 bg-red-50/50' : queue.priority.state === 'completed' || queue.priority.state === 'skipped' ? 'border-emerald-200 bg-emerald-50/50' : 'border-indigo-200 bg-indigo-50/50'}`} aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {priorityInProgress ? 'Selected chapter run' : 'Selected chapter result'}
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                {queue.priority.standard} · {queue.priority.subject} — {queue.priority.chapter_name}
              </p>
            </div>
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold capitalize text-slate-800">
              {queue.priority.state === 'running' ? <Loader2 className="mr-1 inline size-3 animate-spin" /> : null}
              {queue.priority.state}
            </span>
          </div>
          <p className="text-xs text-slate-700">
            {priorityRun?.final?.headline ?? queue.priority.note}
            {queue.priority.papers_saved !== undefined ? ` · ${queue.priority.papers_saved} paper(s) saved` : ''}
            {queue.priority.run_id ? <> · Run <code className="font-mono">{queue.priority.run_id}</code></> : ''}
          </p>
          {queue.priority.agents && queue.priority.agents.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {queue.priority.agents.map((agent) => (
                <span key={agent.order} className={`rounded-md px-2 py-1 text-[11px] font-medium ${agent.status === 'failed' ? 'bg-red-100 text-red-800' : agent.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : agent.status === 'running' ? 'bg-amber-100 text-amber-800' : 'bg-white text-slate-600'}`}>
                  Agent {agent.order}: {agent.name} · {agent.status}
                </span>
              ))}
            </div>
          )}
          {queue.priority.batches && queue.priority.batches.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>{['Question type', 'Batch', 'Asked', 'Saved', 'Duplicates', 'Invalid', 'Still required'].map((heading) => <th key={heading} className="px-2.5 py-2 font-semibold">{heading}</th>)}</tr>
                </thead>
                <tbody>
                  {queue.priority.batches.map((batch, i) => (
                    <tr key={`${batch.at}-${i}`} className="border-t border-slate-100 tabular-nums text-slate-700">
                      <td className="px-2.5 py-1.5">{batch.type}</td>
                      <td className="px-2.5 py-1.5">{batch.batch}</td>
                      <td className="px-2.5 py-1.5">{batch.asked}</td>
                      <td className="px-2.5 py-1.5 font-semibold text-emerald-700">{batch.stored}</td>
                      <td className="px-2.5 py-1.5">{batch.duplicates}</td>
                      <td className="px-2.5 py-1.5">{batch.invalid}</td>
                      <td className="px-2.5 py-1.5">{batch.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {priorityRun?.steps.length ? (
            <details className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                View selected run agent results
              </summary>
              <div className="mt-3 space-y-3">
                {priorityRun.steps.map((step, index) => {
                  const stepState = toStepState(step, priorityRun.steps[index + 1], priorityRun.steps[index - 1]);
                  return (
                    <div key={`${step.step}-${step.agent_id}`} className="rounded-lg border border-slate-100 p-3">
                      <p className="text-xs font-semibold text-slate-900">Agent {step.step}: {step.agent_name} · {step.status}</p>
                      {step.records && <p className="mt-1 text-xs text-slate-600">Fetched {step.records.fetched} · Processed {step.records.processed} · Produced {step.records.produced}</p>}
                      {stepState.result.findings.length > 0 && (
                        <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-700">
                          {stepState.result.findings.map((finding, i) => <li key={`${step.step}-finding-${i}`}>{finding}</li>)}
                        </ul>
                      )}
                      {step.tables.map((table) => <div key={`${step.step}-${table.key}`} className="mt-2"><DataTable table={table} /></div>)}
                    </div>
                  );
                })}
              </div>
            </details>
          ) : null}
        </div>
      )}

      {finalNote && !active && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> {finalNote}</p>
        </div>
      )}

      {typesTable && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="mb-2 text-sm font-semibold text-slate-900">
            {currentChapter ? `${currentChapter.name}${currentStd || currentSub ? ` (${[currentStd, currentSub].filter(Boolean).join(' · ')})` : ''}: ` : ''}Paper Types, from the database
          </p>
          <DataTable table={typesTable} />
        </div>
      )}

      {queue && queue.batches.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-900">Generation batches (each is a real generator call, checked and saved before the next starts)</p>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  {['#', 'Standard', 'Subject', 'Chapter', 'Question type', 'Batch', 'Asked', 'Stored', 'Duplicates', 'Invalid', 'Still required', 'Finished'].map((h) => (
                    <th key={h} className="px-2 py-1 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {queue.batches.map((b, i) => (
                  <tr key={`${b.at}-${i}`} className="border-t border-slate-100 tabular-nums text-slate-700">
                    <td className="px-2 py-1">{i + 1}</td>
                    <td className="px-2 py-1">{b.standard || '—'}</td>
                    <td className="px-2 py-1">{b.subject || '—'}</td>
                    <td className="px-2 py-1">{b.chapter}</td>
                    <td className="px-2 py-1">{b.type}</td>
                    <td className="px-2 py-1">{b.batch}</td>
                    <td className="px-2 py-1">{b.asked}</td>
                    <td className="px-2 py-1 font-semibold text-emerald-700">{b.stored}</td>
                    <td className="px-2 py-1">{b.duplicates}</td>
                    <td className="px-2 py-1">{b.invalid}</td>
                    <td className="px-2 py-1">{b.remaining}</td>
                    <td className="px-2 py-1">{new Date(b.at).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed per-agent execution info */}
      <div className="space-y-1">
        {agents.map((spec, i) => {
          const n = spec.order;
          const stored = stepOf(n);
          const step = stored ? toStepState(stored, stepOf(n + 1), stepOf(n - 1)) : null;
          const handoff = step?.result.passed_to_next ?? null;

          return (
            <div key={spec.agent_id}>
              <AgentPanel
                spec={spec}
                status={statusOf(n)}
                step={step}
                open={!!open[n]}
                onToggle={() => setOpen((o) => ({ ...o, [n]: !o[n] }))}
                prevName={i > 0 ? agents[i - 1].name : null}
              />
              {i < agents.length - 1 && <Handoff handoff={handoff} />}
            </div>
          );
        })}
      </div>
      {chosen && !queue && <p className="text-[11px] text-slate-500">Ready: {chosen.standard} · {chosen.subject} — {chosen.name} ({chosen.valid} valid questions).</p>}
    </section>
  );
}
