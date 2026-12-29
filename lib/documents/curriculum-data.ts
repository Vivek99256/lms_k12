/**
 * Curriculum data as the review screen shows it: curricular goals, learning outcomes, source-theme references
 * (with instructional hours) and goal-outcome mappings. Pure types and helpers, no React and no network.
 *
 * Chapters, topics and concepts are NOT part of a curriculum document; they come from the textbook workflow.
 * Nothing here invents a number: a value the server does not have is null and is shown as "not available".
 */

export type Decision = 'approved' | 'rejected' | null;
export type RecordStatus = 'extracted' | 'needs_review';
export type MappingStatus = 'explicitly_mapped' | 'derived_needs_review' | 'manually_mapped' | 'approved' | 'rejected';

export type SourceType = 'extracted' | 'existing' | 'derived' | 'ai_generated' | 'calculated' | 'manual';

interface Reviewable {
  key: string;
  source_type?: SourceType;
  derivation_rule?: string | null;
  original_values?: Record<string, unknown>;
  decision: Decision;
  edited?: boolean;
  review_status: RecordStatus;
  warnings: string[];
}

export interface CurricularGoal extends Reviewable {
  code: string;
  original_code: string;
  description: string;
  page: number | null;
  evidence: string;
  outcome_count: number;
}

export interface SourceTheme extends Reviewable {
  part: string | null;
  number: number | null;
  name: string;
  original_duration_text: string | null;
  original_duration_value: number | null;
  original_duration_unit: 'hours' | 'minutes' | 'periods' | 'unknown' | null;
  instructional_hours: number | null;
  teaching_minutes: number | null;
  source_period_count: number | null;
  required_periods: number | null;
  duration_corrected?: boolean;
  /** 'ai_estimated' = the PDF printed no duration and the AI estimated the periods; it needs review. */
  duration_source?: 'extracted' | 'calculated' | 'manual' | 'ai_estimated' | null;
  page: number | null;
  pages: number[];
  goal_refs: string[];
  competency_refs: string[];
  outcome_count: number;
  kind?: 'theory' | 'practical';
  standard_number?: number | null;
  detail?: { syllabus_text?: string; sections?: Array<{ name?: string; experiments?: string[]; activities?: string[] }> } | null;
  resolved?: ResolvedDuration;
  calculation_note?: string | null;
  period_minutes_used?: number | null;
}

export interface ResolvedDuration {
  periods: number | null;
  minutes: number | null;
  hours: number | null;
  periods_source: 'extracted' | 'calculated' | 'manual' | 'ai_estimated' | 'missing';
  hours_source: 'extracted' | 'calculated' | 'manual' | 'missing';
  status: 'hours' | 'periods' | 'both' | 'missing';
  note: string | null;
  discrepancy: { message?: string; expected_periods?: number | null; stated_periods?: number | null } | null;
  period_minutes: number | null;
}

export type WarningCode = 'goal_without_competencies' | 'goal_without_outcomes' | 'competency_without_outcomes' | 'outcome_without_competency' | 'outcome_without_goal' | 'weak_mapping' | 'unsupported_mapping' | 'incomplete_statement';

/** A proposed correction for one warning. It only changes the review draft when accepted, and never approves the record. */
export type WarningSuggestion =
  | { kind: 'text'; record_key: string; field: 'description'; original: string; suggested: string; changes: string[]; complete: boolean; rationale: string; evidence: string; source: string }
  | {
    kind: 'mapping'; record_key: string; outcome_code: string; outcome: string; evidence: string; current_goal: string | null; current_goal_text?: string; current_score?: number | null;
    suggested_goal: string | null; suggested_goal_text?: string; rationale: string; alternatives: Array<{ goal: string; text: string; score: number; aim: string }>;
    remove_mapping?: string; competency_reference?: string | null; add_mapping?: { goal_code: string; lo_key: string; competency_reference: string | null }; source: string;
  }
  | { kind: 'link'; record_key: string; outcome_code: string; outcome: string; evidence: string; competency_code: string; competency_text: string; rationale: string; add_link: { competency_code: string; lo_key: string }; source: string };

