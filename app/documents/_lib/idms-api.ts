'use client';

import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import { choicesQuery } from './curriculum-helpers';
import type { CurriculumChoices, CurriculumRow } from './curriculum-helpers';
import type { AiStatus, CurriculumReviewView, StoragePlan } from '@/lib/documents/curriculum-data';

/** Theme -> textbook chapter suggestions (read only) and the links a person has already decided. */
export interface ChapterSuggestions {
  suggestions: Array<{
    theme_key: string;
    theme_name: string;
    chapter_id: number | string | null;
    chapter_name: string | null;
    score: number;
    confidence: 'approved' | 'high' | 'medium' | 'low' | 'none';
    ambiguous: boolean;
    shared_chapter?: boolean;
    alternatives: Array<{ chapter_id: number | string; chapter_name: string; score: number }>;
  }>;
  unmatched_chapters: Array<{ id: number | string; name: string }>;
  chapters: Array<{ id: number | string; name: string }>;
  links: Record<string, { chapter_id: number | string; chapter_name: string | null; decision: 'approved' | 'rejected' }>;
}

/** Changes a reviewer makes; nothing is written to the curriculum tables until the approved records are applied. */
export interface CurriculumReviewPatch {
  decisions?: Record<string, 'approved' | 'rejected' | 'pending'>;
  edits?: Record<string, Record<string, string | number | null>>;
  added_mappings?: Array<{ goal_code: string; lo_key: string; competency_reference?: string | null }>;
  removed_mappings?: string[];
  added_competency_links?: Array<{ competency_code: string; lo_key: string }>;
  removed_competency_links?: string[];
  target?: { standard_id?: number; subject_id?: number; syear?: number; academic_year?: string };
  period_minutes?: number | null;
  practical_period_minutes?: number | null;
  added_records?: Array<{ kind: 'goal' | 'competency' | 'outcome' | 'theme'; description: string; goal_code?: string; theme_key?: string; theme_kind?: 'theory' | 'practical'; periods?: number; hours?: number; standard_number?: number }>;
  removed_records?: string[];
  bulk?: 'approve_validated';
  /** warning id -> the reviewer's remark (kept open on purpose); null reopens it. */
  dismissed_warnings?: Record<string, string | null>;
}
import type { TextbookReviewEdits } from './textbook-helpers';
import {
  approveResultSchema,
  parseResponse,
  textbookApprovalPlanSchema,
  textbookLimitsSchema,
  storedTreeSchema,
  textbookReviewSchema,
  textbookVersionSchema,
  freshOptionsSchema,
  textbookRowSchema,
} from './textbook-schemas';
import { z } from 'zod';

export interface DocumentPermission {
  type: 'user' | 'role' | 'department';
  id: number;
  view: boolean;
  edit: boolean;
  download: boolean;
  share: boolean;
}

/** A pipeline warning. The pipeline emits bare strings today; objects are accepted too. */
export type DocumentWarning = string | { type?: string; message?: string };

export interface DocumentTag {
  name: string;
  source: 'ai' | 'user';
  status: 'accepted' | 'suggested' | 'rejected';
}

export interface DocumentPagination {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
}

/** One document_history row of entry_type = version. */
export interface DocumentVersion {
  id: number;
  version_number: number;
  storage_path?: string | null;
  checksum_sha256?: string | null;
  size?: number | null;
  change_note?: string | null;
  user_id?: number | null;
  created_at?: string | null;
}

/** One document_history row of entry_type = audit. */
export interface AuditEntry {
  id: number;
  action: string;
  document_id?: number | null;
  user_id?: number | null;
  ip_address?: string | null;
  details?: Record<string, unknown> | null;
  created_at?: string | null;
}

/** Durable PDF engine extraction lifecycle summary (separate from document approval status). */
export type PdfExtractionStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'needs_review'
  | 'partial'
  | 'failed'
  | 'cancelled';

/** Page-range progress of a large textbook (the server reads it in ranges and saves each one). */
export interface ExtractionBatchRange {
  no: number;
  start: number;
  end: number;
  status: 'pending' | 'running' | 'completed' | 'failed';
  attempts: number;
  error: string | null;
}

export interface ExtractionBatchProgress {
  size: number;
  total: number;
  completed: number;
  running: number | null;
  failed: number[];
  retried: number;
  eta_seconds: number | null;
  ranges: ExtractionBatchRange[];
}

