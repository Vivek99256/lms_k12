/**
 * Scheduled chapter lessons: what Course Master, the teacher's day and the student's day show once a lesson plan is placed on the real timetable.
 * Pure (no fetch, no React) so parsing and wording are testable. The backend decides every state; this only validates and words it.
 */

import { z } from 'zod';
import { AI_STACK_RESOURCES } from '@/lib/teach-learn/ai-stack-scope';

export const LESSON_OUTCOMES = ['completed', 'partial', 'postponed', 'cancelled'] as const;
export type LessonOutcome = (typeof LESSON_OUTCOMES)[number];

const resourceSchema = z.object({
  resource_type: z.string(),
  resource_id: z.coerce.number(),
  title: z.string().nullable().optional(),
  audience: z.string(),
  status: z.string(),
  day_no: z.coerce.number().nullable().optional(),
});
export type LessonResource = z.infer<typeof resourceSchema>;

/** The slides of the chapter's study deck that belong to one lesson, or why there are none. */
const studySlidesSchema = z.object({
  available: z.boolean(),
  message: z.string().nullable(),
  chapter_id: z.number(),
  content_id: z.number().nullable(),
  title: z.string().nullable(),
  slides: z.array(z.number()),
  range: z.string(),
  concepts: z.array(z.object({ name: z.string(), slide: z.number() })),
});
export type LessonStudySlides = z.infer<typeof studySlidesSchema>;

/**
 * The player address for a lesson: it opens at `slide` (or the lesson's first). With `onlyLesson` the player keeps to the lesson's slides.
 * Null when there is nothing to open, so no link is ever made to anything else.
 */
export function lessonSlidesHref(study: LessonStudySlides, options: { slide?: number; onlyLesson?: boolean } = {}): string | null {
  if (!study.available || study.content_id === null || study.slides.length === 0) return null;
  const slide = options.slide ?? study.slides[0];
  const lesson = options.onlyLesson ? `&lesson=${study.range.replace(/\s/g, '')}` : '';

  return `/student/study-deck/${study.chapter_id}?content=${study.content_id}&slide=${slide}${lesson}`;
}

const planPeriodSchema = z.object({
  id: z.number(),
  date: z.string(),
  period_id: z.number(),
  teacher_id: z.number(),
  status: z.string(),
  concept: z.string().nullable(),
  day: z.number(),
  continuation: z.boolean(),
  moved_from: z.string().nullable(),
  reason: z.string().nullable(),
  completion_percent: z.coerce.number().nullable(),
});

const divisionSchema = z.object({
  division_id: z.number(),
  division: z.string(),
  status: z.string(),
  periods_required: z.number(),
  periods_scheduled: z.number(),
  periods_completed: z.number(),
  remaining: z.number(),
  first_date: z.string().nullable(),
  last_date: z.string().nullable(),
  blocker: z.string().nullable(),
  teachers: z.array(z.object({ id: z.number(), name: z.string() })),
  periods: z.array(planPeriodSchema),
});
export type DivisionSchedule = z.infer<typeof divisionSchema>;

const planScheduleSchema = z.object({
  available: z.boolean(),
  enabled: z.boolean(),
  divisions: z.array(divisionSchema),
  resources: z.array(z.object({ id: z.number(), day_no: z.number().nullable(), resource_type: z.string(), resource_id: z.number(), title: z.string().nullable(), audience: z.string(), status: z.string(), origin: z.string() })),
  totals: z.object({ divisions: z.number(), waiting: z.number() }).optional(),
  can_schedule: z.boolean().optional(),
  unmapped_divisions: z.array(z.string()).optional(),
});
export type PlanSchedule = z.infer<typeof planScheduleSchema>;

/** What exists for the lesson's chapter among the things AI Stack can make. */
const lessonMaterialsSchema = z.object({
  standard_id: z.number(),
  subject_id: z.number(),
  chapter_id: z.number(),
  items: z.array(
    z.object({
      type: z.enum(AI_STACK_RESOURCES),
      status: z.enum(['available', 'unpublished', 'missing']),
      content_id: z.number().nullable(),
      title: z.string().nullable(),
      kind: z.enum(['revision_notes', 'remedial', 'activities']).nullable(),
    })
  ),
});
export type LessonMaterials = z.infer<typeof lessonMaterialsSchema>;

const dayRowSchema = z.object({
  id: z.number().optional(),
  date: z.string(),
  period_id: z.number(),
  status: z.string(),
  chapter: z.string().nullable(),
  concept: z.string().nullable(),
  objectives: z.string().nullable(),
  homework: z.string().nullable().optional(),
  resources: z.array(resourceSchema),
  // teacher-only extras (absent for students by design)
  slot: z.string().nullable().optional(),
  standard_id: z.number().optional(),
  division_id: z.number().optional(),
  subject_id: z.number().optional(),
  minutes: z.number().optional(),
  type: z.string().optional(),
  continuation: z.boolean().optional(),
  moved_from: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  activities: z.string().nullable().optional(),
  closure: z.string().nullable().optional(),
  assessment: z.string().nullable().optional(),
  study: studySlidesSchema.optional(),
  materials: lessonMaterialsSchema.nullable().optional(),
});
export type LessonRow = z.infer<typeof dayRowSchema>;

