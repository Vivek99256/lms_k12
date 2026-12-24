/**
 * Suggested lesson plan revisions: types, parsing of the backend payloads and the wording shown to teachers.
 * Pure (no fetch, no React) so the parsing, the labels and the error rules are testable. The backend decides everything;
 * this only narrows untrusted payloads and words them.
 */

export type Protection = 'untouched' | 'edited' | 'approved' | 'manual' | 'unverified';
export type RevisionStatus = 'pending' | 'accepted' | 'rejected' | 'superseded';
export type DayStatus = 'added' | 'removed' | 'changed' | 'unchanged';

/** Day fields a teacher can edit on a suggestion, in the order they are shown. */
export const EDITABLE_DAY_FIELDS = [
  'topicname',
  'classtime',
  'duringcontent',
  'learningobjective',
  'learningoutcome',
  'pedagogicalprocess',
  'resource',
  'closure',
  'assessment',
  'assessmentqualifying',
  'selfstudyhomework',
] as const;

export type DayField = (typeof EDITABLE_DAY_FIELDS)[number];

const FIELD_LABELS: Record<DayField, string> = {
  topicname: 'Topic',
  classtime: 'Class time (minutes)',
  duringcontent: 'During content',
  learningobjective: 'Learning objective',
  learningoutcome: 'Learning outcome',
  pedagogicalprocess: 'Pedagogical process',
  resource: 'Resource',
  closure: 'Closure',
  assessment: 'Assessment',
  assessmentqualifying: 'Assessment qualifying',
  selfstudyhomework: 'Self-study and homework',
};

export interface RevisionSummary {
  changed: boolean;
  days_changed: number;
  concepts_added: number;
  concepts_removed: number;
  outcomes_added: number;
  outcomes_removed: number;
}

export interface RevisionListItem {
  id: number;
  lesson_plan_id: number | null;
  revision_no: number;
  status: RevisionStatus;
  protection: Protection | null;
  reason_code: string;
  reason: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string | null;
  summary: RevisionSummary | null;
}

export interface FieldChange {
  before: string;
  after: string;
}

export interface DayDiff {
  day: number;
  status: DayStatus;
  fields: Record<string, FieldChange>;
}

export interface PeriodFigures {
  periods: number | null;
  teaching_minutes: number | null;
  days_in_plan: number | null;
  curriculum_hours: number | null;
}

export type DayRecord = Record<string, string>;

export interface PlanSide {
  days: DayRecord[];
  concepts: string[];
  outcome_codes: string[];
}

export interface RevisionEvent {
  event: string;
  user_id: string | null;
  note: string;
  created_at: string | null;
}

export interface RevisionDetail {
  id: number;
  lesson_plan_id: number | null;
  revision_no: number;
  status: RevisionStatus;
  protection: Protection | null;
  reason: string;
  reason_code: string;
  previous: PlanSide;
  proposed: PlanSide;
  edited: PlanSide | null;
  days: DayDiff[];
  concepts_added: string[];
  concepts_removed: string[];
  outcomes_added: string[];
  outcomes_removed: string[];
  periods_before: PeriodFigures;
  periods_after: PeriodFigures;
  periods_changed: boolean;
  summary: RevisionSummary | null;
  history: RevisionEvent[];
  plan_changed_since: boolean;
}

export type RevisionErrorKind = 'unavailable' | 'conflict' | 'not_pending' | 'failed';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter((item) => item !== '') : [];
}

export function isProtection(value: unknown): value is Protection {
  return value === 'untouched' || value === 'edited' || value === 'approved' || value === 'manual' || value === 'unverified';
}

export function isRevisionStatus(value: unknown): value is RevisionStatus {
  return value === 'pending' || value === 'accepted' || value === 'rejected' || value === 'superseded';
}

function isDayStatus(value: unknown): value is DayStatus {
  return value === 'added' || value === 'removed' || value === 'changed' || value === 'unchanged';
}

export function parseSummary(raw: unknown): RevisionSummary | null {
  if (!isRecord(raw)) return null;
  return {
    changed: raw.changed === true,
    days_changed: count(raw.days_changed),
    concepts_added: count(raw.concepts_added),
    concepts_removed: count(raw.concepts_removed),
    outcomes_added: count(raw.outcomes_added),
    outcomes_removed: count(raw.outcomes_removed),
  };
}

