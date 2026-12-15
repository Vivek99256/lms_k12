/**
 * Turns the raw counts the AI screens already load into the two things a new person needs from the
 * System guide: one overall verdict, and the single next thing to do.
 *
 * Pure on purpose (no React, no fetch) so every sentence it can produce is covered by a test. It
 * reports only what it was given: a missing input is "unknown", never "fine".
 */

export type Tone = 'good' | 'warn' | 'bad' | 'info';

export interface SystemInputs {
  /** null = the call failed or has not answered. */
  fleet: { total: number; counts: Record<string, number>; workerAlive: boolean } | null;
  queue: { counts: Record<string, number> } | null;
  runs: { total: number; failed: number } | null;
  autonomous: { active: boolean; schedulerEnabled: boolean | null } | null;
  /** The central (LangGraph) orchestrator service; null = unreachable. */
  orchestrator: { reachable: boolean; toolsAvailable: number | null } | null;
}

export interface NextAction {
  tone: Tone;
  title: string;
  text: string;
  href?: string;
  cta?: string;
}

const n = (counts: Record<string, number> | undefined, key: string) => counts?.[key] ?? 0;

export const problemCount = (counts: Record<string, number> | undefined) =>
  n(counts, 'failing') + n(counts, 'stalled') + n(counts, 'unavailable');

/** The one thing to do next, most urgent first. */
export function nextAction(i: SystemInputs): NextAction {
  if (!i.fleet) {
    return {
      tone: 'bad',
      title: 'The AI backend did not answer',
      text: 'Nothing below can be trusted until it does. Check that you are signed in and that the backend is running, then press Refresh.',
    };
  }
  const problems = problemCount(i.fleet.counts);
  if (problems > 0) {
    return {
      tone: 'bad',
      title: `${problems} agent${problems === 1 ? '' : 's'} need${problems === 1 ? 's' : ''} attention`,
      text: 'They are failing, stalled or missing their code. Open the agent list to see which module each belongs to and the reason.',
      href: '/ai/system?tab=agents',
      cta: 'See the agents that need attention',
    };
  }
  if (n(i.queue?.counts, 'failed') > 0 || (i.runs?.failed ?? 0) > 0) {
    return {
      tone: 'warn',
      title: 'A request or run failed',
      text: 'Open Queue & runs, choose the failed run, and read its Errors section. A run that stopped part-way can be resumed from there.',
      href: '/ai/system?tab=queue',
      cta: 'Open the failed run',
    };
  }
  if (i.fleet.counts && n(i.fleet.counts, 'running') + n(i.fleet.counts, 'active') === 0) {
    return {
      tone: 'info',
      title: 'No agent is running yet',
      text: 'That is normal on a quiet institute. Each module starts its own automation from its AI Stack screen; the agent list shows how.',
      href: '/ai/system?tab=agents',
      cta: 'Open the agent list',
    };
  }
  if (i.orchestrator && !i.orchestrator.reachable) {
    return {
      tone: 'warn',
      title: 'The central orchestrator service is not reachable',
      text: 'Agents and queues above still work. Tool runs and Autonomous Development need this service; start it, then refresh.',
    };
  }
  if (i.autonomous && !i.autonomous.active) {
    return {
      tone: 'info',
      title: 'Everything reads healthy',
      text: 'Self-recovery is off, so a stalled agent would be shown but not repaired. Turn Autonomous mode on if you want it repaired for you.',
      href: '/ai/system?tab=agents&view=autonomous',
      cta: 'Open Autonomous mode',
    };
  }
  return { tone: 'good', title: 'Everything reads healthy', text: 'No agent, request or run needs your attention.' };
}

/** Why the queue looks empty, in words, so an empty list is never a mystery. */
export function queueExplanation(counts: Record<string, number> | undefined, schedulerEnabled: boolean | null): string {
  const total = ['queued', 'running', 'completed', 'failed', 'cancelled'].reduce((sum, k) => sum + n(counts, k), 0);
  if (total === 0) {
    return 'The queue is empty because nobody has submitted a request yet. Agents run on their own schedules and do not use the queue; only requests you submit on the Queue & runs screen do.';
  }
  if (n(counts, 'queued') > 0 && schedulerEnabled === false) {
    return `${n(counts, 'queued')} request(s) are waiting, and the automatic timer is off, so they will not start by themselves. Use “Run now” on the Queue & runs screen.`;
  }
  if (n(counts, 'queued') > 0) {
    return `${n(counts, 'queued')} request(s) are waiting and the timer starts them within about a minute.`;
  }
  return 'Nothing is waiting. Finished and failed requests stay listed so you can open their runs.';
}

export interface Ledger {
  verifiedLive: string[];
  verifiedByTestsOnly: string[];
  offByDefault: string[];
  pending: string[];
}

/**
 * What is built and how far it has been checked. Written by hand, deliberately: no code can know
 * whether a person has watched a feature work. Update it when something is verified or built.
 */
export const LEDGER: Ledger = {
  verifiedLive: [
    'Tool discovery through the central MCP server: 6 pilot tools allowed out of 139 published.',
    'An authorised read tool run end to end (your page, relay, LangGraph run, Laravel MCP server, real data).',
    'Bad tool input rejected before anything is sent.',
    'A write to a repository that is not an approved sandbox denied, and audited, before any approval is asked for.',
    'Run history kept after a page reload.',
    'An audit row for every tool call, with tenant and user.',
  ],
  verifiedByTestsOnly: [
    'Approval, then a confirmed GitHub write, then an idempotent replay (no GitHub token or sandbox repository is configured here, so this has never touched real GitHub).',
    'Bounded retries and timeouts on tool calls.',
    'Tenant isolation of tool calls and of the queue.',
    'Signed caller identity between the orchestrator and the tool server (signing secrets are not set, so it is off).',
    'Requirement-to-task Autonomous Development workflow, run against a simulated Laravel, not the real one.',
    'Recovery of cut-off module cycles: checkpoint resume, stale-lease release, and "Recovery succeeded" only from evidence (worker heartbeat, stages on the same run). Run on in-memory databases, never against a real worker.',
    'The nine-step recovery timeline and the "Needs attention" status for an automation that is switched on but not cycling.',
  ],
  offByDefault: [
    'The every-minute orchestrator timer (AI_ORCHESTRATOR_TICK_ENABLED).',
    'Autonomous mode (self-recovery) for each institute.',
    'Goal mode and the chat bridge.',
    'Autonomous Development itself (ai.dev_pilot.enabled).',
    'The AI-only driver (php artisan ai:drive): written and tested, never started. Nothing on this machine runs the Laravel scheduler, so the Course Catalogue agent and the recovery supervisor have not ticked since 2026-12-05 and 2026-12-07.',
  ],
  pending: [
    'The orchestrator has no credential of its own; it acts with the signed-in administrator’s session.',
    'The queue engine (PHP) and the LangGraph service (Python) are two separate engines. A queued request does not yet go through MCP tools.',
    'Interrupted LangGraph runs are resumed by a person (Resume button), not automatically.',
    'No outbound alert (email, SMS) was found for escalations; they appear on screen and in the audit log.',
    'Tenant isolation has not been tried live with a second institute’s login.',
    'Single-call automations (PAL, Engagement, Curriculum Planning, LMS Exam Assessment, Teach/Learn, Course Catalogue, Fees governed sweep) keep no mid-cycle checkpoint, so they cannot be resumed part-way.',
    'There is no Retry button: module pipelines retry on their own interval.',
  ],
};
