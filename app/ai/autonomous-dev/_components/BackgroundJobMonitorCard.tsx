'use client';

/**
 * The running watcher of background jobs (scheduler, sync workers). It has no module page of its own, so this is where it
 * is seen, checked and switched off. A watcher is created by describing it above; with none running, nothing is shown.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play } from 'lucide-react';

import { listModuleAutomationProposals, startModuleAutomation, type ModuleAutomationProposal } from '@/lib/intelligence/client';
import { GeneratedAutomationDashboard } from '@/app/_components/ai-stack/generated-automation-dashboard';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { AutomationManageActions } from './AutomationManageActions';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage } from '../../orchestration/_components/useOrchestration';

const MODULE = 'system_health';

export function BackgroundJobMonitorCard() {
  const [current, setCurrent] = useState<ModuleAutomationProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [token, setToken] = useState(0);

  const load = useCallback(async () => {
    try {
      const list = await listModuleAutomationProposals(readModuleWorkspaceSession());
      setCurrent((Array.isArray(list) ? list : []).find((p) => p.module === MODULE && (p.status === 'active' || p.status === 'paused')) ?? null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function checkNow(id: string) {
    setBusy(true);
    setError('');
    try {
      await startModuleAutomation(readModuleWorkspaceSession(), id);
      await load();
      setToken((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!current) return null;

  return (
    <SectionCard title="System health" description="Watches the scheduler and the sync jobs, and tells you when something stops or fails.">
      <div className="space-y-3 text-xs">
        {error && <Notice>{error}</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          {current.status === 'active' && (
            <button type="button" disabled={busy} onClick={() => void checkNow(current.id)}
              className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 font-medium hover:bg-muted disabled:opacity-50">
              {busy ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" aria-hidden />} Check now
            </button>
          )}
          <AutomationManageActions proposal={current} disabled={busy} onChanged={load} />
        </div>
        {current.status === 'active' ? <GeneratedAutomationDashboard module={MODULE} refreshToken={token} onChanged={() => void load()} /> : <p className="text-amber-800">Paused: it is not checking anything.</p>}
      </div>
    </SectionCard>
  );
}
