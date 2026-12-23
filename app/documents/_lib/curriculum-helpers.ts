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
  | 'partially_stored'
  | 'completed'
  | 'failed';

/** Counts of what a curriculum document yielded. Chapters, topics and concepts are not curriculum data. */
export interface CurriculumDataCounts {
  goals: number | null;
  competencies?: number | null;
  themes: number | null;
  outcomes: number | null;
  hours: number | null;
  unmapped_outcomes: number | null;
  needs_review: number | null;
  stored: { goals: number; themes: number; outcomes: number; mappings: number } | null;
  pending: number | null;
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
    | 'partially_stored'
    | 'store_failed'
    | null;
  extraction: PdfExtractionSummary | null;
  curriculum: CurriculumDataCounts;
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
  partially_stored: 'Partly stored',
  completed: 'Stored',
  failed: 'Failed',
};

export const CURRICULUM_STAGE_BADGE: Record<CurriculumStage, string> = {
  pending: 'bg-slate-100 text-slate-700',
  extracting_text: 'bg-amber-50 text-amber-800',
  running_ocr: 'bg-amber-50 text-amber-800',
  validating: 'bg-amber-50 text-amber-800',
  awaiting_review: 'bg-indigo-50 text-indigo-700',
  storing_data: 'bg-amber-50 text-amber-800',
  partially_stored: 'bg-sky-50 text-sky-800',
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
};

/** Stages in which the server is still working, so the list keeps polling. */
export function isCurriculumBusy(stage: CurriculumStage): boolean {
  return stage === 'pending' || stage === 'extracting_text' || stage === 'running_ocr' || stage === 'validating' || stage === 'storing_data';
}

/** A row can be reviewed once the structure is read, and again after a failed store (the structure is kept). */
export function canReviewCurriculum(row: CurriculumRow): boolean {
  return row.stage === 'awaiting_review' || row.stage === 'partially_stored' || row.curriculum_status === 'store_failed' || row.stage === 'completed';
}

/** Stored curriculum data (all or part): a textbook can be filed under it, since it only needs standard, subject and year. */
export function hasStoredCurriculum(row: CurriculumRow): boolean {
  return row.stage === 'completed' || row.stage === 'partially_stored';
}

/** Failed extraction -> retry the extraction; failed storing -> review and approve again. */
export function retryKind(row: CurriculumRow): 'extraction' | 'storing' | null {
  if (row.curriculum_status === 'store_failed') return 'storing';
  // The text was read but the curriculum data could not be built from it; extracting again rebuilds it from the stored PDF.
  if (row.curriculum_status === 'structure_failed') return 'extraction';
  if (row.stage === 'failed' && row.extraction?.can_retry) return 'extraction';
  return null;
}

/** "–" when the server has no number yet; never a made-up zero. */
export function countText(value: number | null | undefined): string {
  return value === null || value === undefined ? '–' : String(value);
}

/** List columns: an empty count reads as a dash too, so a document with nothing extracted yet does not look like a row of zeros. */
export function listCountText(value: number | null | undefined): string {
  return value ? String(value) : '–';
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

/** What the reviewer chose for standard, subject and year; only choices actually made are sent. */
export interface CurriculumChoices {
  standard_id?: number;
  subject_id?: number;
  syear?: number;
  academic_year?: string;
  period_minutes?: number;
}

/** Query string for the review call: only choices the reviewer actually made. */
export function choicesQuery(choices: CurriculumChoices): string {
  const q = new URLSearchParams();
  (Object.entries(choices) as Array<[string, number | string | undefined]>).forEach(([k, v]) => {
    if (v === undefined || v === 0 || v === '') return;
    q.set(k, String(v));
  });
  return q.toString();
}