export interface PdfExtractionSummary {
  job_uuid: string;
  version_number: number;
  status: PdfExtractionStatus;
  stage: string | null;
  detection_source: 'explicit' | 'auto_detected' | 'manual_override' | string;
  total_pages: number | null;
  processed_pages: number;
  current_page: number | null;
  batch?: ExtractionBatchProgress | null;
  progress_percent: number;
  warning_count: number;
  technical_status: string | null;
  content_verified: boolean;
  integrity_level: string | null;
  has_raw_preview: boolean;
  is_partial: boolean;
  attempts: number;
  max_attempts: number;
  error_code: string | null;
  retryable: boolean;
  can_cancel: boolean;
  can_retry: boolean;
  cancel_requested: boolean;
  failure_reason: string | null;
  language_guess: string[];
  ocr_languages: string[];
  tables_count: number;
  review_regions_count: number;
  review_required_pages: number[];
  not_processed_pages: number[];
  last_heartbeat_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string | null;
  /** Present on status polling responses. */
  pipeline?: 'curriculum' | 'textbook';
  textbook_status?: string | null;
  /** A TextbookStage for textbooks, null otherwise. */
  stage_ui?: string | null;
}

export interface PdfExtractionStatusBatchItem {
  id: number;
  current_version: number;
  document_type: string | null;
  declared_type: 'curriculum' | 'general' | 'textbook' | null;
  processing_status: DocumentItem['processing_status'];
  processing_error: string | null;
  warnings: DocumentWarning[];
  pdf_extraction: PdfExtractionSummary | null;
}

export interface PdfExtractionPreviewPage {
  page_number: number;
  status: string;
  reason?: string | null;
  extraction_method?: string | null;
  selected_source?: string | null;
  extraction_status?: string | null;
  review_required: boolean;
  languages: string[];
  ocr_languages: string[];
  selected_text: string;
  /** That page only, with headings and GFM tables. Null when the Markdown artifact is missing, absent on older extractions. */
  markdown?: string | null;
  text_layer_text?: string | null;
  ocr_text?: string | null;
  tables: Array<{
    id: string | null;
    detection: string | null;
    header_rows: number;
    rows: string[][];
    continued_from?: string | null;
    continues_on?: string | null;
  }>;
  review_regions: Array<{
    id: string | null;
    kind: string | null;
    status: string | null;
    bbox: number[] | null;
    conflicts: Array<{ ocr?: string; textLayer?: string; agreement?: number }>;
    uncertain: Array<{ ocr?: string; confidence?: number }>;
  }>;
  warnings: Array<{ code?: string; message?: string; page?: number }>;
}

export interface PdfExtractionPreview {
  document_id: number;
  title: string;
  original_file_name: string;
  version_number: number;
  schema_version: string | null;
  engine_version: string | null;
  extraction: Partial<PdfExtractionSummary> & { status: string };
  stats: Record<string, unknown>;
  quality: Record<string, unknown>;
  ocr: Record<string, unknown>;
  integrity: {
    level: string;
    fully_verified: boolean;
    reasons: string[];
    review_regions: Array<Record<string, unknown>>;
    unresolved: Array<Record<string, unknown>>;
    not_processed: number[];
    note?: string;
  };
  warnings: Array<{ code?: string; message?: string; page?: number; pages?: number[] }>;
  logical_tables: Array<Record<string, unknown>>;
  paragraph_links: Array<Record<string, unknown>>;
  selected_text: string;
  markdown: string | null;
  pages: PdfExtractionPreviewPage[];
}

export interface DocumentItem {
  id: number;
  title: string;
  original_file_name: string;
  mime_type: string;
  size: number;
  current_version: number;
  document_type: string | null;
  declared_type?: 'curriculum' | 'general' | 'textbook' | 'question_paper' | null;
  category: string | null;
  department_id: number | null;
  department_name: string | null;
  subject: string | null;
  document_date: string | null;
  academic_year: string | null;
  organization: string | null;
  project: string | null;
  lifecycle_status: 'active' | 'expired' | 'archived' | 'filed';
  summary: string | null;
  confidence: number | null;
  people: string[];
  keywords: string[];
  tags: DocumentTag[];
  tag_names: string[];
  owner_id: number;
  owner_name: string | null;
  visibility: 'private' | 'department' | 'organization';
  permissions: DocumentPermission[];
  /**
   * The pipeline status.
   *
   * Typed nullable on purpose even though the column is NOT NULL: the search
   * service selects an explicit column list, and a column left out of it is
   * returned as null rather than omitted. Callers must treat this as possibly
   * absent instead of assuming the model always populated it.
   */
  processing_status: 'pending' | 'processing' | 'ready_for_review' | 'done' | 'failed' | null;
  processing_error: string | null;
  warnings: DocumentWarning[];
  pdf_extraction?: PdfExtractionSummary | null;
  logical_location: {
    root: string;
    department: string;
    document_type: string;
    academic_year: string;
    subject: string;
    path: string;
  };
  snippet?: string;
  /** Set only for documents in the trash; purge_at is when they are deleted for good. */
  deleted_at?: string | null;
  purge_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SearchParseResult {
  raw_query: string;
  keywords: string;
  filters: Record<string, string>;
  chips: Array<{ field: string; label: string; value: string }>;
}

export interface BrowseTreeItem {
  id: number;
  name: string;
  count: number;
  types: Array<{
    name: string;
    count: number;
    years: Array<{ year: string; count: number }>;
  }>;
}

export interface TagCloudItem {
  name: string;
  count: number;
}

/** An API failure that keeps the HTTP status, so callers can decide whether a retry is safe. */
export class ApiError extends Error {
  status: number;
  /** Seconds the server asked us to wait (Retry-After), when it sent one. */
  retryAfter?: number;
  /** Per-key messages from a 422, e.g. textbook chapter key -> reasons. */
  errors?: Record<string, string[]>;
  /** Machine-readable reason from the server envelope, e.g. confirmation_required. */
  code?: string;

