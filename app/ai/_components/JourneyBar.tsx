'use client';

import Link from 'next/link';
import { ArrowLeft, ChevronDown } from 'lucide-react';

import { JOURNEY, MAIN_STEP, MORE_STEPS, type JourneyStep } from '@/lib/intelligence/ai-journey';

/**
 * The AI system's navigation: the Orchestrator is the main view, and the other six screens sit in a compact "More" menu.
 * Nothing is removed and every address is unchanged. Navigation only; it reads nothing from the backend.
 */
export function JourneyBar({ current }: { current: JourneyStep['key'] }) {
  const step = JOURNEY.find((s) => s.key === current);
  const main = JOURNEY.find((s) => s.key === MAIN_STEP);
  if (!step || !main) return null;
  const inMore = current !== MAIN_STEP;

  return (
    <nav aria-label="AI system" className="space-y-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link
          href={main.href}
          aria-current={!inMore ? 'page' : undefined}
          className={`inline-flex items-center rounded border px-2.5 py-1 ${!inMore ? 'border-primary bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}
        >
          {main.label}
        </Link>
        <details className="relative">
          <summary
            className={`inline-flex cursor-pointer list-none items-center gap-1 rounded border px-2.5 py-1 ${inMore ? 'border-primary bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            {inMore ? `More: ${step.label}` : 'More'} <ChevronDown className="size-3" aria-hidden />
          </summary>
          <ul className="absolute left-0 z-10 mt-1 min-w-56 rounded-md border border-border bg-card p-1 shadow-md" aria-label="More AI system screens">
            {MORE_STEPS.map((s) => (
              <li key={s.key}>
                <Link
                  href={s.href}
                  aria-current={s.key === current ? 'page' : undefined}
                  className={`block rounded px-2 py-1.5 ${s.key === current ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted'}`}
                >
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </details>
        {inMore && (
          <Link href={main.href} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" /> Back to Orchestrator
          </Link>
        )}
      </div>
      <p className="text-sm text-foreground">
        <span className="font-medium">{inMore ? 'This page answers:' : 'Orchestrator:'}</span> {step.question} <span className="text-muted-foreground">{inMore ? step.purpose : step.expect}</span>
      </p>
    </nav>
  );
}
