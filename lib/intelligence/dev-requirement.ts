/**
 * Module-scoped development requirements. Pure functions: what to send for a chosen module, and how to read the server's own
 * progress and task statuses into stages and an outcome. Success is claimed only when the server reports the requirement Done
 * AND its testing task Completed; anything else is shown as the status it really is.
 */
import type { DevPhase, DevProgress, DevRow } from './client';

export const MIN_REQUIREMENT = 20;
const BODY_LIMIT = 4000;

export interface TargetModule { module: string; label: string; group?: string; href?: string }

/** The module context the agents must honour. Kept in the requirement text: the requirement API has no module column. */
export function moduleContext(m: TargetModule, source?: TargetModule | null): string {
  const lines = [
    `TARGET MODULE: ${m.label}${m.group ? ` (sidebar group: ${m.group})` : ''} [key: ${m.module}]${m.href ? ` [screen: ${m.href}]` : ''}`,
  ];
  if (source) {
    lines.push(
      `SOURCE MODULE: ${source.label}${source.group ? ` (sidebar group: ${source.group})` : ''} [key: ${source.module}]${source.href ? ` [screen: ${source.href}]` : ''}`,
      'REUSE: inspect the source module\'s field or operation first (label, type, options, validation, dependencies, view, controller/API, tables). Adapt it to the target module\'s architecture; reuse shared services instead of copying code. Do not change the source module\'s behaviour.',
    );
  }
  lines.push(
    'RULES: work only inside existing modules; create no new module, application or duplicate system. Study the existing screens, routes, controllers, models and tables first, and extend them in place.',
    'FRONTEND: if the workspace has a frontend/ folder it holds the module\'s Next.js screen source; change it only when the requirement needs a screen change, keeping existing components and styling, and keep the paths as they are. Every other path is the Laravel backend.',
    'Persist through the module\'s real tables and relations, following existing naming; no mock data, static responses or UI-only changes.',
    'Keep existing operations, search, filters, listing, add, edit and view working; keep authentication, permissions and sub_institute_id (tenant) isolation.',
    'The workspace has SCHEMA.md with the live column names and types of the module\'s tables: read it first. A new field needs a column: write ONE additive migration file named database/migrations/YYYY_MM_DD_HHMMSS_add_<column>_to_<table>_table.php (Schema::table + add the nullable column; no drop, rename, change or raw SQL in up()), and list it in the plan. It is run only after an administrator confirms.',
    'Add or update tests that exercise the change against real records (save, update, retrieve, display), and run the existing tests.',
  );
  return lines.join('\n');
}

/** Context first, then the user's own words, trimmed so the whole text fits the API's 4000 characters. */
export function requirementBody(m: TargetModule, text: string, source?: TargetModule | null): string {
  const head = `${moduleContext(m, source)}\n\nREQUIREMENT:\n`;
  return (head + text.trim()).slice(0, BODY_LIMIT);
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0a80-\u0aff]+/g, ' ').trim();

/**
 * Other modules the text names as something to reuse from, excluding the ones already chosen. A bare word is not enough:
 * "Student name" or "Fee details" are fields, so the name must follow "from / like / same as / reuse / copy" or be followed
 * by "module / screen / page / mathi / jevu" (also in Gujarati).
 */
export function mentionedModules<T extends TargetModule>(text: string, all: T[], ...chosen: Array<TargetModule | null | undefined>): T[] {
  const hay = ` ${norm(text)} `;
  const skip = new Set(chosen.filter(Boolean).map((c) => (c as TargetModule).module));
  return all.filter((m) => {
    const name = norm(m.label);
    if (skip.has(m.module) || name.length < 4) return false;
    return new RegExp(` (from|like|same as|reuse|copy) (the )?${name} | ${name} (module|screen|page|mathi|jevu|jevi|jevo|માંથી|જેવું|જેવી|જેવો) `).test(hay);
  });
}

export function requirementTitle(m: TargetModule, text: string, source?: TargetModule | null): string {
  const one = text.trim().replace(/\s+/g, ' ');
  return `[${m.label}${source ? ` ← ${source.label}` : ''}] ${one}`.slice(0, 200);
}

export type StageState = 'waiting' | 'active' | 'done' | 'failed';
export interface Stage { key: string; label: string; state: StageState; detail: string }

const has = (tasks: DevRow[], type: string, status: string) => tasks.some((t) => t.task_type === type && t.status === status);
const any = (tasks: DevRow[], type: string) => tasks.filter((t) => t.task_type === type);
const allDone = (list: DevRow[]) => list.length > 0 && list.every((t) => t.status === 'completed' || t.status === 'cancelled');

