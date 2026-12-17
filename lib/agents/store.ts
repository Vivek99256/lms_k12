import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';

import { PIPELINE_AGENT_IDS, PIPELINE_RUN_MODULES, STRICT_TENANT_MODULES } from './pipeline-modules';
import { AGENT_MODULES } from './registry';
import type { Agent, AgentModuleKey, AgentRun, AgentRunStatus, AgentRunTrigger } from './types';

/**
 * Where agents and their runs live.
 *
 * SERVER ONLY. This module touches the filesystem and database; the browser reaches it through
 * app/api/agents/* and never imports it.
 */

export interface AgentListFilter {
  module?: string;
  status?: Agent['status'];
}

export interface RunListFilter {
  module?: string;
  agentId?: string;
  limit?: number;
}

export interface AgentStore {
  listAgents(tenantId: string, filter?: AgentListFilter): Promise<Agent[]>;
  getAgent(tenantId: string, id: string): Promise<Agent | null>;
  insertAgent(agent: Agent): Promise<Agent>;
  updateAgent(agent: Agent): Promise<Agent>;
  listRuns(tenantId: string, filter?: RunListFilter): Promise<AgentRun[]>;
  appendRun(run: AgentRun): Promise<AgentRun>;
}

interface StoreShape {
  agents: Agent[];
  runs: AgentRun[];
}

