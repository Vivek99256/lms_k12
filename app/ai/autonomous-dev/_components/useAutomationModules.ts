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

/**
 * The tool strip above every module's screens. These are not sidebar modules, so they are listed here; the server knows which
 * school-wise tables each one reads (config ai.module_automation_tables). Help Guide holds shared documents, not school data.
 */
const MODULE_TOOLS: Array<[key: string, label: string]> = [
  ['tool-onboarding', 'Onboarding'], ['tool-process-builder', 'Process Builder'], ['tool-master-setup', 'Master Setup'], ['tool-help-guide', 'Help Guide/Support'],
  ['tool-workflow', 'Workflow'], ['tool-audit-trail', 'Audit Trail'], ['tool-knowledge-graph', 'Knowledge Graph'], ['tool-recommendation', 'Recommendation'],
];
const NO_DATA_TOOLS = new Set(['tool-help-guide']);

export function useAutomationModules(menu?: MenuModule[], cards?: ModuleCard[], options: { tools?: boolean } = {}): { modules: WizardModule[]; error: string } {
  const withTools = options.tools === true;
  const [backend, setBackend] = useState<ModuleOption[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    listAutomationModules(readModuleWorkspaceSession()).then((list) => setBackend(list.filter((m) => m.module !== 'system_health'))).catch((c) => setError(errorMessage(c)));
  }, []);
  const modules = useMemo<WizardModule[]>(() => {
    const own = backend.filter((b) => !b.module.startsWith('tool-'));
    const list: WizardModule[] = menu && menu.length ? wizardModules(menu, own, cards ?? []) : own.map((b) => ({ ...b, group: undefined as string | undefined }));
    if (!withTools) return list;
    const tools = MODULE_TOOLS.map(([key, label]): WizardModule => {
      const built = backend.find((b) => b.module === key);
      return { module: key, label, group: 'Module tools', has_agents: built?.has_agents ?? false, agents: built?.agents ?? [], disabled: NO_DATA_TOOLS.has(key) };
    });
    return [...list, ...tools];
  }, [menu, backend, cards, withTools]);
  return { modules, error };
}
