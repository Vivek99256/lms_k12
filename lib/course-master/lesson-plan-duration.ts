/**
 * The explainable duration of a chapter's lesson plan (GET|POST /api/lesson-plan-doc/duration).
 * Pure (no fetch, no React) so parsing and wording are testable. The backend calculates; this only reads and words it.
 * Estimated teaching time (what the content needs) and available curriculum time (what the unit allows) are kept apart.
 */

export interface DurationConcept {
  id: number | string | null;
  name: string;
  topic: string;
  minutes: number;
  reason: string;
}

export interface DurationTopic {
  topic: string;
  concepts: number;
  minutes: number;
  activity_minutes: number;
}

export interface SharedUnitChapter {
  chapter_id: number;
  name: string;
  state: string;
  need_minutes: number;
  fixed_minutes: number | null;
  share_minutes: number | null;
}

export interface DurationView {
  available: true;
  chapter: { id: number; name: string };
  counts: { topics: number; concepts: number };
  estimated: {
    total_minutes: number;
    explanation_minutes: number;
    demonstration_minutes: number;
    numerical_practice_minutes: number;
    activity_minutes: number;
    revision_minutes: number;
    assessment_minutes: number;
    stored_study_minutes: number;
    grade: number | null;
  };
  curriculum: {
    unit: string | null;
    unit_minutes: number | null;
    chapter_allocated_minutes: number | null;
    source: string;
    kind: 'mandatory' | 'recommended' | 'allocated' | 'none';
    remaining_recommended_minutes: number | null;
  };
  schedule: {
    period_minutes: number;
    period_minutes_source: string;
    required_periods: number;
    scheduled_minutes: number;
    teaching_days: number | null;
    periods_per_week: number;
    provisional: boolean;
    completion_date: string | null;
    note: string;
  };
  shared_unit: {
    unit_minutes: number;
    need_minutes: number;
    unused_minutes: number;
    shortfall_minutes: number;
    provisional: boolean;
    conflict: boolean;
    mandatory: boolean;
    chapters: SharedUnitChapter[];
  } | null;
  conflicts: { code: string; message: string }[];
  topics: DurationTopic[];
  concepts: DurationConcept[];
  explanation: string[];
}

export type DurationResult = DurationView | { available: false; message: string };

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const rec = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseDuration(raw: unknown): DurationResult | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = rec(raw);
  if (r.available !== true) {
    return r.available === false ? { available: false, message: str(r.message) || 'The duration is not available yet.' } : null;
  }
  const est = rec(r.estimated);
  const cur = rec(r.curriculum);
  const sch = rec(r.schedule);
  const days = rec(sch.teaching_days);
  const shared = r.shared_unit === null || r.shared_unit === undefined ? null : rec(r.shared_unit);
  const kind = str(cur.kind);
  return {
    available: true,
    chapter: { id: num(rec(r.chapter).id), name: str(rec(r.chapter).name) },
    counts: { topics: num(rec(r.counts).topics), concepts: num(rec(r.counts).concepts) },
    estimated: {
      total_minutes: num(est.total_minutes),
      explanation_minutes: num(est.explanation_minutes),
      demonstration_minutes: num(est.demonstration_minutes),
      numerical_practice_minutes: num(est.numerical_practice_minutes),
      activity_minutes: num(est.activity_minutes),
      revision_minutes: num(est.revision_minutes),
      assessment_minutes: num(est.assessment_minutes),
      stored_study_minutes: num(est.stored_study_minutes),
      grade: numOrNull(est.grade),
    },
    curriculum: {
      unit: typeof cur.unit === 'string' ? cur.unit : null,
      unit_minutes: numOrNull(cur.unit_minutes),
      chapter_allocated_minutes: numOrNull(cur.chapter_allocated_minutes),
      source: str(cur.source),
      kind: kind === 'mandatory' || kind === 'recommended' || kind === 'allocated' ? kind : 'none',
      remaining_recommended_minutes: numOrNull(cur.remaining_recommended_minutes),
    },
    schedule: {
      period_minutes: num(sch.period_minutes),
      period_minutes_source: str(sch.period_minutes_source),
      required_periods: num(sch.required_periods),
      scheduled_minutes: num(sch.scheduled_minutes),
      teaching_days: numOrNull(days.teaching_days),
      periods_per_week: num(days.periods_per_week),
      provisional: days.provisional === true,
      completion_date: typeof days.completion_date === 'string' ? days.completion_date : null,
      note: str(days.note),
    },
    shared_unit: shared
      ? {
          unit_minutes: num(shared.unit_minutes),
          need_minutes: num(shared.need_minutes),
          unused_minutes: num(shared.unused_minutes),
          shortfall_minutes: num(shared.shortfall_minutes),
          provisional: shared.provisional === true,
          conflict: shared.conflict === true,
          mandatory: shared.mandatory === true,
          chapters: arr(shared.chapters).map((c) => {
            const o = rec(c);
            return { chapter_id: num(o.chapter_id), name: str(o.name), state: str(o.state), need_minutes: num(o.need_minutes), fixed_minutes: numOrNull(o.fixed_minutes), share_minutes: numOrNull(o.share_minutes) };
          }),
        }
      : null,
    conflicts: arr(r.conflicts).map((c) => ({ code: str(rec(c).code), message: str(rec(c).message) })).filter((c) => c.message !== ''),
    topics: arr(r.topics).map((t) => {
      const o = rec(t);
      return { topic: str(o.topic), concepts: num(o.concepts), minutes: num(o.minutes), activity_minutes: num(o.activity_minutes) };
    }),
    concepts: arr(r.concepts).map((c) => {
      const o = rec(c);
      const id = typeof o.id === 'number' || typeof o.id === 'string' ? o.id : null;
      return { id, name: str(o.name), topic: str(o.topic), minutes: num(o.minutes), reason: str(o.reason) };
    }),
    explanation: arr(r.explanation).filter((l): l is string => typeof l === 'string'),
  };
}

/** 322 -> "5 h 22 min", 45 -> "45 min", 120 -> "2 h". */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const SOURCE_LABELS: Record<string, string> = {
  approved_link: 'Approved curriculum link',
  curriculum_theme_share: 'Share of an approved curriculum theme',
  curriculum_unit_share: 'Share of the matched curriculum unit',
  textbook_declared_periods: 'Periods declared by the textbook',
  content_estimate: 'Estimated from the stored content',
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? (source ? source.replace(/_/g, ' ') : 'Not stored');
}

export function curriculumKindLabel(kind: DurationView['curriculum']['kind']): string {
  switch (kind) {
    case 'mandatory':
      return 'Mandatory duration';
    case 'recommended':
      return 'Recommended duration';
    case 'allocated':
      return 'Allocated duration';
    default:
      return 'No curriculum duration stored';
  }
}

export function chapterStateLabel(state: string): string {
  if (state === 'this_chapter') return 'This chapter';
  if (state === 'unplanned_provisional') return 'Not planned yet (provisional)';
  if (state === 'planned_untouched') return 'Planned, unedited';
  if (state.startsWith('planned_protected')) return 'Planned, protected';
  return state;
}
