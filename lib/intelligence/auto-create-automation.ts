/**
 * "Describe the work, the system does the rest": check what the module already has → analyze → isolated test → approve → activate →
 * run, as one chain, used by both the AI orchestration wizard and any module screen that offers it, so they cannot behave differently.
 *
 * It never builds a second agent set for a module that already has one:
 *  - the same work already exists  → throws AutomationSuggestion (kind "covered"): use it, run it;
 *  - different work in the same module → throws AutomationSuggestion (kind "extend"): the requirement can be ADDED to the existing
 *    automation (call again with `extendOf`), so one set of agents serves both and nothing that already works changes;
 *  - nothing exists → builds it.
 *
 * It stops at the first step that does not pass and throws a plain-language reason; nothing after that step happens. Clicking is the
 * administrator's approval of the PROPOSAL. A run that would change data still stops at its own approval gate and waits for the exact
 * draft to be approved, so nothing is changed unseen.
 */

import {
  activateModuleAutomation, analyzeModuleForAutomation, approveModuleAutomation, matchModuleAutomation, startModuleAutomation, testModuleAutomation,
  type IntelligenceContext, type ModuleAutomationMatch, type ModuleAutomationProposal,
} from './client';

export type AutoCreateResult = { proposal: ModuleAutomationProposal; runStatus: string; job?: string };

/** Not a failure: the module already has something that serves (or can serve) this requirement, and the person decides. */
export class AutomationSuggestion extends Error {
  constructor(public readonly match: ModuleAutomationMatch, public readonly module: string, public readonly instruction: string) {
    super(
      match.kind === 'covered'
        ? `This module already does this: ${match.job?.title ?? 'an existing requirement'}.`
        : 'This module already has an automation that does other work. This requirement can be added to it.',
    );
    this.name = 'AutomationSuggestion';
  }
}

/** By name, not instanceof: it keeps working when the module is duplicated or hot-reloaded by the bundler. */
export function isAutomationSuggestion(e: unknown): e is AutomationSuggestion {
  return typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AutomationSuggestion' && 'match' in e;
}

export async function createActivateAndRun(
  context: IntelligenceContext,
  input: { module: string; instruction: string; /** Add the requirement to this existing automation instead of building a new one. */ extendOf?: string; /** Run it by itself at this interval once active. */ scheduleMinutes?: number },
  hooks: { onStep?: (text: string) => void; onProposal?: (p: ModuleAutomationProposal) => void } = {},
): Promise<AutoCreateResult> {
  const say = hooks.onStep ?? (() => undefined);
  const seen = hooks.onProposal ?? (() => undefined);
  const instruction = input.instruction.trim();

  if (!input.extendOf) {
    say('Checking what this module already has…');
    const m = await matchModuleAutomation(context, { module: input.module, instruction });
    if (m.kind === 'covered' || m.kind === 'extend') throw new AutomationSuggestion(m, input.module, instruction);
    // 'other_agent' (a built-in agent of the module has similar words) never stops creation: a new automation is built and tested
    // on the module's real tables. Only the same requirement of an existing generated automation is reused (covered / extend above).
    if (m.kind === 'blocked') throw new Error((m.notes ?? []).join(' ') || 'This module has no data an automation could work on.');
  }

  say(input.extendOf ? 'Adding the requirement to the existing automation…' : 'Studying the module and building the agents…');
  let p = await analyzeModuleForAutomation(context, { module: input.module, instruction, ...(input.extendOf ? { extend_of: input.extendOf } : {}) });
  seen(p);
  if (p.blueprint.mode !== 'generate' || !p.validation.valid) {
    throw new Error(
      p.blueprint.mode === 'reuse_existing'
        ? 'This module already has automation that covers this request, so nothing new was created.'
        : [...p.blueprint.notes.slice(-1), ...p.validation.errors].join(' ') || 'This module could not be turned into an automation.',
    );
  }

  say('Testing the agents in isolation (no real data is touched)…');
  p = await testModuleAutomation(context, p.id);
  seen(p);
  if (!p.test?.passed) {
    const failed = (p.test?.scenarios ?? []).filter((s) => !s.passed).map((s) => s.scenario).join(', ');
    throw new Error(`The isolated test failed: ${failed || 'see the proposal'}. Nothing was activated.`);
  }

  say('Approving and activating…');
  p = await approveModuleAutomation(context, p.id);
  // A watcher is only useful if it looks by itself, so it gets a schedule even when none was picked.
  const minutes = input.scheduleMinutes ?? (p.module === 'system_health' ? 5 : undefined);
  p = minutes ? await activateModuleAutomation(context, p.id, minutes) : await activateModuleAutomation(context, p.id);
  seen(p);

  // The requirement just added is the newest job; run exactly that one.
  const job = input.extendOf ? p.blueprint.jobs?.[p.blueprint.jobs.length - 1]?.job_id : undefined;
  say('Running the agents on this institute’s data…');
  const r = await startModuleAutomation(context, p.id, job);
  return { proposal: p, runStatus: String(r.run?.status ?? 'completed'), job };
}

/** Run one requirement of an automation that already exists. */
export async function runExistingRequirement(context: IntelligenceContext, automationId: string, job?: string): Promise<string> {
  const r = await startModuleAutomation(context, automationId, job);
  return String(r.run?.status ?? 'completed');
}
