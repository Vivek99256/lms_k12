'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';

import { getModuleWorkflow, type ModuleWorkflow, type WorkflowEntry } from '@/lib/intelligence/client';
import { MODULE_STORIES, controlSentence, orderEntries, storyFor } from '@/lib/intelligence/module-stories';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { Badge, Notice } from '../../orchestration/_components/ui';
import { HEALTH_ORDER, aiStackRoute, isK12, summariseModules, when } from '../../orchestration/_components/modules';
import { errorMessage, useOrchestration } from '../../orchestration/_components/useOrchestration';

const scalar = (o: Record<string, unknown> | null | undefined) =>
  Object.entries(o ?? {}).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && String(v).length < 40);

/** One agent as a worked example: what goes in, what it does, what comes out, where it is stored. */
function AgentStep({ n, e }: { n: number; e: WorkflowEntry }) {
  const inside = e.internal_agents ?? [];
  return (
    <li className="rounded-lg border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{n}</span>
        <span className="text-sm font-semibold">{e.name}</span>
        <Badge health={e.health} />
        {!e.available && <span className="text-xs text-destructive">code missing</span>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{e.responsibility}</p>
      <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-xs md:grid-cols-2">
        <div><dt className="font-semibold">Goes in</dt><dd className="text-muted-foreground">{e.receives || '—'}</dd></div>
        <div><dt className="font-semibold">Comes out / what happens after</dt><dd className="text-muted-foreground">{e.on_completion || '—'}</dd></div>
        <div>
          <dt className="font-semibold">Stored in</dt>
          <dd className="text-muted-foreground">{e.stores.length ? e.stores.map((s) => `${s.what} → ${s.where}`).join('; ') : '—'}</dd>
        </div>
        <div><dt className="font-semibold">How it is started</dt><dd className="text-muted-foreground">{controlSentence(e.control)}</dd></div>
        {e.depends_on.length > 0 && (
          <div><dt className="font-semibold">Waits for</dt><dd className="text-muted-foreground">{e.depends_on.map((d) => d.name).join(', ')}</dd></div>
        )}
        {e.feeds.length > 0 && (
          <div><dt className="font-semibold">Hands its result to</dt><dd className="text-muted-foreground">{e.feeds.map((d) => d.name).join(', ')}</dd></div>
        )}
      </dl>
      {inside.length > 0 && (
        <details className="mt-2 rounded border border-border p-2">
          <summary className="cursor-pointer text-xs font-medium">{inside.length} agents inside this pipeline, in order</summary>
          <ol className="mt-2 space-y-2 text-xs">
            {inside.map((a, i) => (
              <li key={`${a.name}-${i}`}>
                <span className="font-semibold">{a.order ?? i + 1}. {a.name}</span>
                {a.purpose && <span className="text-muted-foreground"> — {a.purpose}</span>}
                <span className="mt-0.5 block text-muted-foreground">
                  {a.receives && <>Receives: {a.receives}. </>}
                  {a.produces && <>Produces: {a.produces}. </>}
                  {a.passes_to && <>Passes to: {a.passes_to}. </>}
                  {a.stored && <>Stored: {a.stored}. </>}
                </span>
                {a.validation.length > 0 && <span className="mt-0.5 block text-muted-foreground">Must pass: {a.validation.join('; ')}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {(e.activity.some((a) => a.runs) || scalar(e.outputs).length > 0 || e.last_run) && (
        <p className="mt-2 text-xs text-muted-foreground">
          <b className="text-foreground">Right now in this institute:</b>{' '}
          {e.activity.reduce((s, a) => s + a.runs, 0)} run(s), {e.activity.reduce((s, a) => s + a.cases_opened, 0)} case(s) opened,{' '}
          {e.activity.reduce((s, a) => s + a.recommendations_drafted, 0)} recommendation(s) drafted
          {scalar(e.outputs).length > 0 && <> · {scalar(e.outputs).map(([k, v]) => `${k}: ${v}`).join(' · ')}</>}
          {e.last_run && <> · last run {when((e.last_run as Record<string, unknown>).started_at ?? (e.last_run as Record<string, unknown>).finished_at)}</>}
        </p>
      )}
    </li>
  );
}

function Walkthrough({ moduleKey, product, label }: { moduleKey: string; product: string; label: string }) {
  const [wf, setWf] = useState<ModuleWorkflow | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getModuleWorkflow(readModuleWorkspaceSession(), moduleKey, product)
      .then((r) => {
        if (!cancelled) {
          setWf(r.workflow);
          setError('');
        }
      })
      .catch((c) => {
        if (!cancelled) setError(errorMessage(c));
      });
    return () => {
      cancelled = true;
    };
  }, [moduleKey, product]);

  const ordered = useMemo(() => (wf ? orderEntries([...wf.governed, ...wf.automations]) : []), [wf]);
  const story = storyFor(moduleKey, ordered);
  const stack = aiStackRoute(moduleKey, product);
  const real = wf !== null && wf.module === moduleKey;

  if (error) return <Notice>{error}</Notice>;
  if (!real)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Reading {label}’s agents…
      </p>
    );

  return (
    <div className="space-y-4">
      <SectionCard title={`${label}: what it is for`}>
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Who uses it</dt><dd>{story.who}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">The problem it solves</dt><dd>{story.why}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">What you get (the outcome)</dt><dd>{story.outcome}</dd></div>
          <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">What it will not do by itself</dt><dd>{story.never}</dd></div>
        </dl>
        {!MODULE_STORIES[moduleKey] && (
          <p className="mt-2 text-xs text-muted-foreground">This module has no hand-written summary yet, so the text above is built from its agents’ own descriptions.</p>
        )}
      </SectionCard>

      <SectionCard title="A worked example, from the real agents" description="Data goes in, each agent does its part in this order, and a result comes out. Everything below is read live from the central registry.">
        <p className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded border border-border bg-muted px-2 py-1 font-medium">{label} data</span>
          {ordered.map((e) => (
            <Fragment key={e.agent_key}>
              <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
              <span className="rounded border border-border px-2 py-1">{e.name}</span>
            </Fragment>
          ))}
          <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
          <span className="rounded border border-primary/40 bg-primary/10 px-2 py-1 font-medium text-primary">Findings for a person to review</span>
        </p>
        {ordered.length === 0 ? (
          <p className="text-sm text-muted-foreground">No agents are registered for this module in this institute.</p>
        ) : (
          <ol className="space-y-3">{ordered.map((e, i) => <AgentStep key={e.agent_key} n={i + 1} e={e} />)}</ol>
        )}
        {wf.related.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            <b className="text-foreground">Connected to other modules:</b>{' '}
            {wf.related.map((r) => `${r.name} (${r.module}) ${r.direction === 'upstream' ? 'is waited on by' : 'waits for'} ${r.with}`).join('; ')}.
          </p>
        )}
      </SectionCard>

      <SectionCard title="How to try it yourself">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {story.tryIt.map((t) => <li key={t}>{t}</li>)}
        </ol>
        <p className="mt-3 text-sm">
          {stack ? (
            <Link href={stack} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              Open {label} AI Stack <ArrowRight className="size-3.5" />
            </Link>
          ) : (
            <span className="text-muted-foreground">
              {label} has no AI Stack screen of its own, so there is no module page to open. Everything it does is shown on this tab and under Agents by module. Adding a menu entry would
              change the menu stored in the database, so it needs your approval first.
            </span>
          )}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">Whatever you run, approvals are required for changes: nothing is applied silently.</p>
      </SectionCard>
    </div>
  );
}

/** Module walkthroughs: pick a module, read a worked example built from its real agents. */
export function ModuleExamples() {
  const { data, loading, error } = useOrchestration();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const modules = useMemo(() => summariseModules((data.fleet?.agents ?? []).filter(isK12)), [data.fleet]);
  const picked = params.get('module');
  const current = modules.find((m) => m.key === picked) ?? null;

  const pick = (key: string | null) => router.push(key ? `${pathname}?tab=modules&module=${encodeURIComponent(key)}` : `${pathname}?tab=modules`, { scroll: false });

  return (
    <div className="space-y-4">
      {error && <Notice>{error}</Notice>}
      {current ? (
        <>
          <button type="button" onClick={() => pick(null)} className="text-xs text-muted-foreground hover:text-foreground">← All modules</button>
          <Walkthrough moduleKey={current.key} product={current.product} label={current.label} />
        </>
      ) : (
        <SectionCard
          title="Pick a module to see how its agents work"
          description="Each card is one school module with working agents. Open one for a worked example: who uses it, what goes in, what each agent does, what comes out, and how to try it."
        >
          {loading && !data.fleet ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading modules…</p>
          ) : modules.length === 0 ? (
            <p className="text-sm text-muted-foreground">No agents are registered for this institute.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {modules.map((m) => {
                const story = MODULE_STORIES[m.key];
                return (
                  <li key={`${m.product}-${m.key}`}>
                    <button type="button" onClick={() => pick(m.key)} className="flex h-full w-full flex-col gap-1.5 rounded-lg border border-border bg-card p-3 text-left hover:border-primary/50 hover:bg-muted/30">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{m.label}</span>
                        <span className="text-xs text-muted-foreground">{m.agents.length} agent{m.agents.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{story ? story.outcome : 'Open for a worked example built from its agents.'}</span>
                      <span className="flex flex-wrap items-center gap-1">
                        {HEALTH_ORDER.filter((h) => m.health[h]).map((h) => (
                          <span key={h} className="inline-flex items-center gap-1"><Badge health={h} /><span className="text-xs font-medium">{m.health[h]}</span></span>
                        ))}
                      </span>
                      <span className="mt-auto text-[11px] text-muted-foreground">
                        {aiStackRoute(m.key, m.product) ? 'Has an AI Stack screen' : 'No AI Stack screen: this tab is its full view'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>
      )}
    </div>
  );
}
