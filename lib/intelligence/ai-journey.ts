/**
 * The order a new person should visit the AI screens in, and what each one is for.
 *
 * One list, used by the System guide, the "You are here" bar on every AI page, and the tests, so the
 * screens cannot describe themselves differently in different places. Navigation text only: nothing
 * here is agent data.
 */

export interface JourneyStep {
  key: 'system' | 'orchestration' | 'live' | 'modules' | 'queue' | 'mcp-tools' | 'autonomous-dev';
  /** Short name used in the bar. */
  label: string;
  href: string;
  /** One sentence: what this screen is for. */
  purpose: string;
  /** What a person should see when it is working. */
  expect: string;
  /** The question this screen answers. */
  question: string;
}

export const JOURNEY: readonly JourneyStep[] = [
  {
    key: 'system',
    label: 'System guide',
    href: '/ai/system',
    question: 'What is all this, and is it healthy?',
    purpose: 'One page that explains how the AI system fits together and shows live status for every part.',
    expect: 'A row of status tiles, all readable without technical knowledge.',
  },
  {
    key: 'orchestration',
    label: 'Agents by module',
    href: '/ai/system?tab=agents',
    question: 'Which agents exist, and are they running?',
    purpose: 'Every AI agent, grouped by the module it belongs to, with health, what it depends on, and where its output is stored.',
    expect: 'A card for each module with coloured health badges. Click a card to see its agents.',
  },
  {
    key: 'live',
    label: 'Orchestrator',
    href: '/ai/system?tab=live',
    question: 'Which existing module agents are working, where did one stop, and how is it being recovered?',
    purpose: 'One card per module that has real work or a real problem: its agents in their own order, what each is doing, why anything stopped and what the orchestrator did about it.',
    expect: 'Only agents that are working or need attention. “Show all” lists every module and agent.',
  },
  {
    key: 'modules',
    label: 'Module walkthroughs',
    href: '/ai/system?tab=modules',
    question: 'What do the agents in my module actually do for me?',
    purpose: 'For each module (Fees, Attendance, Teach/Learn, Exam …): who uses it, what goes in, what each agent does, what comes out, and how to try it.',
    expect: 'Pick a module and read a worked example from its real agents: input, steps, output, and what you do next.',
  },
  {
    key: 'queue',
    label: 'Queue & runs',
    href: '/ai/system?tab=queue',
    question: 'What work has been asked for, and how did it end?',
    purpose: 'Where you hand the central orchestrator a request, then watch it become a plan, run, and result.',
    expect: 'Your request in the queue, then a run with its tasks, hand-offs and any errors.',
  },
  {
    key: 'mcp-tools',
    label: 'Tools (MCP)',
    href: '/ai/system?tab=tools',
    question: 'What can the agents safely do, and who approved it?',
    purpose: 'The central tool server: the short list of actions agents are allowed to use, with approval for writes and an audit trail for every call.',
    expect: 'A list of allowed tools, and a run that shows each step and its audit record.',
  },
  {
    key: 'autonomous-dev',
    label: 'Autonomous Development',
    href: '/ai/system?tab=dev',
    question: 'Can the AI turn a written requirement into development tasks?',
    purpose: 'You write a requirement; development agents analyse it and plan tasks; every plan waits for your decision.',
    expect: 'A requirement becoming a task plan, and an approval panel before anything changes.',
  },
] as const;

/** The ?tab= value for each step; the guide is the default. */
export const TAB_OF: Record<JourneyStep['key'], string> = { system: 'guide', orchestration: 'agents', live: 'live', modules: 'modules', queue: 'queue', 'mcp-tools': 'tools', 'autonomous-dev': 'dev' };

export function stepForTab(tab: string | null | undefined): JourneyStep['key'] {
  return (Object.entries(TAB_OF).find(([, t]) => t === tab)?.[0] as JourneyStep['key'] | undefined) ?? 'system';
}

export function journeyIndex(key: JourneyStep['key']): number {
  return JOURNEY.findIndex((s) => s.key === key);
}

/** The step before and after `key`, or null at either end. */
export function neighbours(key: JourneyStep['key']): { previous: JourneyStep | null; next: JourneyStep | null } {
  const i = journeyIndex(key);
  return { previous: i > 0 ? JOURNEY[i - 1] : null, next: i >= 0 && i < JOURNEY.length - 1 ? JOURNEY[i + 1] : null };
}

/** The words people need: each term, once, in plain language. */
export const GLOSSARY: ReadonlyArray<{ term: string; meaning: string }> = [
  { term: 'Agent', meaning: 'A piece of software that watches one area (for example Fees) and produces findings or recommendations. It does not act on its own authority: findings wait for a person.' },
  { term: 'Module', meaning: 'A part of the school system such as Fees, Attendance or Exam. Each module owns its agents and keeps its own AI Stack screen.' },
  { term: 'Orchestrator', meaning: 'The coordinator on top of all modules. It lists every agent, watches their health, and can plan and run a multi-agent request. It does not replace the module agents.' },
  { term: 'Queue', meaning: 'A waiting line of requests. Submitting a request gives it a ticket (QUEUE-…) and it waits there until a worker picks it up. An empty queue is normal when nobody has submitted anything.' },
  { term: 'Run', meaning: 'One attempt to carry out a request: the plan, each agent task, the hand-offs between agents, and how it ended. A queue ticket becomes a run when a worker starts it.' },
  { term: 'Task', meaning: 'One agent’s share of a run. Tasks wait for the tasks they depend on.' },
  { term: 'Hand-off', meaning: 'The result one agent passes to the next agent that depends on it.' },
  { term: 'Approval', meaning: 'A pause where a person must say yes or no before something that changes data or leaves the system.' },
  { term: 'Retry', meaning: 'An automatic second attempt after a temporary failure. It is limited, so a permanent fault is reported instead of repeated forever.' },
  { term: 'MCP tool', meaning: 'A single, named, versioned action agents may call through the central tool server, such as “read a GitHub file”. Each has a schema, permissions and an audit record.' },
  { term: 'Sandbox', meaning: 'An approved test area. Write actions are limited to approved sandbox targets, so a mistake cannot touch real data.' },
  { term: 'Autonomous mode', meaning: 'An optional supervisor that re-checks the fleet on a timer, restarts stalled automations and escalates what it cannot fix. Off until an administrator starts it.' },
];

/** The main tab, and the six that live under the "More" menu, in the order they were always offered. */
export const MAIN_STEP: JourneyStep['key'] = 'live';
export const MORE_STEPS: readonly JourneyStep[] = JOURNEY.filter((s) => s.key !== MAIN_STEP);
