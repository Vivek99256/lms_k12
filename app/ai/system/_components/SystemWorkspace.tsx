'use client';

import { Suspense, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { stepForTab } from '@/lib/intelligence/ai-journey';

import { JourneyBar } from '../../_components/JourneyBar';
import { AutonomousDevConsole } from '../../autonomous-dev/_components/AutonomousDevConsole';
import { ModuleAutomationWizard } from '../../autonomous-dev/_components/ModuleAutomationWizard';
import { McpToolsConsole } from '../../mcp-tools/_components/McpToolsConsole';
import { OrchestrationConsole } from '../../orchestration/_components/OrchestrationConsole';
import { McpToolsIntro } from './TabIntros';
import { DevIntro } from './TabIntros';
import { LiveExecution } from './LiveExecution';
import { ModuleExamples } from './ModuleExamples';
import { SystemHub } from './SystemHub';
import { SimpleSystem, type SimpleView } from './simple/SimpleSystem';

/**
 * One workspace: the Orchestrator (live) is the main view; System guide, Agents by module, Module walkthroughs, Queue & runs, Tools (MCP), Autonomous Development.
 * The tab lives in the URL (?tab=) so any view can be shared as a link, and the old per-page addresses redirect here.
 */
export function SystemWorkspace() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const tabParam = params.get('tab');
  // The simple dashboard is the default. Old addresses keep working: ?tab=live and ?tab=dev map onto its sections, and every
  // other ?tab= opens the same advanced screen as before, now under "Admin settings".
  const requested = params.get('view');
  const simple: SimpleView | null =
    tabParam === 'live' ? 'overview' : tabParam === 'dev' ? 'create' : tabParam ? null : requested === 'module' || requested === 'create' || requested === 'develop' ? requested : 'overview';
  const step = stepForTab(tabParam);

  const goToQueue = useCallback(
    (run?: string | null) => router.push(run ? `${pathname}?tab=queue&run=${encodeURIComponent(run)}` : `${pathname}?tab=queue`, { scroll: false }),
    [pathname, router]
  );

  if (simple) return <SimpleSystem view={simple} />;

  return (
    <div className="space-y-4">
      <Link href="/ai/system" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back to the dashboard</Link>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Admin settings</p>
      <JourneyBar current={step} />
      {step === 'system' && <SystemHub />}
      {step === 'orchestration' && (
        <Suspense fallback={null}>
          <OrchestrationConsole embedded={{ tab: 'agents', goToQueue }} />
        </Suspense>
      )}
      {step === 'live' && <LiveExecution />}
      {step === 'modules' && <ModuleExamples />}
      {step === 'queue' && (
        <Suspense fallback={null}>
          <OrchestrationConsole embedded={{ tab: 'queue', goToQueue }} />
        </Suspense>
      )}
      {step === 'mcp-tools' && (
        <>
          <McpToolsIntro />
          <McpToolsConsole />
        </>
      )}
      {step === 'autonomous-dev' && (
        <>
          <DevIntro />
          <ModuleAutomationWizard />
          <AutonomousDevConsole />
        </>
      )}
    </div>
  );
}
