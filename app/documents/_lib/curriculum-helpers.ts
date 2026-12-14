import type { PdfExtractionSummary } from './idms-api';

/**
 * Where a curriculum document is in its life, as the Curriculum tab shows it. The server derives this from
 * values it already has (extraction status and stage, curriculum_status, document status) - it is not a new
 * state machine - and the labels below only translate it.
 */
export type CurriculumStage =
  | 'pending'
  | 'extracting_text'
  | 'running_ocr'
  | 'validating'
  | 'awaiting_review'
  | 'storing_data'
  | 'completed'
  | 'failed';

export interface CurriculumChapterCounts {
  detected: number | null;
  matched: number | null;
  stored: number | null;
  pending: number | null;
  failed: number | null;
}

export interface CurriculumRow {
  id: number;
  title: string;
  file_name: string;
  size: number;
  uploaded_at: string | null;
  academic_year: string | null;
  standard: string | number | null;
  subject: string | null;
  processing_status: string;
  processing_error: string | null;
  stage: CurriculumStage;
  curriculum_status:
    | 'detected'
    | 'needs_attention'
    | 'structure_failed'
    | 'storing'
    | 'stored'
    | 'store_failed'
    | null;
  extraction: PdfExtractionSummary | null;
  chapters: CurriculumChapterCounts;
  textbook: 'pending' | 'partial' | 'available' | null;
  error: string | null;
  duplicate_of: number | null;
}

export const CURRICULUM_STAGE_LABEL: Record<CurriculumStage, string> = {
  pending: 'Pending',
  extracting_text: 'Extracting text',
  running_ocr: 'Running OCR',
  validating: 'Validating',
  awaiting_review: 'Awaiting review',
  storing_data: 'Storing data',
  completed: 'Completed',
  failed: 'Failed',
};

export const CURRICULUM_STAGE_BADGE: Record<CurriculumStage, string> = {
  pending: 'bg-slate-100 text-slate-700',
  extracting_text: 'bg-amber-50 text-amber-800',
  running_ocr: 'bg-amber-50 text-amber-800',
  validating: 'bg-amber-50 text-amber-800',
  awaiting_review: 'bg-indigo-50 text-indigo-700',
  storing_data: 'bg-amber-50 text-amber-800',
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
};

/** Stages in which the server is still working, so the list keeps polling. */
export function isCurriculumBusy(stage: CurriculumStage): boolean {
  return stage === 'pending' || stage === 'extracting_text' || stage === 'running_ocr' || stage === 'validating' || stage === 'storing_data';
}

/** A row can be reviewed once the structure is read, and again after a failed store (the structure is kept). */
export function canReviewCurriculum(row: CurriculumRow): boolean {
  return row.stage === 'awaiting_review' || row.curriculum_status === 'store_failed' || row.stage === 'completed';
}

/** Failed extraction -> retry the extraction; failed storing -> review and approve again. */
export function retryKind(row: CurriculumRow): 'extraction' | 'storing' | null {
  if (row.curriculum_status === 'store_failed') return 'storing';
  if (row.stage === 'failed' && row.extraction?.can_retry) return 'extraction';
  return null;
}

/** "–" when the server has no number yet; never a made-up zero. */
export function countText(value: number | null | undefined): string {
  return value === null || value === undefined ? '–' : String(value);
}

/** Pending or failed chapters in one figure for the list, from the server's own counts. */
export function unfinishedChapters(c: CurriculumChapterCounts): number | null {
  if (c.pending === null && c.failed === null) return null;
  return (c.pending ?? 0) + (c.failed ?? 0);
}

export function progressText(row: CurriculumRow): string | null {
  const e = row.extraction;
  if (!e || !isCurriculumBusy(row.stage)) return null;
  if (row.stage === 'storing_data') return 'Saving to the database';
  if (e.total_pages) return `Page ${Math.min(e.processed_pages, e.total_pages)} of ${e.total_pages} · ${e.progress_percent}%`;
  return `${e.progress_percent}%`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export interface CurriculumTarget {
  ok: boolean;
  errors: string[];
  standard: { id: number; name: string; grade_id: number | null } | null;
  subject: { id: number; name: string } | null;
  syear: number | null;
  standard_candidates: Array<{ id: number; name: string }>;
  subject_candidates: Array<{ id: number; name: string; match: 'exact' | 'partial' | 'none' }>;
}

export interface CurriculumReviewChapter {
  sequence: number;
  printed_number: number;
  part: string | null;
  name: string;
  periods: number | null;
  topics: string[];
  competency_codes: string[];
  unknown_codes: string[];
  outcomes: string[];
  pages: number[];
  source: 'table' | 'recovered_row' | 'heading_line';
  warnings: string[];
}

export interface CurriculumPlanItem {
  sequence: number;
  name: string;
  status: 'matched' | 'created' | 'will_create';
  chapter_id: number;
  unit_id: number;
  stored_name: string;
  subject_mismatch?: { stored_subject_id: number; curriculum_subject_id: number; aligned: boolean };
  topics: { created: number; existing: number; skipped: number };
}

export interface CurriculumPlan {
  preview: boolean;
  target: { standard_id: number; standard_name: string; subject_id: number; subject_name: string; syear: number; curriculum_id: number; curriculum_created: boolean };
  extraction_id: number;
  chapters: { detected: number; matched: number; created: number; failed: number; items: CurriculumPlanItem[] };
  units: { reused: number; created: number; filled: number };
  topics: { created: number; existing: number; chapters_skipped: number };
  outcomes: {
    rows_before: number;
    goals_created: number;
    competency_links_expected: number;
    competency_links_existing: number;
    competency_links_created: number;
    competency_links_unresolved: Array<{ chapter: string; code: string; reason: string }>;
    competency_links_missing_on_existing_chapters: Array<{ chapter: string; code: string }>;
    learning_outcomes_existing_rows: number;
    learning_outcomes_created: number;
    learning_outcomes_unmapped: number;
    learning_outcomes_unmapped_detail?: Array<{ chapter: string; competencies: string[]; outcomes: number; pages: number[]; reason: string }>;
  };
  textbook: { status: 'pending' | 'partial' | 'available'; chapters_with_textbook_extraction: number; chapters_with_concepts: number; note: string | null };
  /** Present when the reviewer chose to move existing chapters to this subject: related rows that move with them. */
  alignment?: { dependent_rows: Record<string, number> } | null;
  warnings: string[];
}

export interface CurriculumReview {
  proposal: {
    document: { title: string | null; standard_number: number | null; subject_hint: string | null; academic_year_label: string | null; syear: number | null };
    validation: { chapter_count: number; sequence_complete: boolean; gaps: Array<{ part: string | null; missing_number: number }>; recovered_rows: number; ignored_rows: unknown[]; ok: boolean };
    chapters: CurriculumReviewChapter[];
    goals: Array<{ code: string; description: string }>;
  };
  target: CurriculumTarget;
  plan: CurriculumPlan | null;
  plan_error: string | null;
}

export interface CurriculumChoices {
  standard_id?: number;
  subject_id?: number;
  syear?: number;
  align_subject?: boolean;
  merge_topics?: boolean;
  fill_existing_chapter_outcomes?: boolean;
  accept_gaps?: boolean;
}

/** Query string for the review and approve calls: only choices the reviewer actually made. */
export function choicesQuery(choices: CurriculumChoices): string {
  const q = new URLSearchParams();
  (Object.entries(choices) as Array<[string, number | boolean | undefined]>).forEach(([k, v]) => {
    if (v === undefined || v === false || v === 0) return;
    q.set(k, v === true ? '1' : String(v));
  });
  return q.toString();
}
