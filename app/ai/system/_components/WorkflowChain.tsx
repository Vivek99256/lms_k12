'use client';

import { Fragment } from 'react';
import { ArrowRight, Check, CircleDashed, Hand, Loader2, X } from 'lucide-react';

import type { ChainItem, ChainKind, ChainState } from '@/lib/intelligence/orchestrator-view';

import { when } from '../../orchestration/_components/modules';

const CHIP: Record<ChainState, { cls: string; label: string }> = {
  done: { cls: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800', label: 'Done' },
  current: { cls: 'border-primary/60 bg-primary/10 text-primary', label: 'Working now' },
  next: { cls: 'border-primary/40 border-dashed text-foreground', label: 'Next' },
  waiting: { cls: 'border-border bg-muted text-muted-foreground', label: 'Waiting' },
  failed: { cls: 'border-destructive/50 bg-destructive/10 text-destructive', label: 'Failed' },
  paused: { cls: 'border-amber-500/60 bg-amber-500/10 text-amber-800', label: 'Paused' },
  unknown: { cls: 'border-border border-dashed text-muted-foreground', label: 'Not reported' },
};

function Icon({ state }: { state: ChainState }) {
  if (state === 'done') return <Check className="size-3" aria-hidden />;
  if (state === 'current') return <Loader2 className="size-3 animate-spin" aria-hidden />;
  if (state === 'failed') return <X className="size-3" aria-hidden />;
  if (state === 'paused') return <Hand className="size-3" aria-hidden />;
  return <CircleDashed className="size-3" aria-hidden />;
}

const KIND_NOTE: Record<Exclude<ChainKind, null>, string> = {
  live: 'This cycle, as the automation reports it',
  last_cycle: 'Last finished cycle: what each agent returned',
  names: 'The automation’s own agents, in order. It does not report which one is working.',
};

/** The existing agents of one automation as a left-to-right chain, in the automation's own order. */
export function WorkflowChain({ chain, kind }: { chain: ChainItem[]; kind: Exclude<ChainKind, null> }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-muted-foreground">{KIND_NOTE[kind]}</p>
      <ol className="flex flex-wrap items-stretch gap-1.5" aria-label="Agents in execution order">
        {chain.map((c, i) => {
          const s = CHIP[c.state];
          const tip = [s.label, c.note, c.durationMs != null ? `${c.durationMs} ms` : null, c.finishedAt ? `finished ${when(c.finishedAt)}` : null].filter(Boolean).join(' · ');
          return (
            <Fragment key={`${c.key}-${i}`}>
              {i > 0 && <ArrowRight className="mt-2 size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
              <li title={tip} className={`flex min-w-[7rem] max-w-[14rem] flex-col rounded-md border px-2 py-1 text-xs ${s.cls}`}>
                <span className="flex items-center gap-1 font-medium">
                  <Icon state={c.state} /> {c.key}. {c.name}
                </span>
                <span className="text-[11px] opacity-80">{s.label}</span>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
