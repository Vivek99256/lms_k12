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

function Tile({ title, value, hint }: { title: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-1 text-lg font-semibold capitalize text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function GeneratedAutomationDashboard({ module, refreshToken = 0, onChanged, onRunJob, running = false }: {
  module: string;
  refreshToken?: number;
  onChanged?: () => void;
  /** Runs one requirement of an automation that serves several. */
  onRunJob?: (jobId: string) => void;
  running?: boolean;
}) {
  const [data, setData] = useState<ModuleAutomationLatest | null>(null);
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
  const matched = analysis.reduce((n, a) => n + a.matched, 0);
  const total = analysis.reduce((n, a) => n + a.table_rows, 0);
  const waiting = run?.status === 'awaiting_approval' && run.approval?.payload_fingerprint && run.run_reference;

  return (
    <div className="space-y-4" aria-label="Automation dashboard">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <Tile title="Last run" value={run ? label(run.status) : 'Not run yet'} hint={run ? formatWhen(run.at) : 'Press Run automation to start.'} />
        {data.monitor
          ? <Tile title="Jobs needing attention" value={`${data.monitor.filter((j) => j.state !== 'ok').length}`} hint={`of ${data.monitor.length} watched, right now`} />
          : <Tile title="Records matching" value={run ? `${matched}` : '—'} hint={run && total > 0 ? `of ${total} record(s) read for this institute` : undefined} />}
        <Tile title="Runs logged" value={`${data.run_log.length}`} />
        {data.monitor
          ? <Tile title="Can run a command" value={data.automation?.agents.some((a) => a.role === 'safe_retry') ? 'Yes, after approval' : 'No, report only'} />
          : <Tile title="Changes data" value={data.automation?.changes_data ? 'Yes, after approval' : 'No, report only'} />}
      </div>

      {data.automation?.proposal && (
        <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <ScheduleSelect value={data.schedule?.every_minutes ?? null} disabled={saving} onChange={(m) => void reschedule(String(data.automation?.proposal), m)} />
          {data.schedule && (
            <p className="text-slate-500">
              Next run {formatWhen(data.schedule.next_run_at)}
              {data.schedule.last_run_at ? ` · last scheduled run ${formatWhen(data.schedule.last_run_at)}${data.schedule.last_status ? ` (${label(data.schedule.last_status)})` : ''}` : ' · not run by the schedule yet'}
            </p>
          )}
          {data.schedule?.last_note && <p className="text-amber-800">{data.schedule.last_note}</p>}
        </div>
      )}

      {data.monitor && (
        <ul className="space-y-1.5" aria-label="Watched jobs">
          {data.monitor.map((j) => (
            <li key={j.key} className="flex flex-wrap items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
              <span className="min-w-0 flex-1"><b className="text-slate-900">{j.label}</b><span className="block text-slate-600">{j.detail}</span></span>
              <span className={pill(j.state === 'ok' ? 'completed' : j.state === 'stale' || j.state === 'failing' ? 'failed' : 'awaiting_approval')}>{j.state}</span>
            </li>
          ))}
        </ul>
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
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <p className="font-semibold text-slate-900">What this automation does</p>
          <p className="mt-1 text-slate-700">{data.automation.instruction}</p>
          {data.automation.conditions.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-slate-600">
              {data.automation.conditions.map((c) => <li key={c.table}><b>{c.table}</b>: {c.text}</li>)}
            </ul>
          )}
        </div>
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
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Run log</p>
        {data.run_log.length === 0 ? (
          <p className="text-xs text-slate-500">No run yet. Press Run automation; every run is listed here.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr><th className="px-3 py-2">Run</th><th className="px-3 py-2">Requirement</th><th className="px-3 py-2">When</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Agents done</th><th className="px-3 py-2">Matched</th><th className="px-3 py-2">Outcome</th></tr>
              </thead>
              <tbody>
                {data.run_log.map((r) => (
                  <tr key={r.run_reference} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2 font-medium text-slate-900">{r.run_reference}</td>
                    <td className="max-w-[14rem] truncate px-3 py-2 text-slate-600" title={r.job}>{r.job || '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{formatWhen(r.at)}</td>
                    <td className="px-3 py-2"><span className={pill(r.status)}>{label(r.status)}</span></td>
                    <td className="px-3 py-2 tabular-nums">{r.stages_done}/{r.stages_total}</td>
                    <td className="px-3 py-2 tabular-nums">{r.matched}</td>
                    <td className="px-3 py-2 text-slate-700">{r.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
