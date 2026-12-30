'use client';

/**
 * The one list of modules offered by both "Create automation for a module" and "Development requirements": the sidebar's own
 * modules, tied to the backend's module key where one matches. Both screens call this, so they cannot drift apart.
 */

import { useEffect, useMemo, useState } from 'react';

import { listAutomationModules, type ModuleOption } from '@/lib/intelligence/client';
import type { ModuleCard } from '@/lib/intelligence/orchestrator-view';
import { wizardModules, type MenuModule, type WizardModule } from '@/lib/intelligence/simple-system';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { errorMessage } from '../../orchestration/_components/useOrchestration';

export function useAutomationModules(menu?: MenuModule[], cards?: ModuleCard[]): { modules: WizardModule[]; error: string } {
  const [backend, setBackend] = useState<ModuleOption[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    listAutomationModules(readModuleWorkspaceSession()).then((list) => setBackend(list.filter((m) => m.module !== 'system_health'))).catch((c) => setError(errorMessage(c)));
  }, []);
  const modules = useMemo<WizardModule[]>(
    () => (menu && menu.length ? wizardModules(menu, backend, cards ?? []) : backend.map((b) => ({ ...b, group: undefined as string | undefined }))),
    [menu, backend, cards],
  );
  return { modules, error };
}
