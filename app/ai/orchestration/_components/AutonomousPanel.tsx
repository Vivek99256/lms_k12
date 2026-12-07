'use client';

import { useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';

import { startAutonomousMode, stopAutonomousMode, type AutonomousPreview, type AutonomousState } from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { SectionCard } from '../../_components/console-ui';
import { errorMessage } from './useOrchestration';
import { Badge } from './ui';
import { humanise } from './modules';
import { StatusBar, healthTone } from './FlowViews';

const PLAN_TEXT: Record<string, string> = {
  ok: 'Healthy: nothing to do',
  would_run: 'Would re-run it',
  would_repair: 'Would repair the cause (worker or schedule index)',
  wait: 'Waiting before a retry',
  escalate: 'Would escalate to a person',
};
const PLAN_CLASS: Record<string, string> = {
  ok: 'text-muted-foreground',
  would_run: 'font-medium text-primary',
  would_repair: 'font-medium text-primary',
  wait: 'text-amber-700',
  escalate: 'font-medium text-destructive',
};

/** What the supervisor sees and would do right now. Read live from every module automation; nothing is run. */
function LivePreview({ preview, active }: { preview: AutonomousPreview | null; active: boolean }) {
  if (!preview) return <p className="text-sm text-muted-foreground">Live view is not available.</p>;
  const c = preview.counts;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {preview.watching.length} automations watched · {c.ok} healthy · {c.would_run} would be re-run · {c.would_repair} would be repaired · {c.wait} waiting · {c.escalate} need a person ·
        pipeline worker {preview.worker.alive ? 'running' : 'not running'} ({preview.worker.automations_active} active automation(s))
        {!active && ' · autonomous mode is off, so none of this is acted on'}
      </p>
      <StatusBar
        caption="Automations by health"
        parts={Object.entries(
          preview.watching.reduce<Record<string, number>>((acc, w) => ({ ...acc, [w.health]: (acc[w.health] ?? 0) + 1 }), {}),
        ).map(([label, value]) => ({ label, value, tone: healthTone(label) }))}
      />
      <div className="overflow-x-auto rounded border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-2 py-1">Module</th>
              <th className="px-2 py-1">Automation</th>
              <th className="px-2 py-1">Health</th>
              <th className="px-2 py-1">Next run</th>
              <th className="px-2 py-1">What the supervisor would do</th>
            </tr>
          </thead>
          <tbody>
            {preview.watching.map((w) => (
              <tr key={w.agent_key} className="border-t border-border align-top">
                <td className="px-2 py-1">{humanise(w.module)}</td>
                <td className="px-2 py-1">{w.name}</td>
                <td className="px-2 py-1">
                  <Badge health={w.health} />
                </td>
                <td className="px-2 py-1">{when(w.next_run_at)}</td>
                <td className={`px-2 py-1 ${PLAN_CLASS[w.plan]}`}>
                  {PLAN_TEXT[w.plan]}
                  {w.plan !== 'ok' && w.note && <span className="block font-normal text-muted-foreground">{w.note}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const INTERVALS: Array<{ seconds: number; label: string }> = [
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
  { seconds: 3600, label: '1 hour' },
];

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

export function AutonomousPanel({
  state,
  preview,
  schedulerEnabled,
  onChanged,
  onOpenRun,
}: {
  state: AutonomousState | null;
  preview: AutonomousPreview | null;
  schedulerEnabled: boolean | null;
  onChanged: () => Promise<void> | void;
  onOpenRun: (runReference: string) => void;
}) {
  const [interval, setIntervalSeconds] = useState<number>(state?.interval_seconds || 300);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    if (!state) return;
    setBusy(true);
    setError('');
    try {
      const context = readModuleWorkspaceSession();
      if (state.active) await stopAutonomousMode(context);
      else await startAutonomousMode(context, interval);
      await onChanged();
    } catch (cause) {
      // 403 is the expected answer for a non-admin; errorMessage words it for a person.
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Autonomous mode"
      description="When on, the orchestrator watches every agent on a timer, re-runs ones that failed and escalates what it cannot fix."
    >
      {!state ? (
        <p className="text-sm text-muted-foreground">Autonomous mode status is not available.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded border px-2 py-0.5 text-xs font-semibold ${
                state.active ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700' : 'border-border bg-muted text-muted-foreground'
              }`}
            >
              {state.active ? 'On' : 'Off'}
            </span>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              Every
              <select
                value={state.active ? state.interval_seconds : interval}
                disabled={state.active || busy}
                onChange={(e) => setIntervalSeconds(Number(e.target.value))}
                className="rounded border border-border bg-background px-1 py-0.5 text-foreground"
              >
                {INTERVALS.map((i) => (
                  <option key={i.seconds} value={i.seconds}>
                    {i.label}
                  </option>
                ))}
                {!INTERVALS.some((i) => i.seconds === state.interval_seconds) && (
                  <option value={state.interval_seconds}>{state.interval_seconds} s</option>
                )}
              </select>
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void toggle()}
              className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : state.active ? <Pause className="size-4" /> : <Play className="size-4" />}
              {state.active ? 'Stop' : 'Start'}
            </button>
            <span className="text-xs text-muted-foreground">
              Next run {when(state.next_run_at)} · last cycle {when(state.last_cycle_at)} · {state.cycles} cycle(s)
            </span>
          </div>

          {schedulerEnabled === false && (
            <p className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800">
              Scheduler is off: cycles only run when ai:orchestrator-tick is run manually.
            </p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}

          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Live view: what it is watching now</h3>
            <LivePreview preview={preview} active={state.active} />
          </div>

          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cycle history (what it has actually done)</h3>
            {state.history.length === 0 ? (
              <p className="text-muted-foreground">
                No cycle has run yet. A cycle runs only when the scheduler (or <code>php artisan ai:orchestrator-tick</code>) runs while this is On.
                Until then, the live view above is the current picture.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...state.history]
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((cycle) => (
                    <li key={cycle.at} className="rounded border border-border p-2">
                      <p className="text-xs text-muted-foreground">
                        {when(cycle.at)} ·{' '}
                        {Object.entries(cycle.observed)
                          .map(([health, n]) => `${n} ${health}`)
                          .join(', ') || 'nothing observed'}
                      </p>
                      {cycle.actions.map((a, i) => (
                        <p key={`a${i}`} className="mt-1 text-xs">
                          <span className="font-medium">{a.name}</span> ({a.health}) → {a.action}
                          {a.status ? ` · ${a.status}` : ''}
                          {a.run_reference && (
                            <>
                              {' · '}
                              <button type="button" className="underline" onClick={() => onOpenRun(a.run_reference as string)}>
                                {a.run_reference}
                              </button>
                            </>
                          )}
                          {a.error && <span className="text-destructive"> · {a.error}</span>}
                        </p>
                      ))}
                      {cycle.escalations.map((e, i) => (
                        <p key={`e${i}`} className="mt-1 text-xs text-destructive">
                          Escalated: <span className="font-medium">{e.name}</span> ({e.health}) — {e.reason}
                        </p>
                      ))}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