export interface ValidationWarning {
  /** code|key: stable, so a dismissal and its remark survive a reload. */
  id: string;
  code: WarningCode;
  severity: 'warning';
  record_type: 'goal' | 'competency' | 'outcome' | 'mapping';
  key: string;
  /** The record the warning is about (for a mapping warning, its learning outcome). */
  record_key: string;
  label: string;
  message: string;
  description: string;
  page: number | null;
  evidence: string;
  evidence_context: string;
  unit: string;
  suggestion?: WarningSuggestion;
  dismissed?: { remark: string; at?: string; by?: number | null };
}

export const WARNING_TITLE: Record<WarningCode, string> = {
  goal_without_competencies: 'Goals without competencies',
  goal_without_outcomes: 'Goals without learning outcomes',
  competency_without_outcomes: 'Competencies without learning outcomes',
  outcome_without_competency: 'Learning outcomes without a competency',
  outcome_without_goal: 'Learning outcomes without a goal',
  weak_mapping: 'Weakly supported goal mappings',
  unsupported_mapping: 'Mappings without source text',
  incomplete_statement: 'Statements that may be incomplete',
};

export interface LearningOutcome extends Reviewable {
  /** The exact source phrase this outcome was made from, and the whole unit sentence around it. */
  evidence?: string;
  evidence_context?: string;
  goal_support?: 'strong' | 'weak' | 'inherited' | 'none';
  goal_match?: string;
  theme_key: string;
  code: string;
  code_source: 'system' | 'document';
  description: string;
  page: number | null;
  goal_refs: string[];
  competency_refs: string[];
}

export interface GoalMapping {
  key: string;
  goal_code: string;
  lo_key: string;
  competency_reference: string | null;
  mapping_source: 'explicit_cg_reference' | 'competency_prefix' | 'manual';
  mapping_status: MappingStatus;
  source_type?: SourceType;
  evidence: string;
  decision: Decision;
}

/** A competency under one curricular goal. `defined` is false when a theme cites it but the document never describes it. */
export interface Competency extends Reviewable {
  code: string;
  original_code: string;
  goal_code: string;
  goal_key: string;
  description: string;
  page: number | null;
  evidence: string;
  defined: boolean;
  cited_by_themes: string[];
  outcome_count: number;
}

export type CompetencyLinkStatus = 'explicitly_mapped' | 'manually_mapped' | 'approved' | 'rejected';

export interface CompetencyLink {
  key: string;
  competency_key: string;
  competency_code: string;
  lo_key: string;
  link_source: 'theme_citation' | 'manual';
  link_status: CompetencyLinkStatus;
  source_type?: SourceType;
  evidence: string;
  decision: Decision;
}

export interface ScopeInfo { status: 'not_tagged' | 'choose_standard' | 'single' | 'applied' | 'standard_not_in_pdf'; available: number[]; applied: number | null; message: string | null }

export interface CurriculumData {
  format?: 'competency_based' | 'unit_based';
  scope?: ScopeInfo | null;
  document: { title: string | null; standard_number: number | null; standard_numbers?: number[]; subject_hint: string | null; subject_code: string | null; academic_year_label: string | null; board: string | null };
  source: { pages?: number; file_name?: string };
  goals: CurricularGoal[];
  themes: SourceTheme[];
  outcomes: LearningOutcome[];
  mappings: GoalMapping[];
  competencies: Competency[];
  competency_links: CompetencyLink[];
  validation: {
    missing?: Array<{ code: string; message: string }>; ok: boolean; issues: string[]; notices?: Array<{ kind: string; tone: 'missing' | 'needs_review'; text: string }>; needs_review: number; unmapped_outcomes: number; competency_count?: number; competency_link_count?: number;
    /** Gaps and doubtful records found by the server; they never block approval. */
    warnings?: ValidationWarning[];
    warning_counts?: Record<string, number>;
    warnings_dismissed?: number;
  };
}

