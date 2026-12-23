'use client';

/**
 * Displays active automations created via "Create Automation" for the current module inside its own
 * AI Stack → Automations tab, along with its sequential internal agents, latest run output/draft,
 * and a Run button so staff can use and inspect it right inside the module.
 */

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Play, RefreshCw, Workflow, XCircle } from 'lucide-react';

import {
  executeOrchestration,
  getAgentDetail,
  getAgentFleet,
  getModuleWorkflow,
  getOrchestrationRun,
  listModuleAutomationProposals,
  type AgentDetail,
  type FleetAgent,
  type ModuleAutomationProposal,
  type WorkflowEntry,
} from '@/lib/intelligence/client';
import { AutomationManageActions } from '@/app/ai/autonomous-dev/_components/AutomationManageActions';
import { sameModule } from '@/lib/intelligence/simple-system';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { AiStackCard, AiStackCardHeading, formatWhen } from './ai-stack-chrome';
import { GeneratedAutomationDashboard } from './generated-automation-dashboard';
import type { AiStackModule } from './ai-stack-module';

type LoadedGenerated = {
  agent: FleetAgent;
  workflow: WorkflowEntry | null;
  detail: AgentDetail | null;
  run: Record<string, unknown> | null;
  /** The proposal record behind this automation: what Edit / Pause / Delete act on. */
  proposal: ModuleAutomationProposal | null;
};

const HEALTH_STYLE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  running: 'bg-blue-50 text-blue-700 border-blue-200',
  idle: 'bg-slate-100 text-slate-700 border-slate-200',
  failing: 'bg-red-50 text-red-700 border-red-200',
  stalled: 'bg-amber-50 text-amber-800 border-amber-200',
  stopped: 'bg-slate-100 text-slate-600 border-slate-200',
};

function readRunOutput(run: Record<string, unknown> | null): { summary: string | null; draftTitle: string | null; draftBody: string | null; stages: Array<{ name: string; status: string; summary?: string }> } {
  if (!run) return { summary: null, draftTitle: null, draftBody: null, stages: [] };
  const tasks = (run.tasks && typeof run.tasks === 'object' ? run.tasks : {}) as Record<string, Record<string, unknown>>;
  const autoTask = tasks.automation ?? Object.values(tasks)[0] ?? null;
  const result = (autoTask?.result && typeof autoTask.result === 'object' ? autoTask.result : {}) as Record<string, unknown>;
  const orch = (result._orchestration && typeof result._orchestration === 'object' ? result._orchestration : {}) as Record<string, unknown>;
  const finalObj = (result.final && typeof result.final === 'object' ? result.final : result.draft && typeof result.draft === 'object' ? result.draft : null) as Record<string, unknown> | null;
  const rawStages = Array.isArray(orch.stages) ? orch.stages : [];
  const stages = rawStages
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .map((s) => ({
      name: String(s.name ?? `Stage ${String(s.step ?? '')}`),
      status: String(s.status ?? 'completed'),
      summary: typeof s.summary === 'string' ? s.summary : undefined,
    }));

  return {
    summary: typeof autoTask?.summary === 'string' ? autoTask.summary : typeof run.summary === 'string' ? run.summary : null,
    draftTitle: typeof finalObj?.title === 'string' ? finalObj.title : typeof finalObj?.headline === 'string' ? finalObj.headline : null,
    draftBody: typeof finalObj?.summary === 'string' ? finalObj.summary : typeof result.summary === 'string' ? result.summary : null,
    stages,
  };
}

