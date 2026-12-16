'use client';

import { CheckCircle2, CircleDashed, XCircle } from 'lucide-react';

import { REQUIREMENTS } from '@/lib/intelligence/live-status';

import { SectionCard } from '../../_components/console-ui';

const STATE = {
  done: { Icon: CheckCircle2, cls: 'text-emerald-600', label: 'Built' },
  partly: { Icon: CircleDashed, cls: 'text-amber-600', label: 'Partly built' },
  not_yet: { Icon: XCircle, cls: 'text-destructive', label: 'Not built' },
} as const;

/** Your seven expectations, checked against what exists. Lives in the System guide, not on the Orchestrator view. */
export function RequirementsCard() {
  return (
    <SectionCard title="Your seven expectations, checked against what exists" description="Honest status: built, partly built, or not built. This is the same list for every module.">
      <ul className="space-y-2">
        {REQUIREMENTS.map((r) => {
          const s = STATE[r.state];
          return (
            <li key={r.n} className="rounded-lg border border-border bg-background p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <s.Icon className={`size-4 ${s.cls}`} /> {r.n}. {r.title} <span className={`text-xs font-medium ${s.cls}`}>{s.label}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground"><b className="text-foreground">What exists:</b> {r.built}</p>
              {r.missing && <p className="mt-1 text-xs text-muted-foreground"><b className="text-foreground">What is missing:</b> {r.missing}</p>}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
