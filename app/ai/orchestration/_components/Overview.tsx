'use client';

import { useMemo } from 'react';

import { SectionCard } from '../../_components/console-ui';
import type { Fleet, RunSummary } from './useOrchestration';
import type { OrchestrationQueueItem } from '@/lib/intelligence/client';
import { Badge, ControlBadge, Notice } from './ui';
import { HowItWorks, StatusBar, healthTone } from './FlowViews';
import { CONTROL_EXPLAINED, CONTROL_LABEL, HEALTH_ORDER, isK12, isProblem, summariseModules, when, type ModuleSummary } from './modules';

export type Nav = (patch: {
  view?: string | null;
  module?: string | null;
  product?: string | null;
  agent?: string | null;
  run?: string | null;
}) => void;

function ModuleCard({ m, onOpen }: { m: ModuleSummary; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${m.label} module, ${m.agents.length} agents, ${m.attention} need attention`}
        className="flex h-full w-full flex-col gap-2 rounded-lg border border-border bg-card p-4 text-left hover:border-primary/50 hover:bg-muted/30"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-card-foreground">{m.label}</span>
          {m.attention > 0 && (
            <span className="shrink-0 rounded border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive">
              {m.attention} need attention
            </span>
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          {m.agents.length} agent{m.agents.length === 1 ? '' : 's'}
        </span>
        <span className="flex flex-wrap gap-1">
          {HEALTH_ORDER.filter((h) => m.health[h]).map((h) => (
            <span key={h} className="inline-flex items-center gap-1">
              <Badge health={h} />
              <span className="text-xs font-medium">{m.health[h]}</span>
            </span>
          ))}
        </span>
        <span className="text-xs text-muted-foreground">
          {Object.entries(m.control)
            .map(([c, n]) => `${n} ${(CONTROL_LABEL[c] ?? c).toLowerCase()}`)
            .join(' · ')}
        </span>
        <span className="mt-auto text-xs text-muted-foreground">Last activity {when(m.lastActivity)}</span>
      </button>
    </li>
  );
}

export function Overview({
  fleet,
  runs,
  queueItems,
  nav,
}: {
  fleet: Fleet | null;
  runs: RunSummary[];
  queueItems: OrchestrationQueueItem[];
  nav: Nav;
}) {
  const agents = useMemo(() => fleet?.agents ?? [], [fleet]);
  const k12 = useMemo(() => summariseModules(agents.filter(isK12)), [agents]);
  const cross = useMemo(() => summariseModules(agents.filter((a) => !isK12(a))), [agents]);
  const crossAttention = cross.reduce((n, m) => n + m.attention, 0);

  const problems = agents.filter(isProblem);
  const failedRuns = runs.filter((r) => r.status === 'failed' || r.status === 'partial');
  const failedQueue = queueItems.filter((q) => q.status === 'failed');

  if (!fleet) return <Notice tone="info">Fleet status is not available.</Notice>;

  return (
    <div className="space-y-4">
      <HowItWorks />

      <SectionCard title="Fleet" description="Read live from each agent's own run and automation records.">
        <div className="mb-3">
          <StatusBar
            caption="Agents by health"
            parts={HEALTH_ORDER.map((h) => ({ label: h, value: fleet.counts[h] ?? 0, tone: healthTone(h) }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{agents.length} agents</span>
          {HEALTH_ORDER.filter((h) => fleet.counts[h]).map((h) => (
            <span key={h} className="inline-flex items-center gap-1">
              <Badge health={h} /> <span className="font-medium">{fleet.counts[h]}</span>
            </span>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            Worker {fleet.worker.alive ? 'running' : 'not running'} · {fleet.worker.automations_active} automation(s) active
          </span>
        </div>
      </SectionCard>

      <details className="rounded-lg border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold text-card-foreground">How to read this page</summary>
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li>
            Each card below is one LMS K12 module. Open it to see which agents belong to it, why, what each one is responsible for, what it
            depends on, and where its output is stored.
          </li>
          {CONTROL_EXPLAINED.map((c) => (
            <li key={c.key}>
              <span className="font-semibold text-foreground">{c.title}:</span> {c.text}
            </li>
          ))}
          <li>
            <span className="font-semibold text-foreground">Health:</span> running (a cycle is in progress), active (on and on schedule),
            idle (nothing has run or it only runs when asked), stopped (automation off), stalled (overdue by more than 3 intervals), failing
            (last cycle or run failed), unavailable (registered but its code is missing).
          </li>
        </ul>
      </details>

      <SectionCard title="Needs attention" description="Failing, stalled or unavailable agents, and failed runs or requests.">
        {problems.length + failedRuns.length + failedQueue.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is failing right now.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {problems.map((a) => (
              <li key={a.agent_key} className="flex flex-wrap items-center gap-2">
                <Badge health={a.health} />
                <button type="button" className="font-medium underline" onClick={() => nav({ module: a.module, product: a.product, agent: a.agent_key })}>
                  {a.name}
                </button>
                <ControlBadge control={a.control} />
                <span className="text-xs text-muted-foreground">{a.detail || a.module}</span>
              </li>
            ))}
            {failedRuns.map((r) => (
              <li key={r.run_reference} className="flex flex-wrap items-center gap-2">
                <Badge health={r.status === 'failed' ? 'failing' : 'stalled'} />
                <button type="button" className="font-medium underline" onClick={() => nav({ view: 'queue', run: r.run_reference })}>
                  {r.run_reference}
                </button>
                <span className="text-xs text-muted-foreground">{String(r.error_message ?? r.summary ?? r.status)}</span>
              </li>
            ))}
            {failedQueue.map((q) => (
              <li key={q.ticket} className="flex flex-wrap items-center gap-2">
                <Badge health="failing" /> <span className="font-medium">{q.ticket}</span>
                <span className="text-xs text-muted-foreground">{q.error || q.request}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <section aria-labelledby="modules-heading" className="space-y-3">
        <h2 id="modules-heading" className="text-sm font-semibold text-foreground">
          Modules
        </h2>
        {k12.length === 0 ? (
          <p className="text-sm text-muted-foreground">No LMS K12 agents are registered for this institute.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {k12.map((m) => (
              <ModuleCard key={m.key} m={m} onOpen={() => nav({ module: m.key, product: m.product })} />
            ))}
          </ul>
        )}
      </section>

      {cross.length > 0 && (
        <details open={crossAttention > 0} className="rounded-lg border border-border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold text-card-foreground">
            Cross-product intelligence ({cross.reduce((n, m) => n + m.agents.length, 0)} agents)
            {crossAttention > 0 && <span className="ml-2 text-xs text-destructive">{crossAttention} need attention</span>}
          </summary>
          <p className="mt-1 text-xs text-muted-foreground">
            Analytics for People &amp; Competency and Enterprise Brain. They are read-only and sit outside the LMS K12 modules.
          </p>
          <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cross.map((m) => (
              <ModuleCard key={m.key + m.product} m={m} onOpen={() => nav({ module: m.key, product: m.product })} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