export interface CurriculumTotals {
  themes: number;
  with_duration: number;
  without_duration: number;
  hours: number | null;
  minutes: number | null;
  required_periods: number | null;
  period_minutes: number | null;
  partial: boolean;
  source_period_count: number;
  goals: number;
  competencies: number;
  unmapped_competencies: number;
  outcomes_without_competency: number;
  outcomes: number;
  mapped_outcomes: number;
  unmapped_outcomes: number;
  needs_review: number;
  approved: number;
  units?: number;
  theory?: KindTotals;
  practical?: KindTotals;
  practical_period_minutes?: number | null;
  discrepancies?: Array<{ theme_key: string; name: string; message?: string }>;
  by_source?: Partial<Record<SourceType, number>>;
  missing?: Array<{ code: string; message: string }>;
}

export interface KindTotals { units: number; with_duration: number; without_duration: number; periods: number | null; minutes: number | null; hours: number | null; partial: boolean }

export type PlanCategory = 'new' | 'unchanged' | 'updated' | 'conflict' | 'duplicate' | 'pending' | 'pending_needs_review' | 'rejected' | 'rejected_stored' | 'skipped_unstored';

export interface StoragePlan {
  counts: Partial<Record<'goal' | 'competency' | 'competency_link' | 'theme' | 'outcome' | 'mapping', Partial<Record<PlanCategory, number>>>>;
  items: Partial<Record<'goal' | 'competency' | 'competency_link' | 'theme' | 'outcome' | 'mapping', Record<string, { category: PlanCategory; diff?: Record<string, [unknown, unknown]> }>>>;
  unmapped_outcomes: number;
  will_write: number;
  can_apply: boolean;
}

export interface CurriculumTargetChoice {
  ok: boolean;
  errors: string[];
  standard: { id: number; name: string } | null;
  subject: { id: number; name: string } | null;
  syear: number | null;
  academic_year: string | null;
  standard_candidates: Array<{ id: number; name: string }>;
  subject_candidates: Array<{ id: number; name: string; match: 'exact' | 'partial' | 'none' }>;
}

export interface CurriculumReviewView {
  data: CurriculumData;
  review: { decided: number; updated_at: string | null };
  target: CurriculumTargetChoice;
  planning: { minutes: number | null; source: 'manual' | 'school_period_settings' | 'not_configured'; practical_minutes?: number | null; practical_source?: 'manual' | 'same_as_theory' | 'not_configured' };
  totals: CurriculumTotals;
  plan: StoragePlan | null;
  plan_error: string | null;
  ai?: AiInfo;
}

export interface AiInfo {
  missing: { goals: boolean; competencies: boolean; outcomes: boolean };
  any_missing: boolean;
  has_saved: boolean;
  needs_standard: boolean;
  generated_at: string | null;
  model: string | null;
  dropped: Record<string, number> | null;
  /** The automatic run after extraction: what happened, so a failure can be retried by hand. */
  auto?: { status: string; message: string | null; at: string } | null;
  rebuild?: { at: string; before: { goals: number; competencies: number; outcomes: number }; after: { goals: number; competencies: number; outcomes: number }; outcomes: { same_key: number; carried_over: number; only_before: number; only_before_pdf_stated: number; new_in_rebuild: number }; decisions_without_record: string[] } | null;
}

export type AiStatus = 'generated' | 'cached' | 'nothing_missing' | 'insufficient_content' | 'unavailable' | 'failed' | 'choose_standard' | 'in_progress' | 'rate_limited';

// ------------------------------------------------------------------ duration and periods

/** Teaching minutes from hours; null when the hours are unknown. Never a default. */
export function minutesFromHours(hours: number | null | undefined): number | null {
  return typeof hours === 'number' && Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : null;
}