export const BASELINE_AGENTS: Agent[] = [
  {
    id: 'agt_master_course_catalogue',
    name: 'Course Catalogue Master Autonomous Agent',
    description:
      'Autonomous master pipeline agent for Teach/Learn: validates 5-tier content hierarchy (Standard -> Subject -> Chapter -> Topic -> Intelligence), scans course structures, and schedules content generation.',
    module: 'teach_learn',
    tenant_id: '1',
    tools_allowed: ['teach_learn.courses', 'teach_learn.activities', 'teach_learn.content_model_coverage'],
    instructions:
      'Execute full 5-tier curriculum audit and course hierarchy scan across all configured classes and subjects.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_master_exam_assessment',
    name: 'Exam & Assessment Master Autonomous Agent',
    description:
      'Autonomous master pipeline agent for Exam & Assessment: aggregates teacher exams, audits coursework submissions, detects at-risk performance, and drafts educator intervention notes.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.online_exam_summary', 'exam_assessment.assignment_status', 'exam_assessment.draft_review_note'],
    instructions:
      'Run 3-step assessment pipeline: scan exams, verify assignments, and synthesize at-risk student intervention drafts for teacher sign-off.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_master_engagement',
    name: 'Student Engagement Master Autonomous Agent',
    description:
      'Autonomous master pipeline agent for Student Engagement: continuously monitors attendance, homework, and coursework activity to detect at-risk engagement deficits.',
    module: 'engagement',
    tenant_id: '1',
    tools_allowed: ['engagement.students_needing_attention', 'engagement.student_summary', 'engagement.draft_intervention_note'],
    instructions:
      'Monitor student engagement trends, aggregate attendance and homework completion, and draft intervention recommendations for educators.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_master_curriculum_planning',
    name: 'Curriculum Planning Master Autonomous Agent',
    description:
      'Autonomous master pipeline agent for Curriculum Planning: tracks unit and chapter coverage, audits lesson planning pace, and aligns learning outcomes with syllabus pacing.',
    module: 'curriculum_planning',
    tenant_id: '1',
    tools_allowed: ['curriculum_planning.status', 'curriculum_planning.lesson_pace', 'curriculum_planning.draft_alignment_note', 'curriculum_planning.outcomes'],
    instructions:
      'Audit syllabus pacing and chapter completion against academic calendar, detecting lag and proposing remediation pacing notes.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_master_pal',
    name: 'PAL Adaptive Learning Master Autonomous Agent',
    description:
      'Autonomous master pipeline agent for PAL: audits concept mastery progression, evaluates learner practice streaks, identifies bottleneck concepts, and drafts adaptive learning interventions.',
    module: 'new_pal',
    tenant_id: '1',
    tools_allowed: ['new_pal.gamification_summary', 'new_pal.content_model_status', 'new_pal.coherence_gaps', 'new_pal.draft_adaptive_intervention'],
    instructions:
      'Continuously analyze adaptive practice sessions, track concept mastery, and generate personalized remediation plans for student mastery advancement.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_master_fees',
    name: 'Fees Master Autonomous Agent',
    description:
      'Master of the five-agent Fees pipeline: reads fee position and arrears, gathers evidence and reminder history, drafts reminder previews per enabled channel, delivers only what an administrator approved, and closes each cycle with a summary.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: [
      'fees.position',
      'fees.arrears',
      'fees.getPending',
      'fees.collection_report',
      'fees.reminder_history',
      'fees.send_reminders',
    ],
    instructions:
      'Run the sequential 5-agent fees pipeline: scan fee position and arrears, corroborate collection evidence and reminder history, preview reminders, deliver only the batch an administrator approved, and summarise the cycle.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-10-25T08:00:00.000Z',
    updated_at: '2026-10-28T12:00:00.000Z',
  },
  {
    id: 'agt_34dc52f6dc24',
    name: 'Course catalogue reader',
    description:
      'Reads the courses and chapters configured for this institute and continuously validates the complete 5-tier content hierarchy (Standard -> Subject -> Chapter -> Topic -> Intelligence). Changes nothing.',
    module: 'teach_learn',
    tenant_id: '1',
    tools_allowed: ['teach_learn.courses'],
    instructions:
      'Report what the course catalogue returns and validate the complete 5-tier learning content hierarchy: Standard -> Subject -> Chapter -> Topic -> Intelligence. Identify missing subjects, chapters, topics, or intelligence configurations, and report any broken mappings. Never describe configured content as something a student has completed.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-09-23T08:47:56.926Z',
    updated_at: '2026-10-27T13:30:00.000Z',
  },
  {
    id: 'agt_e39a5505022e',
    name: 'Activity timeline reader',
    description: 'Reads sessions and homework set for a class over a window around today. Changes nothing.',
    module: 'teach_learn',
    tenant_id: '1',
    tools_allowed: ['teach_learn.activities'],
    instructions:
      'Report the activities exactly as recorded, with their dates. An activity being on the timeline means it was scheduled or set, not that it happened or was completed — never imply otherwise.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-27T07:12:38.284Z',
    updated_at: '2026-10-27T07:12:38.284Z',
  },
  {
    id: 'agt_a52e39ddbd8b',
    name: 'Content model coverage agent',
    description:
      'Analyzes content model coverage across institute chapters, identifying covered and missing content mappings to support curriculum and content planning. Changes nothing.',
    module: 'teach_learn',
    tenant_id: '1',
    tools_allowed: ['teach_learn.content_model_coverage'],
    instructions:
      'Analyze and report content model coverage across institute chapters. Identify which chapters have complete mappings (concept learning, practice, misconceptions, assessment) and which have missing components. Present actionable coverage results to support curriculum and content planning. Changes nothing.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-28T09:15:00.000Z',
    updated_at: '2026-10-28T09:15:00.000Z',
  },
  {
    id: 'agt_exam_summary_reader',
    name: 'Online exam summary reader',
    description:
      'Reads published teacher online question papers and student exam attempts to evaluate cohort performance benchmarks. Excludes PAL automated tests. Changes nothing.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.online_exam_summary'],
    instructions:
      'Scan online exams for the target standard. Compute student attempts, average score %, and isolate at-risk attempts below 40%. Disregard PAL practice tests. Changes nothing.',
    trigger: 'scheduled',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-28T10:00:00.000Z',
    updated_at: '2026-10-28T10:00:00.000Z',
  },
  {
    id: 'agt_assignment_status_reader',
    name: 'Assignment status reader',
    description:
      'Audits coursework completion across homework, subjective assignments, worksheets, and projects. Changes nothing.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.assignment_status'],
    instructions:
      'Track assignment submissions and highlight pending or unsubmitted items across all coursework types. Changes nothing.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-28T10:05:00.000Z',
    updated_at: '2026-10-28T10:05:00.000Z',
  },
  {
    id: 'agt_review_note_drafter',
    name: 'Assessment review drafter',
    description:
      'Synthesizes exam performance and coursework status into constructive draft review notes for teacher approval.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.draft_review_note'],
    instructions:
      'Generate evidence-backed constructive review drafts citing specific marks and missing work. Requires human teacher sign-off.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-28T10:10:00.000Z',
    updated_at: '2026-10-28T10:10:00.000Z',
  },
  {
    id: 'agt_engagement_attention_reader',
    name: 'At-risk engagement detector',
    description:
      'Reads attendance, homework, and coursework records, isolating students below the participation threshold. Changes nothing.',
    module: 'engagement',
    tenant_id: '1',
    tools_allowed: ['engagement.students_needing_attention'],
    instructions:
      'Report students whose computed engagement falls below the configured threshold across attendance, homework, and coursework. Never characterise students beyond the figures given.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:00:00.000Z',
    updated_at: '2026-10-31T10:00:00.000Z',
  },
  {
    id: 'agt_engagement_activity_profiler',
    name: 'Student activity profiler',
    description:
      'Profiles detailed activity logs, content views, practice sessions, and social discussion engagement for flagged learners. Changes nothing.',
    module: 'engagement',
    tenant_id: '1',
    tools_allowed: ['engagement.student_summary'],
    instructions:
      'Diagnose participation trends, digital platform touchpoints, and discussion questions for flagged learners without making character judgements.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:05:00.000Z',
    updated_at: '2026-10-31T10:05:00.000Z',
  },
  {
    id: 'agt_engagement_intervention_drafter',
    name: 'Re-engagement intervention drafter',
    description:
      'Drafts factual, non-judgmental intervention recommendations for educators to review. Sends nothing externally.',
    module: 'engagement',
    tenant_id: '1',
    tools_allowed: ['engagement.draft_intervention_note'],
    instructions:
      'Draft objective, evidence-based re-engagement action plans for educator sign-off. Ensure strict draft-only governance.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:10:00.000Z',
    updated_at: '2026-10-31T10:10:00.000Z',
  },
  {
    id: 'agt_a8ae3ff89b3e',
    name: 'Low attendance analyst',
    description: 'Reads the marked register and reports who is attending least. Changes nothing.',
    module: 'attendance',
    tenant_id: '1',
    tools_allowed: ['attendance.low_attendance'],
    instructions: 'Report only what the register returns.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-09-19T08:42:57.836Z',
    updated_at: '2026-09-19T08:42:57.836Z',
  },
  {
    id: 'agt_3a22dcb44103',
    name: 'Admission pipeline reader',
    description: 'Reads admission enquiries and stage conversion metrics. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions: 'Report admission enquiries.',
    trigger: 'manual',
    status: 'active',
    created_by: '1',
    created_by_name: 'Probe',
    created_at: '2026-09-21T10:17:53.706Z',
    updated_at: '2026-09-21T10:17:53.706Z',
  },
  {
    id: 'agt_curriculum_coverage_reader',
    name: 'Curriculum coverage reader',
    description: 'Reads curriculum, unit and chapter coverage for a subject and standard. Changes nothing.',
    module: 'curriculum_planning',
    tenant_id: '1',
    tools_allowed: ['curriculum_planning.status'],
    instructions:
      'Report coverage exactly as recorded. State chapter and completion counts, not a judgement about teaching quality — coverage is an administrative fact, not an outcome.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:00:00.000Z',
    updated_at: '2026-10-31T10:00:00.000Z',
  },
  {
    id: 'agt_lesson_plan_pace_auditor',
    name: 'Lesson plan pace auditor',
    description:
      'Audits scheduled teaching periods against the calendar and identifies behind-schedule chapters. Changes nothing.',
    module: 'curriculum_planning',
    tenant_id: '1',
    tools_allowed: ['curriculum_planning.lesson_pace'],
    instructions:
      'Compare scheduled lesson dates against the current date objectively. Report behind-schedule periods without attributing fault to individual educators.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:05:00.000Z',
    updated_at: '2026-10-31T10:05:00.000Z',
  },
  {
    id: 'agt_curriculum_outcomes_alignment_drafter',
    name: 'Learning outcomes alignment drafter',
    description:
      'Drafts actionable pacing recovery and competency alignment proposals for educator review. Changes nothing.',
    module: 'curriculum_planning',
    tenant_id: '1',
    tools_allowed: ['curriculum_planning.draft_alignment_note'],
    instructions:
      'Draft objective, constructive pacing proposals citing exact lesson dates and learning outcomes. Mark all proposals as draft_pending_human_approval.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:10:00.000Z',
    updated_at: '2026-10-31T10:10:00.000Z',
  },
  {
    id: 'agt_curriculum_outcomes_reader',
    name: 'Learning outcomes reader',
    description:
      'Reads the learning outcomes and competencies declared against a curriculum. Changes nothing.',
    module: 'curriculum_planning',
    tenant_id: '1',
    tools_allowed: ['curriculum_planning.outcomes'],
    instructions: 'Report outcomes and competencies exactly as recorded, with their codes.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:15:00.000Z',
    updated_at: '2026-10-31T10:15:00.000Z',
  },
  {
    id: 'agt_pal_gamification_reader',
    name: 'PAL gamification & streak reader',
    description:
      'Reads recorded learning events, streaks, badges and framework progress for a learner or class. Changes nothing.',
    module: 'new_pal',
    tenant_id: '1',
    tools_allowed: ['new_pal.gamification_summary'],
    instructions:
      'Report the learner’s recorded activity exactly as returned. Never characterise the learner’s ability beyond the figures given.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:20:00.000Z',
    updated_at: '2026-10-31T10:20:00.000Z',
  },
  {
    id: 'agt_pal_content_mastery_agent',
    name: 'PAL content mastery diagnostic agent',
    description:
      'Audits chapter content model depth and concept relations, diagnosing mastery progression bottlenecks. Changes nothing.',
    module: 'new_pal',
    tenant_id: '1',
    tools_allowed: ['new_pal.content_model_status'],
    instructions:
      'Report content model coverage and coherence gaps exactly as recorded without fabricating scores.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:25:00.000Z',
    updated_at: '2026-10-31T10:25:00.000Z',
  },
  {
    id: 'agt_pal_coherence_intervention_drafter',
    name: 'PAL adaptive remediation drafter',
    description:
      'Synthesizes practice telemetry and stuck mastery concepts to draft actionable remediation proposals for educator review. Changes nothing.',
    module: 'new_pal',
    tenant_id: '1',
    tools_allowed: ['new_pal.draft_adaptive_intervention'],
    instructions:
      'Synthesize practice telemetry and stuck mastery concepts to draft actionable remediation proposals. Mark all proposals as draft_pending_human_approval.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:30:00.000Z',
    updated_at: '2026-10-31T10:30:00.000Z',
  },
  {
    id: 'agt_pal_coherence_reader',
    name: 'Coherence map reader',
    description:
      'Reads concept relations and mastery evidence for one class and subject. Changes nothing.',
    module: 'new_pal',
    tenant_id: '1',
    tools_allowed: ['new_pal.coherence_gaps'],
    instructions: 'Report gaps exactly as recorded. If the coherence map is unavailable, say so rather than estimating a figure.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'Kalpesh1 Sheth1',
    created_at: '2026-10-31T10:35:00.000Z',
    updated_at: '2026-10-31T10:35:00.000Z',
  },
  // ---- Fees sequential pipeline --------------------------------------------
  // Ids match the `agent_id` values in the backend FeesEsoRegistry, so each pipeline step
  // lands in the Library / Run Log / Analysis tabs under the agent that performed it.
  {
    id: 'agt_fees_position_reader',
    name: 'Fee position & arrears reader',
    description:
      'Step 1 of the Fees pipeline. Reads the school-wide fee ledger and scans for students who owe, always stating how many it checked. Changes nothing.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: ['fees.position', 'fees.arrears', 'fees.list_defaulters'],
    instructions:
      'Report only what the fee records return. State how many students were checked against the cohort so a partial sweep is never read as a school-wide figure.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-20T08:00:00.000Z',
    updated_at: '2026-11-20T08:00:00.000Z',
  },
  {
    id: 'agt_fees_evidence_analyst',
    name: 'Collection evidence & reminder history analyst',
    description:
      'Step 2 of the Fees pipeline. Corroborates each student who owes with line items and recent collections, and holds back anyone already reminded. Changes nothing.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: ['fees.getPending', 'fees.collection_report', 'fees.reminder_history'],
    instructions:
      'Report collections exactly as the receipts show them. Do not estimate a total for a period the report did not cover.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-20T08:00:00.000Z',
    updated_at: '2026-11-20T08:00:00.000Z',
  },
  {
    id: 'agt_fees_reminder_drafter',
    name: 'Fee reminder drafter (pipeline)',
    description:
      'Step 3 of the Fees pipeline. Prepares the reminder list for the students cleared by Step 2 and stops for an administrator to approve. Sends nothing.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: ['fees.send_reminders', 'fees.draft_reminder'],
    instructions:
      'Write a short, respectful reminder with the amount and the due date. Never threaten. Never send: a person approves every send.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-20T08:00:00.000Z',
    updated_at: '2026-11-20T08:00:00.000Z',
  },
  {
    id: 'agt_fees_reminder_delivery',
    name: 'Reminder Delivery Agent',
    description:
      'Step 4 of the Fees pipeline. Sends the reminders an administrator approved, on the enabled channels only, retries what a provider could not reach, and records what the provider accepted. Sends nothing without that approval.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: ['fees.send_reminders'],
    instructions:
      'Send only the exact batch an administrator approved. Report what the provider accepted, failed and skipped. Accepted is not delivered: call a message delivered only when the provider confirms it.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T08:00:00.000Z',
    updated_at: '2026-11-30T08:00:00.000Z',
  },
  {
    id: 'agt_fees_summary_master',
    name: 'Automation Summary Agent',
    description:
      'Step 5 of the Fees pipeline. Closes each cycle with one summary: students analysed, eligible, excluded, reminders drafted, accepted by providers, confirmed delivered, failed, pending retries and whether approval is awaited. Changes nothing.',
    module: 'fees',
    tenant_id: '1',
    tools_allowed: ['fees.reminder_history'],
    instructions:
      'Summarise only what the earlier agents returned. Do not turn accepted into delivered and do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T08:00:00.000Z',
    updated_at: '2026-11-30T08:00:00.000Z',
  },
  // Users and Attendance pipelines — same pattern as the Teach/Learn, Exam, Engagement and Fees entries above:
  // ids match the `agent_id` of each step in the backend pipeline service, so every step lands in the Library / Run Log under its agent.
  {
    id: "agt_attendance_register_reader",
    name: "Attendance Register Reader",
    description: "Step 1 of the Attendance pipeline. Reads the attendance register for the chosen window and finds the students whose attendance rate is below the threshold.",
    module: 'attendance',
    tenant_id: '1',
    tools_allowed: ["attendance.low_attendance"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 2 receives the at-risk student ids with their class and division.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_attendance_roster_validator",
    name: "Knowledge Graph Roster Validator",
    description: "Step 2 of the Attendance pipeline. Confirms each at-risk student's class and class teacher in the database AND in the Neo4j Knowledge Graph, and adds the graph's prior-term attendance.",
    module: 'attendance',
    tenant_id: '1',
    tools_allowed: ["attendance.low_attendance"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 3 receives the validated students and their class teachers.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_attendance_pattern_analyst",
    name: "Absence Pattern Analyst",
    description: "Step 3 of the Attendance pipeline. Reads each student's daily marks and works out streaks, recent absences, trend and severity — then rolls the cases up by class.",
    module: 'attendance',
    tenant_id: '1',
    tools_allowed: ["attendance.low_attendance"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 4 receives the ranked cases grouped by class teacher.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_attendance_followup_drafter",
    name: "Class-Teacher Follow-up Drafter",
    description: "Step 4 of the Attendance pipeline. Drafts one follow-up note per class teacher listing their at-risk students. It only drafts — nothing is sent and no record is changed.",
    module: 'attendance',
    tenant_id: '1',
    tools_allowed: ["attendance.low_attendance"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: End of pipeline. A person approves and sends through the Attendance assistant.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  // Exam pipeline — ids match the `agent_id` of each step in the backend ExamSequencePipeline.
  {
    id: 'agt_exam_data_reader',
    name: 'Exam Data Reader',
    description:
      'Step 1 of the Exam pipeline. Reads this year\'s exams as the Exam module holds them — standard, subject, type, maximum marks, date, marks entered and their approval — plus the published schedules and enrolled students. Changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.list', 'exam.results'],
    instructions:
      'Read only. Report exactly what the exam records hold and how many. Hand off: Agent 2 receives the exams and the enrolment counts.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'agt_exam_kg_analyst',
    name: 'Exam Knowledge Graph Analyst',
    description:
      'Step 2 of the Exam pipeline. Checks each exam, schedule, subject and student count against the Knowledge Graph and lists every relationship the graph is missing. Changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.list'],
    instructions:
      'Read only. A relationship that is not in the graph is reported missing, never assumed. Hand off: Agent 3 receives the exams and the graph agreement.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'agt_exam_validator',
    name: 'Exam Validation Agent',
    description:
      'Step 3 of the Exam pipeline. Finds exam date clashes, dates outside the academic year, exams on days with no timetable, past exams with no marks, incomplete or unapproved marks entry, marks above the maximum and subjects not allocated to the standard. Changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.list', 'exam.results'],
    instructions:
      'Read only. Problems are reported, never corrected. An absence carries no score. Hand off: Agent 4 receives the exams and the problems.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'agt_exam_performance_analyst',
    name: 'Exam Performance Analyst',
    description:
      'Step 4 of the Exam pipeline. Turns recorded marks into subject-wise and standard-wise results, the grade and score spread, and the students needing attention. Changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.results'],
    instructions:
      'Report marks exactly as recorded. Never average an absence in as a zero. Never characterise a child as able, weak, lazy or gifted from a mark. Hand off: Agent 5 receives the findings.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'agt_exam_recommender',
    name: 'Exam Recommendation Agent',
    description:
      'Step 5 of the Exam pipeline. Turns the problems and results into recommendations and states what needs a person\'s approval. Sends nothing and changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.results'],
    instructions:
      'Recommend only. Marks are approved by an authorised person, never by an agent. Hand off: Agent 6 receives the recommendations.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'agt_exam_summary',
    name: 'Exam Summary Agent',
    description:
      'Step 6 of the Exam pipeline. Writes the cycle report in plain language: what was checked, what is fine, how the exams performed, what needs attention and what happens next. Changes nothing.',
    module: 'exam',
    tenant_id: '1',
    tools_allowed: ['exam.list'],
    instructions:
      'Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T10:00:00.000Z',
    updated_at: '2026-11-30T10:00:00.000Z',
  },
  // Admission, Transport and Inventory pipelines — ids match the `agent_id` of each step in the backend
  // AdmissionSequencePipeline / TransportSequencePipeline / InventorySequencePipeline (generated from their own specs).
  {
    id: 'agt_admission_data_reader',
    name: 'Admission Data Reader',
    description:
      'Step 1 of the Admission pipeline. Reads this year\'s admission enquiries and the registrations made from them exactly as the Admission module holds them, and works out which stage each enquiry has reached. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Hand off: Agent 2 receives every enquiry and registration to check against the Knowledge Graph.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_kg_analyst',
    name: 'Admission Knowledge Graph Analyst',
    description:
      'Step 2 of the Admission pipeline. Checks that the Knowledge Graph knows the same enquiries as the database, that each is linked to its standard and to the staff member who created it, and how many admitted students are linked back to their enquiry. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Hand off: Agent 3 receives the enquiries together with what the graph confirmed and what it lacks.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_validator',
    name: 'Admission Validation Agent',
    description:
      'Step 3 of the Admission pipeline. Checks the admission records for problems a registrar would otherwise find by hand: duplicates, missing contact details, follow-ups nobody made, and registrations that do not line up with their enquiry. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Hand off: Agent 4 receives the enquiries and the problems found.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_funnel_analyst',
    name: 'Admission Funnel Analyst',
    description:
      'Step 4 of the Admission pipeline. Turns the records into the admission funnel an administrator can read: how many enquiries became registrations and admissions, by standard, source and month, and who should be called next. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Hand off: Agent 5 receives the funnel, the low-converting standards and the follow-up list, with Agent 3\'s problems.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_recommender',
    name: 'Admission Recommendation Agent',
    description:
      'Step 5 of the Admission pipeline. Turns the admission problems and findings into a to-do list and separates what needs a person\'s approval from what is only a suggestion. It never changes a record or sends a message. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Hand off: Agent 6 receives the recommendations and the approvals still needed.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_action',
    name: 'Admission Action Agent',
    description:
      'Step 6 of the Admission pipeline. Does the admission work the agents are permitted to do: queues every recommendation to the person responsible with a due date, drafts the call scripts, and prepares everything that needs an administrator\'s approval without bypassing it. Changes no admission record and sends nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Complete only what needs no authority. Leave approval-gated actions PENDING APPROVAL. Hand off: Agent 7 receives the actions completed, the approvals pending and the actions already decided.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_admission_summary',
    name: 'Admission Summary Agent',
    description:
      'Step 7 of the Admission pipeline. Writes the cycle report in plain language: what was checked, what is fine, what needs attention, and what happens next. Changes nothing.',
    module: 'admissions',
    tenant_id: '1',
    tools_allowed: ['admissions.list_enquiries'],
    instructions:
      'Read only. Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_data_reader',
    name: 'Transport Data Reader',
    description:
      'Step 1 of the Transport pipeline. Reads the transport set-up of the year exactly as the Transport module holds it: routes and their stops, the buses on each route, drivers, shifts, and every student mapped to a bus and stop. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes', 'transport.vehicles', 'transport.assignments'],
    instructions:
      'Read only. Hand off: Agent 2 receives every route, stop, bus and driver to check against the Knowledge Graph.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_kg_analyst',
    name: 'Transport Knowledge Graph Analyst',
    description:
      'Step 2 of the Transport pipeline. Checks that the Knowledge Graph knows the same routes, stops, buses, drivers and shifts as the database, and lists every relationship the graph is missing. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Read only. Hand off: Agent 3 receives the set-up together with what the graph confirmed and what it lacks.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_validator',
    name: 'Transport Validation Agent',
    description:
      'Step 3 of the Transport pipeline. Checks the transport records for problems a transport manager would otherwise find on the road: buses with more students than seats, buses without a driver, a driver on two buses at once, routes with no bus, students mapped to a stop the bus does not visit. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Read only. Hand off: Agent 4 receives the set-up and the problems found.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_utilisation_analyst',
    name: 'Transport Utilisation Analyst',
    description:
      'Step 4 of the Transport pipeline. Shows how well the buses are used: seats used on each trip, the fare recorded, which buses have room, and, for a full bus, which other bus on the same shift could take the extra students. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Read only. Hand off: Agent 5 receives the rebalancing options and under-used buses, with Agent 3\'s problems.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_recommender',
    name: 'Transport Recommendation Agent',
    description:
      'Step 5 of the Transport pipeline. Turns the transport problems and findings into a to-do list and separates what needs a person\'s approval from what is only a suggestion. It never changes a record or sends a message. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Read only. Hand off: Agent 6 receives the recommendations and the approvals still needed.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_action',
    name: 'Transport Action Agent',
    description:
      'Step 6 of the Transport pipeline. Does the transport work the agents are permitted to do: queues every recommendation to the person responsible with a due date, drafts the notices, and prepares every rebalancing change that needs an administrator\'s approval without bypassing it. Changes no transport record and sends nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Complete only what needs no authority. Leave approval-gated actions PENDING APPROVAL. Hand off: Agent 7 receives the actions completed, the approvals pending and the actions already decided.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_transport_summary',
    name: 'Transport Summary Agent',
    description:
      'Step 7 of the Transport pipeline. Writes the cycle report in plain language: what was checked, what is fine, what needs attention, and what happens next. Changes nothing.',
    module: 'transportation',
    tenant_id: '1',
    tools_allowed: ['transport.routes'],
    instructions:
      'Read only. Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_data_reader',
    name: 'Inventory Data Reader',
    description:
      'Step 1 of the Inventory pipeline. Reads the inventory exactly as the Inventory module holds it: the item register, and this year\'s requisitions, purchase orders, quotations and receipts, with the vendors and their status. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items', 'inventory.requisitions', 'inventory.purchase_orders'],
    instructions:
      'Read only. Hand off: Agent 2 receives every item, requisition and purchase order to check against the Knowledge Graph.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_kg_analyst',
    name: 'Inventory Knowledge Graph Analyst',
    description:
      'Step 2 of the Inventory pipeline. Checks that the Knowledge Graph knows the same items, categories and vendors as the database, and the links between them: which category an item is in, which vendors quoted or supplied it, and who requisitioned it. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Read only. Hand off: Agent 3 receives the register together with what the graph confirmed and what it lacks.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_validator',
    name: 'Inventory Validation Agent',
    description:
      'Step 3 of the Inventory pipeline. Checks the inventory records for problems a store keeper would otherwise find by hand: items with no category, duplicate items, purchase orders whose amount does not add up, decisions nobody has made, goods received beyond the order. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Read only. Hand off: Agent 4 receives the register and the problems found.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_procurement_analyst',
    name: 'Inventory Procurement Analyst',
    description:
      'Step 4 of the Inventory pipeline. Turns the records into the procurement picture a store keeper can read: where requisitions stand, what was bought from whom, how quotations compare, and which approved requests have no purchase order yet. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Read only. Hand off: Agent 5 receives the approvals waiting, the items to order and the cheaper quotations, with Agent 3\'s problems.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_recommender',
    name: 'Inventory Recommendation Agent',
    description:
      'Step 5 of the Inventory pipeline. Turns the inventory problems and findings into a to-do list and separates what needs a person\'s approval from what is only a suggestion. It never changes a record or sends a message. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Read only. Hand off: Agent 6 receives the recommendations and the approvals still needed.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_action',
    name: 'Inventory Action Agent',
    description:
      'Step 6 of the Inventory pipeline. Does the inventory work the agents are permitted to do: queues every recommendation to the person responsible with a due date, drafts the vendor messages, and prepares every purchase decision that needs an administrator\'s approval without bypassing it. Changes no inventory record and sends nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Complete only what needs no authority. Leave approval-gated actions PENDING APPROVAL. Hand off: Agent 7 receives the actions completed, the approvals pending and the actions already decided.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  {
    id: 'agt_inventory_summary',
    name: 'Inventory Summary Agent',
    description:
      'Step 7 of the Inventory pipeline. Writes the cycle report in plain language: what was checked, what is fine, what needs attention, and what happens next. Changes nothing.',
    module: 'inventory',
    tenant_id: '1',
    tools_allowed: ['inventory.items'],
    instructions:
      'Read only. Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T12:00:00.000Z',
    updated_at: '2026-11-30T12:00:00.000Z',
  },
  // Time Table pipeline — ids match the `agent_id` of each step in the backend TimetableSequencePipeline.
  {
    id: 'agt_tt_data_reader',
    name: 'Timetable Data Reader',
    description:
      'Step 1 of the Time Table pipeline. Reads every timetable entry of the academic year with its periods, subjects, teachers, standards and divisions, and checks the register is complete. Changes nothing.',
    module: 'timetable',
    tenant_id: '1',
    tools_allowed: ['timetable.schedule'],
    instructions:
      'Read only. Report exactly the entries the database holds and how many there are. Hand off: Agent 2 receives every entry and its class, subject and teacher ids.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T09:00:00.000Z',
    updated_at: '2026-11-30T09:00:00.000Z',
  },
  {
    id: 'agt_tt_kg_analyst',
    name: 'Timetable Knowledge Graph Analyst',
    description:
      'Step 2 of the Time Table pipeline. Checks each timetabled standard, subject, division and teacher against the Knowledge Graph and lists every relationship the graph does not have. Changes nothing.',
    module: 'timetable',
    tenant_id: '1',
    tools_allowed: ['timetable.schedule'],
    instructions:
      'Read only. A relationship that is not in the graph is reported missing, never assumed. Hand off: Agent 3 receives the entries and the graph agreement.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T09:00:00.000Z',
    updated_at: '2026-11-30T09:00:00.000Z',
  },
  {
    id: 'agt_tt_validator',
    name: 'Timetable Validation Agent',
    description:
      'Step 3 of the Time Table pipeline. Finds teacher clashes, double-booked classes, overlapping periods, subjects not allocated to a standard and classes with no timetable, and re-checks the clashes against the database. Changes nothing.',
    module: 'timetable',
    tenant_id: '1',
    tools_allowed: ['timetable.schedule', 'timetable.conflicts'],
    instructions:
      'Read only. The table records no room: never report a room conflict. Two rows for the same class are a merged or split session, not a clash. Hand off: Agent 4 receives the issues.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T09:00:00.000Z',
    updated_at: '2026-11-30T09:00:00.000Z',
  },
  {
    id: 'agt_tt_recommender',
    name: 'Timetable Recommendation Agent',
    description:
      'Step 4 of the Time Table pipeline. Suggests corrections built only from who is actually free and which slots are actually empty, each re-checked in the database. Never changes the timetable.',
    module: 'timetable',
    tenant_id: '1',
    tools_allowed: ['timetable.schedule'],
    instructions:
      'Suggest a teacher or slot only when no entry books it. Every suggestion needs an authorised person. Hand off: Agent 5 receives the recommendations and the unresolved issues.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T09:00:00.000Z',
    updated_at: '2026-11-30T09:00:00.000Z',
  },
  {
    id: 'agt_tt_summary',
    name: 'Timetable Summary Agent',
    description:
      'Step 5 of the Time Table pipeline. Writes the cycle report: coverage, conflicts, validation results, recommendations, unresolved issues and the graph queries used. Changes nothing.',
    module: 'timetable',
    tenant_id: '1',
    tools_allowed: ['timetable.schedule'],
    instructions:
      'Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-30T09:00:00.000Z',
    updated_at: '2026-11-30T09:00:00.000Z',
  },
  {
    id: "agt_users_directory_reader",
    name: "Account Directory Reader",
    description: "Step 1 of the Users pipeline. Reads every ERP account of the institute and reports who is active, inactive, portal, administrator, expired or without a recorded login.",
    module: 'user',
    tenant_id: '1',
    tools_allowed: ["user_accounts.directory"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 2 receives every active account with its profile id.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_users_role_mapper",
    name: "Role & Permission Mapper",
    description: "Step 2 of the Users pipeline. Maps every account to its role (profile) and the menu rights that role carries, then checks the same mapping in the Neo4j Knowledge Graph.",
    module: 'user',
    tenant_id: '1',
    tools_allowed: ["user_accounts.directory"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 3 receives the accounts with their validated role status.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_users_org_validator",
    name: "Organisation & Teaching Validator",
    description: "Step 3 of the Users pipeline. Validates departments, class teachers and teaching links between the database and the Knowledge Graph, and checks that class teachers are actually marking attendance.",
    module: 'user',
    tenant_id: '1',
    tools_allowed: ["user_accounts.directory"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: Agent 4 receives every finding as input to the access review.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  {
    id: "agt_users_access_reviewer",
    name: "Access Review Drafter",
    description: "Step 4 of the Users pipeline. Turns the findings into a review queue for an administrator. It only proposes — no account is deactivated, no profile changed, nothing is sent.",
    module: 'user',
    tenant_id: '1',
    tools_allowed: ["user_accounts.directory"],
    instructions: "Read only. Report what the database and the Knowledge Graph return; change and send nothing. Hand off: End of pipeline. An administrator acts on it in the Users module.",
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:00.000Z',
  },
  // Exam & Assessment pipeline — ids match the `agent_id` of each step in the backend ExamAssessmentSequencePipeline.
  {
    id: 'agt_ea_bank_reader',
    name: 'Question Bank Reader',
    description:
      'Step 1 of the Exam & Assessment pipeline. Reads each chapter\'s concepts, Paper Types, existing papers, and valid questions in the Question Master, and calculates what still needs to be generated.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.online_exam_summary'],
    instructions:
      'Read only. Count valid questions per concept and Paper Type from the database. Hand off: Agent 2 receives the shortfall; Agent 3 receives the selected questions.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'agt_ea_generator',
    name: 'Question Generator',
    description:
      'Step 2 of the Exam & Assessment pipeline. Generates missing questions in batches of 10 using the school\'s configured AI provider, stores them in the Question Master, and re-verifies every stored row.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.online_exam_summary'],
    instructions:
      'Generate only the shortfall in batches of 10, validate stems, answers, options, and chapter/concept filing, then hand off to Agent 3.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'agt_ea_builder',
    name: 'Paper Builder',
    description:
      'Step 3 of the Exam & Assessment pipeline. Assembles one question paper of 10 questions for every Paper Type that does not yet have one, without reusing any question across papers.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.assignment_status'],
    instructions:
      'Read only. Assemble papers respecting the configured difficulty mix and concept spread, then hand off to Agent 4.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'agt_ea_publisher',
    name: 'Paper Validator & Publisher',
    description:
      'Step 4 of the Exam & Assessment pipeline. Validates each assembled paper, saves it into the Exam module (question_paper) with its PDF, and reads every saved paper back to verify it matches.',
    module: 'exam_assessment',
    tenant_id: '1',
    tools_allowed: ['exam_assessment.draft_review_note'],
    instructions:
      'Validate question count, marks, difficulty spread, and duplicates, save unscheduled papers in question_paper, and confirm each read-back.',
    trigger: 'manual',
    status: 'active',
    created_by: '7013',
    created_by_name: 'System Admin',
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
  },
];

