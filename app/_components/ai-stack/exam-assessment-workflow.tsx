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
  getExamAssessmentQueue,
  getPipelineEso,
  getPipelineRun,
  getPipelineState,
  startExamAssessmentQueue,
  stopExamAssessmentQueue,
  type ExamAssessmentQueue,
  type ExamAssessmentQueueProgress,
  type PipelineAgentSpec,
  type PipelineRunDetail,
  type PipelineState,
  type PipelineTable,
} from '@/lib/ai-pipeline/module-agent-pipeline-client';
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
  const context = useMemo(() => {
    const s = readModuleWorkspaceSession();
    return { token: s.token ?? undefined, instituteId: s.instituteId ?? undefined, academicYear: s.academicYear ?? undefined, baseUrl: s.baseUrl ?? undefined };
  }, []);

  const [agents, setAgents] = useState<PipelineAgentSpec[]>([]);
  const [live, setLive] = useState<PipelineState | null>(null);
  const [queue, setQueue] = useState<ExamAssessmentQueue | null>(null);
  const [serverRun, setServerRun] = useState<PipelineRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const [standard, setStandard] = useState('');
  const [subject, setSubject] = useState('');
  const [chapterId, setChapterId] = useState<number | null>(null);
  const [easy, setEasy] = useState(30);
  const [hard, setHard] = useState(20);
  const [customMix, setCustomMix] = useState(false);
  const [followOn, setFollowOn] = useState(true);
  const [open, setOpen] = useState<Record<number, boolean>>({ 1: true });
  const [now, setNow] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);

  const onRanRef = useRef(onRan);
  useEffect(() => {
    onRanRef.current = onRan;
  }, [onRan]);
  const lastStatus = useRef<string | null>(null);
  const pollInFlight = useRef(false);
  const pollFailures = useRef(0);

  // Teach/Learn sends the chapter it just filled: /…/ai-stack?tab=automations&chapter=<id>.
  const preset = Number(useSearchParams().get('chapter') ?? 0);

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
      lastStatus.current = q?.status ?? null;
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
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNext = () => {
      if (stopped) return;
      timer = setTimeout(async () => {
        await refreshQueue(true);
        scheduleNext();
      }, active ? 4000 : 15000);
    };
    scheduleNext();
    return () => {
      stopped = true;
      clearInterval(clock);
      if (timer) clearTimeout(timer);
    };
  }, [refreshQueue, active]);

  const chapters = useMemo(() => live?.chapters ?? [], [live]);
  const standards = useMemo(() => Array.from(new Set(chapters.map((c) => c.standard))), [chapters]);
  const subjects = useMemo(() => Array.from(new Set(chapters.filter((c) => !standard || c.standard === standard).map((c) => c.subject))), [chapters, standard]);
  const options = useMemo(() => chapters.filter((c) => (!standard || c.standard === standard) && (!subject || c.subject === subject)), [chapters, standard, subject]);
  // Nothing has to be chosen: with no chapter picked (and none sent from Teach/Learn) the run starts at the first chapter of the list.
  const effectiveChapterId = chapterId ?? (preset > 0 && chapters.some((c) => c.id === preset) ? preset : (options[0]?.id ?? null));
  const chosen = chapters.find((c) => c.id === effectiveChapterId) ?? null;
  const queuePreview = useMemo(() => {
    const at = options.findIndex((c) => c.id === effectiveChapterId);
    if (at < 0) return [];

    return followOn ? options.slice(at) : options.slice(at, at + 1);
  }, [options, effectiveChapterId, followOn]);

  const act = useCallback(async (fn: () => Promise<ExamAssessmentQueue | null>) => {
    setActing(true);
    setError(null);
    try {
      const nextQueue = await fn();
      await syncQueueState(nextQueue);
      lastStatus.current = nextQueue?.status ?? null;
      onRanRef.current?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request failed.');
    } finally {
      setActing(false);
    }
  }, [syncQueueState]);

  const start = useCallback(
    () =>
      act(() =>
        startExamAssessmentQueue(context, {
          chapter_ids: queuePreview.map((c) => c.id),
          easy_pct: easy,
          hard_pct: hard,
          auto_approve: true,
        }),
      ),
    [act, context, queuePreview, easy, hard],
  );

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
  const doneChapters = progress?.chapters.completed ?? 0;
  const papersSaved = progress?.chapters.papers_saved ?? 0;
  const currentChapter = queue?.current_chapter ?? (queue && queue.chapters.length > 0 ? queue.chapters[Math.min(queue.index, queue.chapters.length - 1)] : null);
  const currentMeta = currentChapter ? chapterMap.get(currentChapter.id) : null;
  const currentStd = currentChapter?.standard ?? currentMeta?.standard;
  const currentSub = currentChapter?.subject ?? currentMeta?.subject;
  const sinceUpdate = queue && active ? Math.max(0, Math.round((now + offset - new Date(queue.updated_at).getTime()) / 1000)) : 0;
  const workingAgent = active && queue?.current_agent ? agents.find((a) => a.order === queue.current_agent) ?? null : null;
  const chain = agents.map((a) => shortName(a.name)).join(' ➔ ');
  const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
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
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold ${active ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : queue?.status === 'completed' ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-slate-200 bg-slate-50 text-slate-600'}`}>
                  <span className={`size-2 rounded-full ${active ? 'animate-pulse bg-emerald-500' : queue?.status === 'completed' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  {queue ? QUEUE_LABEL[queue.status] : 'Stopped / Idle'}
                </span>
                {chain && <span className="rounded-md border border-indigo-100 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{chain}</span>}
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">
                Click Start Agent once: all 4 agents run automatically, one by one, without manual approval—reading every Paper Type, generating missing questions in batches of 10, building papers, and saving them in the Exam module, chapter after chapter across the server.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {active ? (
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
              <button
                type="button"
                disabled={live === null || acting}
                onClick={() => void start()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm shadow-emerald-200 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {acting ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5 fill-current" />}
                Start Agent
              </button>
            )}
            <button
              type="button"
              onClick={() => void Promise.all([refreshLive(), refreshQueue()])}
              title="Refresh current state"
              className="flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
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
                <span>Idle. Click <b>Start Agent</b> once and every agent runs sequentially across all chapters and paper types until completed or stopped.</span>
              </p>
            )}
          </div>
        </div>

        {/* Scope & Difficulty Mix filters */}
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 md:grid-cols-3">
          <label className="text-xs font-medium text-slate-600">
            Standard
            <select className={`${field} mt-1 w-full`} value={standard} onChange={(e) => { setStandard(e.target.value); setSubject(''); setChapterId(null); }}>
              <option value="">All standards</option>
              {standards.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Subject
            <select className={`${field} mt-1 w-full`} value={subject} onChange={(e) => { setSubject(e.target.value); setChapterId(null); }}>
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Chapter to start from (optional)
            <select className={`${field} mt-1 w-full`} value={chapterId ?? ''} onChange={(e) => setChapterId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">First chapter in the list</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.standard} · {c.subject} — {c.name} ({c.valid} of {c.target} questions{c.concepts === 0 ? ', no concepts' : ''})
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2 text-xs text-slate-700 md:col-span-2">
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
              <input type="checkbox" className="mt-0.5" checked={followOn} onChange={(e) => setFollowOn(e.target.checked)} />
              <span>Continue sequentially across remaining chapters ({live === null ? 'loading…' : `${queuePreview.length} chapter${queuePreview.length === 1 ? '' : 's'} in run`})</span>
            </label>
          </div>
          <p className="text-[11px] leading-5 text-slate-500 md:col-span-3">
            Papers are saved unscheduled: nothing is shown to students until a teacher schedules it.
            {live ? ` School scope: ${live.standards_count ?? standards.length} standard(s), ${chapters.length} chapter(s).` : ''}
            {live?.live ? ` ${String(live.live.papers ?? 0)} question paper(s) this year (${String(live.live.agent_made ?? 0)} made by agents).` : ''}
            {live?.exam_types?.length ? ` Paper Types: ${live.exam_types.join(', ')}.` : ''}
          </p>
        </div>

        {error && (
          <p className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </p>
        )}
      </div>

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
                <span>Completed: <b className="text-emerald-700 tabular-nums">{progress.chapters.completed}</b></span>
                <span>Processing: <b className="text-amber-700 tabular-nums">{progress.chapters.processing}</b></span>
                <span>Pending: <b className="text-slate-900 tabular-nums">{progress.chapters.pending}</b></span>
                {progress.chapters.failed > 0 && <span>Failed: <b className="text-red-700 tabular-nums">{progress.chapters.failed}</b></span>}
                <span className="text-slate-400">Total: {progress.chapters.total} · {papersSaved} paper(s) saved</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-900">
              {QUEUE_LABEL[queue.status]} · {doneChapters} of {queue.chapters.length} chapter(s) completed · {papersSaved} paper(s) saved
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(doneChapters / Math.max(1, queue.chapters.length)) * 100}%` }} />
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
