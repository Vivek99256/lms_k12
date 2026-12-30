import type { DraftDetail, Issue, Validation } from './types';

/** What the validation dashboard shows, kept free of React so it can be tested. No score is computed: counts say what was found. */

export type IssueState = 'open' | 'acknowledged' | 'fixed';

export interface IssueFilter {
  severity: '' | Issue['severity'];
  category: string;
  scene: string;
  concept: string;
  state: '' | IssueState;
}

export const NO_FILTER: IssueFilter = { severity: '', category: '', scene: '', concept: '', state: '' };

export const issueState = (issue: Issue): 'open' | 'acknowledged' => (issue.acknowledgement ? 'acknowledged' : 'open');

/** Current findings, or with the state "fixed" those of the previous run that are gone. */
export function filterIssues(validation: Validation, filter: IssueFilter): Issue[] {
  const from = filter.state === 'fixed' ? validation.fixed : validation.issues;
  return from.filter((issue) =>
    (!filter.severity || issue.severity === filter.severity)
    && (!filter.category || issue.category === filter.category)
    && (!filter.scene || issue.scene_id === filter.scene)
    && (!filter.concept || String(issue.concept?.id) === filter.concept)
    && (!filter.state || filter.state === 'fixed' || issueState(issue) === filter.state));
}

export const openWarnings = (validation: Validation | null): Issue[] =>
  validation?.issues.filter((issue) => issue.severity === 'warning' && !issue.acknowledgement) ?? [];

/** A result counts only while it describes the draft as it is now. */
export const isCurrent = (validation: Validation | null): validation is Validation => validation !== null && validation.stale === null;

export const STALE_REASON = {
  content: 'The draft changed after this check ran.',
  source: 'The chapter data changed after this check ran.',
  validator: 'The validation rules changed after this check ran.',
} as const;

const inCategory = (validation: Validation, category: string) => validation.issues.filter((issue) => issue.category === category);

function readiness(validation: Validation, category: string): string {
  const found = inCategory(validation, category);
  const errors = found.filter((issue) => issue.severity === 'error').length;
  const warnings = found.filter((issue) => issue.severity === 'warning').length;
  if (errors) return `${errors} to fix`;
  if (warnings) return `${warnings} to check`;
  return 'Nothing found';
}

export interface Card {
  label: string;
  value: string;
}

export function dashboardCards(detail: DraftDetail, clock: (seconds: number) => string): Card[] {
  const { validation, draft } = detail;
  if (!validation) return [];
  const { counts, summary } = validation;
  const open = openWarnings(validation).length;
  const review = !isCurrent(validation) ? 'Run validation again'
    : counts.error ? 'Blocked by errors'
      : draft.status === 'approved' ? 'Approved'
        : open ? `${open} warnings to acknowledge` : 'No open items';
  return [
    { label: 'Blocking errors', value: String(counts.error) },
    { label: 'Warnings', value: `${counts.warning} (${counts.warning - open} acknowledged)` },
    { label: 'Checks passed', value: String(counts.passed) },
    { label: 'Concept coverage', value: `${summary.concepts.explained} of ${summary.concepts.total}` },
    { label: 'Scenes included', value: `${summary.scenes.enabled} of ${summary.scenes.total}` },
    { label: 'Estimated duration', value: clock(summary.estimated_seconds) },
    { label: 'Chapter source data', value: { READY: 'Ready', PARTIAL: 'Partial', NOT_READY: 'Not ready' }[summary.source_data.class] },
    { label: 'Pictures', value: readiness(validation, 'asset') },
    { label: 'Language', value: readiness(validation, 'language') },
    { label: 'Review readiness', value: review },
  ];
}

/** The id of the form control that holds a finding's field. */
export function fieldId(field: string | null): string | null {
  if (!field) return null;
  if (field.startsWith('visual.')) return field === 'visual.template' ? 'scene-template' : `visual-${field.slice(7)}`;
  const named: Record<string, string> = { duration_seconds: 'scene-duration', asset: 'scene-picture', concept_ids: 'scene-concepts' };
  return named[field] ?? `scene-${field}`;
}
