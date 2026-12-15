'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';

import { getAgentDetail, type AgentDetail, type AgentRef, type FleetAgent } from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import type { Nav } from './Overview';
import { Badge, Chips, ControlBadge, Notice, Scroll } from './ui';
import { aiStackRoute, humanise, MANAGED_BY, refKey, refName, when } from './modules';
import { errorMessage, POLL_MS } from './useOrchestration';

const RECOVERY_LABEL: Record<string, string> = {
  recovery_run: 'Recovery run',
  escalated: 'Escalated to a person',
  health_change: 'Health changed',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t border-border pt-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <Empty>None declared.</Empty>;
  return (
    <ul className="flex flex-wrap gap-1">
      {items.map((i) => (
        <li key={i} className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-xs">
          {i}
        </li>
      ))}
    </ul>
  );
}

function Links({ items, nav }: { items: Array<{ key: string; name: string }>; nav: Nav }) {
  if (items.length === 0) return <Empty>None.</Empty>;
  return (
    <ul className="flex flex-wrap gap-1">
      {items.map((i) => (
        <li key={i.key}>
          <button type="button" onClick={() => nav({ agent: i.key })} className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-muted">
            {i.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

const refs = (list: AgentRef[]) => list.map((r) => ({ key: refKey(r), name: refName(r) }));

export function AgentPanel({ agentKey, fallback, nav }: { agentKey: string; fallback?: FleetAgent; nav: Nav }) {
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError('');
    const load = () =>
      getAgentDetail(readModuleWorkspaceSession(), agentKey)
        .then((r) => {
          if (cancelled) return;
          setDetail(r.detail);
          setError('');
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          const m = errorMessage(cause);
          setError(/404|not found/i.test(m) ? 'This agent is not in your scope.' : m);
        });
    void load();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(), POLL_MS * 2);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [agentKey]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && nav({ agent: null });
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [nav]);

  const a = detail?.agent ?? fallback;
  const auto = a?.automation as Record<string, unknown> | null | undefined;
  const route = a ? aiStackRoute(a.module) : null;
  const error_ = a?.detail || (auto?.last_error as string | undefined);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={a ? `${a.name} details` : 'Agent details'}>
      <button type="button" aria-label="Close agent details" className="hidden flex-1 bg-black/30 sm:block" onClick={() => nav({ agent: null })} />
      <div className="h-full w-full overflow-y-auto bg-background p-4 shadow-xl sm:max-w-2xl sm:border-l sm:border-border">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">{a?.name ?? agentKey}</h2>
            <p className="mt-0.5 break-all text-xs text-muted-foreground">{agentKey}</p>
            {a && (
              <p className="mt-2 flex flex-wrap items-center gap-2">
                <Badge health={a.health} /> <ControlBadge control={a.control} />
                <span className="text-xs text-muted-foreground">{humanise(a.module)}</span>
              </p>
            )}
          </div>
          <button ref={closeRef} type="button" aria-label="Close" onClick={() => nav({ agent: null })} className="rounded p-1 text-muted-foreground hover:bg-muted">
            <X className="size-5" />
          </button>
        </div>

        {error && <div className="mt-3"><Notice>{error}</Notice></div>}
        {!detail && !error && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading agent…
          </p>
        )}

        {a && (
          <div className="mt-4 space-y-4 text-sm">
            <p className="text-muted-foreground">{MANAGED_BY[a.control ?? ''] ?? ''}</p>

            <Section title="Responsibility">
              <p>{a.purpose || 'No description is registered for this agent.'}</p>
              {detail && (
                <dl className="space-y-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">Capabilities</dt>
                    <dd><List items={detail.capabilities} /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Produces</dt>
                    <dd><List items={detail.produces} /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Tools</dt>
                    <dd><List items={detail.tools} /></dd>
                  </div>
                </dl>
              )}
            </Section>

            <Section title="Status & automation settings">
              {auto ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
                  {[
                    ['Automation', auto.active ? 'On' : 'Off'],
                    ['Interval', auto.interval_seconds ? `${auto.interval_seconds} s` : '—'],
                    ['Cycles', String(auto.cycles ?? 0)],
                    ['Last cycle', when(auto.last_cycle_at)],
                    ['Last result', String(auto.last_cycle_status ?? '—')],
                    ['Next run', when(auto.next_run_at)],
                    ['Running now', auto.cycle_running ? 'Yes' : 'No'],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <Empty>This agent has no automation of its own; it runs when asked.</Empty>
              )}
              {a.run_mode === 'observe' && (
                <Notice tone="info">Observed only: the orchestrator reports this agent’s state but never runs it.</Notice>
              )}
            </Section>

            <Section title="Dependencies">
              {detail ? (
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Needs output from</p>
                    <Links items={detail.upstream.map((u) => ({ key: u.agent_key, name: u.name }))} nav={nav} />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Feeds</p>
                    <Links items={detail.downstream.map((u) => ({ key: u.agent_key, name: u.name }))} nav={nav} />
                  </div>
                  {detail.runs_agents.length > 0 && (
                    <div>
                      <p>This stack runs {refs(detail.runs_agents).map((r) => r.name).join(' and ')}.</p>
                      <Links items={refs(detail.runs_agents)} nav={nav} />
                    </div>
                  )}
                  {detail.run_by_stacks.length > 0 && (
                    <div>
                      <p>This agent is run by {refs(detail.run_by_stacks).map((r) => r.name).join(' and ')}.</p>
                      <Links items={refs(detail.run_by_stacks)} nav={nav} />
                    </div>
                  )}
                </div>
              ) : (
                <Empty>Loading…</Empty>
              )}
            </Section>

            <Section title="Task execution history">
              {detail && (
                <>
                  <h4 className="text-xs font-medium">Its own runs</h4>
                  {detail.own_runs.length === 0 ? (
                    <Empty>No runs recorded.</Empty>
                  ) : (
                    <Scroll>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 text-muted-foreground">
                          <tr><th className="px-2 py-1">Run</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">Started</th><th className="px-2 py-1">Took</th></tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {detail.own_runs.map((r) => (
                            <tr key={r.reference}>
                              <td className="px-2 py-1">{r.label || r.reference}{r.error && <span className="block text-destructive">{r.error}</span>}</td>
                              <td className="px-2 py-1">{r.status}</td>
                              <td className="px-2 py-1">{when(r.started_at)}</td>
                              <td className="px-2 py-1">{r.duration_ms != null ? `${r.duration_ms} ms` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Scroll>
                  )}
                  <h4 className="pt-2 text-xs font-medium">In orchestrated plans</h4>
                  {detail.orchestration_tasks.length === 0 ? (
                    <Empty>Not used in any orchestration run yet.</Empty>
                  ) : (
                    <Scroll>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 text-muted-foreground">
                          <tr><th className="px-2 py-1">Run</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">Outcome</th><th className="px-2 py-1">Attempts</th></tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {detail.orchestration_tasks.map((t) => (
                            <tr key={`${t.run_reference}:${t.task_id}`}>
                              <td className="px-2 py-1">
                                <button type="button" className="underline" onClick={() => nav({ view: 'queue', run: t.run_reference, agent: null })}>
                                  {t.run_reference}
                                </button>
                                <span className="block text-muted-foreground">{t.task_id}</span>
                              </td>
                              <td className="px-2 py-1">{t.status}</td>
                              <td className="px-2 py-1">{t.error ? <span className="text-destructive">{t.error}</span> : t.summary || '—'}</td>
                              <td className="px-2 py-1">{t.attempts ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Scroll>
                  )}
                </>
              )}
            </Section>

            <Section title="Generated outputs">
              {a.outputs && Object.keys(a.outputs).length > 0 ? <Chips outputs={a.outputs} /> : <Empty>No summary figures are reported for this agent.</Empty>}
              <p className="text-xs text-muted-foreground">
                These are summary figures only. The full output lives in the module’s own AI Stack screen.
              </p>
              {route && (
                <Link href={route} className="inline-block rounded border border-border px-2 py-1 text-xs hover:bg-muted">
                  Open {humanise(a.module)} AI Stack
                </Link>
              )}
            </Section>

            <Section title="Errors & recovery">
              {error_ ? <Notice>{error_}</Notice> : <Empty>No current error.</Empty>}
              {detail && (detail.recovery.length === 0 ? (
                <Empty>No recovery activity recorded.</Empty>
              ) : (
                <ol className="space-y-1.5 border-l border-border pl-3">
                  {detail.recovery.map((r, i) => (
                    <li key={i} className="text-xs">
                      <span className="font-medium">{RECOVERY_LABEL[r.kind] ?? r.kind}</span>
                      {r.status && <span> · {r.status}</span>}
                      <span className="text-muted-foreground"> · {when(r.at)}</span>
                      {r.run_reference && (
                        <>
                          {' · '}
                          <button type="button" className="underline" onClick={() => nav({ view: 'queue', run: r.run_reference, agent: null })}>
                            {r.run_reference}
                          </button>
                        </>
                      )}
                      {r.note && <span className="block text-muted-foreground">{r.note}</span>}
                    </li>
                  ))}
                </ol>
              ))}
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
