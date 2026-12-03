'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, CircleSlash, Clock, ExternalLink, Hourglass, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';

import type { IntelligenceContext } from '@/lib/intelligence/client';
import {
  getQuestionPaperRuns,
  type PaperAgentState,
  type PaperPoolQuestion,
  type PaperRun,
  type PaperRunAgent,
  type PaperRunState,
} from '@/lib/exam-assessment/question-paper-agent-client';
import { clock, formatDuration, useServerNow } from './execution-tracker';
import { EXAM_MODULE_PAPERS_HREF } from './question-paper-builder';

interface Props {
  readContext: () => IntelligenceContext;
}

const RUN_BADGE: Record<PaperRunState, { label: string; tone: string }> = {
  working: { label: 'An agent is working', tone: 'border-sky-300 bg-sky-50 text-sky-800' },
  awaiting_confirmation: { label: 'Waiting for your confirmation', tone: 'border-amber-300 bg-amber-50 text-amber-800' },
  completed: { label: 'Question paper created', tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  already_exists: { label: 'Already existed (no copy made)', tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  failed: { label: 'Stopped: nothing created', tone: 'border-rose-300 bg-rose-50 text-rose-800' },
  expired: { label: 'Not confirmed (expired)', tone: 'border-slate-300 bg-slate-100 text-slate-700' },
};

const AGENT_LABEL: Record<PaperAgentState, string> = {
  completed: 'Completed',
  working: 'Working now',
  failed: 'Failed',
  stopped: 'Stopped without a result',
  pending: 'Pending',
  skipped: 'Not run (an earlier agent stopped)',
  waiting_for_confirmation: 'Waiting for your confirmation',
  expired: 'Not run (confirmation expired)',
};

function AgentIcon({ state }: { state: PaperAgentState }) {
  const base = 'mt-0.5 size-4 shrink-0';
  switch (state) {
    case 'completed':
      return <CheckCircle2 className={`${base} text-emerald-600`} aria-hidden="true" />;
    case 'working':
      return <Loader2 className={`${base} animate-spin text-sky-600 motion-reduce:animate-none`} aria-hidden="true" />;
    case 'failed':
    case 'stopped':
      return <TriangleAlert className={`${base} text-rose-600`} aria-hidden="true" />;
    case 'waiting_for_confirmation':
      return <Hourglass className={`${base} text-amber-600`} aria-hidden="true" />;
    case 'skipped':
    case 'expired':
      return <CircleSlash className={`${base} text-slate-400`} aria-hidden="true" />;
    default:
      return <Circle className={`${base} text-slate-300`} aria-hidden="true" />;
  }
}

function segmentTone(state: PaperAgentState): string {
  if (state === 'completed') return 'bg-emerald-500';
  if (state === 'working') return 'animate-pulse bg-sky-500 motion-reduce:animate-none';
  if (state === 'failed' || state === 'stopped') return 'bg-rose-500';
  if (state === 'waiting_for_confirmation') return 'bg-amber-400';
  return 'bg-slate-200';
}

function Agent({ agent }: { agent: PaperRunAgent }) {
  return (
    <li className="flex items-start gap-2 text-[11px] text-slate-700">
      <AgentIcon state={agent.state} />
      <span className="min-w-0">
        <span className="font-bold text-slate-900">
          {agent.agent_name} · step {agent.step}: {agent.step_name}
        </span>{' '}
        <span className={agent.state === 'failed' || agent.state === 'stopped' ? 'font-semibold text-rose-700' : agent.state === 'working' ? 'font-semibold text-sky-700' : 'text-slate-500'}>
          {AGENT_LABEL[agent.state]}
        </span>
        {agent.duration_ms !== null ? <span className="text-slate-500"> · took {formatDuration(agent.duration_ms / 1000)}</span> : null}
        {agent.started_at ? <span className="text-slate-500"> · started {clock(agent.started_at)}</span> : null}
        {agent.error || agent.summary ? <span className="block leading-4 text-slate-600">{agent.error ?? agent.summary}</span> : null}
      </span>
    </li>
  );
}

function SelectedQuestions({ questions, notFound }: { questions: PaperPoolQuestion[]; notFound: number[] }) {
  return (
    <div className="space-y-1" data-testid="selected-questions">
      <ol className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5">
        {questions.map((q, i) => (
          <li key={q.id} className="rounded-md border border-slate-100 bg-slate-50 px-2 py-1.5 text-[11px] leading-4 text-slate-800">
            <span className="font-bold text-slate-500">{i + 1}.</span> {q.question}
            <span className="mt-0.5 block text-[10px] text-slate-500">
              {[q.format_label ?? q.format_code, q.bloom, q.difficulty, `${q.marks} mark${q.marks === 1 ? '' : 's'}`, q.concept].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ol>
      {notFound.length > 0 ? (
        <p className="text-[10px] leading-3.5 text-amber-800">{notFound.length} selected question(s) are no longer valid questions in the Question Master and are not listed.</p>
      ) : null}
    </div>
  );
}

function RunCard({ run, serverTime, readContext }: { run: PaperRun; serverTime: string; readContext: () => IntelligenceContext }) {
  const live = run.state === 'working' || run.state === 'awaiting_confirmation';
  const now = useServerNow(serverTime, live);
  const elapsed = run.finished_at ? run.elapsed_seconds : run.started_at ? Math.max(0, (now - Date.parse(run.started_at)) / 1000) : null;
  const badge = RUN_BADGE[run.state];
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<{ questions: PaperPoolQuestion[]; notFound: number[] } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || detail || loading) return;
    setLoading(true);
    setDetailError(null);
    try {
      const r = await getQuestionPaperRuns(readContext(), { runId: run.run_id });
      const one = r.runs[0];
      setDetail({ questions: one?.questions ?? [], notFound: one?.questions_not_found ?? [] });
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'The selected questions could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const where = [run.standard ? `Std ${run.standard}` : null, run.subject, run.chapter_name || `Chapter ${run.chapter_id}`].filter(Boolean).join(' · ');
  const pending = run.agents.filter((a) => a.state === 'pending' || a.state === 'waiting_for_confirmation').length;

  return (
    <article className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5" data-testid="paper-run" data-state={run.state}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-900">{where}</p>
          <p className="text-[10px] text-slate-500">
            Request {run.run_id.startsWith('legacy-') ? `#${run.run_id.slice(7)}` : run.run_id.slice(3, 11)}
            {run.started_at ? ` · started ${clock(run.started_at)}` : ''}
            {elapsed !== null ? ` · ${run.finished_at ? 'took' : 'running for'} ${formatDuration(elapsed)}` : ''}
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.tone}`}>
          {run.state === 'working' ? <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Clock className="size-3" aria-hidden="true" />}
          {badge.label}
        </span>
      </div>

      <div>
        <ol className="flex gap-1" aria-label="Agents">
          {run.agents.map((a) => (
            <li key={a.step} title={`Step ${a.step}: ${a.step_name}: ${AGENT_LABEL[a.state]}`} className={`h-1.5 flex-1 rounded-full ${segmentTone(a.state)}`} />
          ))}
        </ol>
        <p className="mt-1 text-[11px] font-semibold text-slate-700">
          {run.steps_done} of {run.steps_total} steps done
          {pending > 0 ? ` · ${pending} pending` : ''}
          {run.current_agent ? ` · working now: ${run.current_agent}` : ''}
        </p>
      </div>

      <ul className="space-y-1.5" aria-label="What each agent did">
        {run.agents.map((a) => (
          <Agent key={a.step} agent={a} />
        ))}
      </ul>

      <p className={`text-[11px] leading-4 ${run.state === 'failed' ? 'text-rose-700' : 'text-slate-700'}`}>{run.message}</p>

      {run.selected_count > 0 ? (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => void toggle()}
            aria-expanded={open}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            {open ? 'Hide' : 'View'} the {run.selected_count} selected question{run.selected_count === 1 ? '' : 's'}
          </button>
          {open && loading ? (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-600" role="status">
              <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading the selected questions…
            </p>
          ) : null}
          {open && detailError ? <p className="text-[11px] text-rose-700">{detailError}</p> : null}
          {open && detail ? <SelectedQuestions questions={detail.questions} notFound={detail.notFound} /> : null}
        </div>
      ) : null}

      {run.paper ? (
        <div className={`rounded-lg border p-2.5 text-[11px] leading-4 ${run.paper.deleted ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-emerald-200 bg-emerald-50/60 text-slate-800'}`} data-testid="run-paper">
          <p className="font-bold">
            {run.paper.name ?? 'Question paper'} <span className="font-normal text-slate-500">· #{run.paper.id}</span>
          </p>
          {run.paper.deleted ? (
            <p>This paper was created and has since been deleted in the Exam module.</p>
          ) : (
            <>
              <p>
                {run.paper.question_count} questions · {run.paper.total_marks} marks · {run.paper.time_allowed} minutes · type {run.paper.exam_type}
              </p>
              <a href={EXAM_MODULE_PAPERS_HREF} className="mt-1 inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
                Open in the Exam module <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}

/**
 * The Question Paper workflow, as the Exam & Assessment agents run it: each request from question selection to the paper, with the three
 * steps of the Paper Validator & Publisher (read the question pool, check the selection, create the paper), what each did and took, which is working now, which are
 * still pending, the selected questions, and the paper made. Read from the server's own run records, and refreshed by itself.
 */
export function QuestionPaperRunsPanel({ readContext }: Props) {
  const [data, setData] = useState<{ runs: PaperRun[]; serverTime: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const contextRef = useRef(readContext);
  useEffect(() => {
    contextRef.current = readContext;
  });
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  });

  const load = useCallback(async () => {
    try {
      const r = await getQuestionPaperRuns(contextRef.current(), { limit: 15 });
      setData({ runs: r.runs, serverTime: r.server_time });
      setError(null);
      setUpdatedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The question paper runs could not be loaded.');
    }
  }, []);

  // Fast while an agent is working, slower while it waits for a confirmation, slow when everything is finished.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      await load();
      if (stopped) return;
      const runs = dataRef.current?.runs ?? [];
      const delay = runs.some((r) => r.state === 'working') ? 3000 : runs.some((r) => r.state === 'awaiting_confirmation') ? 10000 : 30000;
      timer = setTimeout(tick, delay);
    };
    void tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const working = data?.runs.filter((r) => r.state === 'working').length ?? 0;
  const waiting = data?.runs.filter((r) => r.state === 'awaiting_confirmation').length ?? 0;

  return (
    <section className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4" data-testid="question-paper-runs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Question paper workflow</h3>
          <p className="text-xs leading-4 text-slate-600">
            Each request to turn selected Question Master questions into a question paper, from the selection to the paper in the Exam module. These are the three
            steps of <b>Agent 4 · Paper Validator &amp; Publisher</b> when a teacher chooses the questions by hand in Teach/Learn: <b>1 Read the question pool</b> → <b>2 Check the
            selection</b> → <b>3 Create the paper</b> (which only runs after you confirm). This updates by itself.
          </p>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">
            The agents above can build the same paper without a hand-made selection; here a teacher chooses the questions and confirms, and these steps carry it out. They are
            recorded against the same agent, so they are part of the same workflow and history, not a separate one.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
        >
          <RefreshCw className="size-3" aria-hidden="true" /> Refresh
        </button>
      </div>

      {data ? (
        <p className="text-[11px] font-semibold text-slate-700" role="status" aria-live="polite">
          {working > 0 ? `${working} request${working === 1 ? '' : 's'} with an agent working now` : 'No agent is working right now'}
          {waiting > 0 ? ` · ${waiting} waiting for a confirmation` : ''}
          {updatedAt ? <span className="font-normal text-slate-500"> · updated {new Date(updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span> : null}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      ) : null}

      {!data && !error ? (
        <p className="flex items-center gap-2 text-xs text-slate-600" role="status">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading the question paper runs…
        </p>
      ) : null}

      {data && data.runs.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs leading-4 text-slate-600" data-testid="no-runs">
          No question paper has been started yet. In Teach/Learn, open a chapter whose Assessment is complete and choose <b>Create question paper</b>: its agents and
          their progress appear here.
        </p>
      ) : null}

      {data && data.runs.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {data.runs.map((run) => (
            <RunCard key={run.run_id} run={run} serverTime={data.serverTime} readContext={readContext} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