const teacherDaySchema = z.object({
  date: z.string(),
  today: z.array(dayRowSchema),
  upcoming: z.array(dayRowSchema),
  overdue: z.array(dayRowSchema).default([]),
  pending: z.number(),
  rescheduled: z.number(),
  progress: z.array(z.object({ schedule_id: z.number(), standard_id: z.number(), division_id: z.number(), subject_id: z.number(), chapter_id: z.number(), total: z.number(), completed: z.number(), remaining: z.number() })),
});
export type TeacherDay = z.infer<typeof teacherDaySchema>;

const studentDaySchema = z.object({
  date: z.string(),
  class: z.object({ standard_id: z.number(), division_id: z.number() }).nullable(),
  today: z.array(dayRowSchema),
  upcoming: z.array(dayRowSchema),
  recent: z.array(dayRowSchema),
});
export type StudentDay = z.infer<typeof studentDaySchema>;

function parse<T>(schema: z.ZodType<T>, raw: unknown): T | null {
  const r = schema.safeParse(raw);
  return r.success ? r.data : null;
}
export const parsePlanSchedule = (raw: unknown) => parse(planScheduleSchema, raw);
export const parseTeacherDay = (raw: unknown) => parse(teacherDaySchema, raw);
export const parseStudentDay = (raw: unknown) => parse(studentDaySchema, raw);

const STATUS_LABELS: Record<string, string> = {
  awaiting_timetable: 'Waiting for the timetable',
  awaiting_teacher: 'Waiting for a teacher',
  scheduled: 'Scheduled',
  partial: 'Partly scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  conflict: 'Needs attention',
  not_started: 'Not started',
  rescheduled: 'Rescheduled',
  skipped: 'Cancelled',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? 'Unknown';
}

export type Tone = 'neutral' | 'progress' | 'success' | 'warning';

export function statusTone(status: string): Tone {
  if (status === 'completed') return 'success';
  if (status === 'in_progress' || status === 'scheduled' || status === 'not_started') return 'progress';
  if (status === 'awaiting_timetable' || status === 'awaiting_teacher' || status === 'partial' || status === 'conflict' || status === 'rescheduled' || status === 'skipped') return 'warning';
  return 'neutral';
}

const RESOURCE_STATUS: Record<string, string> = {
  linked: 'Linked',
  requires_review: 'Needs review before students see it',
  pending_generation: 'Waiting to be generated',
  missing: 'Not available yet',
  outdated: 'Out of date',
};

export function resourceStatusLabel(status: string): string {
  return RESOURCE_STATUS[status] ?? 'Unknown';
}

export function outcomeLabel(outcome: LessonOutcome): string {
  switch (outcome) {
    case 'completed':
      return 'Mark completed';
    case 'partial':
      return 'Partly completed';
    case 'postponed':
      return 'Postpone';
    case 'cancelled':
      return 'Cancel lesson';
  }
}

/** "Mon, 4 Jan" from an ISO date, computed from the parts so the user's time zone never shifts the day. */
export function formatLessonDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function divisionSummary(d: DivisionSchedule): string {
  if (d.status === 'awaiting_timetable' || d.status === 'awaiting_teacher') return d.blocker ?? statusLabel(d.status);
  const range = d.first_date && d.last_date ? `, ${formatLessonDate(d.first_date)} to ${formatLessonDate(d.last_date)}` : '';
  return `${d.periods_completed} of ${d.periods_required} periods done${range}`;
}

/** A lesson can be recorded only until it has been taught or cancelled; the backend enforces this too. */
export function canRecord(status: string): boolean {
  return status === 'not_started' || status === 'rescheduled' || status === 'in_progress';
}

/** Teacher-only resources are never shown in a student list, even if one slips through. */
export function studentVisibleResources(resources: LessonResource[]): LessonResource[] {
  return resources.filter((r) => r.audience === 'student' && r.status === 'linked');
}

// ---- Timetable overlay, homework, results (lesson-schedule/timetable, homework, my-work) ----

const timetableLessonSchema = z.object({
  period_row_id: z.number(),
  date: z.string(),
  week_day: z.string(),
  period_id: z.number(),
  division_id: z.number(),
  teacher: z.string().nullable().optional(),
  substitute: z.string().nullable().optional(),
  minutes: z.number().optional(),
  study: studySlidesSchema.optional(),
  materials: lessonMaterialsSchema.nullable().optional(),
  status: z.string(),
  chapter: z.string().nullable(),
  topic: z.string().nullable(),
  concept: z.string().nullable(),
  moved_from: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
});
export type TimetableLesson = z.infer<typeof timetableLessonSchema>;
export const parseTimetableLessons = (raw: unknown): TimetableLesson[] | null => {
  const r = parse(z.object({ lessons: z.array(timetableLessonSchema) }), raw);
  return r ? r.lessons : null;
};