/** Whole periods needed for the minutes; null (not configured) when either value is missing or not positive. */
export function requiredPeriods(minutes: number | null | undefined, periodMinutes: number | null | undefined): number | null {
  if (!minutes || minutes <= 0 || !periodMinutes || periodMinutes <= 0) return null;
  return Math.ceil(minutes / periodMinutes);
}

/** "6 h", "4.5 h"; "–" when unknown (never 0). */
export function hoursText(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return '–';
  return `${Number.isInteger(hours) ? hours : hours.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} h`;
}

export function minutesText(minutes: number | null | undefined): string {
  return minutes === null || minutes === undefined ? '–' : `${minutes.toLocaleString('en-IN')} min`;
}

/** Periods, or an explicit "Not configured" when no period length is set; a partial total is marked as such. */
export function periodsText(periods: number | null | undefined, periodMinutes: number | null | undefined, partial = false): string {
  if (!periodMinutes) return 'Not configured';
  if (periods === null || periods === undefined) return '–';
  return partial ? `${periods}+ (partial)` : String(periods);
}

/** Recalculate every theme's periods and the totals for a period length, without asking the server. */
export function recalculate(themes: SourceTheme[], periodMinutes: number | null): { themes: SourceTheme[]; total: number | null } {
  const next = themes.map((t) => ({ ...t, required_periods: requiredPeriods(t.teaching_minutes, periodMinutes) }));
  const withMinutes = next.filter((t) => t.teaching_minutes !== null);
  const total = periodMinutes && withMinutes.length > 0 ? withMinutes.reduce((s, t) => s + (t.required_periods ?? 0), 0) : null;
  return { themes: next, total };
}

// ------------------------------------------------------------------ labels

export const STATUS_LABEL: Record<string, string> = {
  ai_needs_review: 'AI generated – needs review',
  extracted: 'Read from the PDF',
  needs_review: 'Needs review',
  approved: 'Approved',
  rejected: 'Rejected',
  explicitly_mapped: 'Explicitly mapped',
  derived_needs_review: 'Derived – needs review',
  manually_mapped: 'Manually mapped',
  unmapped: 'Unmapped',
};

export const CATEGORY_LABEL: Record<PlanCategory, string> = {
  new: 'New',
  unchanged: 'Unchanged',
  updated: 'Updated',
  conflict: 'Conflict',
  duplicate: 'Duplicate',
  pending: 'Not decided',
  pending_needs_review: 'Needs review',
  rejected: 'Rejected',
  rejected_stored: 'Rejected (stored earlier)',
  skipped_unstored: 'Waiting for goal or outcome',
};

/** What a record shows as its status: the reviewer's decision wins over how it was read. */
export function recordStatus(r: { decision: Decision; review_status: RecordStatus }): 'approved' | 'rejected' | 'needs_review' | 'extracted' {
  if (r.decision) return r.decision;
  return r.review_status;
}

/** The status a link or mapping pill shows: a person's decision, else "AI generated – needs review" for an AI record, else the stored status. */
export function linkStatusOf(m: { decision: Decision; source_type?: SourceType; mapping_status?: string; link_status?: string }): string {
  if (m.decision) return m.decision;
  if (m.source_type === 'ai_generated') return 'ai_needs_review';
  return m.mapping_status ?? m.link_status ?? 'unmapped';
}

export function mappingLabel(m: Pick<GoalMapping, 'mapping_status' | 'decision' | 'source_type'> | null): string {
  if (!m) return STATUS_LABEL.unmapped;
  if (m.decision === null && m.source_type === 'ai_generated') return STATUS_LABEL.ai_needs_review;
  if (m.decision === 'rejected') return STATUS_LABEL.rejected;
  if (m.decision === 'approved') return STATUS_LABEL.approved;
  return STATUS_LABEL[m.mapping_status] ?? m.mapping_status;
}

