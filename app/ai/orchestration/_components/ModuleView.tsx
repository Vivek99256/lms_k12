'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronLeft, Loader2 } from 'lucide-react';

import {
  getModuleWorkflow,
  type FleetAgent,
  type ModuleWorkflow,
  type WorkflowEntry,
  type WorkflowRef,
} from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import type { Fleet } from './useOrchestration';
import type { Nav } from './Overview';
import { Badge, Chips, ControlBadge, Notice } from './ui';
import {
  aiStackRoute,
  CONTROL_EXPLAINED,
  CONTROL_LABEL,
  HEALTH_ORDER,
  humanise,
  MANAGED_BY,
  PRODUCT_LABEL,
  when,
} from './modules';
import { errorMessage, POLL_MS } from './useOrchestration';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground/90">{children}</dd>
    </div>
  );
}

function AgentLinks({ items, nav, empty }: { items: WorkflowRef[]; nav: Nav; empty: string }) {
  if (items.length === 0) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((r) => (
        <button
          key={r.agent_key}
          type="button"
          onClick={() => nav({ agent: r.agent_key })}
          className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-muted"
          title={r.module ? `Module: ${humanise(r.module)}` : undefined}
        >
          {r.name}
          {r.module ? <span className="text-muted-foreground"> · {humanise(r.module)}</span> : null}
        </button>
      ))}
    </span>
  );
}

