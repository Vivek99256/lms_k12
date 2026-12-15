'use client';

import { CheckCircle2, CircleDashed, Loader2, PauseCircle, RotateCw, XCircle } from 'lucide-react';

import { SIMPLE_LABEL, type ModuleSummary, type SimpleStatus } from '@/lib/intelligence/simple-system';

import { when } from '../../../orchestration/_components/modules';

export const STATUS_STYLE: Record<SimpleStatus, { cls: string; Icon: typeof CheckCircle2; spin?: boolean }> = {
  running: { cls: 'border-primary/40 bg-primary/10 text-primary', Icon: Loader2, spin: true },
  completed: { cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700', Icon: CheckCircle2 },
  waiting: { cls: 'border-border bg-muted text-muted-foreground', Icon: CircleDashed },
  failed: { cls: 'border-destructive/40 bg-destructive/10 text-destructive', Icon: XCircle },
  recovering: { cls: 'border-primary/40 bg-primary/10 text-primary', Icon: RotateCw, spin: true },
  needs_input: { cls: 'border-amber-500/50 bg-amber-500/10 text-amber-800', Icon: PauseCircle },
  not_started: { cls: 'border-border bg-muted text-muted-foreground', Icon: CircleDashed },
};

/** Colour of an agent or module state: green done, blue working, amber needs a person, red failed, grey idle. */
export function toneOf(state: string): string {
  if (state === 'failed') return 'border-destructive/40 bg-destructive/10 text-destructive';
  if (state === 'running' || state === 'recovering') return 'border-primary/40 bg-primary/10 text-primary';
  if (['awaiting_input', 'awaiting_approval', 'stalled', 'stalled_recoverable', 'worker_stopped', 'needs_input'].includes(state)) return 'border-amber-500/50 bg-amber-500/10 text-amber-800';
  if (state === 'completed' || state === 'scheduled') return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700';
  return 'border-border bg-muted text-muted-foreground';
}

const TILE: Record<SimpleStatus, string> = {
  running: 'border-primary/50 border-l-4 border-l-primary bg-primary/5',
  completed: 'border-emerald-500/40 border-l-4 border-l-emerald-500 bg-emerald-500/5',
  waiting: 'border-border border-l-4 border-l-slate-300 bg-card',
  failed: 'border-destructive/40 border-l-4 border-l-destructive bg-destructive/5',
  recovering: 'border-primary/50 border-l-4 border-l-primary bg-primary/5',
  needs_input: 'border-amber-500/50 border-l-4 border-l-amber-500 bg-amber-500/5',
  not_started: 'border-border border-l-4 border-l-slate-300 bg-card',
};
const BAR: Record<SimpleStatus, string> = { running: 'bg-primary', completed: 'bg-emerald-500', waiting: 'bg-slate-400', failed: 'bg-destructive', recovering: 'bg-primary', needs_input: 'bg-amber-500', not_started: 'bg-slate-300' };

export function StatusPill({ status }: { status: SimpleStatus }) {
  const { cls, Icon, spin } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>
      <Icon className={`size-3 ${spin ? 'animate-spin' : ''}`} aria-hidden /> {SIMPLE_LABEL[status]}
    </span>
  );
}

const stat = (label: string, value: string | number, tone = 'text-foreground') => (
  <div>
    <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
    <dd className={`text-base font-semibold ${tone}`}>{value}</dd>
  </div>
);

export function ModuleTile({ m, onOpen, onCreate }: { m: ModuleSummary; onOpen: (key: string) => void; onCreate?: (m: ModuleSummary) => void }) {
  return (
    <li className={`flex flex-col gap-3 rounded-xl border p-4 shadow-sm ${TILE[m.status]}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-foreground">{m.label}</h3>
          {m.group && <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{m.group}</p>}
        </div>
        <StatusPill status={m.status} />
      </div>
      <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">{m.description}</p>

      <dl className="grid grid-cols-4 gap-2">
        {stat('Agents', m.totalAgents)}
        {stat('Working', m.workingAgents ?? 0, (m.workingAgents ?? 0) > 0 ? 'text-primary' : 'text-foreground')}
        {stat('Completed', m.progressPct === null ? '—' : m.completedAgents, m.completedAgents > 0 ? 'text-emerald-600' : 'text-foreground')}
        {stat('Pending', m.progressPct === null ? '—' : m.pendingAgents, m.pendingAgents > 0 && m.progressPct !== null ? 'text-amber-600' : 'text-foreground')}
      </dl>

      <div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Progress</span>
          <span>{m.progressPct === null ? 'Not reported' : `${m.progressPct}%`}</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={m.progressPct ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={`${m.label} progress`}>
          <div className={`h-full ${BAR[m.status]}`} style={{ width: `${m.progressPct ?? 0}%` }} />
        </div>
      </div>

      {m.breakdown && m.breakdown.length > 0 && (
        <ul aria-label="Agent states" className="flex flex-wrap gap-1">
          {m.breakdown.map((b) => <li key={b.state} className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneOf(b.state)}`}>{b.count} {b.label}</li>)}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        <b className="text-foreground">Running now:</b> {m.runningAgent ?? 'None'}
        <br />
        <b className="text-foreground">Last execution:</b> {m.lastExecution ? when(m.lastExecution) : 'Never'}
      </p>

      {m.needsInput && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-800">Your input is needed to continue.</p>}
      {m.status === 'failed' && m.issue && <p className="line-clamp-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1 text-xs text-destructive">{m.issue}</p>}

      {m.hasAgents === false ? (
        <button type="button" onClick={() => onCreate?.(m)} className="mt-auto h-9 rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-medium text-primary hover:bg-primary/20" aria-label={`Create automation for ${m.label}`}>
          Create Automation
        </button>
      ) : (
      <button type="button" onClick={() => onOpen(m.key)} className="mt-auto h-9 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted" aria-label={`View details of ${m.label}`}>
        View Details
      </button>
      )}
    </li>
  );
}

export function OverviewGrid({ modules, loaded, onOpen, onCreate }: { modules: ModuleSummary[]; loaded: boolean; onOpen: (key: string) => void; onCreate?: (m: ModuleSummary) => void }) {
  if (!loaded) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Reading the modules…</p>;
  if (modules.length === 0) return <p className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">No module has automation yet. Use “Create Automation” to set one up.</p>;
  const counts = modules.reduce<Record<string, number>>((n, m) => ({ ...n, [m.status]: (n[m.status] ?? 0) + 1 }), {});
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" aria-label="Summary">
        {modules.length} module{modules.length === 1 ? '' : 's'}
        {(['running', 'needs_input', 'failed', 'recovering'] as SimpleStatus[]).filter((s) => counts[s]).map((s) => ` · ${counts[s]} ${SIMPLE_LABEL[s].toLowerCase()}`).join('')}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Modules">
        {modules.map((m) => <ModuleTile key={m.key} m={m} onOpen={onOpen} onCreate={onCreate} />)}
      </ul>
    </div>
  );
}
