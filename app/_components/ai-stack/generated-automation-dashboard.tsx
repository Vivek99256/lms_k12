'use client';

/**
 * Dashboard, analysis and run log of ONE generated automation, inside the module's own AI Stack → Automations tab.
 * Every number here comes from the server (the real run of the agents over this institute's data); nothing is computed or
 * filled in by the screen. The only action is approving the exact draft a run is waiting on, which resumes that run.
 */

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';

import { approveGeneratedDraft, getModuleAutomationLatest, setModuleAutomationSchedule, type ModuleAutomationLatest } from '@/lib/intelligence/client';
import { ScheduleSelect } from '@/app/ai/autonomous-dev/_components/AutomationSchedule';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { formatWhen } from './ai-stack-chrome';

const STATUS_STYLE: Record<string, string> = {
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  awaiting_approval: 'bg-amber-50 text-amber-800 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  running: 'bg-blue-50 text-blue-700 border-blue-200',
};
const label = (s: string) => s.replace(/_/g, ' ');
const pill = (s: string) => `inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${STATUS_STYLE[s] ?? 'bg-slate-100 text-slate-700 border-slate-200'}`;

type Headline = { tone: string; title: string; text: string };
const TONE = { good: 'border-emerald-300 bg-emerald-50 text-emerald-900', warn: 'border-amber-300 bg-amber-50 text-amber-900', bad: 'border-red-300 bg-red-50 text-red-900', idle: 'border-slate-200 bg-slate-50 text-slate-800' };

/** The one thing a person needs to know first, in plain words, from what the server returned. */
export function headline(data: ModuleAutomationLatest): Headline {
  const run = data.last_run;
  const bad = (data.monitor ?? []).filter((j) => j.state !== 'ok');
  const analysis = run?.draft?.analysis ?? [];
  const total = analysis.reduce((n, a) => n + a.table_rows, 0);
  const matched = analysis.reduce((n, a) => n + a.matched, 0);
  if (data.automation && data.automation.status !== 'active') return { tone: TONE.idle, title: 'Paused', text: 'It does nothing until you resume it.' };
  if (run?.status === 'awaiting_approval') return { tone: TONE.warn, title: 'Waiting for your approval', text: 'Nothing has been changed yet. Check the draft below and approve it.' };
  if (bad.length > 0) return { tone: TONE.bad, title: `${bad.length} ${bad.length === 1 ? 'job needs' : 'jobs need'} attention`, text: bad.map((j) => j.label).join(', ') };
  if (!run) return { tone: TONE.idle, title: 'Not run yet', text: 'Press Run to start it.' };
  if (run.status === 'failed') return { tone: TONE.bad, title: 'The last run did not finish', text: run.summary };
  if (data.monitor) return { tone: TONE.good, title: 'Everything watched is working', text: `${data.monitor.length} job(s) checked.` };
  if (analysis.length > 0 && total === 0) return { tone: TONE.warn, title: 'No records to work on yet', text: 'The tables it reads are empty for your school, so there is nothing to report.' };
  return { tone: TONE.good, title: 'Working', text: analysis.length > 0 ? `${matched} of ${total} record(s) match what you asked for.` : run.summary };
}

const JOB_STATE: Record<string, string> = { ok: 'Working', stale: 'Stopped', never: 'Never seen', failing: 'Failing', backlog: 'Falling behind', failed_records: 'Has failed records', disabled: 'Switched off', unknown: 'Cannot tell' };
const RUNS_SHOWN = 5;
/** What a person should do about each state, so a red box is never a dead end. */
const WHAT_TO_DO: Record<string, string> = {
  ok: 'Nothing to do.',
  stale: 'It has stopped. Ask your server administrator to check the scheduler on the server.',
  never: 'It has not reported yet. Ask your server administrator to check that it is set up.',
  failing: 'The last try failed. It tries again by itself; if this stays for an hour, tell your administrator.',
  backlog: 'Work is waiting. It usually clears by itself.',
  failed_records: 'Some older records did not sync and are not tried again by themselves. Your administrator has to put them back in the queue.',
  disabled: 'It is switched off on the server.',
  unknown: 'Its state cannot be read. Tell your administrator.',
};

