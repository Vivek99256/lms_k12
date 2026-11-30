'use client';

/**
 * The Exam module's AI Stack declaration.
 *
 * WHAT THIS FILE IS AND IS NOT
 *
 * It is a descriptor, not a screen and not a store. The nine AI Stack tabs live once in
 * `app/_components/ai-stack/` and render from one of these; this says which module they
 * are rendering, how it is named in prose, which filters its report offers, which tool
 * agents are worth a button, and the handful of sentences that are genuinely different
 * because exams are genuinely different from hostels.
 *
 * NOTHING HERE IS A RECORD. No exam, no mark, no student, no count. Every figure the tabs
 * show is looked up at runtime from `ai_templates`, `ai_policies`, `ai_conversations`,
 * `ai_audit_logs` and the module's own read tools, scoped to the caller's institute by
 * their own token.
 *
 * THE MODULE KEY IS `exam`
 *
 * That is the `ai_modules` key this estate has carried since the AI workspace was seeded,
 * and it is what `agents.exam`, `module.exam.*` audit rows and `module_key = 'exam'`
 * templates all spell. The tool prefix is `exams.` and the menu slug is `exam`; the three
 * spellings are each correct for what they name and none of them has to agree with the
 * others.
 */

import type { AiStackModule } from '@/app/_components/ai-stack/ai-stack-module';

export const EXAM_MODULE_KEY = 'exam';

/**
 * The route the Exam AI Stack reports itself as when it builds a report.
 *
 * `/api/ai/workspace/*` resolves which module a call belongs to from the route it is
 * given. `/modules/exam/**` is matched by the Exam row in `ai_modules`, which
 * 2026_09_22_100000 adds; `/exam/**` was already there and covers the direct page.
 */
export const EXAM_AI_STACK_ROUTE = '/modules/exam/ai-stack';