function emptyStore(): StoreShape {
  return { agents: [], runs: [] };
}

function mergeWithBaseline(agents: Agent[], tenantId?: string): Agent[] {
  const map = new Map<string, Agent>();
  const baselineIds = new Set(BASELINE_AGENTS.map((b) => b.id));

  for (const b of BASELINE_AGENTS) {
    map.set(b.id, { ...b, tenant_id: tenantId || b.tenant_id });
  }

  for (const a of agents) {
    if (baselineIds.has(a.id)) {
      map.set(a.id, { ...a, tenant_id: tenantId || a.tenant_id });
    } else {
      map.set(a.id, a);
    }
  }

  return Array.from(map.values());
}

/**
 * A module whose agents are a backend pipeline lists exactly those agents (see pipeline-modules.ts). Any other agent
 * record under the module — an old standalone tool agent, a duplicate — is not part of the automation and is never
 * listed. Nothing is deleted.
 */
function applyAgentFilter(agents: Agent[], tenantId: string, filter?: AgentListFilter): Agent[] {
  return agents
    .filter((agent) => !PIPELINE_AGENT_IDS[agent.module] || PIPELINE_AGENT_IDS[agent.module].includes(agent.id) || agent.id.startsWith('gen_'))
    .filter((agent) => !tenantId || agent.tenant_id === tenantId || agent.tenant_id === '1')
    .filter((agent) => !filter?.module || agent.module === filter.module)
    .filter((agent) => !filter?.status || agent.status === filter.status)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function applyRunFilter(runs: AgentRun[], tenantId: string, filter?: RunListFilter): AgentRun[] {
  const limit = filter?.limit && filter.limit > 0 ? filter.limit : 200;
  return runs
    // A pipeline module's runs come only from the backend's own execution records (see pipeline-history.ts).
    .filter((run) => !PIPELINE_RUN_MODULES[run.module])
    // These modules never borrow another institute's rows, not even the shared tenant-1 baseline.
    .filter((run) => !tenantId || run.tenant_id === tenantId || (run.tenant_id === '1' && !STRICT_TENANT_MODULES.has(run.module)))
    .filter((run) => !filter?.module || run.module === filter.module)
    .filter((run) => !filter?.agentId || run.agent_id === filter.agentId)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Database pool & sync with genuine live backend (ai_agent_runs table)
// ---------------------------------------------------------------------------

let agentDbPool: mysql.Pool | null = null;

/**
 * The run-store connection comes from the environment ONLY. There are no built-in host, user, password or database: a
 * credential in the source is in every clone of it. Without a complete configuration there is no pool (null), and the
 * run store simply has no database to read — it does not guess one.
 */
function getDbPool(): mysql.Pool | null {
  if (!agentDbPool) {
    const host = process.env.LIVE_CHAT_DB_HOST || process.env.DB_HOST || '';
    const user = process.env.LIVE_CHAT_DB_USER || process.env.DB_USERNAME || process.env.DB_USER || '';
    const password = process.env.LIVE_CHAT_DB_PASSWORD || process.env.DB_PASSWORD || '';
    const database = process.env.LIVE_CHAT_DB_DATABASE || process.env.DB_DATABASE || '';
    const port = Number(process.env.LIVE_CHAT_DB_PORT || process.env.DB_PORT || 3306);
    if (!host || !user || !password || !database) return null;

    agentDbPool = mysql.createPool({
      host,
      user,
      password,
      database,
      port,
      waitForConnections: true,
      connectionLimit: 4,
      queueLimit: 0,
      connectTimeout: 4000,
    });
  }
  return agentDbPool;
}

async function fetchDbRuns(tenantId: string, filter?: RunListFilter): Promise<AgentRun[]> {
  const limit = Math.max(300, (filter?.limit && filter.limit > 0 ? filter.limit * 10 : 300));
  let rows: Array<Record<string, unknown>> = [];

  // Strict tenant isolation: an institute sees ONLY its own runs. There is no "institute 1 is shared", no "rows with no
  // institute", and no fall back to every institute's runs when the institute has none. With no institute, nothing is read.
  const tenant = Number(tenantId);
  if (!Number.isInteger(tenant) || tenant <= 0) return [];

  try {
    const pool = getDbPool();
    if (!pool) return [];
    const [scopedRows] = (await pool.query(
      'SELECT * FROM ai_agent_runs WHERE sub_institute_id = ? ORDER BY id DESC LIMIT ?',
      [tenant, limit]
    )) as [Array<Record<string, unknown>>, unknown];
    rows = scopedRows || [];
  } catch {
    rows = [];
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }

  try {

    return rows.map((row, idx) => {
      const key = String(row.agent_key || '');
      let mod: AgentModuleKey = 'teach_learn';
      let agtId = 'agt_34dc52f6dc24';
      let agtName = 'Course catalogue reader';

      if (key === 'teach_learn.courses' || key === 'lms.courses') {
        mod = 'teach_learn';
        agtId = 'agt_34dc52f6dc24';
        agtName = 'Course catalogue reader';
      } else if (key === 'teach_learn.activities' || key === 'lms.activities') {
        mod = 'teach_learn';
        agtId = 'agt_e39a5505022e';
        agtName = 'Activity timeline reader';
      } else if (key === 'teach_learn.content_model_coverage' || key === 'k12_content_generator' || key.includes('content')) {
        mod = 'teach_learn';
        agtId = 'agt_a52e39ddbd8b';
        agtName = 'Content model coverage agent';
      } else if (key.includes('activit')) {
        mod = 'teach_learn';
        agtId = 'agt_e39a5505022e';
        agtName = 'Activity timeline reader';
      } else if (key.startsWith('teach_learn.') || key.startsWith('lms.')) {
        mod = 'teach_learn';
        agtId = 'agt_34dc52f6dc24';
        agtName = 'Course catalogue reader';
      } else if (key === 'exam_assessment.online_exam_summary') {
        mod = 'exam_assessment';
        agtId = 'agt_exam_summary_reader';
        agtName = 'Online exam summary reader';
      } else if (key === 'exam_assessment.assignment_status') {
        mod = 'exam_assessment';
        agtId = 'agt_assignment_status_reader';
        agtName = 'Assignment status reader';
      } else if (key === 'exam_assessment.review_note_drafter') {
        mod = 'exam_assessment';
        agtId = 'agt_review_note_drafter';
        agtName = 'Assessment review drafter';
      } else if (key === 'engagement.student_attendance_summary' || key === 'engagement.students_needing_attention' || key === 'agt_engagement_attention_reader') {
        mod = 'engagement';
        agtId = 'agt_engagement_attention_reader';
        agtName = 'At-risk engagement detector';
      } else if (key === 'engagement.profile_engagement' || key === 'engagement.student_summary' || key === 'agt_engagement_activity_profiler') {
        mod = 'engagement';
        agtId = 'agt_engagement_activity_profiler';
        agtName = 'Student activity profiler';
      } else if (key === 'engagement.draft_intervention_note' || key === 'agt_engagement_intervention_drafter') {
        mod = 'engagement';
        agtId = 'agt_engagement_intervention_drafter';
        agtName = 'Re-engagement intervention drafter';
      } else if (key === 'k12_engagement') {
        mod = 'engagement';
        agtId = 'agt_master_engagement';
        agtName = 'Student Engagement Master Autonomous Agent';
      } else if (key === 'curriculum_planning.status' || key === 'agt_curriculum_coverage_reader') {
        mod = 'curriculum_planning';
        agtId = 'agt_curriculum_coverage_reader';
        agtName = 'Curriculum coverage reader';
      } else if (key === 'curriculum_planning.lesson_pace' || key === 'agt_lesson_plan_pace_auditor') {
        mod = 'curriculum_planning';
        agtId = 'agt_lesson_plan_pace_auditor';
        agtName = 'Lesson plan pace auditor';
      } else if (key === 'curriculum_planning.draft_alignment_note' || key === 'agt_curriculum_outcomes_alignment_drafter') {
        mod = 'curriculum_planning';
        agtId = 'agt_curriculum_outcomes_alignment_drafter';
        agtName = 'Learning outcomes alignment drafter';
      } else if (key === 'curriculum_planning.outcomes' || key === 'agt_curriculum_outcomes_reader') {
        mod = 'curriculum_planning';
        agtId = 'agt_curriculum_outcomes_reader';
        agtName = 'Learning outcomes reader';
      } else if (key === 'k12_curriculum_planning') {
        mod = 'curriculum_planning';
        agtId = 'agt_master_curriculum_planning';
        agtName = 'Curriculum Planning Master Autonomous Agent';
      } else if (key.startsWith('curriculum_planning.') || key.startsWith('curriculum.')) {
        mod = 'curriculum_planning';
        agtId = 'agt_curriculum_coverage_reader';
        agtName = 'Curriculum Planning Agent';
      } else if (key === 'new_pal.gamification_summary' || key === 'agt_pal_gamification_reader') {
        mod = 'new_pal';
        agtId = 'agt_pal_gamification_reader';
        agtName = 'PAL gamification & streak reader';
      } else if (key === 'new_pal.content_model_status' || key === 'agt_pal_content_mastery_agent') {
        mod = 'new_pal';
        agtId = 'agt_pal_content_mastery_agent';
        agtName = 'PAL content mastery diagnostic agent';
      } else if (key === 'new_pal.draft_adaptive_intervention' || key === 'agt_pal_coherence_intervention_drafter') {
        mod = 'new_pal';
        agtId = 'agt_pal_coherence_intervention_drafter';
        agtName = 'PAL adaptive remediation drafter';
      } else if (key === 'new_pal.coherence_gaps' || key === 'agt_pal_coherence_reader') {
        mod = 'new_pal';
        agtId = 'agt_pal_coherence_reader';
        agtName = 'Coherence map reader';
      } else if (key === 'k12_new_pal' || key === 'k12_pal') {
        mod = 'new_pal';
        agtId = 'agt_master_pal';
        agtName = 'PAL Adaptive Learning Master Autonomous Agent';
      } else if (key.startsWith('new_pal.') || key.startsWith('pal.')) {
        mod = 'new_pal';
        agtId = 'agt_pal_gamification_reader';
        agtName = 'PAL Agent';
      } else if (key === 'fees.position' || key === 'fees.arrears' || key === 'agt_fees_position_reader' || key === 'fees_pipeline_step_1' || key === 'fees.list_defaulters') {
        mod = 'fees';
        agtId = 'agt_fees_position_reader';
        agtName = 'Fee Position & Arrears Reader';
      } else if (key === 'fees.getPending' || key === 'fees.collection_report' || key === 'fees.reminder_history' || key === 'agt_fees_evidence_analyst' || key === 'fees_pipeline_step_2') {
        mod = 'fees';
        agtId = 'agt_fees_evidence_analyst';
        agtName = 'Collection Evidence & Reminder History Analyst';
      } else if (key === 'agt_fees_reminder_delivery' || key === 'fees_pipeline_step_4') {
        mod = 'fees';
        agtId = 'agt_fees_reminder_delivery';
        agtName = 'Reminder Delivery Agent';
      } else if (key === 'agt_fees_summary_master' || key === 'fees.cycle_summary' || key === 'fees_pipeline_step_5') {
        mod = 'fees';
        agtId = 'agt_fees_summary_master';
        agtName = 'Automation Summary Agent';
      } else if (key === 'fees.send_reminders' || key === 'fees.draft_reminder' || key === 'agt_fees_reminder_drafter' || key === 'fees_pipeline_step_3') {
        mod = 'fees';
        agtId = 'agt_fees_reminder_drafter';
        agtName = 'Fee Reminder Drafter';
      } else if (key === 'k12_fees' || key === 'fees_pipeline' || key === 'agt_master_fees') {
        mod = 'fees';
        agtId = 'agt_master_fees';
        agtName = 'Fees Master Autonomous Agent';
      } else if (key.startsWith('fees.')) {
        mod = 'fees';
        agtId = 'agt_fees_position_reader';
        agtName = 'Fee Position & Arrears Reader';
      } else if (key.startsWith('attendance.')) {
        mod = 'attendance';
        agtId = 'agt_a8ae3ff89b3e';
        agtName = 'Low attendance analyst';
      } else if (key.startsWith('admissions.')) {
        mod = 'admissions';
        agtId = 'agt_3a22dcb44103';
        agtName = 'Admission pipeline reader';
      }

      let parsedInput: Record<string, unknown> = {};
      try {
        parsedInput = typeof row.input === 'string' ? JSON.parse(row.input || '{}') : ((row.input as Record<string, unknown>) || {});
      } catch {}

      let parsedOutput: Record<string, unknown> | null = null;
      try {
        parsedOutput = typeof row.output === 'string' ? JSON.parse(row.output || '{}') : ((row.output as Record<string, unknown>) || null);
      } catch {}

      const rawStatus = String(row.status || '').toLowerCase();
      const status: AgentRunStatus =
        rawStatus === 'success' || rawStatus === 'completed'
          ? 'success'
          : rawStatus === 'denied'
            ? 'denied'
            : 'failure';

      return {
        id: 'run_' + (row.id || (row.started_at ? String(Date.parse(String(row.started_at))) : Date.now()) + '_' + idx),
        agent_id: agtId,
        agent_name: agtName,
        module: mod,
        tenant_id: String(row.sub_institute_id || tenantId || '1'),
        started_at: row.started_at ? new Date(row.started_at as string).toISOString() : new Date().toISOString(),
        finished_at: row.finished_at ? new Date(row.finished_at as string).toISOString() : new Date().toISOString(),
        duration_ms: Number(row.duration_ms || 100),
        acting_user_id: String(row.triggered_by || '1'),
        acting_user_name: 'Admin',
        acting_profile_id: '1',
        acting_profile_name: String(row.actor_role || 'Admin'),
        trigger: (row.trigger_type as AgentRunTrigger) || 'pipeline',
        input: parsedInput,
        output: parsedOutput,
        tools_used: [key],
        status,
        error: row.error_message ? String(row.error_message) : null,
      };
    });
  } catch {
    return [];
  }
}

function resolveGeneratedModuleKey(raw: string): AgentModuleKey {
  const clean = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!clean) return 'library';
  const known = AGENT_MODULES.map((m) => m.key);
  if (known.includes(clean)) return clean;
  const aliases: Array<[string, string]> = [
    ['add_students', 'students'],
    ['student', 'students'],
    ['users', 'user'],
    ['admission', 'admissions'],
    ['transport', 'transportation'],
  ];
  for (const [prefix, target] of aliases) {
    if (clean === prefix || clean.startsWith(`${prefix}_`)) return target;
  }
  const byPrefix = known.find((k) => {
    const nk = k.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return clean === nk || clean.startsWith(`${nk}_`) || nk.startsWith(`${clean}_`);
  });
  return (byPrefix ?? raw) as AgentModuleKey;
}

async function fetchDbGeneratedAgents(tenantId: string): Promise<Agent[]> {
  const tenant = Number(tenantId);
  if (!Number.isInteger(tenant) || tenant <= 0) return [];
  try {
    const pool = getDbPool();
    if (!pool) return [];
    const [rows] = (await pool.query(
      `SELECT agent_key, name, purpose, allowed_tools, config, status, sub_institute_id, created_at, updated_at
       FROM ai_agents
       WHERE status = 1
         AND runner_class LIKE '%GeneratedAgent%'
         AND sub_institute_id = ?
       ORDER BY id ASC`,
      [tenant],
    )) as [Array<Record<string, unknown>>, unknown];
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => {
      let cfg: Record<string, unknown> = {};
      try {
        cfg = typeof row.config === 'string' ? JSON.parse(row.config || '{}') : ((row.config as Record<string, unknown>) || {});
      } catch {}
      let tools: string[] = [];
      try {
        const parsed = typeof row.allowed_tools === 'string' ? JSON.parse(row.allowed_tools || '[]') : row.allowed_tools;
        if (Array.isArray(parsed)) tools = parsed.map((t) => String(t));
      } catch {}
      const rawMod = String(cfg.module || '');
      const created = row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString();
      const updated = row.updated_at ? new Date(String(row.updated_at)).toISOString() : created;
      return {
        id: String(row.agent_key || ''),
        name: String(row.name || row.agent_key || 'Generated Agent'),
        description: String(row.purpose || cfg.responsibility || ''),
        module: resolveGeneratedModuleKey(rawMod),
        tenant_id: String(row.sub_institute_id || tenant),
        tools_allowed: tools,
        instructions: String(cfg.responsibility || row.purpose || ''),
        trigger: 'manual' as const,
        status: 'active' as const,
        created_by: 'system',
        created_by_name: 'Create Automation',
        created_at: created,
        updated_at: updated,
      };
    });
  } catch {
    return [];
  }
}

