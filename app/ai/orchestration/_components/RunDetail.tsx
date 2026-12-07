'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

import { getOrchestrationRun } from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import { ApprovalCallout } from './ApprovalCallout';
import { RunDag, RunTimeline, StageTracker } from './FlowViews';
import { errorMessage, POLL_MS } from './useOrchestration';

type Task = {
  task_id: string;
  agent_key: string;
  agent_name?: string;
  status: string;
  summary?: string | null;
  error?: string | null;
  attempts?: number;
  duration_ms?: number | null;
  depends_on?: string[];
  started_at?: string | null;
  finished_at?: string | null;
  wave?: number | null;
};
type LogLine = { at: string; level: string; event: string; message: string };
type RunState = {
  run_reference: string;
  status: string;
  request?: string;
  summary?: string | null;
  duration_ms?: number | null;
  tasks?: Record<string, Task>;
  input?: { workspace?: string };
  handoffs?: Array<Record<string, unknown>>;
  logs?: LogLine[];
  errors?: Array<{ message?: string }>;
  current_wave?: number;
  checkpointed_at?: string;
  resumes?: number;
  neo4j_projected?: boolean;
  neo4j_syncs?: number;
  neo4j_synced_at?: string;
};
type Graph = { knowledge_graph_used: boolean; nodes: unknown[]; edges: unknown[] } | null;

const TASK_TONE: Record<string, string> = {
  completed: 'text-emerald-600',
  failed: 'text-destructive',
  blocked_by_dependency: 'text-destructive',
  rejected: 'text-destructive',
  running: 'text-primary',
  awaiting_approval: 'text-amber-600',
};

export function RunDetail({ runReference, onClose }: { runReference: string; onClose: () => void }) {
  const [run, setRun] = useState<RunState | null>(null);
  const [graph, setGraph] = useState<Graph>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setRun(null);
    const load = () =>
      getOrchestrationRun(readModuleWorkspaceSession(), runReference)
        .then((result) => {
          if (cancelled) return;
          setRun(result.run as unknown as RunState);
          setGraph((result.neo4j_graph as Graph) ?? null);
          setError('');
        })
        .catch((cause: unknown) => {
          if (!cancelled) setError(errorMessage(cause));
        });
    void load();
    // A run still in flight keeps updating; a finished one does not need polling.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [runReference]);

  const tasks = Object.values(run?.tasks ?? {});

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-card-foreground">{runReference}</p>
          {run?.request && <p className="mt-0.5 text-xs text-muted-foreground">{run.request}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close run" className="rounded p-1 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="size-4" /> {error}
        </p>
      )}
      {!run && !error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading run…
        </p>
      )}

      {run && (
        <div className="mt-3 space-y-4 text-sm">
          <StageTracker run={run} />
          {tasks
            .filter((t) => t.status === 'awaiting_approval')
            .map((t) => (
              <ApprovalCallout
                key={t.task_id}
                runReference={run.run_reference}
                workspace={run.input?.workspace ?? null}
                taskName={t.agent_name || t.agent_key}
                message={t.error}
                onResumed={(next) => setRun(next as unknown as RunState)}
              />
            ))}
          <p>
            <span className="font-medium">{run.status}</span>
            {run.duration_ms != null && <span className="text-muted-foreground"> · {(run.duration_ms / 1000).toFixed(1)}s</span>}
            {run.summary && <span className="text-muted-foreground"> · {run.summary}</span>}
          </p>

          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tasks</h3>
            {tasks.length === 0 ? (
              <p className="text-muted-foreground">No tasks were planned for this run.</p>
            ) : (
              <ul className="divide-y divide-border rounded border border-border">
                {tasks.map((t) => (
                  <li key={t.task_id} className="space-y-0.5 px-3 py-2">
                    <p>
                      <span className="font-medium">{t.agent_name || t.agent_key}</span>{' '}
                      <span className={TASK_TONE[t.status] ?? 'text-muted-foreground'}>{t.status}</span>
                      <span className="text-xs text-muted-foreground">
                        {t.wave != null ? ` · wave ${t.wave}` : ''}
                        {t.attempts ? ` · attempts ${t.attempts}` : ''}
                        {t.duration_ms != null ? ` · ${t.duration_ms} ms` : ''}
                        {t.depends_on?.length ? ` · after ${t.depends_on.join(', ')}` : ''}
                      </span>
                    </p>
                    {t.summary && <p className="text-xs text-muted-foreground">{t.summary}</p>}
                    {t.error && <p className={`text-xs ${t.status === 'awaiting_approval' ? 'text-amber-600' : 'text-destructive'}`}>{t.error}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {tasks.length > 0 && (
            <div data-testid="run-graph">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Task graph (left to right = waves, arrows = &quot;waited for&quot;)</h3>
              <RunDag tasks={tasks} />
            </div>
          )}

          {tasks.length > 0 && (
            <div data-testid="run-timeline">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</h3>
              <RunTimeline tasks={tasks} />
            </div>
          )}

          <div data-testid="run-checkpoint">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Checkpoint and graph</h3>
            <ul className="space-y-0.5 text-xs text-muted-foreground">
              <li>Last checkpoint: {run.checkpointed_at ? new Date(run.checkpointed_at).toLocaleString() : 'none yet'} · step {run.current_wave ?? 0} · resumed {run.resumes ?? 0}×</li>
              <li>
                Neo4j: {run.neo4j_projected ? `synced ${run.neo4j_syncs ?? 1}× (last ${run.neo4j_synced_at ? new Date(run.neo4j_synced_at).toLocaleTimeString() : 'n/a'})` : 'not synced'}
                {graph ? ` · ${graph.nodes.length} nodes, ${graph.edges.length} edges read back from the graph` : ''}
              </li>
            </ul>
          </div>

          {!!run.handoffs?.length && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Handoffs ({run.handoffs.length})
              </h3>
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {run.handoffs.map((h, i) => (
                  <li key={i}>
                    {String(h.from_task ?? h.from ?? '?')} → {String(h.to_task ?? h.to ?? '?')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!!run.errors?.length && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-destructive">Errors</h3>
              <ul className="space-y-0.5 text-xs text-destructive">
                {run.errors.map((e, i) => (
                  <li key={i}>{e.message ?? JSON.stringify(e)}</li>
                ))}
              </ul>
            </div>
          )}

          {!!run.logs?.length && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Log</h3>
              <ul className="max-h-60 space-y-0.5 overflow-auto rounded border border-border bg-muted/30 p-2 font-mono text-xs">
                {run.logs.map((l, i) => (
                  <li key={i} className={l.level === 'error' ? 'text-destructive' : l.level === 'warning' ? 'text-amber-600' : ''}>
                    {new Date(l.at).toLocaleTimeString()} {l.event} — {l.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