export const EXAM_AI_STACK: AiStackModule = {
  key: EXAM_MODULE_KEY,
  menuSlug: 'exam',
  label: 'Exam',
  records: 'exam records',
  record: 'exam result',
  route: EXAM_AI_STACK_ROUTE,
  subjectEntityKey: 'exam_result',

  copy: {
    centralRisk:
      'a mark is a record of one performance on one day, and the record holds nothing about why. Every published Exam prompt carries a safety rule forbidding the model from judging a student as able, weak, lazy or gifted from a mark, and from treating an absence as a zero. A child who missed an exam has no score; reporting one as a failure is the wrong answer most likely to reach a family.',
    policyNamePlaceholder: 'Exam result communication policy',
    promptSystemDefault:
      'You answer questions about recorded exam marks for an examinations officer. Use only the result records you are given. If an exam, a subject, a class or a figure is not in them, say so rather than estimating. An absence carries no score and must never be treated as a zero or averaged in as one. A mark records one performance; never characterise a student as able, weak, lazy or gifted from it.',
    reportCanPrint:
      'the marks come from the result records themselves rather than from a model.',
    groundedOn: 'the recorded marks above, which is the stronger ground of the two.',
    capabilityAgent:
      'The Exam Agent may open a case for a student scoring below the passing mark, cite the recorded subject percentages as evidence, and draft a review. It may not contact a family or change a mark itself.',
    capabilityWorkflow:
      'A drafted review must be approved by a person through the exam_result_followup workflow before anything is considered decided.',
  },

  report: {
    // The tool `k12.exam.report` binds to. Shown when no layout is published yet, so the
    // person knows which records a plain-table build would read.
    defaultDataSource: 'exams.results',
    // Exactly the arguments `exams.results` accepts. Taken from the tool's own schema —
    // a filter this tool ignores would be a control that silently does nothing.
    filters: [
      { key: 'exam_id', label: 'Exam id', kind: 'number', placeholder: 'all', hint: 'From the Exams list.' },
      { key: 'student_id', label: 'Student id', kind: 'number', placeholder: 'all' },
      { key: 'subject_name', label: 'Subject', kind: 'text', placeholder: 'all' },
      { key: 'standard_name', label: 'Standard', kind: 'text', placeholder: 'all' },
      { key: 'limit', label: 'Rows', kind: 'number', defaultValue: '200' },
    ],
    operation: 'exam_results_report',
    emptyNote:
      'No exam marks matched those filters, so no report was created. A subject or standard this institute has not recorded marks against returns nothing rather than the whole school.',
  },

  presets: [
    {
      name: 'Exam Data Reader',
      description:
        'Step 1 of the Exam pipeline. Reads this year\'s exams as the Exam module holds them — standard, subject, type, maximum marks, date, marks entered and their approval — plus the published schedules and enrolled students. Changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.list', 'exam.results'],
      instructions:
        'Read only. Report exactly what the exam records hold and how many. Hand off: Agent 2 receives the exams and the enrolment counts.',
      status: 'active',
    },
    {
      name: 'Exam Knowledge Graph Analyst',
      description:
        'Step 2 of the Exam pipeline. Checks each exam, schedule, subject and student count against the Knowledge Graph and lists every relationship the graph is missing. Changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.list'],
      instructions:
        'Read only. A relationship that is not in the graph is reported missing, never assumed. Hand off: Agent 3 receives the exams and the graph agreement.',
      status: 'active',
    },
    {
      name: 'Exam Validation Agent',
      description:
        'Step 3 of the Exam pipeline. Finds exam date clashes, dates outside the academic year, exams on days with no timetable, past exams with no marks, incomplete or unapproved marks entry, marks above the maximum and subjects not allocated to the standard. Changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.list', 'exam.results'],
      instructions:
        'Read only. Problems are reported, never corrected. An absence carries no score. Hand off: Agent 4 receives the exams and the problems.',
      status: 'active',
    },
    {
      name: 'Exam Performance Analyst',
      description:
        'Step 4 of the Exam pipeline. Turns recorded marks into subject-wise and standard-wise results, the grade and score spread, and the students needing attention. Changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.results'],
      instructions:
        'Report marks exactly as recorded. Never average an absence in as a zero. Never characterise a child as able, weak, lazy or gifted from a mark. Hand off: Agent 5 receives the findings.',
      status: 'active',
    },
    {
      name: 'Exam Recommendation Agent',
      description:
        'Step 5 of the Exam pipeline. Turns the problems and results into recommendations and states what needs a person\'s approval. Sends nothing and changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.results'],
      instructions:
        'Recommend only. Marks are approved by an authorised person, never by an agent. Hand off: Agent 6 receives the recommendations.',
      status: 'active',
    },
    {
      name: 'Exam Summary Agent',
      description:
        'Step 6 of the Exam pipeline. Writes the cycle report in plain language: what was checked, what is fine, how the exams performed, what needs attention and what happens next. Changes nothing.',
      module: EXAM_MODULE_KEY,
      tools_allowed: ['exam.list'],
      instructions:
        'Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
      status: 'active',
    },
  ],

  /** Only the agents of the working sequential pipeline: the tool agents, dashboard, run log and analysis show exactly these. */
  agentNames: ['Exam Data Reader', 'Exam Knowledge Graph Analyst', 'Exam Validation Agent', 'Exam Performance Analyst', 'Exam Recommendation Agent', 'Exam Summary Agent'],

  // Registered by 2026_09_29_100000_register_exam_agent_signal_and_workflow.php. This is
  // distinct from the academic-risk agent (which belongs to the Student module and sweeps
  // children across all its own detectors): the Exam Agent reads only exam results, through
  // ResultReportService, and binds only to the exam_result_followup workflow.
  boundAgent: {
    agentKey: 'k12_exam',
    workflowKey: 'exam_result_followup',
    fallbackName: 'Exam Agent',
    filters: [
      { key: 'subject_id', label: 'Student id', placeholder: 'all' },
      { key: 'limit', label: 'Result rows', placeholder: '100' },
    ],
    sweepDescription:
      'Reads recorded exam results and opens a case for each student scoring below the passing mark, citing the subjects behind it.',
  },

  operations: {
    exam_results_report: {
      key: 'exam_results_report',
      label: 'Exam results report',
      capability: 'generative',
      uses: 'report_template',
      prefers: ['report', 'result'],
    },
    exam_summary: {
      key: 'exam_summary',
      label: 'Exam results summary',
      capability: 'generative',
      uses: 'prompt',
      prefers: ['summary'],
    },
    exam_analysis: {
      key: 'exam_analysis',
      label: 'Exam results analysed',
      capability: 'generative',
      uses: 'prompt',
      prefers: ['analysis'],
    },
    exam_result_note_drafted: {
      key: 'exam_result_note_drafted',
      label: 'Result note to a family drafted',
      capability: 'generative',
      uses: 'prompt',
      // 'note' first, and it matters. These hints are matched against published prompt
      // keys in order, and the nearest wrong match is the cohort summary prompt, whose
      // grounding variables are `records` and `metrics`. A one-family note sends neither,
      // so falling through to the summary would refuse every draft for want of grounding.
      prefers: ['note', 'message', 'result'],
    },
    exam_agent_run: {
      key: 'exam_agent_run',
      label: 'Exam agent run',
      capability: 'agent',
      uses: 'agent',
    },
  },
};