async function fetchDbGeneratedRuns(tenantId: string): Promise<AgentRun[]> {
  const tenant = Number(tenantId);
  if (!Number.isInteger(tenant) || tenant <= 0) return [];
  try {
    const pool = getDbPool();
    if (!pool) return [];
    const [rows] = (await pool.query(
      `SELECT run_reference, state, created_at, updated_at
       FROM workflow_runs
       WHERE sub_institute_id = ?
         AND workflow_key = 'ai_master_orchestrator'
         AND input LIKE '%generated:%'
       ORDER BY id DESC
       LIMIT 25`,
      [tenant],
    )) as [Array<Record<string, unknown>>, unknown];
    if (!Array.isArray(rows)) return [];
    const out: AgentRun[] = [];
    for (const row of rows) {
      let state: Record<string, unknown> = {};
      try {
        state = typeof row.state === 'string' ? JSON.parse(row.state || '{}') : ((row.state as Record<string, unknown>) || {});
      } catch {}
      const tasks = state.tasks && typeof state.tasks === 'object' ? Object.values(state.tasks as Record<string, Record<string, unknown>>) : [];
      const runRef = String(row.run_reference || '');
      for (const task of tasks) {
        const agentKey = String(task.agent_key || '');
        if (!agentKey.startsWith('generated:')) continue;
        const modKey = resolveGeneratedModuleKey(String(task.module || agentKey.slice('generated:'.length)));
        const result = (task.result as Record<string, unknown> | undefined) ?? undefined;
        const orch = (result?._orchestration as Record<string, unknown> | undefined) ?? undefined;
        const stages = Array.isArray(orch?.stages) ? (orch.stages as Array<Record<string, unknown>>) : [];
        const finalOut = (result?.final as Record<string, unknown> | undefined)?.step_result as Record<string, unknown> | undefined;
        const draft = (finalOut?.output as Record<string, unknown> | undefined)?.draft ?? null;
        for (const st of stages) {
          const stStatus = String(st.status || 'completed').toLowerCase();
          const status: AgentRunStatus = stStatus === 'completed' || stStatus === 'success' ? 'success' : 'failure';
          const startedAt = st.started_at ? new Date(String(st.started_at)).toISOString() : new Date(String(row.created_at || Date.now())).toISOString();
          const finishedAt = st.finished_at ? new Date(String(st.finished_at)).toISOString() : startedAt;
          const agtId = String(st.agent_id || `${agentKey}_${st.step}`);
          const isLast = stages[stages.length - 1] === st;
          out.push({
            id: `wf_${runRef}_${st.step}`,
            agent_id: agtId,
            agent_name: String(st.agent_name || agtId),
            module: modKey,
            tenant_id: String(tenant),
            started_at: startedAt,
            finished_at: finishedAt,
            duration_ms: Number(st.duration_ms || 0),
            acting_user_id: String(state.initiated_by || '1'),
            acting_user_name: 'Admin',
            acting_profile_id: '1',
            acting_profile_name: String(state.actor_role || 'admin'),
            trigger: 'pipeline',
            input: { run_reference: runRef, step: st.step },
            output: {
              summary: st.summary ?? null,
              handoff: st.handoff ?? null,
              ...(isLast && draft ? { draft } : {}),
            },
            tools_used: [agentKey],
            status,
            error: st.error ? String(st.error) : null,
          });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function insertDbRun(run: AgentRun): Promise<void> {
  try {
    const pool = getDbPool();
    const runTenant = Number(run.tenant_id);
    // A run with no real institute is not written: it would otherwise be filed under institute 1.
    if (!pool || !Number.isInteger(runTenant) || runTenant <= 0) return;
    const tool = run.tools_used[0] || run.agent_name;
    await pool.query(
      `INSERT INTO ai_agent_runs (
        run_reference, agent_id, agent_key, trigger_type, trigger_reference,
        triggered_by, input, output, tool_calls, status,
        started_at, finished_at, duration_ms, sub_institute_id, client_id,
        actor_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        run.id,
        10,
        tool,
        run.trigger || 'manual',
        run.agent_name,
        Number(run.acting_user_id) || 0,
        JSON.stringify(run.input || {}),
        JSON.stringify(run.output || {}),
        JSON.stringify([{ tool, arguments: run.input || {} }]),
        run.status,
        new Date(run.started_at),
        new Date(run.finished_at),
        run.duration_ms || 100,
        runTenant,
        1,
        run.acting_profile_name || 'admin',
      ]
    );
  } catch (err) {
    console.warn('[store] insertDbRun warning:', err);
  }
}

/** In-memory store: the engine's tests use it, and so does a host with no writable disk. */
export class MemoryAgentStore implements AgentStore {
  private data: StoreShape;
  private withBaseline: boolean;

  constructor(initial?: StoreShape, withBaseline = false) {
    this.data = initial ?? emptyStore();
    this.withBaseline = withBaseline;
  }

  async listAgents(tenantId: string, filter?: AgentListFilter) {
    const list = this.withBaseline ? mergeWithBaseline(this.data.agents, tenantId) : this.data.agents;
    return applyAgentFilter(list, tenantId, filter);
  }

  async getAgent(tenantId: string, id: string) {
    const list = this.withBaseline ? mergeWithBaseline(this.data.agents, tenantId) : this.data.agents;
    return list.find((agent) => (!tenantId || agent.tenant_id === tenantId) && agent.id === id) ?? null;
  }

  async insertAgent(agent: Agent) {
    this.data.agents.push(agent);
    return agent;
  }

  async updateAgent(agent: Agent) {
    const index = this.data.agents.findIndex((row) => row.id === agent.id);
    if (index === -1) {
      this.data.agents.push(agent);
    } else {
      this.data.agents[index] = agent;
    }
    return agent;
  }

  async listRuns(tenantId: string, filter?: RunListFilter) {
    return applyRunFilter(this.data.runs, tenantId, filter);
  }

  async appendRun(run: AgentRun) {
    this.data.runs.push(run);
    return run;
  }
}

/**
 * JSON-file store with baseline seeding and database synchronization.
 */
export class JsonFileAgentStore implements AgentStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async load(): Promise<StoreShape> {
    try {
      const text = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(text) as Partial<StoreShape>;
      return {
        agents: mergeWithBaseline(Array.isArray(parsed.agents) ? parsed.agents : []),
        runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return emptyStore();
      }
      return emptyStore();
    }
  }

  private async save(data: StoreShape) {
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temp, JSON.stringify(data, null, 2), 'utf8');
      await rename(temp, this.filePath);
    } catch {
      // Ephemeral or read-only filesystem (e.g. Vercel); safe to continue in memory
    }
  }

  /** Run one read-modify-write after every previous one has finished. */
  private mutate<T>(work: (data: StoreShape) => T): Promise<T> {
    const next = this.queue.then(async () => {
      const data = await this.load();
      const result = work(data);
      await this.save(data);
      return result;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  async listAgents(tenantId: string, filter?: AgentListFilter) {
    const { agents } = await this.load();
    const dbGenerated = process.env.NODE_ENV === 'test' ? [] : await fetchDbGeneratedAgents(tenantId);
    const merged = mergeWithBaseline(agents, tenantId);
    const seen = new Set(merged.map((a) => a.id));
    for (const g of dbGenerated) {
      if (!seen.has(g.id)) {
        seen.add(g.id);
        merged.push(g);
      }
    }
    return applyAgentFilter(merged, tenantId, filter);
  }

  async getAgent(tenantId: string, id: string) {
    const { agents } = await this.load();
    const all = mergeWithBaseline(agents, tenantId);
    const found = all.find((agent) => (!tenantId || agent.tenant_id === tenantId) && agent.id === id);
    if (found) return found;
    if (process.env.NODE_ENV !== 'test' && id.startsWith('gen_')) {
      const dbGenerated = await fetchDbGeneratedAgents(tenantId);
      return dbGenerated.find((agent) => agent.id === id) ?? null;
    }
    return null;
  }

  insertAgent(agent: Agent) {
    return this.mutate((data) => {
      data.agents.push(agent);
      return agent;
    });
  }

  updateAgent(agent: Agent) {
    return this.mutate((data) => {
      const index = data.agents.findIndex((row) => row.id === agent.id);
      if (index === -1) {
        data.agents.push(agent);
      } else {
        data.agents[index] = agent;
      }
      return agent;
    });
  }

  async listRuns(tenantId: string, filter?: RunListFilter) {
    const fileRuns = (await this.load()).runs;
    const dbRuns = process.env.NODE_ENV === 'test' ? [] : await fetchDbRuns(tenantId, filter);
    const dbGenRuns = process.env.NODE_ENV === 'test' ? [] : await fetchDbGeneratedRuns(tenantId);
    const combined = [...dbGenRuns, ...dbRuns];
    const seen = new Set(combined.map((r) => r.id));
    for (const r of fileRuns) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        combined.push(r);
      }
    }
    return applyRunFilter(combined, tenantId, filter);
  }

  appendRun(run: AgentRun) {
    if (process.env.NODE_ENV !== 'test') void insertDbRun(run);
    return this.mutate((data) => {
      data.runs.push(run);
      return run;
    });
  }
}

/**
 * The process-wide store the API routes use.
 */
/**
 * The store lives on `globalThis` so every route shares one instance — but a hot reload keeps that old instance, with the
 * old class and the old agent / run filters, alive after this file changes. The version below changes whenever the rules
 * for which agents and runs are listed change, so a stale instance is replaced instead of silently serving old behaviour.
 */
const STORE_CODE_VERSION = 'pipeline-agents-and-backend-runs-v9';

export function getAgentStore(): AgentStore {
  const holder = globalThis as typeof globalThis & { __agentStore?: AgentStore; __agentStoreVersion?: string };
  if (holder.__agentStore && holder.__agentStoreVersion !== STORE_CODE_VERSION) {
    holder.__agentStore = undefined;
  }
  holder.__agentStoreVersion = STORE_CODE_VERSION;
  if (!holder.__agentStore) {
    const filePath = (process.env.AGENTS_STORE_PATH || '').trim() || path.join(process.cwd(), '.data', 'agents.json');
    holder.__agentStore = new JsonFileAgentStore(filePath);
  }
  return holder.__agentStore;
}
