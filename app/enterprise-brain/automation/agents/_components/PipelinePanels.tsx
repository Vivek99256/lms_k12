'use client';

/**
 * What the agents of a sequential pipeline actually did — shared by the Agent Management Dashboard, Run Log and Analytics
 * of every module whose agents form a backend pipeline (Users, Attendance, Time Table, Exam).
 *
 * Nothing here is a record. Every count, row, chart and sentence is read from the run the backend stored in `ai_audit_logs`
 * (through `GET /api/ai/<module>/agent/run`), which the browser-driven cycle and the background worker both write. The agent
 * list (purpose, tasks, tables, graph patterns) is the backend pipeline's own specification.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowDown, CheckCircle2, Clock, Loader2 } from 'lucide-react';

import { AgentPanel, StatusPill, toStepState, type Status } from '@/app/_components/ai-stack/module-agent-pipeline-card';
import {
  getPipelineRun,
  type PipelineHandoff,
  type PipelineModule,
  type PipelineRunDetail,
  type PipelineRunStep,
  type PipelineRunView,
  type PipelineStepResult,
  type PipelineTable,
} from '@/lib/ai-pipeline/module-agent-pipeline-client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { BreakdownBars, Card, Pill } from '../../../_components/primitives';

/** Agent Management module key -> the pipeline module whose stored runs can be read in detail. */
export const PIPELINE_DETAIL_MODULES: Record<string, PipelineModule> = { user: 'users', attendance: 'attendance', timetable: 'timetable', exam: 'exam', exam_assessment: 'exam_assessment', admissions: 'admission', transportation: 'transport', inventory: 'inventory' };

const stamp = (v?: string | null) => (v ? new Date(v.replace(' ', 'T')).toLocaleString() : '—');
const ageSeconds = (v?: string | null) => (v ? Math.max(0, (Date.now() - new Date(v.replace(' ', 'T')).getTime()) / 1000) : Infinity);

function useSession() {
  return useMemo(() => {
    const s = readModuleWorkspaceSession();
    return { token: s.token ?? undefined, instituteId: s.instituteId ?? undefined, academicYear: s.academicYear ?? undefined, baseUrl: s.baseUrl ?? undefined };
  }, []);
}

