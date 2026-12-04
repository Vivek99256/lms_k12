'use client';

/**
 * AI Orchestration: the central console over every LMS K12 agent. Module-first: overview of modules, a
 * module's agents, then one agent's responsibility, status, dependencies, history and recovery.
 */

import { Suspense } from 'react';

import { OrchestrationConsole } from './_components/OrchestrationConsole';

export default function AiOrchestrationPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold text-foreground">AI Orchestration</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          One console for every AI agent: what each module’s agents are doing, what they depend on, and how the orchestrator keeps them running.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <OrchestrationConsole />
      </Suspense>
    </main>
  );
}
