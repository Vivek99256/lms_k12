'use client';

import { Eye, EyeOff } from 'lucide-react';

import type { AutonomousPreview, AutonomousState } from '@/lib/intelligence/client';
import { orchestratorFacts } from '@/lib/intelligence/simple-system';

import { when } from '../../../orchestration/_components/modules';

/** One line above the module cards: is the orchestrator watching, how often, when it checks next, and what it would do now. Real state only. */
export function OrchestratorStrip({ state, preview }: { state: AutonomousState | null; preview: AutonomousPreview | null }) {
  const f = orchestratorFacts(state, preview);
  const c = preview?.counts;
  const Icon = f.active ? Eye : EyeOff;
  return (
    <section aria-label="Orchestrator status" className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-xs ${f.active ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border bg-card'}`}>
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground"><Icon className="size-3.5" aria-hidden /> Orchestrator {f.active === null ? 'status not reported' : f.active ? 'is watching' : 'is off'}</span>
      {f.active && <span className="text-muted-foreground">checks every {f.intervalMinutes ?? '?'} min{f.nextCheck ? ` · next check ${when(f.nextCheck)}` : ''}{f.lastCheck ? ` · last check ${when(f.lastCheck)}` : ''} · {f.cycles} checks so far</span>}
      {f.active === false && <span className="text-muted-foreground">Failed agents are not repaired or restarted automatically. Switch autonomous mode on from Admin settings.</span>}
      {f.workerAlive !== null && <span className="text-muted-foreground">worker {f.workerAlive ? 'running' : 'not running'}</span>}
      {c && <span className="text-muted-foreground">next check would: run {c.would_run} · repair {c.would_repair} · wait {c.wait} · hand to a person {c.escalate}</span>}
    </section>
  );
}