/** Polls the stored run (the newest, or a given one) and says whether a cycle is executing right now. */
export function usePipelineRun(module: PipelineModule, runId?: string | null) {
  const context = useSession();
  const [view, setView] = useState<PipelineRunView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setView(await getPipelineRun(module, context, runId ?? undefined));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The agent data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [module, context, runId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = view?.run ?? null;
  const auto = view?.automation ?? null;
  const live = !runId;
  const serverRunning = Boolean(live && run && !run.complete && !run.failed && ((auto?.cycle_running && auto.running_run_id === run.pipeline_run_id) || ageSeconds(run.last_activity_at) < 90));
  const startingUp = Boolean(live && auto?.cycle_running && (!run || run.complete || run.failed || auto.running_run_id !== run.pipeline_run_id));
  const busy = serverRunning || startingUp;

  useEffect(() => {
    if (runId) return undefined; // a finished, chosen run does not change
    const t = window.setInterval(() => {
      if (!document.hidden) void load();
    }, busy || auto?.active ? 4000 : 15000);

    return () => window.clearInterval(t);
  }, [busy, auto?.active, load, runId]);

  return { view, run, auto, error, loading, busy, serverRunning, startingUp, reload: load };
}

function statusOf(n: number, run: PipelineRunDetail | null, serverRunning: boolean, startingUp: boolean, currentAgent?: number | null): Status {
  if (serverRunning && currentAgent && n === currentAgent) return 'running';
  const s = run?.steps.find((x) => x.step === n);
  if (s) return s.status === 'completed' ? 'completed' : 'failed';
  if (serverRunning && !currentAgent && n === (run?.steps.length ?? 0) + 1) return 'running';
  if (startingUp && n === 1) return 'running';

  return 'pending';
}

// ---- Dashboard -------------------------------------------------------------

/** The latest cycle at a glance: each agent in order, its status, what it found, and what it handed on. */
export function PipelineDashboardPanel({ module, label }: { module: PipelineModule; label: string }) {
  const { view, run, auto, error, loading, busy, serverRunning, startingUp } = usePipelineRun(module);
  const agents = view?.agents ?? [];
  const facts = Object.entries(run?.final?.report ?? {}).filter(([, v]) => v === null || ['string', 'number'].includes(typeof v));
  const progress = auto?.progress;

  return (
    <div className="mb-6 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-slate-800">What the {label} agents did — latest cycle</h2>
        {auto && <span className="text-xs text-slate-500">Automation {auto.active ? 'running' : 'stopped'} · {auto.cycles} cycle(s) completed{auto.next_run_at && auto.active && !busy ? ` · next ${stamp(auto.next_run_at)}` : ''}</span>}
      </div>
      {auto?.current_activity && (
        <p className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
          {busy && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-600" />}
          <span>{auto.current_activity}</span>
        </p>
      )}
      {progress && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card className="p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Standards progress</p>
            <p className="mt-1 text-xs text-slate-700">
              Completed <b className="text-emerald-700">{progress.standards.completed}</b> · Processing <b className="text-amber-700">{progress.standards.processing}</b> · Pending <b className="text-slate-900">{progress.standards.pending}</b> <span className="text-slate-400">of {progress.standards.total}</span>
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Chapters progress</p>
            <p className="mt-1 text-xs text-slate-700">
              Completed <b className="text-emerald-700">{progress.chapters.completed}</b> · Processing <b className="text-amber-700">{progress.chapters.processing}</b> · Pending <b className="text-slate-900">{progress.chapters.pending}</b> <span className="text-slate-400">of {progress.chapters.total} · {progress.chapters.papers_saved} paper(s) saved</span>
            </p>
          </Card>
        </div>
      )}
      {error && <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      {loading && !view && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading the agents…</p>}
      {view && !run && !startingUp && <Card className="p-6"><p className="text-sm text-slate-500">No cycle has run for this institute yet. Start the automation and each agent&apos;s real result appears here as it finishes.</p></Card>}

      {run && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-gray-100 px-4 py-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" /> : run.complete ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertCircle className="h-3.5 w-3.5 text-red-500" />}
              <b className="text-slate-800">{busy ? 'Cycle in progress' : run.complete ? 'Cycle complete' : run.failed ? 'Cycle stopped at a gate' : 'Cycle interrupted'}</b>
            </span>
            <span>Run <b className="font-mono text-slate-800">{run.pipeline_run_id.slice(0, 8)}</b></span>
            <span>Started {stamp(run.started_at)}{run.started_by.name ? ` by ${run.started_by.name}` : ''}</span>
            <span>Academic year <b className="text-slate-800">{run.academic_year ?? '—'}</b></span>
            <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {(run.steps.reduce((s, x) => s + x.duration_ms, 0) / 1000).toFixed(1)} s of agent time</span>
          </div>
          <ol className="divide-y divide-gray-100">
            {agents.map((a, i) => {
              const step = run.steps.find((x) => x.step === a.order);
              const next = run.steps.find((x) => x.step === a.order + 1);
              const st = statusOf(a.order, run, serverRunning, startingUp, auto?.current_agent);
              return (
                <li key={a.agent_id} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{a.order}. {a.name}</p>
                      <p className="mt-0.5 text-xs leading-5 text-slate-500">{a.purpose}</p>
                    </div>
                    <StatusPill status={st} />
                  </div>
                  {step ? (
                    <div className="mt-2 space-y-1.5 text-xs text-slate-700">
                      <p className="tabular-nums">
                        Read <b>{(step.records?.fetched ?? 0).toLocaleString()}</b> · processed <b>{(step.records?.processed ?? 0).toLocaleString()}</b> · produced <b>{(step.records?.produced ?? 0).toLocaleString()}</b>
                        <span className="text-slate-400"> · {step.duration_ms} ms · gate {step.gate?.score ?? '—'}% · finished {stamp(step.finished_at)}</span>
                      </p>
                      <div className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
                        {(step.metrics ?? []).slice(0, 6).map((m) => <p key={m.label} className="flex justify-between gap-3 border-b border-slate-100 py-0.5"><span className="text-slate-500">{m.label}</span><b className="tabular-nums text-slate-900">{m.value}</b></p>)}
                      </div>
                      {step.findings[0] && <p className="rounded-lg bg-slate-50 px-3 py-2 leading-5">{step.findings[0]}</p>}
                      {step.status === 'failed' && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{toStepState(step, undefined).failedReason ?? 'A quality gate did not pass.'}</p>}
                    </div>
                  ) : st === 'running' ? (
                    <p className="mt-2 flex items-center gap-2 text-xs text-amber-700"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {auto?.current_activity || `Working now — ${a.tasks[0]} Its result appears here when it finishes.`}</p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">Waiting for the previous agent.</p>
                  )}
                  {i < agents.length - 1 && (
                    <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-slate-500">
                      <ArrowDown className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${next ? 'text-emerald-600' : 'text-slate-300'}`} />
                      {next?.received ? <span><b className="text-emerald-700">Passed to Agent {a.order + 1}:</b> {next.received.message}</span> : <span>{a.passes_to}</span>}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {run?.final && (
        <Card className="border-emerald-200 bg-emerald-50/40 p-4">
          <p className="text-sm font-semibold text-slate-900">Final result of the cycle</p>
          <p className="mt-1 text-sm leading-6 text-slate-800">{run.final.headline}</p>
          {run.final.next_action && <p className="mt-1 text-xs text-slate-600"><b>Next:</b> {run.final.next_action}</p>}
          {facts.length > 0 && (
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-emerald-100 py-1"><dt className="text-slate-500">{k.replace(/_/g, ' ')}</dt><dd className="font-semibold tabular-nums text-slate-800">{v === null ? '—' : String(v)}</dd></div>)}
            </dl>
          )}
          <p className="mt-2 text-xs text-slate-500">Recommendations are drafts for an authorised person. Nothing was changed or sent by these agents.</p>
        </Card>
      )}
    </div>
  );
}

// ---- Run log ---------------------------------------------------------------

/** One stored run of one agent: purpose, what it read, its processing, its output and what it received — the same panel as the automation card. */
export function PipelineRunStepDetail({ module, pipelineRunId, step }: { module: PipelineModule; pipelineRunId: string; step: number }) {
  const { view, run, error, loading } = usePipelineRun(module, pipelineRunId);
  const [open, setOpen] = useState(true);
  const spec = view?.agents.find((a) => a.order === step);
  const stored = run?.steps.find((s) => s.step === step);

  if (loading && !view) return <p className="flex items-center gap-2 px-5 pb-4 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading what this agent read and produced…</p>;
  if (error) return <p className="mx-5 mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{error}</p>;
  if (!spec || !stored) return <p className="px-5 pb-4 text-xs text-slate-500">The stored detail of this step is no longer available.</p>;

  return (
    <div className="border-t border-gray-100 px-5 py-4">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-gray-400">What this agent read, processed and produced</p>
      <AgentPanel spec={spec} status={stored.status === 'completed' ? 'completed' : 'failed'} step={toStepState(stored, run?.steps.find((s) => s.step === step + 1), run?.steps.find((s) => s.step === step - 1))} open={open} onToggle={() => setOpen((o) => !o)} prevName={step > 1 ? view?.agents.find((a) => a.order === step - 1)?.name ?? null : null} />
    </div>
  );
}

// ---- Analytics (Exam) ------------------------------------------------------

const tableOf = (run: PipelineRunDetail | null, step: number, key: string): PipelineTable | undefined => run?.steps.find((s) => s.step === step)?.tables.find((t) => t.key === key);
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/** Exam insights drawn from the stored result tables of the latest cycle: results, spread, problems and recommendations. */
export function ExamAnalyticsPanel() {
  const { run, loading, error } = usePipelineRun('exam');
  if (loading && !run) return <p className="mt-5 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading the exam insights…</p>;
  if (error) return <p className="mt-5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>;
  if (!run) return null;

  const subjects = tableOf(run, 4, 'subject_results');
  const standards = tableOf(run, 4, 'standard_results');
  const bands = tableOf(run, 4, 'score_bands');
  const grades = tableOf(run, 4, 'grades');
  const students = tableOf(run, 4, 'students');
  const problems = tableOf(run, 3, 'by_type');
  const recs = tableOf(run, 5, 'recs');
  const subjectBars = (subjects?.rows ?? []).slice(0, 12).map((r) => ({ label: `${r.standard} · ${r.subject}`, value: num(r.avg_value) }));
  const kinds = (recs?.rows ?? []).reduce<Record<string, number>>((acc, r) => ((acc[String(r.kind)] = (acc[String(r.kind)] ?? 0) + 1), acc), {});

  const Panel = ({ title, note, data }: { title: string; note?: string; data: Array<{ label: string; value: number }> }) => (
    <Card className="overflow-hidden">
      <div className="border-b border-gray-100 px-4 py-3">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      </div>
      {data.length ? <BreakdownBars data={data} /> : <p className="px-4 py-3 text-xs text-slate-400">Nothing recorded for this cycle.</p>}
    </Card>
  );

  return (
    <div className="mt-6 space-y-5">
      <div>
        <h2 className="text-sm font-semibold tracking-tight text-slate-800">Exam insights — from the latest cycle</h2>
        <p className="text-xs text-slate-500">Run <span className="font-mono">{run.pipeline_run_id.slice(0, 8)}</span> · {stamp(run.started_at)} · academic year {run.academic_year ?? '—'}. Every figure is computed by the agents from the exam and marks records.</p>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Subject-wise average (weakest first)" note="Average % of marks ÷ the exam maximum, absences left out. Showing the 12 weakest standard·subject groups." data={subjectBars} />
        <Panel title="Standard-wise average" note="Average % per standard (weakest first)." data={(standards?.rows ?? []).map((r) => ({ label: String(r.standard), value: num(r.avg_value) }))} />
        <Panel title="How the scores are spread" note="Marks by score band." data={(bands?.rows ?? []).map((r) => ({ label: String(r.band), value: num(r.count) }))} />
        <Panel title="Grades awarded" data={(grades?.rows ?? []).map((r) => ({ label: String(r.grade), value: num(r.count) }))} />
        <Panel title="Validation problems by type" note="What the validation agent found in the exam records." data={(problems?.rows ?? []).map((r) => ({ label: String(r.issue), value: num(r.count) }))} />
        <Panel title="Recommendations by type" note={recs && recs.total > recs.rows.length ? `Counted over the first ${recs.rows.length} of ${recs.total} stored.` : undefined} data={Object.entries(kinds).map(([label, value]) => ({ label, value }))} />
      </div>
      <Card className="overflow-hidden">
        <div className="border-b border-gray-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">Students needing attention <span className="font-normal text-slate-400">({students?.total ?? 0})</span></h2>
          <p className="mt-0.5 text-xs text-slate-500">Average below 40% across two or more exams. A mark describes one performance, not the child; confirm before acting.</p>
        </div>
        {(students?.rows.length ?? 0) === 0 ? (
          <p className="px-4 py-3 text-xs text-slate-400">No student is below the threshold in this cycle.</p>
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-gray-50"><tr>{['Student', 'Standard', 'Exams', 'Average'].map((h) => <th key={h} className="px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-gray-500">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-gray-100">{students!.rows.slice(0, 25).map((r, i) => <tr key={i}><td className="px-4 py-2">{String(r.student)}</td><td className="px-4 py-2">{String(r.standard)}</td><td className="px-4 py-2 tabular-nums">{String(r.exams)}</td><td className="px-4 py-2 tabular-nums"><Pill tone="amber">{String(r.average)}</Pill></td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
