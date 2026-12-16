'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, CircleDashed, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';

import { GLOSSARY, JOURNEY } from '@/lib/intelligence/ai-journey';
import { LEDGER, nextAction, problemCount, queueExplanation, type SystemInputs, type Tone } from '@/lib/intelligence/system-status';
import { loadMcpTools } from '@/lib/intelligence/mcp-runs';
import { orchestratorRequest } from '@/lib/intelligence/autonomous-dev';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { RequirementsCard } from './RequirementsCard';
import { Badge, Notice } from '../../orchestration/_components/ui';
import { useOrchestration } from '../../orchestration/_components/useOrchestration';
import { HEALTH_ORDER, aiStackRoute, isK12, summariseModules } from '../../orchestration/_components/modules';

type Orchestrator = { reachable: boolean; toolsAvailable: number | null; devOff: boolean; devTasks: number | null };

const TONE: Record<Tone, string> = {
  good: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-800',
  warn: 'border-amber-500/40 bg-amber-500/5 text-amber-800',
  bad: 'border-destructive/40 bg-destructive/5 text-destructive',
  info: 'border-border bg-muted/40 text-foreground',
};

function Tile({
  title, value, sub, tone = 'info', href, means, facts = [],
}: { title: string; value: string; sub: string; tone?: Tone; href?: string; means: string; facts?: string[] }) {
  return (
    <div className={`flex h-full flex-col rounded-lg border p-3 ${TONE[tone]}`}>
      <p className="text-[11px] font-semibold uppercase tracking-widest opacity-70">{title}</p>
      <p className="mt-1 text-lg font-semibold leading-tight">{value}</p>
      <p className="mt-1 text-xs opacity-80">{sub}</p>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-medium underline-offset-2 hover:underline">Details</summary>
        <p className="mt-1 opacity-90"><b>What this is:</b> {means}</p>
        {facts.length > 0 && (
          <ul className="mt-1 list-disc space-y-0.5 pl-4 opacity-90">
            {facts.map((f) => <li key={f}>{f}</li>)}
          </ul>
        )}
        {href && <Link href={href} className="mt-1 inline-block font-medium underline">Open the full screen</Link>}
      </details>
    </div>
  );
}

/** What the central orchestrator service says, without ever failing the page: unreachable is a result, not an error. */
async function probeOrchestrator(token: string | null | undefined): Promise<Orchestrator> {
  const result: Orchestrator = { reachable: false, toolsAvailable: null, devOff: false, devTasks: null };
  try {
    const tools = await loadMcpTools(token);
    result.reachable = true;
    result.toolsAvailable = tools.tools.length;
  } catch {
    /* tools unavailable: reported through toolsAvailable === null */
  }
  try {
    const tasks = await orchestratorRequest<{ items: unknown[] }>(token, 'GET', 'tasks?limit=50');
    result.reachable = true;
    result.devTasks = tasks.items.length;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (/switched off/i.test(message)) {
      result.reachable = true;
      result.devOff = true;
    }
  }
  return result;
}

const LAYERS: Array<{ title: string; where: string; text: string; href?: string }> = [
  {
    title: '1 · Module agents',
    where: 'Inside each module (Fees, Attendance, Exam …)',
    text: 'Each module owns its AI agents. They read that module’s own data, produce findings, and write results back to that module’s own tables. The module AI Stack screen is where a person starts, stops and reviews them.',
    href: '/ai/system?tab=agents',
  },
  {
    title: '2 · Central registry & orchestrator',
    where: 'Laravel backend (PHP)',
    text: 'Lists every agent from one registry, watches their health, and runs multi-agent requests: plan, order by dependency, run in waves, retry, checkpoint. Requests wait in the queue; every run is recorded.',
    href: '/ai/system?tab=queue',
  },
  {
    title: '3 · LangGraph service',
    where: 'Separate Python service',
    text: 'A durable step-by-step workflow engine with a human approval pause. It runs two things: governed tool runs (layer 4) and the Autonomous Development workflow (layer 5). It never holds data of its own: Laravel stays the system of record.',
  },
  {
    title: '4 · Central MCP tool server',
    where: 'Laravel backend, /api/mcp',
    text: 'The only door agents use for tools. Each tool has a version, a schema, permissions and a tenant scope. Writes need approval and are limited to approved sandbox targets. Every call is audited.',
    href: '/ai/system?tab=tools',
  },
  {
    title: '5 · Autonomous Development',
    where: 'Laravel + LangGraph, administrators only',
    text: 'A written requirement becomes an analysed plan of development tasks. Agents plan; a person approves every plan and sensitive change.',
    href: '/ai/system?tab=dev',
  },
  {
    title: '6 · AI control plane',
    where: 'Pages under /ai',
    text: 'The settings and oversight around all of the above: models, providers, prompts, policies, guardrails, usage and cost, the audit trail, and the knowledge graph.',
    href: '/ai',
  },
];