export function parseRevisionList(raw: unknown): RevisionListItem[] {
  const rows = isRecord(raw) && Array.isArray(raw.revisions) ? raw.revisions : [];
  return rows.flatMap((row): RevisionListItem[] => {
    if (!isRecord(row) || typeof row.id !== 'number' || !isRevisionStatus(row.status)) return [];
    return [
      {
        id: row.id,
        lesson_plan_id: numberOrNull(row.lesson_plan_id),
        revision_no: count(row.revision_no),
        status: row.status,
        protection: isProtection(row.protection) ? row.protection : null,
        reason_code: text(row.reason_code),
        reason: text(row.reason),
        decided_by: text(row.decided_by) || null,
        decided_at: text(row.decided_at) || null,
        created_at: text(row.created_at) || null,
        summary: parseSummary(row.summary),
      },
    ];
  });
}

function parseDays(raw: unknown): DayRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).map((day) => {
    const record: DayRecord = { day: text(day.day) };
    for (const field of EDITABLE_DAY_FIELDS) record[field] = text(day[field]);
    return record;
  });
}

function parseSide(raw: unknown): PlanSide | null {
  if (!isRecord(raw)) return null;
  return { days: parseDays(raw.days), concepts: stringList(raw.concepts), outcome_codes: stringList(raw.outcome_codes) };
}

function parseFigures(raw: unknown): PeriodFigures {
  const r = isRecord(raw) ? raw : {};
  return {
    periods: numberOrNull(r.periods),
    teaching_minutes: numberOrNull(r.teaching_minutes),
    days_in_plan: numberOrNull(r.days_in_plan),
    curriculum_hours: numberOrNull(r.curriculum_hours),
  };
}

function parseDayDiffs(raw: unknown): DayDiff[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): DayDiff[] => {
    if (!isRecord(entry) || !isDayStatus(entry.status)) return [];
    const fields: Record<string, FieldChange> = {};
    if (isRecord(entry.fields)) {
      for (const [name, change] of Object.entries(entry.fields)) {
        if (isRecord(change)) fields[name] = { before: text(change.before), after: text(change.after) };
      }
    }
    return [{ day: count(entry.day), status: entry.status, fields }];
  });
}

export function parseRevisionDetail(raw: unknown): RevisionDetail | null {
  if (!isRecord(raw) || typeof raw.id !== 'number' || !isRevisionStatus(raw.status)) return null;
  const diff = isRecord(raw.diff) ? raw.diff : {};
  const concepts = isRecord(diff.concepts) ? diff.concepts : {};
  const outcomes = isRecord(diff.outcomes) ? diff.outcomes : {};
  const periods = isRecord(diff.periods) ? diff.periods : {};
  const empty: PlanSide = { days: [], concepts: [], outcome_codes: [] };
  return {
    id: raw.id,
    lesson_plan_id: numberOrNull(raw.lesson_plan_id),
    revision_no: count(raw.revision_no),
    status: raw.status,
    protection: isProtection(raw.protection) ? raw.protection : null,
    reason: text(raw.reason),
    reason_code: text(raw.reason_code),
    previous: parseSide(raw.previous_plan) ?? empty,
    proposed: parseSide(raw.proposed_plan) ?? empty,
    edited: parseSide(raw.edited_plan),
    days: parseDayDiffs(diff.days),
    concepts_added: stringList(concepts.added),
    concepts_removed: stringList(concepts.removed),
    outcomes_added: stringList(outcomes.added),
    outcomes_removed: stringList(outcomes.removed),
    periods_before: parseFigures(periods.before),
    periods_after: parseFigures(periods.after),
    periods_changed: periods.changed === true,
    summary: parseSummary(diff.summary),
    history: Array.isArray(raw.history)
      ? raw.history.filter(isRecord).map((e) => ({
          event: text(e.event),
          user_id: text(e.user_id) || null,
          note: text(e.note),
          created_at: text(e.created_at) || null,
        }))
      : [],
    plan_changed_since: raw.plan_changed_since === true,
  };
}

