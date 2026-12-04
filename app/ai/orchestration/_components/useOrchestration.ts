'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  getAgentFleet,
  getAutonomousMode,
  type AutonomousPreview,
  type AutonomousState,
  listOrchestrationQueue,
  listOrchestrationRuns,
  type FleetAgent,
  type OrchestrationQueueItem,
} from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

export const POLL_MS = 8000;

export type Fleet = {
  generated_at: string;
  worker: { alive: boolean; pid: number | null; automations_active: number };
  counts: Record<string, number>;
  agents: FleetAgent[];
};

export type RunSummary = Record<string, unknown> & { run_reference: string; status?: string };

export type OrchestrationData = {
  fleet: Fleet | null;
  queue: { counts: Record<string, number>; items: OrchestrationQueueItem[] };
  runs: RunSummary[];
  autonomous: { state: AutonomousState | null; preview: AutonomousPreview | null; schedulerEnabled: boolean | null };
};

export function errorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : 'The request failed.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message))
    return 'Cannot reach the AI backend right now. The last data is kept and this page keeps retrying.';
  if (/\b(401|unauthori[sz]ed)\b/i.test(message)) return 'Your session has expired. Sign in again to see orchestration status.';
  if (/\b403\b|forbidden|not authori[sz]ed/i.test(message)) return 'You do not have access to orchestration status for this institute.';
  return message;
}

/** One retry for a dropped connection (a busy dev server resets sockets); real errors are not retried. */
async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (!/failed to fetch|networkerror|load failed|network request failed/i.test(message)) throw cause;
    await new Promise((resolve) => window.setTimeout(resolve, 800));
    return call();
  }
}

/** Loads fleet, queue and runs together and refreshes them while the tab is visible. */
export function useOrchestration() {
  const [data, setData] = useState<OrchestrationData>({ fleet: null, queue: { counts: {}, items: [] }, runs: [], autonomous: { state: null, preview: null, schedulerEnabled: null } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const context = readModuleWorkspaceSession();
      // Each call is independent: one failing must not blank the other panels.
      const [fleet, queue, runs, autonomous] = await Promise.allSettled([
        withRetry(() => getAgentFleet(context)),
        withRetry(() => listOrchestrationQueue(context, 50)),
        withRetry(() => listOrchestrationRuns(context, 50)),
        withRetry(() => getAutonomousMode(context)),
      ]);
      setData((previous) => ({
        fleet: fleet.status === 'fulfilled' ? fleet.value.fleet : previous.fleet,
        queue: queue.status === 'fulfilled' ? queue.value : previous.queue,
        runs: runs.status === 'fulfilled' ? (runs.value.runs as RunSummary[]) : previous.runs,
        autonomous:
          autonomous.status === 'fulfilled'
            ? { state: autonomous.value.autonomous, preview: autonomous.value.preview ?? null, schedulerEnabled: autonomous.value.scheduler_enabled }
            : previous.autonomous,
      }));
      const failed = [fleet, queue, runs, autonomous].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      setError(failed ? errorMessage(failed.reason) : '');
      setUpdatedAt(new Date());
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const tick = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh]);

  return { data, loading, error, updatedAt, refresh };
}
