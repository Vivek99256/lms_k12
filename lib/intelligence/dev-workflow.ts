/**
 * What an administrator can do next with a requirement, from the backend's own `progress.phase` (API reference, section 6).
 * Nothing here decides anything the server does not already say.
 */
import type { DevPhase } from './client';

export type DevNext =
  | { kind: 'start'; label: string; hint: string }
  | { kind: 'clarify'; label: string; hint: string }
  | { kind: 'decide'; label: string; hint: string }
  | { kind: 'advance'; label: string; hint: string }
  | { kind: 'fix'; label: string; hint: string }
  | { kind: 'none'; label: string; hint: string };

export const PHASE_TEXT: Record<DevPhase, string> = {
  draft: 'Not analysed yet', analysing: 'Being analysed', awaiting_clarification: 'The analyst has questions', analysed: 'Analysed',
  awaiting_plan_approval: 'The task plan waits for approval', plan_rejected: 'The plan was rejected', awaiting_approval: 'A task or change waits for approval',
  executing: 'Tasks are ready to run', blocked: 'Nothing can run', done: 'Done', cancelled: 'Cancelled',
};

export function nextAction(phase: DevPhase): DevNext {
  switch (phase) {
    case 'draft': return { kind: 'start', label: 'Start analysis', hint: 'The Development Manager prepares the workspace and the analyst writes the plan.' };
    case 'plan_rejected': return { kind: 'start', label: 'Start again', hint: 'The plan was rejected; analyse again.' };
    case 'analysed': return { kind: 'start', label: 'Start analysis', hint: 'Analysis finished earlier; start to continue the planning run.' };
    case 'awaiting_clarification': return { kind: 'clarify', label: 'Answer the questions', hint: 'Send one answer per question, then continue.' };
    case 'awaiting_plan_approval': case 'awaiting_approval': return { kind: 'decide', label: 'Approve or reject', hint: 'Decide, then continue the run.' };
    case 'executing': return { kind: 'advance', label: 'Continue', hint: 'Runs the ready tasks one at a time.' };
    case 'blocked': return { kind: 'fix', label: 'Fix a task first', hint: 'See what is stuck, change the task, then continue.' };
    case 'analysing': return { kind: 'none', label: 'Wait', hint: 'The analysis is running.' };
    default: return { kind: 'none', label: 'Nothing to do', hint: 'This requirement is finished.' };
  }
}

/** Task statuses an administrator may set by hand (the server refuses the rest). */
export const MANUAL_STATUSES = ['ready', 'pending', 'blocked', 'cancelled'] as const;
export const isManualStatus = (s: string): s is (typeof MANUAL_STATUSES)[number] => (MANUAL_STATUSES as readonly string[]).includes(s);
export const isFinished = (phase: DevPhase) => phase === 'done' || phase === 'cancelled';
