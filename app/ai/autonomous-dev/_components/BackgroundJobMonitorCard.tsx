'use client';

/**
 * Watch unattended background jobs (sync workers, the scheduler). The jobs, their health and which of them may be run
 * again all come from the server; this screen only chooses what to watch, how often, and whether a safe retry may be
 * offered. A retry always waits for an administrator's approval.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, RefreshCw } from 'lucide-react';

import {
  activateModuleAutomation, analyzeModuleForAutomation, approveModuleAutomation, getBackgroundJobs, listModuleAutomationProposals, startModuleAutomation, testModuleAutomation,
  type BackgroundJobReading, type ModuleAutomationProposal,
} from '@/lib/intelligence/client';
import { GeneratedAutomationDashboard } from '@/app/_components/ai-stack/generated-automation-dashboard';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { AutomationManageActions } from './AutomationManageActions';
import { ScheduleSelect } from './AutomationSchedule';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage } from '../../orchestration/_components/useOrchestration';

const MODULE = 'system_health';

export const JOB_STATE: Record<BackgroundJobReading['state'], { text: string; tone: string }> = {
  ok: { text: 'Working', tone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700' },
  stale: { text: 'Stopped', tone: 'border-destructive/40 bg-destructive/10 text-destructive' },
  never: { text: 'Never seen', tone: 'border-amber-500/40 bg-amber-500/10 text-amber-800' },
  failing: { text: 'Failing', tone: 'border-destructive/40 bg-destructive/10 text-destructive' },
  backlog: { text: 'Falling behind', tone: 'border-amber-500/40 bg-amber-500/10 text-amber-800' },
  disabled: { text: 'Switched off', tone: 'border-border bg-muted text-muted-foreground' },
  unknown: { text: 'Cannot tell', tone: 'border-border bg-muted text-muted-foreground' },
};

export function BackgroundJobMonitorCard() {
  const [jobs, setJobs] = useState<BackgroundJobReading[]>([]);
  const [installed, setInstalled] = useState(true);
  const [current, setCurrent] = useState<ModuleAutomationProposal | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [safeRetry, setSafeRetry] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(5);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [token, setToken] = useState(0);

  const load = useCallback(async () => {
    try {
      const ctx = readModuleWorkspaceSession();
      const data = await getBackgroundJobs(ctx);
      setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
      setInstalled(data?.heartbeats_installed !== false);
      const list = await listModuleAutomationProposals(ctx);
      setCurrent((Array.isArray(list) ? list : []).find((p) => p.module === MODULE && (p.status === 'active' || p.status === 'paused')) ?? null);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function work(label: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError('');
    try {
      await fn();
      await load();
      setToken((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  }

  const create = () => work('Building the watcher…', async () => {
    const ctx = readModuleWorkspaceSession();
    const names = jobs.filter((j) => picked.includes(j.key)).map((j) => j.label).join(', ');
    let p = await analyzeModuleForAutomation(ctx, {
      module: MODULE, watch: picked, safe_retry: safeRetry,
      instruction: `Watch these background jobs and tell me when one stops: ${names || 'all of them'}`,
    });
    if (!p.validation.valid) throw new Error(p.validation.errors.join(' '));
    setBusy('Testing it without running any command…');
    p = await testModuleAutomation(ctx, p.id);
    if (!p.test?.passed) throw new Error('The isolated test failed, so nothing was activated.');
    setBusy('Activating…');
    await approveModuleAutomation(ctx, p.id);
    await activateModuleAutomation(ctx, p.id, minutes ?? undefined);
    setBusy('Running the first check…');
    await startModuleAutomation(ctx, p.id);
  });

  const retryable = jobs.filter((j) => j.safe_retry && (picked.length === 0 || picked.includes(j.key)));

  return (
    <SectionCard title="Watch background jobs" description="Know when a sync worker or the scheduler has stopped, even when nothing looks queued. A watcher can run on its own schedule and, if you allow it, offer to run a stopped job again. It never runs anything without your approval.">
      <div className="space-y-3 text-xs">
        {error && <Notice>{error}</Notice>}
        {!installed && <Notice tone="info">The heartbeat table is not installed on the server yet, so “last successful run” cannot be shown. Ask your server administrator to run its migration.</Notice>}

        <ul className="space-y-1.5" aria-label="Background jobs">
          {jobs.map((j) => (
            <li key={j.key} className="flex flex-wrap items-start gap-2 rounded border border-border bg-background px-2.5 py-1.5">
              {!current && (
                <input type="checkbox" className="mt-0.5" aria-label={`Watch ${j.label}`} checked={picked.includes(j.key)}
                  onChange={(e) => setPicked((cur) => (e.target.checked ? [...cur, j.key] : cur.filter((k) => k !== j.key)))} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">{j.label}</span>
                <span className="block text-muted-foreground">{j.detail}</span>
              </span>
              <span className={`rounded border px-1.5 py-0.5 font-medium ${JOB_STATE[j.state]?.tone ?? ''}`}>{JOB_STATE[j.state]?.text ?? j.state}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => void load()} disabled={!!busy} className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 font-medium hover:bg-muted disabled:opacity-50">
          <RefreshCw className="size-3" aria-hidden /> Check again
        </button>

        {!current && (
          <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <p className="text-muted-foreground">Tick the jobs to watch (none ticked = all of them). The scheduler is always watched.</p>
            <ScheduleSelect value={minutes} onChange={setMinutes} disabled={!!busy} />
            {retryable.length > 0 && (
              <label className="flex items-start gap-2 text-foreground">
                <input type="checkbox" className="mt-0.5" checked={safeRetry} onChange={(e) => setSafeRetry(e.target.checked)} />
                <span>Allow a safe retry: offer to run {retryable.map((j) => j.command).join(', ')} again when it has stopped. I approve each time.</span>
              </label>
            )}
            <button type="button" disabled={!!busy || jobs.length === 0} onClick={() => void create()} className="inline-flex h-9 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {busy || 'Create the watcher'}
            </button>
          </div>
        )}

        {current && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-foreground">Watcher {current.id} · {current.status}</p>
              {current.status === 'active' && (
                <button type="button" disabled={!!busy} onClick={() => void work('Checking…', async () => { await startModuleAutomation(readModuleWorkspaceSession(), current.id); })}
                  className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 font-medium hover:bg-muted disabled:opacity-50">
                  {busy ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" aria-hidden />} Check now
                </button>
              )}
            </div>
            <AutomationManageActions proposal={current} disabled={!!busy} onChanged={load} />
            {current.status === 'active' && <GeneratedAutomationDashboard module={MODULE} refreshToken={token} onChanged={() => void load()} />}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
