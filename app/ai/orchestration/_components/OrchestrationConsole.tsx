'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2, RefreshCw } from 'lucide-react';

import { AgentPanel } from './AgentPanel';
import { AutonomousPanel } from './AutonomousPanel';
import { ModuleView } from './ModuleView';
import { Overview, type Nav } from './Overview';
import { QueueRuns } from './QueueRuns';
import { RequirementPanel } from './RequirementPanel';
import { Notice } from './ui';
import { useOrchestration } from './useOrchestration';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'queue', label: 'Queue & runs' },
  { key: 'autonomous', label: 'Autonomous mode' },
  { key: 'requirements', label: 'Requirements' },
] as const;

/**
 * The orchestration console. Which view is showing lives in the URL (?view, ?module, ?agent, ?run) so any
 * state can be shared as a link. Everything shown is read from the backend; nothing is listed by hand.
 */
export function OrchestrationConsole({ embedded }: { embedded?: { tab: 'agents' | 'queue'; goToQueue: (run?: string | null) => void } } = {}) {
  const { data, loading, error, updatedAt, refresh } = useOrchestration();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Inside the System workspace the Queue is its own outer tab, so this console shows only its own views.
  const tabs = embedded ? TABS.filter((t) => (embedded.tab === 'queue' ? t.key === 'queue' : t.key !== 'queue')) : TABS;
  const view = (embedded?.tab === 'queue' ? 'queue' : (tabs.find((t) => t.key === params.get('view'))?.key ?? 'overview')) as (typeof TABS)[number]['key'];
  const moduleKey = params.get('module');
  const product = params.get('product') || 'k12';
  const agentKey = params.get('agent');
  const runRef = params.get('run');

  const nav: Nav = useCallback(
    (patch) => {
      if (embedded && patch.view === 'queue') {
        embedded.goToQueue(patch.run ?? null);
        return;
      }
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === '') next.delete(k);
        else next.set(k, v);
      }
      if (patch.view && patch.view !== 'overview' && patch.module === undefined) next.delete('module');
      const qs = next.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router, embedded]
  );

  const fallback = useMemo(() => data.fleet?.agents.find((a) => a.agent_key === agentKey), [data.fleet, agentKey]);

  if (loading && !data.fleet) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading orchestration status…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Orchestration views" className={`flex flex-wrap gap-1 ${tabs.length === 1 ? "hidden" : ""}`}>
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={view === t.key}
              onClick={() => nav({ view: t.key === 'overview' ? null : t.key, module: null, product: null, agent: null })}
              className={`rounded border px-3 py-1 text-sm ${
                view === t.key ? 'border-primary bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{updatedAt ? `Updated ${updatedAt.toLocaleTimeString()} · refreshes every 8 s` : 'Not loaded yet'}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-foreground hover:bg-muted"
          >
            <RefreshCw className="size-3" /> Refresh
          </button>
        </div>
      </div>

      {error && <Notice>{error}</Notice>}

      {view === 'overview' &&
        (moduleKey ? (
          <ModuleView fleet={data.fleet} moduleKey={moduleKey} product={product} nav={nav} />
        ) : (
          <Overview fleet={data.fleet} runs={data.runs} queueItems={data.queue.items} nav={nav} />
        ))}

      {view === 'queue' && (
        <QueueRuns
          data={data}
          openRun={runRef}
          setOpenRun={(ref) => (embedded ? embedded.goToQueue(ref) : nav({ run: ref }))}
          refresh={refresh}
        />
      )}

      {view === 'autonomous' && (
        <AutonomousPanel
          state={data.autonomous.state}
          preview={data.autonomous.preview}
          schedulerEnabled={data.autonomous.schedulerEnabled}
          onChanged={refresh}
          onOpenRun={(ref) => nav({ view: 'queue', run: ref })}
        />
      )}

      {view === 'requirements' && <RequirementPanel />}

      {agentKey && <AgentPanel agentKey={agentKey} fallback={fallback} nav={nav} />}
    </div>
  );
}
