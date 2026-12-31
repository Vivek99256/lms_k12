'use client';

import Link from 'next/link';

import type { ModuleCard } from '@/lib/intelligence/orchestrator-view';
import { menuOnlySummaries, moduleHealth, type HealthKind, type MenuModule } from '@/lib/intelligence/simple-system';

import { when } from '../../../orchestration/_components/modules';

const TONE: Record<HealthKind, string> = {
  error: 'border-destructive/40 bg-destructive/5 text-destructive',
  stopped: 'border-destructive/40 bg-destructive/5 text-destructive',
  needs_you: 'border-amber-500/50 bg-amber-500/5 text-amber-800',
  recovering: 'border-primary/40 bg-primary/5 text-primary',
  working: 'border-primary/40 bg-primary/5 text-primary',
  automatic: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700',
  manual: 'border-border bg-muted/30 text-muted-foreground',
  off: 'border-border bg-muted/30 text-muted-foreground',
  unknown: 'border-border bg-muted/30 text-muted-foreground',
};

const PROBLEM: HealthKind[] = ['error', 'stopped', 'needs_you'];

/** Every module's agents in one place: which are all right, which need a person, which only run when started. */
export function ModuleAgentsHealth({ cards, menu = [] }: { cards: ModuleCard[]; menu?: MenuModule[] }) {
  const list = moduleHealth(cards);
  if (list.length === 0) return null;
  const problems = list.filter((m) => PROBLEM.includes(m.kind)).length;
  const manual = list.filter((m) => m.kind === 'manual').length;
  const without = menuOnlySummaries(menu, cards).map((m) => m.label);
  return (
    <section aria-label="Your module agents" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Your module agents</h3>
        <p className="text-xs text-muted-foreground">
          {list.length} module{list.length === 1 ? ' has' : 's have'} agents. {problems === 0 ? 'None is reporting a problem.' : `${problems} need${problems === 1 ? 's' : ''} attention.`}
          {manual > 0 && ` ${manual} run${manual === 1 ? 's' : ''} only when started, not by ${manual === 1 ? 'itself' : 'themselves'}.`}
        </p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((m) => (
          <li key={m.key} className={`flex flex-col gap-1 rounded-lg border p-3 text-xs ${TONE[m.kind]}`}>
            <p className="text-sm font-semibold text-foreground">{m.label}</p>
            <p className="font-medium">{m.says}</p>
            <p className="text-muted-foreground">
              {m.agents} agent{m.agents === 1 ? '' : 's'} · {m.automatic} automatic · last run {m.lastExecution ? when(m.lastExecution) : 'never'}
            </p>
            {m.issue && <p className="line-clamp-2 text-muted-foreground">Reason: {m.issue}</p>}
            {m.todo && <p className="text-foreground"><b>What to do:</b> {m.todo}</p>}
            <Link href={`?view=module&module=${encodeURIComponent(m.key)}`} className="mt-auto w-fit font-medium underline" aria-label={`Open ${m.label}`}>Open</Link>
          </li>
        ))}
      </ul>
      {without.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{without.length} module{without.length === 1 ? ' has' : 's have'} no agent yet, so there is nothing to check there</summary>
          <p className="mt-1">{without.join(', ')}</p>
        </details>
      )}
    </section>
  );
}
