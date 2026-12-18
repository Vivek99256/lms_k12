'use client';

import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import { choicesQuery } from './curriculum-helpers';
import type { CurriculumChoices, CurriculumPlan, CurriculumReview, CurriculumRow } from './curriculum-helpers';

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

export interface PdfExtractionSummary {
  job_uuid: string;
  version_number: number;
  status: PdfExtractionStatus;
  stage: string | null;
  detection_source: 'explicit' | 'auto_detected' | 'manual_override' | string;
  total_pages: number | null;
  processed_pages: number;
  current_page: number | null;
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

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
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
    throw new Error(json.message || `Request failed with code ${response.status}`);
  }
  return json as T;
}

export const IdmsApi = {
  async listDocuments(params: Record<string, string | number | undefined> = {}) {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') q.set(k, String(v));
    });
    return requestApi<{ status: number; data: DocumentItem[]; pagination: DocumentPagination }>(`/documents?${q.toString()}`);
  },

  async uploadDocument(file: File, visibility: string = 'organization', declaredType?: 'curriculum' | 'general' | 'textbook') {
    const session = buildSessionContext();
    const base = session.baseUrl || '';
    const form = new FormData();
    form.append('file', file);
    form.append('visibility', visibility);
    // Recorded as what the uploader said; the analysis pipeline behaves the same for every type.
    if (declaredType) form.append('declared_type', declaredType);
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

  async retryExtraction(id: number) {
    return requestApi<{ status: number; message: string; data: PdfExtractionSummary }>(
      `/documents/${id}/extraction/retry`,
      { method: 'POST' },
    );
  },

  /** The Curriculum tab: every curriculum document with its extraction and storage counts. */
  async listCurriculum() {
    return requestApi<{ status: number; data: CurriculumRow[]; migration_pending?: boolean }>('/documents/curriculum');
  },

  /** Chapters read from the PDF and what approval would do. Writes nothing. */
  async getCurriculumReview(id: number, choices: CurriculumChoices = {}) {
    const q = choicesQuery(choices);
    return requestApi<{ status: number; data: CurriculumReview }>(`/documents/${id}/curriculum${q ? `?${q}` : ''}`);
  },

  /** Store the reviewed chapters: all of them or none, safe to repeat. */
  async approveCurriculum(id: number, choices: CurriculumChoices = {}) {
    const q = choicesQuery(choices);
    return requestApi<{ status: number; message: string; data: CurriculumPlan }>(`/documents/${id}/curriculum/approve${q ? `?${q}` : ''}`, {
      method: 'POST',
    });
  },

  async updateDocumentType(id: number, declaredType: 'curriculum' | 'general' | 'textbook') {
    return requestApi<{ status: number; message: string; data: DocumentItem }>(`/documents/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ declared_type: declaredType }),
    });
  },
};