const RECOVERY: Array<{ happens: string; response: string; needs: string }> = [
  { happens: 'A task fails for a temporary reason', response: 'Retried automatically with a growing delay, a limited number of times. A permanent fault is reported, not repeated.', needs: 'Nothing. Always on.' },
  { happens: 'A task takes too long', response: 'Closed as timed out at the run deadline; the rest of the run continues where it can.', needs: 'Nothing. Always on.' },
  { happens: 'A queue worker dies mid-run', response: 'Its lease lapses, the request is put back in the queue, and the run resumes from its last saved step instead of starting over.', needs: 'The timer must be running (see the Orchestrator timer tile).' },
  { happens: 'A module automation stalls', response: 'Diagnosed, then only the cause is repaired: put back on the schedule, or the pipeline worker restarted. Limited to 3 repairs in 6 hours.', needs: 'Autonomous mode on, and the timer running.' },
  { happens: 'A stack that is safe to re-run stalls', response: 'Re-run as a tracked run, at most once per 10 minutes.', needs: 'Autonomous mode on, and the timer running.' },
  { happens: 'It cannot be fixed automatically', response: 'Escalated: shown under “Needs attention” and written to the audit log, with the reason. A person decides.', needs: 'A person. No email or SMS alert is sent.' },
  { happens: 'A LangGraph tool or development run is interrupted', response: 'Saved at its last step. A person presses Resume.', needs: 'A person. Not automatic yet.' },
];

