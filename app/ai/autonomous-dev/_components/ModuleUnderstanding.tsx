'use client';

import type { ModuleAdvice } from '@/lib/intelligence/client';
import type { ModuleCard } from '@/lib/intelligence/orchestrator-view';
import { lastExecutionOf, nextExecutionOf } from '@/lib/intelligence/simple-system';

import { toneOf } from '../../system/_components/simple/OverviewGrid';
import { when } from '../../orchestration/_components/modules';

const ACCESS: Record<string, { text: string; cls: string }> = {
  read: { text: 'read', cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700' },
  write: { text: 'written', cls: 'border-amber-500/50 bg-amber-500/10 text-amber-800' },
  read_write: { text: 'read and written', cls: 'border-primary/40 bg-primary/10 text-primary' },
};

/** A module that already has agents: how many, what each does, and what state it is really in. */
export function ExistingAgentsPanel({ card, label }: { card: ModuleCard; label: string }) {
  return (
    <section aria-label={`Agents already in ${label}`} className="rounded-lg border border-border bg-background p-3 text-sm">
      <h3 className="font-semibold text-foreground">{label} already has {card.agents.length} agent{card.agents.length === 1 ? '' : 's'}</h3>
      <p className="text-xs text-muted-foreground">These are reused, never duplicated. Open Module Details for their steps and recovery.</p>
      <ul className="mt-2 divide-y divide-border">
        {card.agents.map((c) => {
          const last = lastExecutionOf(c.agent);
          const next = nextExecutionOf(c.agent);
          return (
            <li key={c.agent.agent_key} className="space-y-0.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{c.agent.name}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneOf(c.state)}`}>{c.stateLabel}</span>
              </div>
              {c.agent.purpose && <p className="text-xs text-muted-foreground">{c.agent.purpose}</p>}
              <p className="text-[11px] text-muted-foreground">{last ? `Last run ${when(last)}` : 'Never run'}{next ? ` · next ${when(next)}` : ''}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A module with no agents: how its work is done by hand today, on which data, and AI-written instructions to start from. */
export function AdvicePanel({ advice, onPick }: { advice: ModuleAdvice; onPick: (prompt: string) => void }) {
  return (
    <section aria-label="How this module works today" className="space-y-3 rounded-lg border border-border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-foreground">How this module works today</h3>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${advice.ai_used ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-muted text-muted-foreground'}`}>
          {advice.ai_used ? 'Described by AI from the module’s real code and tables' : 'Built by rule from the module’s real code and tables (AI was not available)'}
        </span>
      </div>
      <p className="text-foreground">{advice.summary}</p>

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Manual work, step by step</h4>
          {advice.manual_steps.length === 0 ? <p className="text-xs text-muted-foreground">No steps could be read from the module’s screens.</p> : (
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs text-foreground">{advice.manual_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            {advice.screens.routes} screen route{advice.screens.routes === 1 ? '' : 's'} found ({advice.screens.views} to view, {advice.screens.changes} that change data)
            {advice.screens.controllers.length > 0 ? ` · ${advice.screens.controllers.join(', ')}` : ''}
          </p>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Data it works on</h4>
          {advice.data.length === 0 ? <p className="text-xs text-muted-foreground">{advice.note ?? 'No table could be found.'}</p> : (
            <ul className="mt-1 space-y-1.5">
              {advice.data.map((t) => {
                const a = ACCESS[t.access] ?? ACCESS.read;
                return (
                  <li key={t.name} className="text-xs">
                    <details>
                      <summary className="cursor-pointer"><b className="text-foreground">{t.name}</b> <span className={`ml-1 rounded-full border px-1.5 py-0.5 text-[10px] ${a.cls}`}>{a.text}</span>{t.tenant_column ? '' : <span className="ml-1 text-destructive">no institute column</span>}</summary>
                      <p className="mt-0.5 text-muted-foreground">{t.columns.join(', ')}</p>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          {advice.unresolved_tables.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">Not found in the database: {advice.unresolved_tables.join(', ')}</p>}
        </div>
      </div>

      {advice.buildable ? (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggested instructions: pick one, or write your own below</h4>
          <ul className="mt-1 grid gap-2 md:grid-cols-3">
            {advice.suggestions.map((s, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-md border border-border bg-card p-2 text-xs">
                <b className="text-foreground">{s.title}</b>
                {s.why && <span className="text-muted-foreground">{s.why}</span>}
                <span className="italic text-foreground">“{s.prompt}”</span>
                <button type="button" onClick={() => onPick(s.prompt)} className="mt-auto h-7 rounded border border-primary/40 bg-primary/10 px-2 font-medium text-primary hover:bg-primary/20">Use this instruction</button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800">{advice.note ?? 'There is nothing real to build an automation on yet.'}</p>
      )}
    </section>
  );
}