/** How a failed call is told to the teacher: 503 = database update not applied, 409 = conflict or already decided. */
export function classifyRevisionError(httpStatus: number, code: string | null): RevisionErrorKind {
  if (httpStatus === 503) return 'unavailable';
  if (httpStatus === 409 && code === 'conflict') return 'conflict';
  if (httpStatus === 409 && code === 'not_pending') return 'not_pending';
  return 'failed';
}

export function revisionErrorMessage(kind: RevisionErrorKind, serverMessage: string | null): string {
  switch (kind) {
    case 'unavailable':
      return 'Suggested revisions are not available yet.';
    case 'conflict':
      return 'The lesson plan changed after this suggestion was made. A new suggestion will be prepared for you.';
    case 'not_pending':
      return 'This suggestion has already been decided.';
    default:
      return serverMessage || 'Something went wrong. Please try again.';
  }
}

export function protectionLabel(protection: Protection | null | undefined): string {
  switch (protection) {
    case 'untouched':
      return 'Generated draft';
    case 'edited':
      return 'Edited by a teacher';
    case 'approved':
      return 'Approved';
    case 'manual':
      return 'Written by hand';
    default:
      return 'Unverified';
  }
}

/** Untouched and edited plans can be approved; approved and hand-written ones need nothing more. */
export function canApprovePlan(protection: Protection | null | undefined): boolean {
  return protection === 'untouched' || protection === 'edited';
}

export function revisionStatusLabel(status: RevisionStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'accepted':
      return 'Accepted';
    case 'rejected':
      return 'Rejected';
    default:
      return 'Replaced by a newer suggestion';
  }
}

export function dayStatusLabel(status: DayStatus): string {
  switch (status) {
    case 'added':
      return 'Added';
    case 'removed':
      return 'Removed';
    case 'changed':
      return 'Changed';
    default:
      return 'Unchanged';
  }
}

export function fieldLabel(field: string): string {
  return (FIELD_LABELS as Record<string, string>)[field] ?? field;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** One line for the list and the dialog header, e.g. "2 days changed, 1 concept added". */
export function describeSummary(summary: RevisionSummary | null): string {
  if (!summary || !summary.changed) return 'No visible changes';
  const parts: string[] = [];
  if (summary.days_changed) parts.push(`${plural(summary.days_changed, 'day', 'days')} changed`);
  if (summary.concepts_added) parts.push(`${plural(summary.concepts_added, 'concept', 'concepts')} added`);
  if (summary.concepts_removed) parts.push(`${plural(summary.concepts_removed, 'concept', 'concepts')} removed`);
  if (summary.outcomes_added) parts.push(`${plural(summary.outcomes_added, 'outcome', 'outcomes')} added`);
  if (summary.outcomes_removed) parts.push(`${plural(summary.outcomes_removed, 'outcome', 'outcomes')} removed`);
  return parts.length ? parts.join(', ') : 'Plan details changed';
}

/** Days worth showing first: everything that is not unchanged, in day order. */
export function changedDays(days: DayDiff[]): DayDiff[] {
  return days.filter((day) => day.status !== 'unchanged').sort((a, b) => a.day - b.day);
}

/**
 * Only the fields a teacher actually changed, shaped for the edit endpoint: { "<day>": { field: text } }.
 * `base` is what the screen started with, `current` what is in the textareas.
 */
export function buildEditPayload(
  base: Record<number, DayRecord>,
  current: Record<number, DayRecord>
): Record<string, Record<string, string>> {
  const payload: Record<string, Record<string, string>> = {};
  for (const [dayKey, fields] of Object.entries(current)) {
    const original = base[Number(dayKey)] ?? {};
    for (const field of EDITABLE_DAY_FIELDS) {
      const next = fields[field];
      if (next !== undefined && next !== (original[field] ?? '')) {
        (payload[dayKey] ??= {})[field] = next;
      }
    }
  }
  return payload;
}

/** Index days by their day number. */
export function indexDays(days: DayRecord[]): Record<number, DayRecord> {
  const index: Record<number, DayRecord> = {};
  for (const day of days) index[Number(day.day)] = day;
  return index;
}
