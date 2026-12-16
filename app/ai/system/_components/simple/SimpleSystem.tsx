'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Settings2 } from 'lucide-react';

import { getModuleWorkflow, type ModuleWorkflow } from '@/lib/intelligence/client';
import { buildCards } from '@/lib/intelligence/orchestrator-view';
import { menuModulesOf, menuOnlySummaries, sortSummaries, summariseModule } from '@/lib/intelligence/simple-system';
import { useShellMenu } from '@/app/components/shell-menu-context';
import { workflowCards } from '@/lib/intelligence/workflow-board';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { DevWorkflowPanel } from '../../../autonomous-dev/_components/DevWorkflowPanel';
import { DevelopmentRequirementTab } from '../../../autonomous-dev/_components/DevelopmentRequirementTab';
import { ModuleAutomationWizard } from '../../../autonomous-dev/_components/ModuleAutomationWizard';
import { Notice } from '../../../orchestration/_components/ui';
import { humanise, isK12, when } from '../../../orchestration/_components/modules';
import { useOrchestration } from '../../../orchestration/_components/useOrchestration';
import { WorkflowBoard } from '../WorkflowBoard';
import { ModuleDetailView } from './ModuleDetail';
import { OverviewGrid } from './OverviewGrid';
import { OrchestratorStrip } from './OrchestratorStrip';

export type SimpleView = 'overview' | 'module' | 'create' | 'develop';

/** The three sections an administrator sees. Everything technical lives behind "Admin settings". */
export function SimpleSystem({ view }: { view: SimpleView }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const moduleKey = params.get('module');
  const { data, loading, error, updatedAt, refresh } = useOrchestration();
  const [workflow, setWorkflow] = useState<ModuleWorkflow | null>(null);

  const agents = useMemo(() => (data.fleet?.agents ?? []).filter(isK12), [data.fleet]);
  const cards = useMemo(() => buildCards(agents, { showAll: true, label: humanise }), [agents]);
  const { menuItems } = useShellMenu();
  // Every sidebar module is listed. Those with no agent yet appear as Not Started; a module added to the menu later appears by itself.
  const summaries = useMemo(() => {
    const own = cards.map(summariseModule);
    return sortSummaries([...own, ...menuOnlySummaries(menuModulesOf(menuItems), cards)]);
  }, [cards, menuItems]);
  const card = cards.find((c) => c.key === moduleKey) ?? null;
  const summary = summaries.find((s) => s.key === moduleKey && s.hasAgents !== false) ?? null;
  const runs = useMemo(() => data.runs.filter((r) => Array.isArray(r.tasks) && (r.tasks as Array<{ module?: string }>).some((t) => t.module === moduleKey)), [data.runs, moduleKey]);
  const needsPerson = useMemo(() => workflowCards(runs).length > 0, [runs]);

  useEffect(() => {
    if (view !== 'module' || !card) return;
    let off = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWorkflow(null);
    getModuleWorkflow(readModuleWorkspaceSession(), card.key, card.product).then((r) => !off && setWorkflow(r.workflow)).catch(() => undefined);
    return () => { off = true; };
  }, [view, card?.key, card?.product]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (v: SimpleView, module?: string) => router.push(`${pathname}?view=${v}${module ? `&module=${encodeURIComponent(module)}` : ''}`, { scroll: false });
  const tab = (v: SimpleView, label: string, disabled = false) => (
    <button key={v} type="button" disabled={disabled} aria-current={view === v ? 'page' : undefined} onClick={() => go(v, v === 'module' ? moduleKey ?? undefined : undefined)}
      className={`h-9 rounded-md px-4 text-sm font-medium transition-colors disabled:opacity-40 ${view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
      {label}
    </button>
  );

  return (
    <div className="space-y-5">
      <nav aria-label="AI system sections" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-1.5">
        <div className="flex flex-wrap gap-1">
          {tab('overview', 'Overview')}
          {tab('module', 'Module Details', !card)}
          {tab('create', 'Create Automation')}
          {tab('develop', 'Development Requirements')}
        </div>
        <Link href="/ai/system?tab=guide" className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground" title="Models, providers, policies, tools, queue and the other advanced screens">
          <Settings2 className="size-3.5" aria-hidden /> Admin settings
        </Link>
      </nav>

      {error && <Notice>{error}</Notice>}

      {view === 'overview' && (
        <>
          <OrchestratorStrip state={data.autonomous.state} preview={data.autonomous.preview} />
          <OverviewGrid modules={summaries} loaded={!!data.fleet} onOpen={(k) => go('module', k)} onCreate={(m) => go('create', m.label)} />
          <p className="text-xs text-muted-foreground">{updatedAt ? `Updated ${when(updatedAt.toISOString())} · refreshes automatically` : loading ? 'Reading…' : ''}</p>
        </>
      )}

      {view === 'module' && (card && summary ? (
        <ModuleDetailView
          card={card} summary={summary} workflow={workflow} autonomous={data.autonomous.state} preview={data.autonomous.preview} refresh={() => void refresh()} onBack={() => go('overview')}
          extra={needsPerson ? <WorkflowBoard runs={runs} loading={loading} onChanged={() => void refresh()} /> : null}
        />
      ) : (
        <Notice tone="info">{data.fleet ? 'Choose a module from the Overview to see its details.' : 'Reading the modules…'}</Notice>
      ))}

      {view === 'create' && (<><ModuleAutomationWizard preselect={moduleKey} menu={menuModulesOf(menuItems)} cards={cards} /></>)}

      {view === 'develop' && (<><DevelopmentRequirementTab menu={menuModulesOf(menuItems)} cards={cards} preselect={moduleKey} /><DevWorkflowPanel /></>)}
    </div>
  );
}