// ------------------------------------------------------------------ grouping and filters

export function mappingsByOutcome(mappings: GoalMapping[]): Map<string, GoalMapping[]> {
  const out = new Map<string, GoalMapping[]>();
  for (const m of mappings) {
    if (m.decision === 'rejected') continue;
    out.set(m.lo_key, [...(out.get(m.lo_key) ?? []), m]);
  }
  return out;
}

export function outcomesByGoal(mappings: GoalMapping[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of mappings) {
    if (m.decision === 'rejected') continue;
    out.set(m.goal_code, [...(out.get(m.goal_code) ?? []), m.lo_key]);
  }
  return out;
}

export interface OutcomeFilter {
  goal?: string;
  themeKey?: string;
  part?: string;
  mapping?: 'mapped' | 'unmapped' | 'needs_review' | '';
  review?: 'approved' | 'rejected' | 'needs_review' | 'extracted' | 'undecided' | '';
  text?: string;
}

export function filterOutcomes(data: Pick<CurriculumData, 'outcomes' | 'themes' | 'mappings'>, f: OutcomeFilter): LearningOutcome[] {
  const byOutcome = mappingsByOutcome(data.mappings);
  const themes = new Map(data.themes.map((t) => [t.key, t]));
  const needle = (f.text ?? '').trim().toLowerCase();
  return data.outcomes.filter((o) => {
    const maps = byOutcome.get(o.key) ?? [];
    const theme = themes.get(o.theme_key);
    if (f.goal && !maps.some((m) => m.goal_code === f.goal)) return false;
    if (f.themeKey && o.theme_key !== f.themeKey) return false;
    if (f.part && (theme?.part ?? '') !== f.part) return false;
    if (f.mapping === 'mapped' && maps.length === 0) return false;
    if (f.mapping === 'unmapped' && maps.length > 0) return false;
    if (f.mapping === 'needs_review' && !maps.some((m) => m.mapping_status === 'derived_needs_review' && m.decision === null)) return false;
    if (f.review === 'undecided' && o.decision !== null) return false;
    if (f.review && f.review !== 'undecided' && recordStatus(o) !== f.review) return false;
    if (needle && !`${o.description} ${o.code}`.toLowerCase().includes(needle)) return false;
    return true;
  });
}

export function themeLabel(t: Pick<SourceTheme, 'part' | 'number' | 'name'>): string {
  return `${t.part ? `${t.part} · ` : ''}${t.number !== null ? `${t.number}. ` : ''}${t.name}`;
}

// ------------------------------------------------------------------ decisions

/** The decisions that "approve selected" / "approve validated" would send: only records not already decided. */
export function decisionsFor(keys: string[], decision: 'approved' | 'rejected' | 'pending'): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, decision]));
}

/** Keys of records read without a flag and not yet decided: what "approve validated records" covers. */
export function validatedKeys(data: Pick<CurriculumData, 'goals' | 'themes' | 'outcomes'> & { competencies?: Competency[] }): string[] {
  return [...data.goals, ...(data.competencies ?? []), ...data.themes, ...data.outcomes].filter((r) => r.review_status === 'extracted' && r.decision === null).map((r) => r.key);
}

/** Records the reviewer has not decided yet. */
export function undecidedCount(data: Pick<CurriculumData, 'goals' | 'themes' | 'outcomes'> & { competencies?: Competency[] }): number {
  return [...data.goals, ...(data.competencies ?? []), ...data.themes, ...data.outcomes].filter((r) => r.decision === null).length;
}

/** Message after storing, from the server's own counts. */
export function storedMessage(plan: StoragePlan | null): string {
  if (!plan) return 'Curriculum data stored.';
  const n = (kind: 'goal' | 'theme' | 'outcome' | 'mapping') => (plan.counts[kind]?.new ?? 0) + (plan.counts[kind]?.updated ?? 0);
  return `Stored ${n('goal')} goals, ${n('theme')} source themes, ${n('outcome')} learning outcomes and ${n('mapping')} mappings.`;
}

