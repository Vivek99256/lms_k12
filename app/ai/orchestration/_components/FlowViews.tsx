'use client';

/**
 * Pictures for the orchestration console. Every one is built from data the console already loads (the run's saved
 * state, the queue counts, the fleet counts); nothing here fetches or writes anything.
 *
 *   StageTracker  where a run is on its path: request, plan, run, checkpoint, graph, result
 *   RunDag        the tasks of a run as a graph, by wave, with the dependency arrows
 *   RunTimeline   when each task ran and for how long, so "parallel" can be seen rather than believed
 *   StatusBar     a part-of-whole bar with a count per state (queue, fleet, autonomous watch)
 *   HowItWorks    the six steps every request goes through, in words
 *
 * Colour never carries meaning alone: every state is also written out (label, count, or icon text).
 */

import { Check, CircleDashed, Loader2 } from 'lucide-react';

export type FlowTask = {
  task_id: string;
  agent_key: string;
  agent_name?: string;
  status: string;
  attempts?: number;
  duration_ms?: number | null;
  depends_on?: string[];
  wave?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
};

export type FlowRun = {
  status: string;
  tasks?: Record<string, FlowTask>;
  handoffs?: Array<Record<string, unknown>>;
  checkpointed_at?: string;
  neo4j_projected?: boolean;
  duration_ms?: number | null;
};

const nameOf = (t: FlowTask) => t.agent_name || t.agent_key;

type Tone = 'good' | 'bad' | 'active' | 'wait' | 'idle';

function toneOf(status: string): Tone {
  if (status === 'completed') return 'good';
  if (status === 'failed' || status === 'blocked_by_dependency' || status === 'rejected') return 'bad';
  if (status === 'running') return 'active';
  if (status === 'awaiting_approval') return 'wait';
  return 'idle';
}

const NODE_CLASS: Record<Tone, string> = {
  good: 'fill-emerald-500/10 stroke-emerald-600',
  bad: 'fill-destructive/10 stroke-destructive',
  active: 'fill-primary/10 stroke-primary',
  wait: 'fill-amber-500/10 stroke-amber-600',
  idle: 'fill-muted stroke-border',
};
const BAR_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-600',
  bad: 'bg-destructive',
  active: 'bg-primary',
  wait: 'bg-amber-600',
  idle: 'bg-muted-foreground/50',
};
const STATE_MARK: Record<Tone, string> = { good: '✓', bad: '✕', active: '…', wait: '!', idle: '·' };

/** Tasks grouped into columns: the engine's own wave when it saved one, otherwise the depth in the dependency graph. */
function columns(tasks: FlowTask[]): FlowTask[][] {
  const byId = new Map(tasks.map((t) => [t.task_id, t]));
  const depth = new Map<string, number>();
  const depthOf = (t: FlowTask, seen: Set<string> = new Set()): number => {
    if (depth.has(t.task_id)) return depth.get(t.task_id)!;
    if (seen.has(t.task_id)) return 0;
    seen.add(t.task_id);
    const ups = (t.depends_on ?? []).map((id) => byId.get(id)).filter((x): x is FlowTask => !!x);
    const d = ups.length ? 1 + Math.max(...ups.map((u) => depthOf(u, seen))) : 0;
    depth.set(t.task_id, d);
    return d;
  };
  const cols: FlowTask[][] = [];
  for (const t of tasks) {
    const c = depthOf(t);
    (cols[c] ??= []).push(t);
  }
  return cols.filter(Boolean);
}

const STAGES = [
  { key: 'request', label: 'Request', hint: 'Queued or submitted' },
  { key: 'plan', label: 'Plan', hint: 'Agents chosen, order set' },
  { key: 'run', label: 'Run', hint: 'Tasks executed' },
  { key: 'checkpoint', label: 'Checkpoint', hint: 'State saved after each step' },
  { key: 'graph', label: 'Graph', hint: 'Written to Neo4j' },
  { key: 'result', label: 'Result', hint: 'Summary and outputs' },
] as const;

/** Which of the six stages a run has reached, from its saved state. */
export function StageTracker({ run }: { run: FlowRun }) {
  const tasks = Object.values(run.tasks ?? {});
  const finished = ['completed', 'failed'].includes(run.status);
  const done: Record<string, boolean> = {
    request: true,
    plan: tasks.length > 0,
    run: tasks.some((t) => ['completed', 'failed', 'running', 'awaiting_approval'].includes(t.status)),
    checkpoint: !!run.checkpointed_at,
    graph: !!run.neo4j_projected,
    result: finished && tasks.length > 0,
  };
  const firstOpen = STAGES.findIndex((s) => !done[s.key]);

  return (
    <ol aria-label="Run stages" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {STAGES.map((s, i) => {
        const isDone = done[s.key];
        const current = !isDone && i === firstOpen && !finished;
        return (
          <li
            key={s.key}
            className={`rounded border p-2 text-xs ${isDone ? 'border-emerald-500/40 bg-emerald-500/5' : current ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/30'}`}
          >
            <p className="flex items-center gap-1 font-medium text-foreground">
              {isDone ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : current ? <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden /> : <CircleDashed className="size-3.5 text-muted-foreground" aria-hidden />}
              {i + 1}. {s.label}
            </p>
            <p className="mt-0.5 text-muted-foreground">{s.hint}</p>
            <p className="sr-only">{isDone ? 'done' : current ? 'in progress' : 'not reached'}</p>
          </li>
        );
      })}
    </ol>
  );
}