/** The nearest lesson per weekday and period; the timetable grid shows one cell per slot, so the soonest wins. */
export function lessonForCell(lessons: TimetableLesson[], weekDay: string, periodId: number): TimetableLesson | null {
  const hits = lessons.filter((l) => l.week_day === weekDay && l.period_id === periodId).sort((a, b) => a.date.localeCompare(b.date));
  return hits[0] ?? null;
}

const homeworkSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullable().optional(),
  due_date: z.string().nullable().optional(),
  status: z.string(),
  division_id: z.number(),
  lesson_date: z.string().nullable().optional(),
  tracking: z.object({ submitted: z.number().optional(), pending: z.number().optional(), total: z.number().optional() }).partial().optional(),
});
export type LessonHomework = z.infer<typeof homeworkSchema>;
export const parseHomeworkList = (raw: unknown): LessonHomework[] | null => {
  const r = parse(z.object({ homework: z.array(homeworkSchema) }), raw);
  return r ? r.homework : null;
};

const myWorkSchema = z.object({
  homework: z.array(z.object({ id: z.number(), title: z.string(), description: z.string().nullable().optional(), due_date: z.string().nullable().optional(), state: z.string().optional(), percent: z.number().nullable().optional() })),
  results: z.array(z.object({ title: z.string().optional(), concept: z.string().nullable().optional(), percent: z.number(), needs_reinforcement: z.boolean().optional(), remedial: z.array(z.object({ id: z.number(), title: z.string() })).optional().default([]) })),
});
export type MyWork = z.infer<typeof myWorkSchema>;
export const parseMyWork = (raw: unknown): MyWork | null => parse(myWorkSchema, raw);

export function homeworkStateLabel(state: string | undefined): string {
  switch (state) {
    case 'submitted':
      return 'Submitted';
    case 'overdue':
      return 'Overdue';
    default:
      return 'Pending';
  }
}

/** Which lessons are being taught by a stand-in; shown as "Cover: name" next to the regular teacher. */
export function teacherLine(l: Pick<TimetableLesson, 'teacher' | 'substitute'>): string {
  if (l.substitute) return `Cover: ${l.substitute}${l.teacher ? ` (for ${l.teacher})` : ''}`;
  return l.teacher ?? '';
}

// ---- Lesson checks and class progress (lesson-schedule/assessment/list, assessment/record, progress) ----

const checkSchema = z.object({
  id: z.number(),
  title: z.string(),
  kind: z.string(),
  concept: z.string().nullable().optional(),
  students: z.array(z.object({ id: z.number(), name: z.string(), percent: z.number().nullable() })),
});
export type LessonCheck = z.infer<typeof checkSchema>;
export const parseChecks = (raw: unknown): LessonCheck[] | null => {
  const r = parse(z.object({ assessments: z.array(checkSchema) }), raw);
  return r ? r.assessments : null;
};

const conceptProgressSchema = z.object({
  concept_id: z.number(),
  concept: z.string(),
  day: z.number().nullable().optional(),
  taught: z.boolean(),
  assessed: z.number(),
  students: z.number(),
  mastered: z.number(),
  average_percent: z.number().nullable(),
  needs_reinforcement: z.array(z.number()),
  not_assessed: z.array(z.number()),
  remedial: z.array(z.object({ id: z.number(), title: z.string(), status: z.string() })).optional().default([]),
  status: z.string(),
});
const classProgressSchema = z.object({
  concepts: z.array(conceptProgressSchema),
  students: z.number(),
  reinforce: z.number(),
  pending: z.number(),
  names: z.record(z.string(), z.string()).optional().default({}),
});
export type ClassProgress = z.infer<typeof classProgressSchema>;
export type ConceptProgress = z.infer<typeof conceptProgressSchema>;
export const parseClassProgress = (raw: unknown): ClassProgress | null => parse(classProgressSchema, raw);

const PROGRESS_LABELS: Record<string, string> = {
  not_taught: 'Not taught yet',
  taught_not_assessed: 'Taught, not checked',
  reinforce: 'Needs reinforcement',
  on_track: 'On track',
  in_progress: 'Checks in progress',
};
/** Teaching and learning are kept apart: "taught" says nothing about mastery, which comes only from recorded results. */
export function progressLabel(status: string): string {
  return PROGRESS_LABELS[status] ?? 'Checks in progress';
}

export function studentName(names: Record<string, string>, id: number): string {
  return names[String(id)] ?? `Student ${id}`;
}

/** A result is a whole or decimal number from 0 to 100; anything else is rejected before it is sent. */
export function parsePercent(text: string): number | null {
  const t = text.trim();
  if (t === '' || !/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}