  constructor(message: string, status: number, retryAfter?: number, errors?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
    this.errors = errors;
  }
}

/** Keeps only `{ key: string[] }` entries of a server `errors` object. */
export function readErrorMap(value: unknown): Record<string, string[]> | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(value)) {
    if (Array.isArray(v)) out[k] = v.filter((m): m is string => typeof m === 'string');
    else if (typeof v === 'string') out[k] = [v];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function requestApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const session = buildSessionContext();
  const base = session.baseUrl || '';

  const headers = {
    ...createAuthHeaders(session),
    ...(options.headers || {}),
  };

  const response = await fetch(`${base}/api/v1${path}`, {
    ...options,
    headers,
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.status === 0) {
    const err = new ApiError(json.message || `Request failed with code ${response.status}`, response.status, undefined, readErrorMap(json.errors));
    if (typeof json.error_code === 'string') err.code = json.error_code;
    throw err;
  }
  return json as T;
}

/** Runs a request with a time limit so a slow or silent server ends in a clear, retryable error instead of a spinner that never stops. */
async function withTimeout<T>(ms: number, what: string, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await run(ctl.signal);
  } catch (e) {
    if (ctl.signal.aborted) throw new Error(`The server did not answer within ${Math.round(ms / 1000)} seconds while ${what}. Nothing was lost: press Retry.`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Status of a background Concept Intelligence generation run. */
export type TextbookIntelligenceRun = {
  status: 'none' | 'queued' | 'running' | 'cancelling' | 'cancelled' | 'done' | 'partial' | 'failed' | 'blocked';
  message?: string;
  total?: number;
  done?: number;
  generated?: number;
  to_confirm?: number;
  /** Whole-chapter figures, so a run for chosen concepts is never read as the chapter's result. */
  chapter_to_confirm?: number;
  chapter_missing?: number;
  scope?: { chapter_keys?: string[] | null; concept_keys?: string[] | null; force?: boolean };
  failed?: { concept_key: string; concept: string; topic: string; chapter: string; section: string; reason: string }[];
};

/** Which part of a textbook an intelligence action applies to; none given means the whole textbook. */
export type TextbookIntelligenceScope = { chapterKeys?: string[]; topicKeys?: string[]; conceptKeys?: string[] };

export type TextbookRegenerationItem = { ref: string; text: string; fields: Record<string, string>; in_review: boolean; accepted?: boolean };
export type TextbookRegenerationSection = {
  before: number;
  after: number;
  unchanged: number;
  added: TextbookRegenerationItem[];
  kept: { text: string; origin: string }[];
  note?: string;
};
export type TextbookRegenerationConcept = {
  concept_key: string;
  name: string;
  topic: string;
  chapter: string;
  stored: boolean;
  generated_at: string;
  added: number;
  sections: Record<string, TextbookRegenerationSection>;
};
/** Pending before-and-after comparison; nothing in it has been applied. */
export type TextbookRegeneration = { concepts: TextbookRegenerationConcept[]; added_items: number };
export type TextbookRegenerationResult = {
  checked: number;
  with_changes: number;
  no_change: number;
  skipped: number;
  added_items: number;
  proposal: TextbookRegeneration;
  run: TextbookIntelligenceRun | null;
};

export const IdmsApi = {
  async listDocuments(params: Record<string, string | number | undefined> = {}) {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') q.set(k, String(v));
    });
    return requestApi<{ status: number; data: DocumentItem[]; pagination: DocumentPagination }>(`/documents?${q.toString()}`);
  },

  async uploadDocument(
    file: File,
    visibility: string = 'organization',
    declaredType?: 'curriculum' | 'general' | 'textbook',
    options: { parentDocumentId?: number; singleChapterId?: number; standardId?: number; subjectId?: number; syear?: number } = {},
  ) {
    const session = buildSessionContext();
    const base = session.baseUrl || '';
    const form = new FormData();
    form.append('file', file);
    form.append('visibility', visibility);
    // Recorded as what the uploader said; the analysis pipeline behaves the same for every type.
    if (declaredType) form.append('declared_type', declaredType);
    if (options.parentDocumentId) form.append('parent_document_id', String(options.parentDocumentId));
    if (options.singleChapterId) form.append('single_chapter_id', String(options.singleChapterId));
    if (options.standardId) form.append('standard_id', String(options.standardId));
    if (options.subjectId) form.append('subject_id', String(options.subjectId));
    if (options.syear) form.append('syear', String(options.syear));
    if (session.subInstituteId) form.append('sub_institute_id', session.subInstituteId);
    if (session.userId) form.append('user_id', session.userId);

    const headers: Record<string, string> = {};
    if (session.token) headers['Authorization'] = `Bearer ${session.token}`;

    let res: Response;
    try {
      res = await fetch(`${base}/api/v1/documents`, {
        method: 'POST',
        body: form,
        headers,
      });
    } catch {
      throw new ApiError('the server could not be reached. Check your connection and try again', 0);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.status === 0) {
      const retryAfter = Number(res.headers.get('Retry-After')) || undefined;
      if (json.message) throw new ApiError(json.message, res.status, retryAfter);
      const byStatus: Record<number, string> = {
        401: 'your session has expired. Sign in again',
        403: 'you do not have permission to upload documents',
        413: 'the file is larger than the server allows',
        415: 'the server does not accept this file type',
        422: 'the server rejected the file',
        500: 'the server hit an error while saving the file',
        429: 'the server is receiving too many requests right now',
        502: 'the server is temporarily unavailable',
        503: 'the server is temporarily unavailable',
        504: 'the server took too long to answer while saving and analyzing the file',
      };
      throw new ApiError(byStatus[res.status] ?? `the server refused the upload (code ${res.status})`, res.status, retryAfter);
    }
    return json;
  },

  async getDocument(id: number) {
    return requestApi<{ status: number; data: DocumentItem }>(`/documents/${id}`);
  },

  async confirmDocument(id: number, edits: Partial<DocumentItem>) {
    return requestApi<{ status: number; data: DocumentItem }>(`/documents/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(edits),
    });
  },

  /** Soft delete: the backend moves the document to trash and writes an audit entry. */
  async deleteDocument(id: number) {
    return requestApi<{ status: number; message: string }>(`/documents/${id}`, { method: 'DELETE' });
  },

  async listTrash() {
    return requestApi<{ status: number; retention_days: number; data: DocumentItem[] }>(`/trash/documents`);
  },

  async restoreDocument(id: number) {
    return requestApi<{ status: number; message: string; data: DocumentItem }>(`/trash/documents/${id}/restore`, {
      method: 'POST',
    });
  },

  /** Permanent. Only works on a document that is already in the trash. */
  async purgeDocument(id: number) {
    return requestApi<{ status: number; message: string }>(`/trash/documents/${id}`, { method: 'DELETE' });
  },

  async updateTags(id: number, tags: DocumentTag[]) {
    return requestApi<{ status: number; tags: DocumentTag[] }>(`/documents/${id}/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
    });
  },

  async parseSearch(query: string) {
    return requestApi<{ status: number; data: SearchParseResult }>(`/search/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
  },

  async getBrowseTree() {
    return requestApi<{ status: number; data: BrowseTreeItem[] }>(`/browse/tree`);
  },

  async getTags() {
    return requestApi<{ status: number; data: TagCloudItem[] }>(`/tags`);
  },

  async getPreviewUrl(id: number) {
    return requestApi<{ status: number; preview_url: string; mime_type: string }>(`/documents/${id}/preview`);
  },

  async getDownloadUrl(id: number) {
    return requestApi<{ status: number; download_url: string; file_name: string }>(`/documents/${id}/download`);
  },

  async getVersions(id: number) {
    return requestApi<{ status: number; versions: DocumentVersion[] }>(`/documents/${id}/versions`);
  },

  /**
   * Upload a new version of an existing document.
   *
   * FormData is sent without a Content-Type header on purpose: the browser must
   * set it itself, because the multipart boundary is part of the header value
   * and a hand-written one produces a body Laravel cannot parse.
   */
  async addVersion(id: number, file: File, changeNote: string) {
    const session = buildSessionContext();
    const form = new FormData();
    form.append('file', file);
    if (changeNote) form.append('change_note', changeNote);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (session.token) headers.Authorization = `Bearer ${session.token}`;

    const res = await fetch(`${session.baseUrl || ''}/api/v1/documents/${id}/versions`, {
      method: 'POST',
      body: form,
      headers,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.status === 0) throw new Error(json.message || 'Could not add the version.');
    return json as { status: number; message: string; data: DocumentItem };
  },

  async restoreVersion(id: number, versionNumber: number) {
    return requestApi<{ status: number; message: string }>(`/documents/${id}/versions/${versionNumber}/restore`, {
      method: 'POST',
    });
  },

  async getRelated(id: number) {
    return requestApi<{ status: number; related: DocumentItem[] }>(`/documents/${id}/related`);
  },

  async getAuditLogs(documentId?: number) {
    const q = documentId ? `?document_id=${documentId}` : '';
    return requestApi<{ status: number; data: AuditEntry[]; pagination: DocumentPagination }>(`/audit${q}`);
  },

  async getExtractionStatusBatch(ids: number[]) {
    const clean = ids.filter((id) => Number.isInteger(id) && id > 0);
    if (clean.length === 0) return { status: 1, data: {} as Record<string, PdfExtractionStatusBatchItem> };
    return requestApi<{ status: number; data: Record<string, PdfExtractionStatusBatchItem> }>(
      `/documents/extractions/status?ids=${clean.join(',')}`,
    );
  },

  async getExtractionPreview(id: number, version?: number) {
    const q = version ? `?version=${version}` : '';
    return requestApi<{ status: number; data: PdfExtractionPreview }>(`/documents/${id}/extraction${q}`);
  },

  async cancelExtraction(id: number) {
    return requestApi<{ status: number; message: string; data: PdfExtractionSummary | null }>(
      `/documents/${id}/extraction/cancel`,
      { method: 'POST' },
    );
  },

  async retryExtraction(id: number, confirmed = false): Promise<{ status: number; message: string; data: PdfExtractionSummary }> {
    try {
      return await requestApi<{ status: number; message: string; data: PdfExtractionSummary }>(
        `/documents/${id}/extraction/retry${confirmed ? '?confirm=1' : ''}`,
        { method: 'POST' },
      );
    } catch (e) {
      // Review work or stored curriculum exists: ask once, then retry with confirmation. Declining leaves everything as it was.
      if (!confirmed && e instanceof ApiError && e.code === 'confirmation_required' && typeof window !== 'undefined' && window.confirm(e.message)) {
        return IdmsApi.retryExtraction(id, true);
      }
      throw e;
    }
  },

  /** The Curriculum tab: every curriculum document with its extraction and storage counts. */
  async listCurriculum() {
    return requestApi<{ status: number; data: CurriculumRow[]; migration_pending?: boolean }>('/documents/curriculum');
  },

  /** Curricular goals, learning outcomes, source themes, hours and mappings read from the PDF. Writes nothing. */
  async getCurriculumReview(id: number, choices: CurriculumChoices = {}) {
    const q = choicesQuery(choices);
    return requestApi<{ status: number; data: CurriculumReviewView }>(`/documents/${id}/curriculum${q ? `?${q}` : ''}`);
  },

  /** Save approve / reject / edit decisions, mappings, the chosen standard and subject, and the period length. */
  async saveCurriculumReview(id: number, patch: CurriculumReviewPatch) {
    // A request the server never answers must not hold the review's save lock for ever: give up after two minutes.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120_000);
    try {
      return await requestApi<{ status: number; message: string; data: CurriculumReviewView }>(`/documents/${id}/curriculum/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        signal: ctl.signal,
      });
    } catch (e) {
      if (ctl.signal.aborted) throw new Error('The server did not answer within 2 minutes. The change may still have been saved: press Retry, or reopen the review to check.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  },

  /** Suggest the goals, competencies or outcomes the PDF lacks with the Curriculum Intelligence AI module. Saved as review state only. */
  async generateCurriculumAi(id: number, force = false) {
    return requestApi<{ status: number; success: boolean; message: string; generation: { status: AiStatus; message: string; calls?: number }; data: CurriculumReviewView }>(`/documents/${id}/curriculum/generate-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
  },

  /** Estimate periods for units that print no duration. Saved as review state, marked ai_estimated; needs review. */
  async estimateCurriculumHoursAi(id: number, force = false) {
    return requestApi<{ status: number; success: boolean; message: string; generation: { status: string; message: string }; data: CurriculumReviewView }>(`/documents/${id}/curriculum/estimate-hours-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
  },

  /** Optional AI rewrite of one incomplete statement, for when no offline rule can repair it. Saves nothing. */
  async suggestCurriculumStatementAi(id: number, recordKey: string) {
    return requestApi<{ status: number; success: boolean; message: string; suggestion: { status: string; text?: string; message: string } }>(`/documents/${id}/curriculum/suggest-statement-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ record_key: recordKey }),
    });
  },

  /** Textbook chapters each theme may belong to. Read only: nothing is changed. */
  async getChapterSuggestions(id: number) {
    return requestApi<{ status: number; data: ChapterSuggestions }>(`/documents/${id}/curriculum/chapter-suggestions`);
  },

  /** Approve, reject or clear the link between one theme and one textbook chapter. Stores no chapter, topic or concept. */
  async saveChapterLink(id: number, link: {
    theme_key: string;
    chapter_id: number | string | null;
    decision: 'approved' | 'rejected' | 'cleared';
    evidence_type?: 'textbook_note' | 'content_match' | 'manual';
    evidence_note?: string;
    evidence_page?: number;
    share_percent?: number;
  }) {
    return requestApi<{ status: number; message: string; data: { links: ChapterSuggestions['links']; persistent: boolean } }>(`/documents/${id}/curriculum/chapter-links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(link),
    });
  },

  /** Store the approved records: all or nothing, safe to repeat. Creates no chapters, topics or concepts. */
  async approveCurriculum(id: number, choices: CurriculumChoices & { allow_overwrite_edited?: boolean } = {}) {
    const { allow_overwrite_edited, ...rest } = choices;
    const q = choicesQuery(rest);
    return requestApi<{ status: number; message: string; data: { result: { status: string } & StoragePlan } & CurriculumReviewView }>(
      `/documents/${id}/curriculum/approve${q ? `?${q}` : ''}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ allow_overwrite_edited: Boolean(allow_overwrite_edited) }) },
    );
  },

  /** Standalone textbooks uploaded directly without a curriculum document. */
  async listStandaloneTextbooks() {
    const res = await requestApi<{ status: number; data: unknown; migration_pending?: boolean; limits?: unknown }>(
      '/documents/textbooks',
    );
    const limits = textbookLimitsSchema.safeParse(res.limits);
    return {
      status: res.status,
      data: parseResponse(z.array(textbookRowSchema), res.data, 'the textbook list'),
      migrationPending: Boolean(res.migration_pending),
      limits: limits.success ? limits.data : null,
    };
  },

  /** Available standards, mapped subjects, existing chapters, default year and stored curriculums for textbook uploads. */
  async getTextbookTargets(standardId?: number, subjectId?: number) {
    const params = new URLSearchParams();
    if (standardId) params.set('standard_id', String(standardId));
    if (subjectId) params.set('subject_id', String(subjectId));
    const q = params.toString() ? `?${params.toString()}` : '';
    return requestApi<{
      status: number;
      data: {
        standards: Array<{ id: number; name: string }>;
        subjects: Array<{ id: number; name: string }>;
        chapters: Array<{ id: number; name: string }>;
        syear: number | null;
        curriculums: Array<{
          id: number;
          title: string;
          standard_id: number;
          standard_name: string | null;
          subject_id: number;
          subject_name: string | null;
          syear: number | null;
        }>;
      };
    }>(`/documents/textbook/targets${q}`);
  },

  /** Sets standard, subject and year on a standalone textbook and returns the refreshed review. */
  async updateTextbookTarget(textbookId: number, target: { standard_id?: number | null; subject_id?: number | null; syear?: number | null }) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/target`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(target),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /** AI fallback for Concept Intelligence sections the offline rules left empty. Suggestions only: nothing is approved or stored. */
  async fillTextbookIntelligence(textbookId: number, scope: { chapterKeys?: string[]; conceptKeys?: string[]; force?: boolean }) {
    const res = await requestApi<{ status: number; message?: string; data: { result: { status: string; calls: number }; review: unknown } }>(`/documents/${textbookId}/textbook/intelligence/fill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_keys: scope.chapterKeys, concept_keys: scope.conceptKeys, force: scope.force }),
    });
    return { status: res.status, message: res.message, result: res.data.result, review: parseResponse(textbookReviewSchema, res.data.review, 'the textbook review') };
  },

  /** Queues the AI fallback for the missing sections in batches (background). Returns the run status at once. */
  async startTextbookIntelligenceRun(textbookId: number, scope: TextbookIntelligenceScope & { retryFailed?: boolean }) {
    const res = await requestApi<{ status: number; message?: string; data: { run: TextbookIntelligenceRun } }>(`/documents/${textbookId}/textbook/intelligence/fill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_keys: scope.chapterKeys, topic_keys: scope.topicKeys, concept_keys: scope.conceptKeys, background: true, retry_failed: scope.retryFailed }),
    });
    return res.data.run;
  },

  /** Stops a queued or running generation. */
  async cancelTextbookIntelligenceRun(textbookId: number) {
    const res = await requestApi<{ status: number; data: { run: TextbookIntelligenceRun } }>(`/documents/${textbookId}/textbook/intelligence/cancel`, { method: 'POST' });
    return res.data.run;
  },
  /** Progress, failed sections and reasons of the last generation run. */
  async getTextbookIntelligenceRun(textbookId: number) {
    const res = await requestApi<{ status: number; data: { run: TextbookIntelligenceRun } }>(`/documents/${textbookId}/textbook/intelligence/status`);
    return res.data.run;
  },

  /** Adds a concept by hand to a topic. It starts unapproved; the returned review has the new concept and fresh completeness. */
  async addTextbookConcept(textbookId: number, body: { chapter_key: string; topic_key: string; name: string; description?: string; definition?: string; evidence?: string }) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/concepts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /** Adds a topic by hand to a chapter (a heading the reader missed). It starts unapproved; nothing stored changes. */
  async addTextbookTopic(textbookId: number, body: { chapter_key: string; name: string; page?: number; evidence?: string }) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/topics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /** The reviewer confirms every suggested ("to confirm") Concept Intelligence item of the chosen concepts. Stores nothing. */
  async confirmTextbookIntelligence(textbookId: number, scope: TextbookIntelligenceScope) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/intelligence/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_keys: scope.chapterKeys, topic_keys: scope.topicKeys, concept_keys: scope.conceptKeys }),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /**
   * Derives the chosen concepts' intelligence again from the extracted text and curriculum mapping, offline, and returns what would be
   * new next to what exists. Nothing is applied. `fillMissing` also queues the AI fallback for sections still empty afterwards.
   */
  async regenerateTextbookIntelligence(textbookId: number, scope: TextbookIntelligenceScope & { fillMissing?: boolean }) {
    const res = await requestApi<{ status: number; message?: string; data: TextbookRegenerationResult }>(`/documents/${textbookId}/textbook/intelligence/regenerate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_keys: scope.chapterKeys, topic_keys: scope.topicKeys, concept_keys: scope.conceptKeys, fill_missing: scope.fillMissing }),
    });
    return { message: res.message, ...res.data };
  },

  /** The comparison that is waiting for a decision. */
  async getTextbookRegeneration(textbookId: number) {
    const res = await requestApi<{ status: number; data: TextbookRegeneration }>(`/documents/${textbookId}/textbook/intelligence/regeneration`);
    return res.data;
  },

  /** Accepts new items. A concept alone accepts all its new items; section + ref accepts one. They stay "needs review" until approved. */
  async acceptTextbookRegeneration(textbookId: number, accept: { concept_key: string; section?: string; ref?: string }[]) {
    const res = await requestApi<{ status: number; message?: string; data: { review: unknown; accepted: number } }>(`/documents/${textbookId}/textbook/intelligence/regenerate/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accept }),
    });
    return { message: res.message, accepted: res.data.accepted, review: parseResponse(textbookReviewSchema, res.data.review, 'the textbook review') };
  },

  /** Drops pending comparisons (all, or the given concepts). Nothing else changes. */
  async discardTextbookRegeneration(textbookId: number, conceptKeys?: string[]) {
    const res = await requestApi<{ status: number; data: TextbookRegeneration }>(`/documents/${textbookId}/textbook/intelligence/regenerate/discard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ concept_keys: conceptKeys }),
    });
    return res.data;
  },

  /** Starts offline textbook extraction on an already-uploaded PDF in the Library. */
  async extractAsTextbook(documentId: number, target?: { standard_id?: number; subject_id?: number; syear?: number }) {
    return requestApi<{ status: number; message?: string; data: PdfExtractionSummary | null }>(`/documents/${documentId}/textbook/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(target ?? {}),
    });
  },

  /** Textbooks attached to one stored curriculum. */
  async listTextbooks(curriculumId: number) {
    const res = await requestApi<{ status: number; data: unknown; migration_pending?: boolean; limits?: unknown; chapter_options?: unknown }>(
      `/documents/${curriculumId}/textbooks`,
    );
    const limits = textbookLimitsSchema.safeParse(res.limits);
    return {
      status: res.status,
      data: parseResponse(z.array(textbookRowSchema), res.data, 'the textbook list'),
      migrationPending: Boolean(res.migration_pending),
      // null when the server sent no usable limits: the dialog then states the server decides.
      limits: limits.success ? limits.data : null,
      chapters: z.array(z.object({ id: z.number(), name: z.string() })).safeParse(res.chapter_options).success
        ? z.array(z.object({ id: z.number(), name: z.string() })).parse(res.chapter_options)
        : [],
    };
  },

  /** Reads topics and concepts again after the structure build failed; the text extraction is kept. */
  async rebuildTextbook(textbookId: number) {
    return requestApi<{ status: number; message?: string }>(`/documents/${textbookId}/textbook/rebuild`, { method: 'POST' });
  },

  /** Starts a complete new reading of the original PDF as a new version; the earlier version is kept. Needs explicit confirmation. */
  async freshReextractTextbook(textbookId: number, extractionOnly = false) {
    return requestApi<{ status: number; message?: string }>(`/documents/${textbookId}/textbook/fresh-reextract`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true, extraction_only: extractionOnly }) });
  },

  /** What a fresh re-extraction would spend (paid AI steps), stated before it starts. */
  async getFreshOptions(textbookId: number) {
    const res = await requestApi<{ status: number; data: unknown }>(`/documents/${textbookId}/textbook/fresh-options`);
    return parseResponse(freshOptionsSchema, res.data, 'the fresh re-extraction options');
  },

  /** Every reading of a textbook, newest first. */
  async getTextbookVersions(textbookId: number) {
    const res = await requestApi<{ status: number; data: unknown }>(`/documents/${textbookId}/textbook/versions`);
    return parseResponse(z.array(textbookVersionSchema), res.data, 'the textbook versions');
  },

  /** An earlier version of the review, read only. */
  async getTextbookVersionReview(textbookId: number, extractionId: number) {
    const res = await withTimeout(60_000, 'loading the earlier version', (signal) => requestApi<{ status: number; data: unknown }>(`/documents/${textbookId}/textbook/versions/${extractionId}/review`, { signal }));
    return parseResponse(textbookReviewSchema, res.data, 'the earlier version');
  },

  async getTextbookReview(textbookId: number) {
    const res = await withTimeout(60_000, 'loading the review', (signal) => requestApi<{ status: number; data: unknown }>(`/documents/${textbookId}/textbook/review`, { signal }));
    return { status: res.status, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /** Saves the reviewer's edits; the server re-validates and returns the review again. */
  async saveTextbookReview(textbookId: number, edits: TextbookReviewEdits) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(edits),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the saved review') };
  },

  async approveTextbook(textbookId: number, body: { approve_all_validated?: boolean; chapter_keys?: string[]; preview_fingerprint: string }) {
    const res = await withTimeout(180_000, 'storing the textbook', (signal) => requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    }));
    return { status: res.status, message: res.message, data: parseResponse(approveResultSchema, res.data, 'the approval result') };
  },

  async previewTextbookApproval(textbookId: number, body: { approve_all_validated?: boolean; chapter_keys?: string[] } = {}) {
    const res = await withTimeout(90_000, 'preparing the proposed changes', (signal) => requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, preview: true }),
      signal,
    }));
    return { status: res.status, message: res.message, data: parseResponse(textbookApprovalPlanSchema, res.data, 'the proposed textbook changes') };
  },

  /** Completes the curriculum mapping of a chapter that was stored before it had a curriculum chapter. */
  async mapTextbookChapter(textbookId: number, chapterKey: string, curriculumChapterId: number) {
    const res = await requestApi<{ status: number; message?: string; data: unknown }>(`/documents/${textbookId}/textbook/map-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter_key: chapterKey, curriculum_chapter_id: curriculumChapterId }),
    });
    return { status: res.status, message: res.message, data: parseResponse(textbookReviewSchema, res.data, 'the textbook review') };
  },

  /** Stored records only, with counts read back from the database. */
  async getTextbookTree(textbookId: number) {
    const res = await requestApi<{ status: number; data: unknown }>(`/documents/${textbookId}/textbook/tree`);
    return { status: res.status, data: parseResponse(storedTreeSchema, res.data, 'the stored chapters') };
  },

  async getExtractionWorkerStatus() {
    return requestApi<{ status: number; data: PdfExtractionWorkerStatus }>('/documents/extraction-worker/status');
  },

  async startExtractionWorker() {
    return requestApi<{ status: number; message?: string; data: PdfExtractionWorkerStatus & { started?: boolean; already_running?: boolean } }>(
      '/documents/extraction-worker/start',
      { method: 'POST' },
    );
  },

  async updateDocumentType(id: number, declaredType: 'curriculum' | 'general' | 'textbook') {
    return requestApi<{ status: number; message: string; data: DocumentItem }>(`/documents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ declared_type: declaredType }),
    });
  },
};

export interface PdfExtractionWorkerStatus {
  state: 'active' | 'busy' | 'starting' | 'not_detected' | 'inline';
  running: boolean;
  waiting: number;
  reserved: number;
  queue: string;
  connection: string;
  last_beat_at: number | null;
  can_start: boolean;
}