// ------------------------------------------------------------------ goal -> competency -> outcome hierarchy

export interface HierarchyCompetency {
  competency: Competency;
  outcomes: LearningOutcome[];
  links: CompetencyLink[];
}

export interface HierarchyGoal {
  goal: CurricularGoal;
  competencies: HierarchyCompetency[];
  /** Distinct outcomes under this goal's competencies (an outcome linked to two competencies counts once). */
  uniqueOutcomes: number;
  approvedLinks: number;
  pendingLinks: number;
}

export interface Hierarchy {
  goals: HierarchyGoal[];
  /** Competencies whose parent goal is not a listed goal. */
  orphanCompetencies: Competency[];
  unmappedCompetencies: Competency[];
  outcomesWithoutCompetency: LearningOutcome[];
}

/** Live (not rejected) links count; a link is approved when the reviewer approved it or it was mapped by hand. */
export function isApprovedLink(l: CompetencyLink): boolean {
  return l.decision === 'approved' || (l.decision === null && l.link_status === 'manually_mapped');
}

/** Builds the expandable tree from what the server returned; nothing is inferred or invented here. */
export function buildHierarchy(data: Pick<CurriculumData, 'goals' | 'competencies' | 'competency_links' | 'outcomes'> & { mappings?: GoalMapping[] }): Hierarchy {
  const outcomes = new Map(data.outcomes.map((o) => [o.key, o]));
  const live = data.competency_links.filter((l) => l.decision !== 'rejected');
  const byComp = new Map<string, CompetencyLink[]>();
  for (const l of live) byComp.set(l.competency_key, [...(byComp.get(l.competency_key) ?? []), l]);
  const visible = data.competencies.filter((c) => c.decision !== 'rejected');
  const goalCodes = new Set(data.goals.map((g) => g.code));

  // An outcome has its own goal mapping, so one competency can sit under several goals through different outcomes.
  // Without mappings (older data) a competency keeps all its outcomes under its parent goal.
  const goalsOfLo = new Map<string, Set<string>>();
  for (const m of data.mappings ?? []) {
    if (m.decision === 'rejected') continue;
    goalsOfLo.set(m.lo_key, new Set([...(goalsOfLo.get(m.lo_key) ?? []), m.goal_code]));
  }
  const underGoal = (goalCode: string, competency: Competency, loKey: string): boolean => {
    const mapped = goalsOfLo.get(loKey);
    return data.mappings === undefined || !mapped ? competency.goal_code === goalCode : mapped.has(goalCode);
  };

  const goals: HierarchyGoal[] = data.goals.map((goal) => {
    const comps: HierarchyCompetency[] = [];
    for (const competency of visible) {
      const all = byComp.get(competency.key) ?? [];
      const links = all.filter((l) => underGoal(goal.code, competency, l.lo_key));
      if (competency.goal_code !== goal.code && links.length === 0) continue;
      const los = [...new Map(links.map((l) => [l.lo_key, outcomes.get(l.lo_key)])).values()].filter((o): o is LearningOutcome => Boolean(o));
      comps.push({ competency, outcomes: los, links });
    }
    const keys = new Set(comps.flatMap((c) => c.outcomes.map((o) => o.key)));
    const links = comps.flatMap((c) => c.links);
    return { goal, competencies: comps, uniqueOutcomes: keys.size, approvedLinks: links.filter(isApprovedLink).length, pendingLinks: links.filter((l) => !isApprovedLink(l)).length };
  });
  const linked = new Set(live.map((l) => l.lo_key));
  return {
    goals,
    orphanCompetencies: visible.filter((c) => !goalCodes.has(c.goal_code)),
    unmappedCompetencies: visible.filter((c) => (byComp.get(c.key) ?? []).length === 0),
    outcomesWithoutCompetency: data.outcomes.filter((o) => o.decision !== 'rejected' && !linked.has(o.key)),
  };
}

