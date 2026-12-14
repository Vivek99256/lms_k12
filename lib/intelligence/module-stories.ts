/**
 * The plain-language story of each module's AI agents, for a person who has never seen them.
 *
 * Only the framing is written here (who uses it, why, what comes out, how to try it). Everything
 * factual (which agents exist, what each receives and produces, where results are stored, how
 * healthy it is) is read live from the module-workflow endpoint, so this file cannot disagree with
 * the system about what exists. A module with no entry still gets a walkthrough, built from its
 * agents' own descriptions.
 */

import type { WorkflowEntry } from './client';

export interface ModuleStory {
  /** Who in the school uses the result. */
  who: string;
  /** The problem it solves, in one sentence. */
  why: string;
  /** What a person actually gets when it works. */
  outcome: string;
  /** What it will not do on its own. */
  never: string;
  /** Steps a new person can follow in the module's AI Stack screen. */
  tryIt: string[];
}

const APPROVAL = 'Anything that changes data or contacts a parent, student or teacher waits for a person to approve it.';

export const MODULE_STORIES: Record<string, ModuleStory> = {
  fees: {
    who: 'Accounts office and principal.',
    why: 'Overdue fees are found late, one student at a time.',
    outcome: 'A ranked list of students with outstanding fees, a prediction of who is likely to fall behind, and drafted reminders ready for review.',
    never: 'It does not send a reminder by itself. Email, SMS and WhatsApp delivery are approval-gated.',
    tryIt: ['Open Fees → AI Stack → Automations.', 'Run the pipeline for one institute on a small scan first (reading each student’s fee record takes several seconds).', 'Read the report, then approve or reject any drafted reminder.'],
  },
  attendance: {
    who: 'Class teachers and the attendance coordinator.',
    why: 'Absence patterns are visible only after a student has already missed a lot.',
    outcome: 'Students with worrying absence patterns, grouped by class, and drafted follow-ups for the people who should act.',
    never: 'It does not message parents or change attendance records by itself.',
    tryIt: ['Open Attendance → AI Stack → Automations.', 'Start the pipeline, or run it once.', 'Open a finding to see which students and which dates it is based on.'],
  },
  exam: {
    who: 'Exam coordinator and subject teachers.',
    why: 'Weak results and unusual mark patterns are found by hand, late.',
    outcome: 'Papers and results reviewed, low-score cohorts flagged, and review notes drafted for teacher sign-off.',
    never: 'It does not change marks or publish results.',
    tryIt: ['Open Exam → AI Stack → Automations.', 'Run the pipeline once.', 'Read the flagged cohorts and the drafted review notes.'],
  },
  exam_assessment: {
    who: 'Teachers who set question papers.',
    why: 'Building a paper and keeping the question bank full is slow manual work.',
    outcome: 'A question bank topped up to 100 valid questions per chapter, and a question paper built from the bank.',
    never: 'The monitoring agent only reports. A new paper is created only after you preview and confirm it, and it is created offline so students do not see it.',
    tryIt: ['Open Exam & Assessment → AI Stack → Automations.', 'Choose a chapter and preview the question paper.', 'Confirm to create it, and watch the run tracker.'],
  },
  teach_learn: {
    who: 'Teachers and curriculum coordinators.',
    why: 'Chapters have no presentation, revision notes, classroom activity or assessment.',
    outcome: 'For each chosen chapter, only the missing resources are generated, and the assessment bank is topped up to 100 questions.',
    never: 'It generates only what you selected, and never duplicates something that already exists. Documents wait in a background queue until the server worker runs.',
    tryIt: ['Open Teach/Learn → AI Stack → Automations.', 'Choose Standard, Subject and Chapters (Stage 1), then the method, experience and resources.', 'Review in Stage 5 and press Start Agents. Watch the queue panel for progress.'],
  },
  curriculum_planning: {
    who: 'Curriculum coordinators.',
    why: 'Nobody sees early that a subject is falling behind its plan.',
    outcome: 'Subjects and periods that are behind schedule, and gaps in syllabus coverage.',
    never: 'It does not change the timetable or the syllabus. It waits for the Course Catalogue agent.',
    tryIt: ['Open Curriculum Planning → AI Stack.', 'Run the pipeline once.', 'Read the cases it opened.'],
  },
  admissions: {
    who: 'Admission office.',
    why: 'Applications get stuck between stages without anyone noticing.',
    outcome: 'Applications that are stalled or incomplete, and drafted next steps.',
    never: 'It does not accept, reject or contact an applicant by itself.',
    tryIt: ['Open Admissions → AI Stack → Automations.', 'Run the flow pipeline once.', 'Open a finding to see the applicants behind it.'],
  },
  transportation: {
    who: 'Transport coordinator.',
    why: 'Route and vehicle problems show up only as complaints.',
    outcome: 'Route, vehicle and allocation issues flagged, with drafted actions.',
    never: 'It does not reassign students or vehicles by itself.',
    tryIt: ['Open Transportation → AI Stack → Automations.', 'Run the flow pipeline once.', 'Read what it flagged.'],
  },
  inventory: {
    who: 'Store and purchase staff.',
    why: 'Stock problems are noticed when something has already run out.',
    outcome: 'Low-stock and unusual-movement items flagged, with drafted actions.',
    never: 'It does not place orders or change stock records by itself.',
    tryIt: ['Open Inventory → AI Stack → Automations.', 'Run the flow pipeline once.', 'Read what it flagged.'],
  },
  timetable: {
    who: 'Timetable coordinator.',
    why: 'Clashes and overloaded days are found after the timetable is published.',
    outcome: 'Clashes and imbalances in the timetable, with drafted fixes.',
    never: 'It does not edit the timetable by itself.',
    tryIt: ['Open Time Table → AI Stack → Automations.', 'Run the pipeline once.', 'Read what it flagged.'],
  },
  user: {
    who: 'Administrators.',
    why: 'Accounts, roles and permissions drift over time.',
    outcome: 'An audit of accounts and role-permission mapping, and drafted access reviews.',
    never: 'It does not change an account or a permission by itself.',
    tryIt: ['Open Users → AI Stack → Automations.', 'Run the pipeline once.', 'Read the access review it drafted.'],
  },
  engagement: {
    who: 'Class teachers and counsellors.',
    why: 'Disengaged students are spotted late.',
    outcome: 'Students whose engagement is dropping, with drafted conversations to have.',
    never: 'It does not contact a student or parent by itself.',
    tryIt: ['Open Engagement → AI Stack → Automations.', 'Run the pipeline once.', 'Open a finding to see the signals behind it.'],
  },
  pal: {
    who: 'Teachers using personalised learning.',
    why: 'Learning paths need constant adjustment.',
    outcome: 'Learning-path risks flagged and recommendations drafted.',
    never: 'It does not change a student’s learning path without review.',
    tryIt: ['Open PAL → AI Stack → Automations.', 'Run the pipeline once.', 'Read the findings.'],
  },
  student: {
    who: 'Class teachers.',
    why: 'Students at academic risk are found by hand.',
    outcome: 'Students at academic risk, with the reasons.',
    never: 'It reports; it does not act.',
    tryIt: ['Open Student → AI Stack.', 'Run the agent once.', 'Read the list and the reasons.'],
  },
};