function stateOf(list: DevRow[], waitingDetail: string): { state: StageState; detail: string } {
  if (list.length === 0) return { state: 'waiting', detail: waitingDetail };
  if (list.some((t) => t.status === 'failed')) return { state: 'failed', detail: 'A task failed' };
  if (allDone(list)) return { state: 'done', detail: `${list.length} task${list.length === 1 ? '' : 's'} completed` };
  if (list.some((t) => t.status === 'running')) return { state: 'active', detail: 'Running' };
  if (list.some((t) => t.status === 'awaiting_approval')) return { state: 'active', detail: 'Waiting for your approval' };
  if (list.some((t) => t.status === 'blocked')) return { state: 'failed', detail: 'Blocked' };
  return { state: 'waiting', detail: `${list.filter((t) => t.status === 'completed').length}/${list.length} completed` };
}

export function stagesOf(progress: DevProgress | null, tasks: DevRow[]): Stage[] {
  const phase: DevPhase | null = progress?.phase ?? null;
  const planned = phase !== null && !['draft', 'analysing', 'awaiting_clarification', 'analysed', 'awaiting_plan_approval', 'plan_rejected'].includes(phase);
  const analysis = phase === null || phase === 'draft'
    ? { state: 'waiting' as StageState, detail: 'Not started' }
    : phase === 'analysing' ? { state: 'active' as StageState, detail: 'The module is being studied' }
    : phase === 'awaiting_clarification' ? { state: 'active' as StageState, detail: 'Questions need your answers' }
    : phase === 'plan_rejected' ? { state: 'failed' as StageState, detail: 'The plan was rejected' }
    : { state: 'done' as StageState, detail: 'Module studied and requirement analysed' };
  const plan = phase === 'awaiting_plan_approval' ? { state: 'active' as StageState, detail: 'Waiting for your approval' }
    : planned ? { state: 'done' as StageState, detail: 'Plan approved' } : { state: 'waiting' as StageState, detail: 'After the analysis' };
  const impl = stateOf(any(tasks, 'coding').concat(any(tasks, 'integration')), 'After the plan is approved');
  const test = stateOf(any(tasks, 'testing'), 'After the code is written');
  const review = stateOf(any(tasks, 'review'), 'After testing');
  return [
    { key: 'analysis', label: 'Analyse module & requirement', ...analysis },
    { key: 'plan', label: 'Approve the plan', ...plan },
    { key: 'implement', label: 'Implement in the module', ...impl },
    { key: 'test', label: 'Test & verify', ...test },
    { key: 'review', label: 'Code review', ...review },
  ];
}

export type Outcome =
  | { kind: 'idle' }
  | { kind: 'working'; text: string }
  | { kind: 'needs_you'; text: string }
  | { kind: 'verified'; text: string }
  | { kind: 'incomplete'; text: string; issues: string[] };

/** The honest verdict. "verified" needs Done from the server and a completed testing task; Done without one is reported as incomplete. */
export function outcomeOf(progress: DevProgress | null, tasks: DevRow[], label: string): Outcome {
  if (!progress) return { kind: 'idle' };
  const { phase } = progress;
  if (phase === 'done') {
    const testing = any(tasks, 'testing');
    if (has(tasks, 'testing', 'completed') && !testing.some((t) => t.status === 'failed')) {
      return { kind: 'verified', text: `The change for ${label} was written in the requirement's sandbox workspace and the sandbox tests passed. It is not in the live module until the commit and pull request are approved and merged, and these tests do not check the real database.` };
    }
    return { kind: 'incomplete', text: `The run finished, but no completed testing task was recorded, so the ${label} change is not verified.`, issues: ['No completed testing task'] };
  }
  if (phase === 'cancelled') return { kind: 'incomplete', text: 'This requirement was cancelled. Nothing was verified.', issues: [] };
  if (phase === 'plan_rejected') return { kind: 'incomplete', text: 'The plan was rejected. Nothing was implemented.', issues: [] };
  if (phase === 'blocked') return { kind: 'incomplete', text: 'The run is blocked and cannot continue by itself.', issues: progress.stuck.map((t) => `${t.reference} ${t.title}${t.reason ? `: ${t.reason}` : ''}`) };
  if (phase === 'awaiting_clarification' || phase === 'awaiting_plan_approval' || phase === 'awaiting_approval') return { kind: 'needs_you', text: 'The run is waiting for a decision from you.' };
  const failed = tasks.filter((t) => t.status === 'failed');
  if (failed.length) return { kind: 'incomplete', text: 'A task failed. The change is not complete.', issues: failed.map((t) => `${String(t.reference)} ${String(t.title)}`) };
  return { kind: 'working', text: 'Working…' };
}
