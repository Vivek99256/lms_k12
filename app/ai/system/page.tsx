'use client';

/**
 * AI system workspace: one page, seven tabs. Opens on the guide a new person should read first, then Agents by module, Live execution, Module walkthroughs, Queue & runs,
 * Tools (MCP) and Autonomous Development. Every number is read from the backend; the explanations are fixed text.
 */

import { Suspense } from 'react';

import { SystemWorkspace } from './_components/SystemWorkspace';

export default function AiSystemPage() {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold text-foreground">AI system</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          One workspace for every part of the AI system. New here? Stay on the first tab: it explains each part and shows whether it is working.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <SystemWorkspace />
      </Suspense>
    </main>
  );
}