export function GeneratedAutomationDashboard({ module, refreshToken = 0, onChanged, onRunJob, running = false }: {
  module: string;
  refreshToken?: number;
  onChanged?: () => void;
  /** Runs one requirement of an automation that serves several. */
  onRunJob?: (jobId: string) => void;
  running?: boolean;
}) {
  const [data, setData] = useState<ModuleAutomationLatest | null>(null);
  const [allRuns, setAllRuns] = useState(false);
  const [error, setError] = useState('');
  const [approving, setApproving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getModuleAutomationLatest(readModuleWorkspaceSession(), module));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the automation dashboard.');
    }
  }, [module]);

  useEffect(() => { void load(); }, [load, refreshToken]);

  // A scheduled automation runs without this screen, so the screen looks again by itself.
  const every = data?.schedule?.every_minutes ?? 0;
  useEffect(() => {
    if (!every) return;
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [every, load]);

  const [saving, setSaving] = useState(false);
  async function reschedule(id: string, minutes: number | null) {
    setSaving(true);
    setError('');
    try {
      await setModuleAutomationSchedule(readModuleWorkspaceSession(), id, minutes);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function approve(fingerprint: string, runReference: string) {
    setApproving(true);
    setError('');
    try {
      await approveGeneratedDraft(readModuleWorkspaceSession(), { module, fingerprint, run_reference: runReference });
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approval failed.');
    } finally {
      setApproving(false);
    }
  }

  if (!data) return error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null;

  const run = data.last_run;
  const analysis = run?.draft?.analysis ?? [];
  const waiting = run?.status === 'awaiting_approval' && run.approval?.payload_fingerprint && run.run_reference;
  const top = headline(data);
  const steps = run?.stages.length ? run.stages.map((st) => ({ name: st.agent_name, status: st.status, note: st.summary ?? '' })) : (data.automation?.agents ?? []).map((a) => ({ name: a.name, status: '', note: '' }));
  const several = (data.automation?.jobs.length ?? 0) > 1;

  return (
    <div className="space-y-4" aria-label="Automation dashboard">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      <div role="status" className={`rounded-xl border p-3 ${top.tone}`}>
        <p className="text-base font-semibold">{top.title}</p>
        <p className="mt-0.5 text-xs">{top.text}</p>
        <p className="mt-2 text-xs font-medium">
          {data.schedule ? `Runs by itself every ${data.schedule.every_minutes} minutes. Next: ${formatWhen(data.schedule.next_run_at)}.` : 'Does not repeat: it runs only when you press Start. Choose a time below to keep it running.'}
          {run ? ` Last run: ${formatWhen(run.at)}.` : ''}
        </p>
        {data.schedule?.last_note && <p className="mt-1 text-xs">{data.schedule.last_note}</p>}
      </div>

      {data.automation?.proposal && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <ScheduleSelect value={data.schedule?.every_minutes ?? null} disabled={saving} onChange={(m) => void reschedule(String(data.automation?.proposal), m)} />
        </div>
      )}

      {data.monitor && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-900">What keeps your system running</p>
          <ul className="grid gap-2.5 md:grid-cols-2" aria-label="Watched jobs">
            {data.monitor.map((j) => (
              <li key={j.key} className={`rounded-xl border-2 bg-white p-3 text-xs ${j.state === 'ok' ? 'border-emerald-300' : j.state === 'backlog' ? 'border-amber-300' : 'border-red-300'}`}>
                <div className="flex items-start justify-between gap-2">
                  <b className="text-sm text-slate-900">{j.label}</b>
                  <span className={pill(j.state === 'ok' ? 'completed' : j.state === 'stale' || j.state === 'failing' || j.state === 'failed_records' ? 'failed' : 'awaiting_approval')}>{JOB_STATE[j.state] ?? j.state}</span>
                </div>
                <p className="mt-1 text-slate-600">{j.detail}</p>
                <p className="mt-2 border-t border-slate-100 pt-2 text-slate-900"><b>What to do:</b> {WHAT_TO_DO[j.state] ?? WHAT_TO_DO.unknown}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {steps.length > 0 && (
        <details open={!data.monitor} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-900">How it works, step by step ({steps.length} steps)</summary>
          <ol className="mt-2 space-y-1.5" aria-label="Steps of this automation">
            {steps.map((st, i) => (
              <li key={`${i}-${st.name}`} className="flex items-start gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full border border-slate-300 text-[11px]">{i + 1}</span>
                <span className="min-w-0 flex-1"><b className="text-slate-900">{st.name}</b>{st.note && !st.note.startsWith('Next:') && <span className="block text-slate-600">{st.note}</span>}</span>
                {st.status && <span className={pill(st.status)}>{label(st.status)}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}

      {data.automation && data.automation.jobs.length > 1 && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs" aria-label="Requirements this automation serves">
          <p className="font-semibold text-slate-900">Requirements this automation serves ({data.automation.jobs.length})</p>
          <p className="text-slate-500">One set of agents serves all of them; each run does exactly one.</p>
          <ul className="space-y-1.5">
            {data.automation.jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 text-slate-800">{j.title || j.instruction}</span>
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600">{j.changes_data ? 'changes data after approval' : 'report only'}</span>
                {onRunJob && (
                  <button type="button" disabled={running} onClick={() => onRunJob(j.id)} className="inline-flex h-7 items-center rounded border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    Run this
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.automation && (
        <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-900">What you asked, and what it can do</summary>
          <p className="mt-2 whitespace-pre-wrap text-slate-700">{data.automation.instruction}</p>
          {data.automation.conditions.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-slate-600">
              {data.automation.conditions.map((c) => <li key={c.table}><b>{c.table}</b>: {c.text}</li>)}
            </ul>
          )}
          {data.monitor && (
            <p className="mt-2 font-medium text-amber-900">
              It watches the jobs listed above and reports.{data.automation.agents.some((a) => a.role === 'safe_retry') ? ' It can also run a stopped job again, after you approve.' : ''} It does not do anything else in your request, such as changing server settings or sending email.
            </p>
          )}
        </details>
      )}

      {waiting && run && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs" role="region" aria-label="Waiting for your approval">
          <p className="flex items-center gap-1.5 font-semibold text-amber-900"><ShieldCheck className="size-4" aria-hidden /> Waiting for your approval — nothing has been changed yet</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-amber-200 bg-white p-2.5 font-sans leading-5 text-slate-800">{run.approval?.preview?.summary ?? run.draft?.summary}</pre>
          <button
            type="button"
            disabled={approving}
            onClick={() => void approve(String(run.approval?.payload_fingerprint), String(run.run_reference))}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {approving ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Approve exactly this and continue
          </button>
        </div>
      )}

      {analysis.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Analysis of this institute&apos;s data</p>
          <div className="grid gap-2.5 md:grid-cols-2">
            {analysis.map((a) => {
              const pct = a.table_rows > 0 ? Math.min(100, Math.round((a.matched / a.table_rows) * 100)) : 0;
              const groups = Object.entries(a.breakdown);
              const max = Math.max(1, ...groups.map(([, c]) => c));
              const missing = Object.entries(a.missing_values);
              return (
                <div key={a.table} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                  <p className="font-semibold text-slate-900">{a.table}</p>
                  <p className="text-slate-500">{a.conditions}</p>
                  <p className="mt-1.5 font-medium text-slate-900">{a.matched} of {a.table_rows} record(s) match ({pct}%)</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-100"><div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} /></div>
                  {groups.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-[11px] text-slate-500">By {a.focus_column}</p>
                      {groups.map(([k, c]) => (
                        <div key={k} className="flex items-center gap-2">
                          <span className="w-28 truncate text-slate-700" title={k}>{k}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((c / max) * 100)}%` }} /></div>
                          <span className="w-8 text-right tabular-nums text-slate-700">{c}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {missing.length > 0 && <p className="mt-2 text-[11px] text-slate-500">Most often empty: {missing.map(([k, c]) => `${k} (${c})`).join(', ')}</p>}
                </div>
              );
            })}
          </div>
          {run?.draft?.summary && (
            <details className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <summary className="cursor-pointer font-medium text-slate-800">{run.draft.title ?? 'Full report of the latest run'}</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans leading-5 text-slate-700">{run.draft.summary}</pre>
            </details>
          )}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">History of runs ({data.run_log.length})</p>
        {data.run_log.length === 0 ? (
          <p className="text-xs text-slate-500">No run yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Result</th>{several && <th className="px-3 py-2">Requirement</th>}<th className="px-3 py-2">What happened</th></tr>
              </thead>
              <tbody>
                {(allRuns ? data.run_log : data.run_log.slice(0, RUNS_SHOWN)).map((r) => (
                  <tr key={r.run_reference} className="border-t border-slate-100 align-top" title={r.run_reference}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{formatWhen(r.at)}</td>
                    <td className="px-3 py-2"><span className={pill(r.status)}>{label(r.status)}</span></td>
                    {several && <td className="max-w-[14rem] truncate px-3 py-2 text-slate-600" title={r.job}>{r.job || '—'}</td>}
                    <td className="px-3 py-2 text-slate-700">{r.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.run_log.length > RUNS_SHOWN && (
          <button type="button" className="text-xs underline" onClick={() => setAllRuns((v) => !v)}>{allRuns ? 'Show fewer' : `Show all ${data.run_log.length}`}</button>
        )}
      </div>
    </div>
  );
}