/** The part of a review patch a warning correction can produce (structurally a subset of CurriculumReviewPatch). */
export interface WarningPatch {
  edits?: Record<string, Record<string, string>>;
  added_mappings?: Array<{ goal_code: string; lo_key: string; competency_reference?: string | null }>;
  removed_mappings?: string[];
  added_competency_links?: Array<{ competency_code: string; lo_key: string }>;
}

/**
 * The draft change that accepting a warning's suggestion makes. `override` carries the reviewer's own wording (text) or
 * chosen goal code (mapping). It only edits the review draft: the record is not approved and nothing is stored.
 */
export function warningAcceptPatch(w: ValidationWarning, override?: { text?: string; goal?: string }): WarningPatch | null {
  const s = w.suggestion;
  // A suggestion that does not name this warning's own record is never applied (guards against mixed-up cards).
  if (!s || s.record_key !== w.record_key) return null;
  if (s.kind === 'text') {
    const text = (override?.text ?? s.suggested).trim();
    return text && text !== s.original ? { edits: { [s.record_key]: { description: text } } } : null;
  }
  if (s.kind === 'link') return { added_competency_links: [s.add_link] };
  const goal = override?.goal ?? s.suggested_goal;
  if (!goal || goal === s.current_goal) return null;
  const patch: WarningPatch = { added_mappings: [{ goal_code: goal, lo_key: s.record_key, competency_reference: s.competency_reference ?? s.add_mapping?.competency_reference ?? null }] };
  // The outcome moves off its current goal; the key is rebuilt when an older server did not send it.
  const remove = s.remove_mapping ?? (s.current_goal ? `map:${s.current_goal}|${s.record_key}` : undefined);
  if (remove) patch.removed_mappings = [remove];
  return patch;
}

/** Several warning patches as one, so a bulk accept is a single save and one recompute. */
export function mergeWarningPatches(patches: Array<WarningPatch | null>): WarningPatch {
  const out: WarningPatch = {};
  for (const p of patches) {
    if (!p) continue;
    if (p.edits) out.edits = { ...out.edits, ...p.edits };
    if (p.added_mappings) out.added_mappings = [...(out.added_mappings ?? []), ...p.added_mappings];
    if (p.removed_mappings) out.removed_mappings = [...(out.removed_mappings ?? []), ...p.removed_mappings];
    if (p.added_competency_links) out.added_competency_links = [...(out.added_competency_links ?? []), ...p.added_competency_links];
  }
  return out;
}

/** The tab a warning's record is shown in. */
export function warningTab(w: Pick<ValidationWarning, 'record_type'>): 'goals' | 'competencies' | 'outcomes' {
  return w.record_type === 'goal' ? 'goals' : w.record_type === 'competency' ? 'competencies' : 'outcomes';
}

/**
 * Where the review stands against what is actually stored (the server compares each approved record with its database row):
 * `apply` when at least one approved insert, update or rejection of a stored record is waiting, `saved` when everything stored
 * matches and nothing awaits a decision, otherwise `waiting` (unapproved or conflicting records remain, nothing to store yet).
 */
export function storageState(plan: StoragePlan | null | undefined): 'apply' | 'saved' | 'waiting' {
  if (!plan) return 'waiting';
  if (plan.can_apply) return 'apply';
  let unchanged = 0;
  for (const byCat of Object.values(plan.counts)) {
    for (const [cat, n] of Object.entries(byCat ?? {})) {
      if (cat === 'unchanged') unchanged += n ?? 0;
      else if (['new', 'updated', 'conflict', 'pending', 'pending_needs_review', 'duplicate', 'rejected_stored'].includes(cat) && (n ?? 0) > 0) return 'waiting';
    }
  }
  return unchanged > 0 ? 'saved' : 'waiting';
}
