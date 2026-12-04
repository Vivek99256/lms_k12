import type { FleetAgent, FleetHealth } from '@/lib/intelligence/client';

export const HEALTH_ORDER: FleetHealth[] = ['running', 'active', 'failing', 'stalled', 'unavailable', 'idle', 'stopped'];
export const PROBLEM: FleetHealth[] = ['failing', 'stalled', 'unavailable'];

const ACRONYMS: Record<string, string> = {
  pal: 'PAL',
  new_pal: 'New PAL',
  k12: 'General',
  exam_assessment: 'Exam & Assessment',
  teach_learn: 'Teach/Learn',
  lms: 'LMS',
  sqaa: 'SQAA',
  hr: 'HR',
};

/** "exam_assessment" -> "Exam Assessment"; known acronyms are overridden. */
export function humanise(key: string): string {
  const lower = key.toLowerCase();
  if (ACRONYMS[lower]) return ACRONYMS[lower];
  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const PRODUCT_LABEL: Record<string, string> = {
  k12: 'LMS K12',
  people_competency: 'People & Competency',
  enterprise_brain: 'Enterprise Brain',
  shared: 'Shared',
};

export const CONTROL_LABEL: Record<string, string> = {
  module_automation: 'Module automation',
  governed_agent: 'Governed agent',
  analytics: 'Analytics',
  orchestrator: 'Orchestrator',
};

/** The three ways an agent is driven, in plain words, used by the legend on the overview and module pages. */
export const CONTROL_EXPLAINED: Array<{ key: string; title: string; text: string }> = [
  {
    key: 'module_automation',
    title: 'Module automation',
    text: 'Runs on its own: a module Start button turns it on and its scheduler repeats it. The orchestrator only watches it (and re-runs table-state stacks if they stall, when autonomous mode is on).',
  },
  {
    key: 'governed_agent',
    title: 'Governed agent',
    text: 'Runs when asked: chat, the module AI Stack, an automation that includes it, or an orchestrator plan. Every run is logged and its findings wait for a person to approve.',
  },
  {
    key: 'orchestrator',
    title: 'Run by the orchestrator',
    text: 'Tasks you queue on the Queue tab. The orchestrator orders them by dependency, runs them, retries once, and records every run.',
  },
];

export const MANAGED_BY: Record<string, string> = {
  module_automation:
    'Runs on its own module automation; the orchestrator watches it and can recover it if autonomous mode is on.',
  governed_agent:
    'Runs on demand through the governed agent runner; the orchestrator can include it in queued plans.',
  analytics: 'Read-only analytics; the orchestrator can include it in plans.',
  orchestrator: 'This is the orchestrator itself.',
};

/**
 * Navigation only: where each module's existing AI Stack screen lives. Every target was checked: either
 * app/<folder>/ai-stack/page.tsx exists, or the shared route app/modules/[moduleKey]/[categoryKey] serves it
 * (exam-assessment:ai-stack is registered in module-static-screens). PAL's agent control card is on the New PAL
 * AI Stack (Automations). Modules with no entry (General, student-facing analytics) have no AI Stack page.
 * This is not agent data.
 */
const AI_STACK_ROUTES: Record<string, string> = {
  admissions: '/admissions/ai-stack',
  admission: '/admissions/ai-stack',
  attendance: '/attendance/ai-stack',
  engagement: '/engagement/ai-stack',
  exam: '/exam/ai-stack',
  fees: '/fees/ai-stack',
  inventory: '/Inventory/ai-stack',
  transportation: '/Transportation/ai-stack',
  transport: '/Transportation/ai-stack',
  student: '/student/ai-stack',
  teach_learn: '/teach-learn/ai-stack',
  exam_assessment: '/modules/exam-assessment/ai-stack',
  timetable: '/front_desk/create-timetable/ai-stack',
  curriculum_planning: '/lms/curriculum-planning/ai-stack',
  new_pal: '/pal/new/ai-stack',
  pal: '/pal/new/ai-stack',
  user: '/user/ai-stack',
};

export const aiStackRoute = (moduleKey: string, product = 'k12'): string | null =>
  product === 'k12' ? (AI_STACK_ROUTES[moduleKey] ?? null) : null;

export const isK12 = (a: FleetAgent) => a.product === 'k12';
export const isProblem = (a: FleetAgent) => PROBLEM.includes(a.health);

/** Most recent time this agent did anything, from whichever store it writes to. */
export function lastActivityAt(a: FleetAgent): string | null {
  const auto = a.automation as Record<string, unknown> | null | undefined;
  const run = a.last_run as Record<string, unknown> | null | undefined;
  const times = [auto?.last_cycle_at, run?.started_at, run?.finished_at].filter((t): t is string => typeof t === 'string' && !!t);
  return times.sort().pop() ?? null;
}

export type ModuleSummary = {
  key: string;
  product: string;
  label: string;
  agents: FleetAgent[];
  health: Record<string, number>;
  control: Record<string, number>;
  attention: number;
  lastActivity: string | null;
};

export function summariseModules(agents: FleetAgent[]): ModuleSummary[] {
  const byModule = new Map<string, FleetAgent[]>();
  for (const a of agents) {
    const k = a.module || 'other';
    byModule.set(k, [...(byModule.get(k) ?? []), a]);
  }
  return [...byModule.entries()]
    .map(([key, list]) => {
      const health: Record<string, number> = {};
      const control: Record<string, number> = {};
      let last: string | null = null;
      for (const a of list) {
        health[a.health] = (health[a.health] ?? 0) + 1;
        const c = a.control ?? 'governed_agent';
        control[c] = (control[c] ?? 0) + 1;
        const t = lastActivityAt(a);
        if (t && (!last || t > last)) last = t;
      }
      return { key, product: list[0]?.product ?? 'k12', label: humanise(key), agents: list, health, control, attention: list.filter(isProblem).length, lastActivity: last };
    })
    .sort((x, y) => y.attention - x.attention || x.label.localeCompare(y.label));
}

export const when = (iso?: unknown) => (typeof iso === 'string' && iso ? new Date(iso).toLocaleString() : '—');

/** Scalar outputs only; nested data is never shown here. */
export function scalarOutputs(outputs: FleetAgent['outputs']): Array<[string, string]> {
  return Object.entries(outputs ?? {})
    .filter(([, v]) => v !== null && typeof v !== 'object')
    .map(([k, v]) => [humanise(k), String(v)]);
}

export const refKey = (r: string | { agent_key: string; name?: string }) => (typeof r === 'string' ? r : r.agent_key);
export const refName = (r: string | { agent_key: string; name?: string }) => (typeof r === 'string' ? r : r.name || r.agent_key);
