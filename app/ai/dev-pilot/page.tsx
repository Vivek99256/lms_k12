'use client';

/**
 * Autonomous Development pilot: a sandboxed, approval-gated, seven-agent software workflow.
 * Administrators only; switched off unless the backend enables it.
 */

import { DevPilotConsole } from './_components/DevPilotConsole';

export default function DevPilotPage() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold text-foreground">Autonomous Development</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Describe a change. Seven agents analyse, plan, write, test, fix and review it in an isolated scratch repository. Nothing is
          committed or sent to GitHub until you approve it, and nothing is ever merged automatically.
        </p>
      </header>
      <DevPilotConsole />
    </main>
  );
}