export const GENERIC_NEVER = APPROVAL;

/** Short label for the kind of entry, so a new person knows how it is started. */
export function controlSentence(control: string): string {
  switch (control) {
    case 'module_automation':
      return 'Runs on its own once a person presses Start in the module. It then repeats on a schedule.';
    case 'governed_agent':
      return 'Runs when someone asks (chat, the module screen, or a queued plan). Every run is logged.';
    case 'analytics':
      return 'Read-only analytics. It never changes anything.';
    default:
      return 'Run by the orchestrator.';
  }
}

/**
 * Entries in the order work flows through them: an entry that depends on others in the same module
 * comes after them. Ties keep their original order. Dependencies outside the module are ignored.
 */
export function orderEntries<T extends Pick<WorkflowEntry, 'agent_key' | 'depends_on'>>(entries: T[]): T[] {
  const keys = new Set(entries.map((e) => e.agent_key));
  const depth = new Map<string, number>();
  const visit = (e: T, seen: Set<string>): number => {
    if (depth.has(e.agent_key)) return depth.get(e.agent_key)!;
    if (seen.has(e.agent_key)) return 0; // a cycle: stop rather than loop
    seen.add(e.agent_key);
    const parents = e.depends_on.map((d) => d.agent_key).filter((k) => keys.has(k) && k !== e.agent_key);
    const d = parents.length ? 1 + Math.max(...parents.map((k) => visit(entries.find((x) => x.agent_key === k)!, seen))) : 0;
    depth.set(e.agent_key, d);
    return d;
  };
  entries.forEach((e) => visit(e, new Set()));
  return entries.map((e, i) => ({ e, i })).sort((a, b) => (depth.get(a.e.agent_key)! - depth.get(b.e.agent_key)!) || a.i - b.i).map((x) => x.e);
}

/** A story for any module: the written one if there is one, else built from the agents' own descriptions. */
export function storyFor(moduleKey: string, entries: Array<Pick<WorkflowEntry, 'name' | 'responsibility'>>): ModuleStory {
  const written = MODULE_STORIES[moduleKey];
  if (written) return written;
  const first = entries.find((e) => e.responsibility)?.responsibility ?? 'These agents watch this module’s data.';
  return {
    who: 'The people who run this module.',
    why: first,
    outcome: 'Findings and drafted recommendations for this module, with the data behind each one.',
    never: GENERIC_NEVER,
    tryIt: ['Open the module’s AI Stack screen, if it has one (shown below).', 'Run its automation once.', 'Read the findings, then approve or reject anything it drafted.'],
  };
}