const NODE_W = 188;
const NODE_H = 46;
const COL_GAP = 64;
const ROW_GAP = 14;

/** The run as a graph: one column per wave, an arrow from each task to the ones that waited for it. */
export function RunDag({ tasks }: { tasks: FlowTask[] }) {
  if (tasks.length === 0) return null;
  const cols = columns(tasks);
  const tallest = Math.max(...cols.map((c) => c.length));
  const height = tallest * NODE_H + (tallest - 1) * ROW_GAP + 16;
  const width = cols.length * NODE_W + (cols.length - 1) * COL_GAP + 16;

  const pos = new Map<string, { x: number; y: number }>();
  cols.forEach((col, ci) => {
    const colHeight = col.length * NODE_H + (col.length - 1) * ROW_GAP;
    const top = 8 + (height - 16 - colHeight) / 2;
    col.forEach((t, ri) => pos.set(t.task_id, { x: 8 + ci * (NODE_W + COL_GAP), y: top + ri * (NODE_H + ROW_GAP) }));
  });

  const edges = tasks.flatMap((t) =>
    (t.depends_on ?? []).filter((d) => pos.has(d)).map((d) => ({ from: d, to: t.task_id })),
  );

  return (
    <div className="overflow-x-auto">
      <svg
        role="img"
        aria-label={`Task graph: ${tasks.length} task(s) in ${cols.length} wave(s), ${edges.length} dependency arrow(s). The list below has the same information as text.`}
        width={width}
        height={height}
        className="block"
      >
        <defs>
          <marker id="orch-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground" />
          </marker>
        </defs>
        {edges.map((e) => {
          const a = pos.get(e.from)!;
          const b = pos.get(e.to)!;
          const x1 = a.x + NODE_W;
          const y1 = a.y + NODE_H / 2;
          const x2 = b.x;
          const y2 = b.y + NODE_H / 2;
          const mid = (x1 + x2) / 2;
          return (
            <path
              key={`${e.from}>${e.to}`}
              d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2 - 2},${y2}`}
              fill="none"
              strokeWidth={1.5}
              className="stroke-muted-foreground"
              markerEnd="url(#orch-arrow)"
            />
          );
        })}
        {tasks.map((t) => {
          const p = pos.get(t.task_id)!;
          const tone = toneOf(t.status);
          const label = nameOf(t);
          return (
            <g key={t.task_id} transform={`translate(${p.x},${p.y})`}>
              <title>{`${label} — ${t.status}${t.attempts ? `, attempts ${t.attempts}` : ''}${t.duration_ms != null ? `, ${t.duration_ms} ms` : ''}`}</title>
              <rect width={NODE_W} height={NODE_H} rx={6} strokeWidth={1.5} className={NODE_CLASS[tone]} />
              <text x={10} y={19} className="fill-foreground text-[12px] font-medium">
                {label.length > 24 ? `${label.slice(0, 23)}…` : label}
              </text>
              <text x={10} y={36} className="fill-muted-foreground text-[11px]">
                {STATE_MARK[tone]} {t.status.replace(/_/g, ' ')}
                {t.duration_ms != null ? ` · ${(t.duration_ms / 1000).toFixed(1)}s` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const ms = (iso?: string | null) => (iso ? Date.parse(iso) : NaN);

/** When each task ran. Uses the saved start and finish times; without them the bars are laid end to end and say so. */
export function RunTimeline({ tasks }: { tasks: FlowTask[] }) {
  const rows = tasks.filter((t) => t.duration_ms != null || (!Number.isNaN(ms(t.started_at)) && !Number.isNaN(ms(t.finished_at))));
  if (rows.length === 0) return null;

  const real = rows.every((t) => !Number.isNaN(ms(t.started_at)));
  let spans: Array<{ t: FlowTask; start: number; len: number }>;
  if (real) {
    const t0 = Math.min(...rows.map((t) => ms(t.started_at)));
    spans = rows.map((t) => {
      const start = ms(t.started_at) - t0;
      const end = !Number.isNaN(ms(t.finished_at)) ? ms(t.finished_at) - t0 : start + (t.duration_ms ?? 0);
      return { t, start, len: Math.max(end - start, 0) };
    });
  } else {
    let at = 0;
    spans = rows.map((t) => {
      const len = t.duration_ms ?? 0;
      const s = { t, start: at, len };
      at += len;
      return s;
    });
  }
  const total = Math.max(...spans.map((s) => s.start + s.len), 1);

  // Two tasks overlapping in time means real parallel execution happened; none overlapping means they ran one by one.
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const overlapped = real && sorted.some((s, i) => i > 0 && s.start < sorted[i - 1].start + sorted[i - 1].len - 50);

  return (
    <div>
      <ul className="space-y-1.5" aria-label="Task timeline">
        {spans.map(({ t, start, len }) => (
          <li key={t.task_id} className="grid grid-cols-[minmax(0,11rem)_1fr_4.5rem] items-center gap-2 text-xs">
            <span className="truncate" title={nameOf(t)}>{nameOf(t)}</span>
            <span className="relative block h-3 rounded bg-muted">
              <span
                className={`absolute top-0 block h-3 rounded ${BAR_CLASS[toneOf(t.status)]}`}
                style={{ left: `${(start / total) * 100}%`, width: `max(${(len / total) * 100}%, 3px)` }}
                title={`${nameOf(t)}: ${(len / 1000).toFixed(1)}s, ${t.status}`}
              />
            </span>
            <span className="text-right tabular-nums text-muted-foreground">{(len / 1000).toFixed(1)}s</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {!real
          ? 'Start times were not saved for this run, so the bars are laid end to end by duration.'
          : overlapped
            ? 'Some tasks overlapped in time: they ran in parallel.'
            : spans.length > 1
              ? 'The tasks ran one after another. Independent tasks only run side by side when a parallel worker picks them up; otherwise the engine runs them itself in turn.'
              : 'A single task.'}
      </p>
    </div>
  );
}

export type BarPart = { label: string; value: number; tone: Tone };

/** A part-of-whole bar: one segment per state, 2px gaps, and every state's count written out underneath. */
export function StatusBar({ parts, caption }: { parts: BarPart[]; caption?: string }) {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((n, p) => n + p.value, 0);
  if (total === 0) return null;

  return (
    <figure className="space-y-1.5">
      <div role="img" aria-label={`${caption ?? 'Status'}: ${shown.map((p) => `${p.value} ${p.label}`).join(', ')}`} className="flex h-3 w-full gap-0.5 overflow-hidden rounded">
        {shown.map((p) => (
          <span key={p.label} className={`block h-3 ${BAR_CLASS[p.tone]}`} style={{ width: `${(p.value / total) * 100}%`, minWidth: 4 }} title={`${p.value} ${p.label}`} />
        ))}
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {shown.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1">
            <span className={`inline-block size-2 rounded-sm ${BAR_CLASS[p.tone]}`} aria-hidden />
            <span className="font-medium text-foreground tabular-nums">{p.value}</span> {p.label}
          </span>
        ))}
        {caption && <span className="ml-auto">{caption}</span>}
      </figcaption>
    </figure>
  );
}

export const queueTone = (state: string): Tone =>
  state === 'completed' ? 'good' : state === 'failed' ? 'bad' : state === 'running' ? 'active' : state === 'queued' ? 'wait' : 'idle';

export const healthTone = (state: string): Tone =>
  state === 'active' ? 'good' : state === 'failing' || state === 'unavailable' ? 'bad' : state === 'running' ? 'active' : state === 'stalled' ? 'wait' : 'idle';

const STEPS = [
  ['1', 'Request', 'Typed on the Queue tab, or raised by the autonomous supervisor. It is saved as a queued row.'],
  ['2', 'Plan', 'The registry lists the agents that exist; the selector scores them against the request and the Neo4j graph; dependencies set the order.'],
  ['3', 'Run', 'Tasks run wave by wave. A task starts once everything it depends on has finished. Failures are retried, then reported.'],
  ['4', 'Checkpoint', 'The run state is saved after every step, so a stopped run resumes where it left off instead of starting over.'],
  ['5', 'Graph', 'Tasks and handoffs are written to Neo4j, so the run can be read back as a graph.'],
  ['6', 'Result', 'One summary, per-agent outputs, logs and errors. Anything that needs a human waits for approval.'],
] as const;

/** The six steps in words, for the top of the console. */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="rounded border border-border bg-card p-4">
      <h2 id="how-heading" className="text-sm font-semibold text-foreground">How one request moves through the orchestrator</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {STEPS.map(([n, title, text]) => (
          <li key={n} className="flex gap-2 rounded border border-border bg-muted/30 p-2.5 text-xs">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">{n}</span>
            <span>
              <span className="block font-medium text-foreground">{title}</span>
              <span className="text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Open a run on <span className="font-medium text-foreground">Queue &amp; runs</span> to see these six stages, the task graph and the timeline for that run.
      </p>
    </section>
  );
}