export function SystemHub() {
  const { data, loading, error, updatedAt, refresh } = useOrchestration();
  const [orch, setOrch] = useState<Orchestrator | null>(null);

  const probe = useCallback(async () => {
    setOrch(await probeOrchestrator(readModuleWorkspaceSession().token));
  }, []);

  useEffect(() => {
    // A fetch that completes after the first paint; state is set from its result, never synchronously.
    Promise.resolve().then(probe);
  }, [probe]);

  const fleet = data.fleet;
  const agents = useMemo(() => fleet?.agents ?? [], [fleet]);
  const modules = useMemo(() => summariseModules(agents.filter(isK12)), [agents]);
  const failedRuns = data.runs.filter((r) => r.status === 'failed' || r.status === 'partial').length;
  const state = data.autonomous.state;

  const inputs: SystemInputs = {
    fleet: fleet ? { total: agents.length, counts: fleet.counts, workerAlive: fleet.worker.alive } : null,
    queue: { counts: data.queue.counts },
    runs: { total: data.runs.length, failed: failedRuns },
    autonomous: state ? { active: state.active, schedulerEnabled: data.autonomous.schedulerEnabled } : null,
    orchestrator: orch ? { reachable: orch.reachable, toolsAvailable: orch.toolsAvailable } : null,
  };
  const action =
    loading && !fleet
      ? { tone: 'info' as Tone, title: 'Checking the system…', text: 'Reading live status from the backend. This takes a few seconds.' }
      : nextAction(inputs);
  const problems = problemCount(fleet?.counts);
  const q = data.queue.counts;
  const scheduler = data.autonomous.schedulerEnabled;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{updatedAt ? `Live data updated ${updatedAt.toLocaleTimeString()} · refreshes every 8 s` : loading ? 'Loading live data…' : 'Not loaded yet'}</span>
        <button
          type="button"
          onClick={() => {
            void refresh();
            void probe();
          }}
          className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-foreground hover:bg-muted"
        >
          <RefreshCw className="size-3" /> Refresh
        </button>
      </div>

      {error && <Notice>{error}</Notice>}

      <section aria-label="What to do next" className={`rounded-lg border p-4 ${TONE[action.tone]}`}>
        <p className="text-[11px] font-semibold uppercase tracking-widest opacity-70">Do this next</p>
        <p className="mt-1 text-base font-semibold">{action.title}</p>
        <p className="mt-1 text-sm">{action.text}</p>
        {action.href && (
          <Link href={action.href} className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline">
            {action.cta} <ArrowRight className="size-3.5" />
          </Link>
        )}
      </section>

      <SectionCard title="Start here: seven tabs, in this order" description="Each tab answers one question. This is tab 1. Visit the others in order the first time; after that, jump straight to the one you need.">
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {JOURNEY.filter((s) => s.key !== 'system').map((s, i) => (
            <li key={s.key} className="flex flex-col rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold text-muted-foreground">Step {i + 2} · tab</p>
              <Link href={s.href} className="mt-0.5 text-sm font-semibold text-foreground underline-offset-2 hover:underline">
                {s.label}
              </Link>
              <p className="mt-1 text-xs font-medium text-foreground">{s.question}</p>
              <p className="mt-1 text-xs text-muted-foreground">{s.purpose}</p>
              <p className="mt-2 text-xs">
                <span className="font-medium">You should see:</span> <span className="text-muted-foreground">{s.expect}</span>
              </p>
              <Link href={s.href} className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-medium text-primary hover:underline">
                Open <ArrowRight className="size-3" />
              </Link>
            </li>
          ))}
        </ol>
      </SectionCard>

      <section aria-label="Live status" className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Live status of every part</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Tile
            title="AI backend"
            value={fleet ? 'Reachable' : loading ? 'Checking…' : 'Not reachable'}
            sub={fleet ? `Agent list read ${updatedAt?.toLocaleTimeString() ?? ''}` : loading ? 'Reading live status…' : 'The agent list could not be loaded.'}
            tone={fleet ? 'good' : loading ? 'info' : 'bad'}
            means="The Laravel server that holds every agent, queue and run. If it does not answer, every other tile on this page is unknown."
            facts={[fleet ? `Last answer at ${updatedAt?.toLocaleTimeString() ?? 'just now'}` : loading ? 'Waiting for the first answer' : 'No answer. Check you are signed in and that the backend is running.', error ? `Last error: ${error}` : 'No error reported']}
          />
          <Tile
            title="Agents"
            value={fleet ? `${agents.length} registered` : loading ? 'Reading…' : '—'}
            sub={fleet ? (problems ? `${problems} need attention` : `${fleet.counts.running ?? 0} running · ${fleet.counts.active ?? 0} active · ${fleet.counts.idle ?? 0} idle`) : loading ? 'Reading live status…' : 'Unknown'}
            tone={!fleet ? 'info' : problems ? 'bad' : 'good'}
            href="/ai/system?tab=agents"
            means="Every AI agent in every module, read from the central registry. Health comes from the records each agent writes itself."
            facts={fleet ? [...HEALTH_ORDER.filter((h) => fleet.counts[h]).map((h) => `${fleet.counts[h]} ${h}`), `${modules.length} module(s) with agents`] : []}
          />
          <Tile
            title="Pipeline worker"
            value={fleet ? (fleet.worker.alive ? 'Running' : 'Not running') : loading ? 'Reading…' : '—'}
            sub={fleet ? `${fleet.worker.automations_active} module automation(s) switched on` : loading ? 'Reading live status…' : 'Unknown'}
            tone={!fleet ? 'info' : fleet.worker.alive || fleet.worker.automations_active === 0 ? 'good' : 'warn'}
            means="The background process that runs the module pipelines (Attendance, Exam, Fees Flow, Admission and others) on their schedules. Without it, switched-on pipelines show as stalled."
            facts={fleet ? [fleet.worker.alive ? `Process ${fleet.worker.pid ?? 'id unknown'} is alive` : 'No heartbeat from the worker', `${fleet.worker.automations_active} automation(s) are on`, !fleet.worker.alive && fleet.worker.automations_active > 0 ? 'Automations are on but nothing is running them: this is why pipelines read “stalled”.' : 'Nothing is waiting on the worker.'] : []}
          />
          <Tile
            title="Queue"
            value={`${q.queued ?? 0} waiting · ${q.running ?? 0} running`}
            sub={`${q.completed ?? 0} completed · ${q.failed ?? 0} failed · ${q.cancelled ?? 0} cancelled`}
            tone={(q.failed ?? 0) > 0 ? 'warn' : 'info'}
            href="/ai/system?tab=queue"
            means="Requests handed to the central orchestrator. A request waits here, then becomes a run when a worker takes it."
            facts={[`Oldest waiting: ${data.queue.items.filter((i) => i.status === 'queued').map((i) => i.submitted_at).sort()[0] ? new Date(data.queue.items.filter((i) => i.status === 'queued').map((i) => i.submitted_at).sort()[0]).toLocaleString() : 'none'}`, `${data.queue.items.length} request(s) listed (latest 50)`, (q.running ?? 0) > 0 ? 'Open Queue & runs to see how long each has been running.' : 'Nothing is running now.']}
          />
          <Tile
            title="Runs"
            value={`${data.runs.length} recorded`}
            sub={failedRuns ? `${failedRuns} failed or partial` : 'None failed'}
            tone={failedRuns ? 'warn' : 'info'}
            href="/ai/system?tab=queue"
            means="One run is one attempt to carry out a request: its plan, each agent task and how it ended."
            facts={[`${data.runs.filter((r) => r.status === 'completed').length} completed`, `${data.runs.filter((r) => r.status === 'running').length} running`, `${failedRuns} failed or partial`]}
          />
          <Tile
            title="Autonomous mode"
            value={state ? (state.active ? 'On' : 'Off') : loading ? 'Reading…' : '—'}
            sub={state ? (state.active ? `Checks every ${Math.round(state.interval_seconds / 60)} min · ${state.cycles} cycle(s)` : 'Stalled agents are shown, not repaired') : loading ? 'Reading live status…' : 'Unknown'}
            tone={state?.active ? 'good' : 'info'}
            href="/ai/system?tab=agents&view=autonomous"
            means="A supervisor for this institute. When on, each cycle recovers stuck queue items, restarts a stalled pipeline worker, and escalates what it cannot fix."
            facts={state ? [`Last cycle: ${state.last_cycle_at ? new Date(state.last_cycle_at).toLocaleString() : 'never'}`, `Next run: ${state.next_run_at ? new Date(state.next_run_at).toLocaleString() : 'not scheduled'}`, `${state.cycles} cycle(s) so far`, `${state.history?.length ?? 0} cycle(s) in the history`] : []}
          />
          <Tile
            title="Orchestrator timer"
            value={scheduler === null ? (loading ? 'Reading…' : '—') : scheduler ? 'On' : 'Off'}
            sub={scheduler === false ? 'Queued requests and self-recovery only run when started by hand' : scheduler ? 'Runs every minute' : loading ? 'Reading live status…' : 'Unknown'}
            tone={scheduler ? 'good' : scheduler === false ? 'warn' : 'info'}
            means="The every-minute timer that starts waiting requests and runs Autonomous mode cycles. With it off, nothing happens unless a person presses Run now."
            facts={[scheduler === null ? 'Setting not read yet' : scheduler ? 'AI_ORCHESTRATOR_TICK_ENABLED is true' : 'AI_ORCHESTRATOR_TICK_ENABLED is false (the default)']}
          />
          <Tile
            title="LangGraph service"
            value={orch ? (orch.reachable ? 'Reachable' : 'Not reachable') : 'Checking…'}
            sub={orch ? (orch.reachable ? 'Drives tool runs and Autonomous Development' : 'Start the service to use tools and Autonomous Development') : 'Probing the service…'}
            tone={!orch ? 'info' : orch.reachable ? 'good' : 'warn'}
            means="A separate Python service that runs step-by-step workflows with a human approval pause. It runs the governed tool runs and Autonomous Development. Module agents do not use it."
            facts={[orch ? (orch.reachable ? 'Answered the probe' : 'Did not answer the probe') : 'Probe in progress']}
          />
          <Tile
            title="MCP tools"
            value={orch?.toolsAvailable != null ? `${orch.toolsAvailable} allowed` : orch ? 'Not loaded' : '—'}
            sub="Pilot allow-list; writes only to approved sandboxes"
            tone={orch?.toolsAvailable ? 'good' : 'info'}
            href="/ai/system?tab=tools"
            means="The actions the orchestrator is allowed to use through the central tool server. Reads run at once; a write needs approval and an approved sandbox target."
            facts={[orch?.toolsAvailable != null ? `${orch.toolsAvailable} tools on the allow-list` : 'Not read yet', 'Every call is written to the audit log']}
          />
          <Tile
            title="Autonomous Development"
            value={!orch ? '—' : orch.devOff ? 'Switched off' : orch.devTasks === null ? 'Unavailable' : `${orch.devTasks} requirement run(s)`}
            sub={orch?.devOff ? 'Enable ai.dev_pilot.enabled on the backend to use it' : 'Administrators only; every plan waits for approval'}
            tone={!orch ? 'info' : orch.devTasks !== null ? 'good' : 'info'}
            href="/ai/system?tab=dev"
            means="Turns a written requirement into a reviewed task plan. It works in a sandbox and every plan waits for an administrator’s approval."
            facts={[!orch ? 'Not read yet' : orch.devOff ? 'The feature flag is off on the backend (a safe default)' : orch.devTasks === null ? 'The service did not answer' : `${orch.devTasks} run(s) in this institute`]}
          />
        </div>
      </section>

      <SectionCard title="How everything is connected" description="Read from top to bottom: each layer uses the one below it. Click a layer to open its screen.">
        <ol className="space-y-2">
          {LAYERS.map((l) => (
            <li key={l.title} className="rounded-lg border border-border bg-background p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                {l.href ? (
                  <Link href={l.href} className="text-sm font-semibold underline-offset-2 hover:underline">
                    {l.title}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold">{l.title}</span>
                )}
                <span className="text-xs text-muted-foreground">{l.where}</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{l.text}</p>
            </li>
          ))}
        </ol>
      </SectionCard>

      <SectionCard title="What happens to the data" description="The same five steps for every module agent.">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li><span className="font-medium">Read.</span> The agent reads its own module’s records for one institute (and one academic year where the data is per year).</li>
          <li><span className="font-medium">Process.</span> It analyses them: finds arrears, absences, risks, gaps. Agents that depend on another agent wait for its result first (a hand-off).</li>
          <li><span className="font-medium">Produce.</span> It writes findings, cases or recommended actions to the module’s own tables and to the AI audit log.</li>
          <li><span className="font-medium">Approve.</span> Anything that changes data or contacts someone waits for a person to approve. Nothing is applied silently.</li>
          <li><span className="font-medium">Show.</span> The module’s AI Stack screen shows the result; this console shows the agent’s health and run history.</li>
        </ol>
      </SectionCard>

      <SectionCard
        title="Modules and their agents"
        description="Read live from the central registry. Open a module to see each agent’s job, inputs, outputs and where results are stored."
      >
        {!fleet ? (
          <p className="text-sm text-muted-foreground">Agent data is not available yet.</p>
        ) : modules.length === 0 ? (
          <p className="text-sm text-muted-foreground">No LMS K12 agents are registered for this institute.</p>
        ) : (
          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-widest text-muted-foreground">
                  <th className="border-b border-border px-3 py-2">Module</th>
                  <th className="border-b border-border px-3 py-2">Agents</th>
                  <th className="border-b border-border px-3 py-2">Health</th>
                  <th className="border-b border-border px-3 py-2">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {modules.map((m) => {
                  const stack = aiStackRoute(m.key, m.product);
                  return (
                    <tr key={`${m.product}-${m.key}`}>
                      <td className="px-3 py-2 font-medium">{m.label}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{m.agents.map((a) => a.name).join(' · ')}</td>
                      <td className="px-3 py-2">
                        <span className="flex flex-wrap gap-1">
                          {HEALTH_ORDER.filter((h) => m.health[h]).map((h) => (
                            <span key={h} className="inline-flex items-center gap-1">
                              <Badge health={h} /> <span className="text-xs font-medium">{m.health[h]}</span>
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">
                        <Link href={`/ai/system?tab=agents&module=${encodeURIComponent(m.key)}&product=${encodeURIComponent(m.product)}`} className="font-medium text-primary hover:underline">
                          Agents
                        </Link>
                        {stack && (
                          <>
                            {' · '}
                            <Link href={stack} className="text-primary hover:underline">
                              AI Stack
                            </Link>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Staying in sync: what recovers by itself, and what does not" description="Honest about today’s behaviour. “Needs” says what must be switched on for it to happen.">
        <div className="overflow-x-auto rounded border border-border">
          <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-widest text-muted-foreground">
                <th className="border-b border-border px-3 py-2">If this happens</th>
                <th className="border-b border-border px-3 py-2">The system does this</th>
                <th className="border-b border-border px-3 py-2">Needs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {RECOVERY.map((r) => (
                <tr key={r.happens} className="align-top">
                  <td className="px-3 py-2 font-medium">{r.happens}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{r.response}</td>
                  <td className="px-3 py-2 text-xs">{r.needs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Right now: Autonomous mode is <b>{state ? (state.active ? 'on' : 'off') : 'unknown'}</b> and the timer is{' '}
          <b>{scheduler === null ? 'unknown' : scheduler ? 'on' : 'off'}</b>.{' '}
          {state?.active && scheduler ? 'Self-recovery is working.' : 'Until both are on, the rows that need them do not happen by themselves.'}
        </p>
      </SectionCard>

      <SectionCard title="Queue, runs and approvals" description="The words used on the Queue & runs screen.">
        <p className="rounded border border-border bg-muted/40 p-3 text-sm">{queueExplanation(q, scheduler)}</p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          <li>You submit a request on <Link className="underline" href="/ai/system?tab=queue">Queue &amp; runs</Link>. It gets a ticket and waits (<i>queued</i>).</li>
          <li>A worker takes it (<i>running</i>), plans which agents are needed and in what order, and runs them in waves. Independent agents run side by side.</li>
          <li>Each agent’s result is handed to the agents that depend on it. The whole state is saved after every step.</li>
          <li>It ends <i>completed</i>, <i>partial</i> (some agents failed) or <i>failed</i>. A failed or interrupted run can be resumed from its last saved step.</li>
          <li>If a step needs a decision, the run pauses at <i>awaiting approval</i> until a person answers.</li>
        </ol>
      </SectionCard>

      {problems > 0 && (
        <SectionCard title="Errors: what to do" description="For each agent that needs attention, in plain words.">
          <ul className="space-y-2 text-sm">
            {agents
              .filter((a) => ['failing', 'stalled', 'unavailable'].includes(a.health))
              .map((a) => (
                <li key={a.agent_key} className="rounded border border-border p-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge health={a.health} /> <span className="font-medium">{a.name}</span>
                    <span className="text-xs text-muted-foreground">{a.module}</span>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{a.detail || 'No detail was reported.'}</span>
                  <span className="mt-1 block text-xs">
                    <b>Next:</b>{' '}
                    {a.health === 'unavailable'
                      ? 'Its code was never written, so it cannot run. Nothing to repair; it needs to be built.'
                      : a.health === 'stalled'
                        ? 'Open it and check its last cycle. Turn on Autonomous mode to have it repaired, or Stop then Start it in its module.'
                        : 'Open it and read the last error. A temporary fault retries by itself; a permanent one needs the cause fixed first.'}{' '}
                    <Link className="underline" href={`/ai/system?tab=agents&module=${encodeURIComponent(a.module)}&product=${encodeURIComponent(a.product)}&agent=${encodeURIComponent(a.agent_key)}`}>
                      Open this agent
                    </Link>
                  </span>
                </li>
              ))}
          </ul>
        </SectionCard>
      )}

      <SectionCard title="What is built, and how far it has been checked" description="Written by hand and kept honest: it separates what a person has watched work from what only automated tests cover.">
        <div className="grid gap-3 md:grid-cols-2">
          <LedgerList icon="ok" title="Checked live through this UI" items={LEDGER.verifiedLive} />
          <LedgerList icon="test" title="Built, tested by automated tests only" items={LEDGER.verifiedByTestsOnly} />
          <LedgerList icon="off" title="Built, switched off by default" items={LEDGER.offByDefault} />
          <LedgerList icon="todo" title="Not built yet, or not connected" items={LEDGER.pending} />
        </div>
      </SectionCard>

      <RequirementsCard />

      <SectionCard title="Words used on these screens">
        <dl className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          {GLOSSARY.map((g) => (
            <div key={g.term}>
              <dt className="text-sm font-semibold">{g.term}</dt>
              <dd className="text-xs leading-5 text-muted-foreground">{g.meaning}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </div>
  );
}

function LedgerList({ icon, title, items }: { icon: 'ok' | 'test' | 'off' | 'todo'; title: string; items: string[] }) {
  const Icon = icon === 'ok' ? CheckCircle2 : icon === 'test' ? ShieldAlert : icon === 'off' ? CircleDashed : XCircle;
  const colour = icon === 'ok' ? 'text-emerald-600' : icon === 'test' ? 'text-amber-600' : icon === 'off' ? 'text-muted-foreground' : 'text-destructive';
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className={`size-4 ${colour}`} /> {title}
      </h3>
      <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted-foreground">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