function InternalAgents({ entry }: { entry: WorkflowEntry }) {
  if (entry.internal_agents.length === 0) return null;
  return (
    <div className="sm:col-span-2">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Agents inside this pipeline, in the order they run
      </p>
      <ol className="space-y-2">
        {entry.internal_agents.map((a, i) => (
          <li key={a.agent_id ?? a.name} className="rounded border border-border bg-muted/20">
            <details>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                <span className="mr-2 inline-flex size-5 items-center justify-center rounded-full bg-primary/10 text-xs text-primary">
                  {a.order ?? i + 1}
                </span>
                {a.name}
              </summary>
              <dl className="grid grid-cols-1 gap-3 border-t border-border p-3 sm:grid-cols-2">
                {a.purpose && (
                  <div className="sm:col-span-2">
                    <Field label="Responsibility">{a.purpose}</Field>
                  </div>
                )}
                {a.receives && <Field label="Receives">{a.receives}</Field>}
                {a.produces && <Field label="Produces">{a.produces}</Field>}
                {a.passes_to && <Field label="Then passes to">{a.passes_to}</Field>}
                {a.stored && <Field label="Stored in">{a.stored}</Field>}
                {a.tasks.length > 0 && (
                  <div className="sm:col-span-2">
                    <Field label="What it does">
                      <ul className="list-disc space-y-0.5 pl-5">
                        {a.tasks.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                    </Field>
                  </div>
                )}
                {a.validation.length > 0 && (
                  <div className="sm:col-span-2">
                    <Field label="Gate it must pass before the next agent starts">
                      <ul className="list-disc space-y-0.5 pl-5">
                        {a.validation.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                    </Field>
                  </div>
                )}
                {a.tables.length > 0 && <Field label="Tables it reads">{a.tables.join(', ')}</Field>}
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AgentCard({ e, index, nav }: { e: WorkflowEntry; index: number; nav: Nav }) {
  const auto = e.automation as Record<string, unknown> | null;
  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {index}
        </span>
        <button
          type="button"
          onClick={() => nav({ agent: e.agent_key })}
          className="text-left text-sm font-semibold text-card-foreground underline-offset-2 hover:underline"
        >
          {e.name}
        </button>
        <Badge health={e.health} />
        <ControlBadge control={e.control} />
      </div>
      <p className="mt-0.5 break-all text-xs text-muted-foreground">{e.agent_key}</p>
      <p className="mt-2 text-sm text-foreground/90">{e.responsibility}</p>

      {!e.available && (
        <div className="mt-2">
          <Notice>
            {e.detail || 'This agent is registered but cannot run.'} The orchestrator will not run it; it stays visible so the
            gap is not hidden.
          </Notice>
        </div>
      )}

      <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Why it belongs to this module">{e.why_here}</Field>
        <Field label="Who runs it">
          <span className="font-medium">{CONTROL_LABEL[e.control] ?? e.control}.</span> {MANAGED_BY[e.control] ?? ''}
          <span className="mt-1 block text-xs text-muted-foreground">Orchestrator: {e.orchestrator_role}</span>
        </Field>
        <Field label="How it receives and processes work">{e.receives}</Field>
        <Field label="After it finishes">{e.on_completion}</Field>
        <Field label="Needs these to finish first">
          <AgentLinks items={e.depends_on} nav={nav} empty="Nothing. It can run at any time." />
        </Field>
        <Field label="Agents that wait for this one">
          <AgentLinks items={e.feeds} nav={nav} empty="No other agent waits for it." />
        </Field>
        {e.runs_agents.length > 0 && (
          <Field label="Runs these governed agents">
            <AgentLinks items={e.runs_agents} nav={nav} empty="" />
          </Field>
        )}
        {e.run_by_stacks.length > 0 && (
          <Field label="Run by these automations">
            <AgentLinks items={e.run_by_stacks} nav={nav} empty="" />
          </Field>
        )}
        <Field label="Where its output is stored">
          {e.stores.length === 0 ? (
            <span className="text-muted-foreground">Nothing is stored; the answer is returned to the caller.</span>
          ) : (
            <ul className="space-y-0.5">
              {e.stores.map((s) => (
                <li key={s.what + s.where}>
                  {s.what}: <span className="font-mono text-xs">{s.where}</span>
                </li>
              ))}
            </ul>
          )}
        </Field>
        <Field label="Live status">
          <ul className="space-y-0.5 text-xs">
            {auto && (
              <>
                <li>Automation: {auto.active ? 'on' : 'off'}{auto.interval_seconds ? `, every ${auto.interval_seconds} s` : ''}</li>
                <li>Last cycle: {when(auto.last_cycle_at)} ({String(auto.last_cycle_status ?? '—')})</li>
                <li>Next run: {when(auto.next_run_at)}</li>
              </>
            )}
            {e.activity.map((a) => (
              <li key={a.agent_key}>
                {e.activity.length > 1 || a.agent_key !== e.agent_key ? `${a.agent_key}: ` : 'This institute: '}
                {a.runs} run{a.runs === 1 ? '' : 's'}, {a.cases_opened} case(s) opened, {a.recommendations_drafted} recommendation(s) drafted
                {a.last_run_at ? `, last ${when(a.last_run_at)}` : ''}
              </li>
            ))}
            {!auto && e.activity.length === 0 && <li className="text-muted-foreground">No runs recorded for this institute yet.</li>}
          </ul>
          <div className="mt-1">
            <Chips outputs={e.outputs ?? undefined} />
          </div>
          {e.available && e.detail && <p className="mt-1 text-xs text-destructive">{e.detail}</p>}
        </Field>
        <InternalAgents entry={e} />
      </dl>
    </li>
  );
}

function FlowSummary({ wf, nav }: { wf: ModuleWorkflow; nav: Nav }) {
  const edges = wf.flow.filter((x) => x.kind !== 'step');
  if (edges.length === 0) {
    return <p className="text-sm text-muted-foreground">These agents do not depend on one another; each one runs independently.</p>;
  }
  const kind: Record<string, string> = {
    dependency: 'must finish first, then',
    runs: 'runs',
  };
  return (
    <ul className="space-y-1 text-sm">
      {edges.map((x) => (
        <li key={`${x.from}>${x.to}>${x.kind}`} className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => nav({ agent: x.from })} className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-muted">
            {x.from_name}
          </button>
          <span className="text-xs text-muted-foreground">{kind[x.kind] ?? x.kind}</span>
          <button type="button" onClick={() => nav({ agent: x.to })} className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-muted">
            {x.to_name}
          </button>
          {x.external && <span className="text-xs text-amber-700">(another module)</span>}
        </li>
      ))}
    </ul>
  );
}

function useWorkflow(moduleKey: string, product: string) {
  const [wf, setWf] = useState<ModuleWorkflow | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setWf(null);
    setError('');
    setMissing(false);
    setLoading(true);
    const load = () =>
      getModuleWorkflow(readModuleWorkspaceSession(), moduleKey, product)
        .then((r) => {
          if (cancelled) return;
          setWf(r.workflow);
          setError('');
          setMissing(false);
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          const m = errorMessage(cause);
          if (/404|no agents/i.test(m)) setMissing(true);
          else setError(m);
        })
        .finally(() => !cancelled && setLoading(false));
    void load();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS * 2);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [moduleKey, product]);

  return { wf, error, missing, loading };
}

/** Everything below the header: how the module is run, the flow, and every agent in order. Takes plain data so it can be rendered on its own. */
export function WorkflowBody({ wf, control, nav }: { wf: ModuleWorkflow; control: Record<string, number>; nav: Nav }) {
  return (
    <>
      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="text-sm font-semibold text-card-foreground">How this module's agents are run</h3>
        <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
          {CONTROL_EXPLAINED.map((c) => (
            <li key={c.key} className="rounded border border-border bg-muted/20 p-2 text-xs">
              <span className="font-semibold text-foreground">
                {c.title}
                {c.key !== 'orchestrator' && <span className="ml-1 text-muted-foreground">({control[c.key] ?? 0} here)</span>}
              </span>
              <span className="mt-0.5 block text-muted-foreground">{c.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="text-sm font-semibold text-card-foreground">Workflow: who hands work to whom</h3>
        <p className="mb-2 mt-0.5 text-xs text-muted-foreground">
          Built from the agents' registered dependencies and from which automation runs which agent.
        </p>
        <FlowSummary wf={wf} nav={nav} />
        {wf.related.length > 0 && (
          <div className="mt-3 border-t border-border pt-2">
            <p className="text-xs font-semibold text-muted-foreground">Connected to other modules</p>
            <ul className="mt-1 space-y-1 text-sm">
              {wf.related.map((r) => (
                <li key={r.direction + r.agent_key + r.with} className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => nav({ agent: r.agent_key })} className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-muted">
                    {r.name} · {humanise(r.module)}
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {r.direction === 'downstream' ? `waits for ${r.with} from this module` : `must finish before ${r.with} can run`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {wf.governed.length > 0 && (
        <section className="space-y-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Step 1 · Agents (the analysis), in dependency order</h3>
            <p className="text-xs text-muted-foreground">An agent lower in the list may need the ones above it to have run first.</p>
          </div>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {wf.governed.map((e, i) => (
              <AgentCard key={e.agent_key} e={e} index={i + 1} nav={nav} />
            ))}
          </ul>
        </section>
      )}

      {wf.automations.length > 0 && (
        <section className="space-y-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {wf.governed.length > 0 ? 'Step 2 · Automations that keep them running' : 'Automations'}
            </h3>
            <p className="text-xs text-muted-foreground">
              These repeat on their own. Their state is read live from the module's own records; the orchestrator does not copy it.
            </p>
          </div>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {wf.automations.map((e, i) => (
              <AgentCard key={e.agent_key} e={e} index={i + 1} nav={nav} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function ModuleView({
  fleet,
  moduleKey,
  product,
  nav,
}: {
  fleet: Fleet | null;
  moduleKey: string;
  product: string;
  nav: Nav;
}) {
  const { wf, error, missing, loading } = useWorkflow(moduleKey, product);
  const label = humanise(moduleKey);
  const route = aiStackRoute(moduleKey, product);
  const fleetAgents: FleetAgent[] = (fleet?.agents ?? []).filter((a) => (a.module || 'other') === moduleKey && a.product === product);

  const all = wf ? [...wf.governed, ...wf.automations] : [];
  const control: Record<string, number> = {};
  for (const e of all) control[e.control] = (control[e.control] ?? 0) + 1;
  const counts = wf?.counts ?? {};

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm">
        <button type="button" onClick={() => nav({ module: null, product: null, agent: null })} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" /> All modules
        </button>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{label}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{PRODUCT_LABEL[product] ?? product}</span>·
            <span>
              {all.length || fleetAgents.length} agent{(all.length || fleetAgents.length) === 1 ? '' : 's'}
            </span>
            {HEALTH_ORDER.filter((h) => counts[h]).map((h) => (
              <span key={h} className="inline-flex items-center gap-1">
                <Badge health={h} /> {counts[h]}
              </span>
            ))}
          </p>
        </div>
        {route ? (
          <Link href={route} className="rounded border border-border px-3 py-1.5 text-sm text-foreground hover:bg-muted">
            Open {label} AI Stack
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">This module has no AI Stack page.</span>
        )}
      </header>

      {loading && !wf && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the {label} workflow…
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      {missing && <Notice tone="info">No agents are registered under “{label}” for this institute.</Notice>}

      {wf && <WorkflowBody wf={wf} control={control} nav={nav} />}
    </div>
  );
}