export function GeneratedModuleAutomationsCard({
  module,
  refreshToken = 0,
  onPresenceChange,
  onRan,
}: {
  module: AiStackModule;
  refreshToken?: number;
  onPresenceChange?: (present: boolean) => void;
  onRan?: () => void;
}) {
  const [items, setItems] = useState<LoadedGenerated[]>([]);
  const [paused, setPaused] = useState<ModuleAutomationProposal[]>([]);
  const [dashToken, setDashToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ctx = readModuleWorkspaceSession();
      const { fleet } = await getAgentFleet(ctx);
      const matched = (fleet?.agents ?? []).filter(
        (a) => a.agent_key.startsWith('generated:') && (sameModule(module.label, a.module) || sameModule(module.key, a.module)),
      );
      const proposals = await listModuleAutomationProposals(ctx).catch(() => [] as ModuleAutomationProposal[]);
      const mine = (Array.isArray(proposals) ? proposals : []).filter((p) => sameModule(module.label, p.module) || sameModule(module.key, p.module));
      const pausedHere = mine.filter((p) => p.status === 'paused');
      setPaused(pausedHere);
      onPresenceChange?.(matched.length > 0 || pausedHere.length > 0);
      if (matched.length === 0) {
        setItems([]);
        return;
      }
      const activeProposal = mine.find((p) => p.status === 'active') ?? null;

      const loaded = await Promise.all(
        matched.map(async (agent): Promise<LoadedGenerated> => {
          const [wfRes, detailRes] = await Promise.allSettled([
            getModuleWorkflow(ctx, agent.module),
            getAgentDetail(ctx, agent.agent_key),
          ]);
          const workflow =
            wfRes.status === 'fulfilled'
              ? wfRes.value.workflow?.automations.find((e) => e.agent_key === agent.agent_key) ?? null
              : null;
          const detail = detailRes.status === 'fulfilled' ? detailRes.value.detail : null;
          const tasks = detail?.orchestration_tasks ?? [];
          const latestRef = tasks[tasks.length - 1]?.run_reference ?? null;
          let run: Record<string, unknown> | null = null;
          if (latestRef) {
            const runRes = await getOrchestrationRun(ctx, latestRef).catch(() => null);
            run = runRes?.run ?? null;
          }
          return { agent, workflow, detail, run, proposal: activeProposal };
        }),
      );
      setItems(loaded);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load generated automations.');
    } finally {
      setLoading(false);
    }
  }, [module.key, module.label, onPresenceChange]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  // An automation created from this module's Create agent tab appears here without a page reload.
  useEffect(() => {
    const onChanged = () => void load();
    window.addEventListener('modauto:changed', onChanged);
    return () => window.removeEventListener('modauto:changed', onChanged);
  }, [load]);

  async function runNow(agent: FleetAgent, job?: string) {
    setRunningKey(agent.agent_key);
    setError('');
    try {
      const ctx = readModuleWorkspaceSession();
      await executeOrchestration(ctx, {
        request: `Run ${agent.name}`,
        tasks: [{ task_id: 'automation', agent_key: agent.agent_key, ...(job ? { input: { job } } : {}) }],
      });
      await load();
      setDashToken((n) => n + 1);
      onRan?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run automation.');
    } finally {
      setRunningKey(null);
    }
  }

  if (loading && items.length === 0 && paused.length === 0) {
    return null;
  }
  if (items.length === 0 && paused.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      )}
      {paused.map((p) => (
        <AiStackCard key={p.id}>
          <AiStackCardHeading
            title={`${p.id} · paused`}
            hint={p.blueprint?.instruction ?? 'This automation is paused: nothing can run until you resume it.'}
          />
          <div className="p-5">
            <AutomationManageActions proposal={p} onChanged={() => load()} />
          </div>
        </AiStackCard>
      ))}
      {items.map(({ agent, workflow, detail, run, proposal }) => {
        const autoMeta = (agent.automation ?? {}) as { last_cycle_at?: string | null; last_cycle_status?: string | null };
        const parsed = readRunOutput(run);
        const stages = parsed.stages.length > 0
          ? parsed.stages
          : (agent.execution?.stages ?? []).map((s) => ({ name: s.name, status: s.status, summary: undefined }));
        const latestTask = detail?.orchestration_tasks?.[detail.orchestration_tasks.length - 1];
        const healthCls = HEALTH_STYLE[agent.health] ?? HEALTH_STYLE.idle;

        return (
          <AiStackCard key={agent.agent_key}>
            <AiStackCardHeading
              title={agent.name}
              hint={agent.purpose ?? `Active automation created for ${module.label}.`}
              actions={(
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${healthCls}`}>
                    {agent.health}
                  </span>
                  <button
                    type="button"
                    onClick={() => void load()}
                    disabled={loading || runningKey !== null}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => void runNow(agent)}
                    disabled={runningKey !== null}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {runningKey === agent.agent_key ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                    Run automation
                  </button>
                </div>
              )}
            />

            <div className="space-y-4 p-5">
              {proposal && <AutomationManageActions proposal={proposal} disabled={runningKey !== null} onChanged={() => load()} />}
              <GeneratedAutomationDashboard module={agent.agent_key.replace(/^generated:/, '')} refreshToken={refreshToken + dashToken} onChanged={() => void load()} onRunJob={(j) => void runNow(agent, j)} running={runningKey !== null} />
              {workflow && workflow.internal_agents.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Workflow className="size-3.5" />
                    Sequential agents ({workflow.internal_agents.length})
                  </p>
                  <div className="grid gap-2.5 md:grid-cols-3">
                    {workflow.internal_agents.map((step, i) => {
                      const stage = stages[i];
                      const failed = stage?.status === 'failed';
                      const done = stage?.status === 'completed';
                      return (
                        <div key={step.agent_id ?? step.name} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-slate-900">{step.order ?? i + 1}. {step.name}</span>
                            {done && <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
                            {failed && <XCircle className="size-4 shrink-0 text-red-600" />}
                            {!done && !failed && <Clock className="size-4 shrink-0 text-slate-400" />}
                          </div>
                          {step.purpose && <p className="mt-1 leading-5 text-slate-600">{step.purpose}</p>}
                          {step.tables.length > 0 && (
                            <p className="mt-1.5 text-[11px] text-slate-500">Reads: {step.tables.join(', ')}</p>
                          )}
                          {stage?.summary && (
                            <p className="mt-1.5 rounded bg-white px-2 py-1 text-[11px] font-medium text-slate-800">{stage.summary}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(parsed.summary || parsed.draftBody || autoMeta.last_cycle_at) && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-950">
                      {parsed.draftTitle ?? 'Latest run output'}
                      {latestTask?.run_reference ? ` · ${latestTask.run_reference}` : ''}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {autoMeta.last_cycle_at ? `Last run: ${formatWhen(autoMeta.last_cycle_at)}` : ''}
                      {autoMeta.last_cycle_status ? ` (${autoMeta.last_cycle_status})` : ''}
                    </span>
                  </div>
                  {parsed.summary && <p className="mt-1.5 font-medium text-slate-900">{parsed.summary}</p>}
                  {parsed.draftBody && parsed.draftBody !== parsed.summary && (
                    <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-emerald-200/80 bg-white p-3 font-sans text-xs leading-5 text-slate-700">
                      {parsed.draftBody}
                    </pre>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>Outputs are stored in the AI run history (`workflow_runs` / `ai_audit_logs`).</span>
                    <Link href="/ai/system?tab=live" className="font-medium text-indigo-700 hover:underline">
                      Open in AI system →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </AiStackCard>
        );
      })}
    </div>
  );
}
