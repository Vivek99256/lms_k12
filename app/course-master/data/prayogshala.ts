import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';
import type { LabConfig } from '@/lib/prayogshala/engines';

/**
 * Prayogshala API client (next_lms_erp `lms/prayogshala/*`).
 *
 * The institute and the user are never sent: the server reads both from the bearer
 * token, so this client only names the chapter. Standard and subject are derived from
 * the chapter on the server, which is also why nothing here is specific to a standard,
 * a subject or an institute.
 */

export type PrayogshalaResourceType = 'image' | 'video' | 'pdf' | 'link';

export interface PrayogshalaResource {
  type: PrayogshalaResourceType;
  title: string;
  url: string;
}

export interface PrayogshalaActivity {
  id: number;
  chapter_id: number;
  standard_id: number;
  subject_id: number;
  /** topic_master.id within the chapter; null = the activity covers the whole chapter. */
  topic_id: number | null;
  topic_name: string | null;
  concept_id: number | null;
  concept_name: string | null;
  title: string;
  activity_type: string;
  activity_type_label: string;
  description: string | null;
  objective: string | null;
  materials_required: string[];
  procedure_steps: string[];
  observation: string | null;
  result: string | null;
  safety_instructions: string | null;
  teacher_instructions: string | null;
  student_instructions: string | null;
  estimated_minutes: number | null;
  resources: PrayogshalaResource[];
  slug: string | null;
  /** draft | review | published. Learners only ever receive 'published'. */
  status: 'draft' | 'review' | 'published';
  /**
   * How the content came to exist. null = written by hand or seeded. 'generating' / 'failed' /
   * 'needs_content' rows have no lab yet and are only ever sent to staff.
   */
  generation_status: PrayogshalaGenerationStatus | null;
  generation_version: number;
  generated_at: string | null;
  /** Provider / validation message for staff; always null for learners. */
  generation_error: string | null;
  /**
   * Safe machine-readable reason for a failed generation (staff only): rate_limited,
   * provider_unavailable, timeout, quota_exhausted, invalid_key, no_provider, model_not_found,
   * bad_request, invalid_output, needs_content, unknown.
   */
  generation_error_code: string | null;
  /** Seconds the provider asked to wait before retrying, when it said. */
  generation_retry_after: number | null;
  /** Every concept of the topic this one activity covers. */
  concept_ids: number[];
  concept_names: string[];
  /** Staff only: which topic, concepts and chapter extraction it was built from. */
  source_refs: {
    topic_id?: number;
    chapter_id?: number;
    concept_ids?: number[];
    extraction_ids?: number[];
    excerpt_chars?: number;
    /** Set when the source material was thin: 'topic_title_only' | 'topic_description_only'. */
    grounding?: string;
    /** Plain-language warning for reviewers about that thin grounding. */
    note?: string;
  } | null;
  /** The interactive lab, or null for a plain document activity. */
  lab_config: LabConfig | null;
  /** Set on activities that arrive through the chapter content list. */
  context?: PrayogshalaChapterContext | null;
  show_hide: number;
  sort_order: number;
  /** False for the platform's shared rows, which an institute can read but not change. */
  editable: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export type PrayogshalaGenerationStatus = 'generating' | 'ready' | 'failed' | 'needs_content';

/** not_generated | generating | ready (awaiting review) | published | failed | needs_content */
export type PrayogshalaTopicState = 'not_generated' | 'generating' | 'ready' | 'published' | 'failed' | 'needs_content';

/** One topic of the chapter and the single activity filed against it. */
export interface PrayogshalaTopicEntry {
  topic_id: number;
  topic_name: string;
  concept_count: number;
  has_description: boolean;
  state: PrayogshalaTopicState;
  activity: PrayogshalaActivity | null;
}

export interface PrayogshalaChapterContext {
  chapter_id: number;
  chapter_name: string;
  standard_id: number;
  standard_name: string | null;
  subject_id: number;
  subject_name: string | null;
}

export interface PrayogshalaActivityType {
  value: string;
  label: string;
}

export interface PrayogshalaChapterResponse {
  chapter: PrayogshalaChapterContext;
  activities: PrayogshalaActivity[];
  activity_types: PrayogshalaActivityType[];
  /** The chapter's topics, for the editor's topic picker. */
  topics: { id: number; name: string }[];
  /** Every topic with its one activity (staff) or only topics with a published one (learners). */
  topic_coverage: PrayogshalaTopicEntry[];
  can_manage: boolean;
}

/** The writable fields. List fields are arrays of lines; the server trims blanks. */
export interface PrayogshalaActivityInput {
  title: string;
  activity_type?: string;
  /** null clears the topic (chapter-wide). */
  topic_id?: number | null;
  description?: string;
  objective?: string;
  materials_required?: string[];
  procedure_steps?: string[];
  observation?: string;
  result?: string;
  safety_instructions?: string;
  teacher_instructions?: string;
  student_instructions?: string;
  estimated_minutes?: number | null;
  resources?: PrayogshalaResource[];
  show_hide?: boolean;
  status?: 'draft' | 'review' | 'published';
}

/** Carries the HTTP status so the UI can tell "signed out" from "not found". */
export class PrayogshalaApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PrayogshalaApiError';
    this.status = status;
  }
}

function firstValidationMessage(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null;
  for (const value of Object.values(errors as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  }
  return null;
}

async function request<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  const { token } = buildSessionContext();
  if (!token) {
    throw new PrayogshalaApiError('Your session has expired. Please sign in again.', 401);
  }

  const res = await fetch(`${API_BASE_URL}/api/lms/prayogshala${path}`, {
    method: init.method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  // A failing server may answer with an HTML error page; never let that reach the UI raw.
  let raw: Record<string, unknown> = {};
  try {
    raw = (await res.json()) as Record<string, unknown>;
  } catch {
    /* fall through to the status-based message below */
  }

  if (res.status === 401) {
    throw new PrayogshalaApiError('Your session has expired. Please sign in again.', 401);
  }
  if (res.status === 403) {
    throw new PrayogshalaApiError(
      (raw.message as string) || 'You are not authorised to do this.',
      403
    );
  }
  if (res.status === 404) {
    throw new PrayogshalaApiError((raw.message as string) || 'Not found.', 404);
  }
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new PrayogshalaApiError(
      firstValidationMessage(raw.errors) ||
        (raw.message as string) ||
        `Request failed (${res.status}).`,
      res.status
    );
  }

  return raw.data as T;
}

export function fetchPrayogshalaForChapter(chapterId: number): Promise<PrayogshalaChapterResponse> {
  return request<PrayogshalaChapterResponse>('', { method: 'POST', body: { chapter_id: chapterId } });
}

export function createPrayogshalaActivity(
  chapterId: number,
  input: PrayogshalaActivityInput
): Promise<PrayogshalaActivity> {
  return request<PrayogshalaActivity>('/store', {
    method: 'POST',
    body: { ...input, chapter_id: chapterId },
  });
}

export function updatePrayogshalaActivity(
  id: number,
  input: PrayogshalaActivityInput
): Promise<PrayogshalaActivity> {
  return request<PrayogshalaActivity>(`/${id}/update`, { method: 'POST', body: input });
}

export async function deletePrayogshalaActivity(id: number): Promise<void> {
  await request<unknown>(`/${id}/delete`, { method: 'POST', body: {} });
}

export type PrayogshalaGenerateOutcome =
  | 'created'
  | 'regenerated'
  | 'exists'
  | 'busy'
  | 'needs_content'
  | 'queued'
  | 'failed';

export interface PrayogshalaGenerateResult {
  outcome: PrayogshalaGenerateOutcome;
  error_code?: string | null;
  retry_after?: number | null;
  activity?: PrayogshalaActivity | null;
}

/**
 * Generate a topic's one activity. Safe to repeat: a topic that already has one answers
 * `exists` and nothing is regenerated unless `regenerate` is true.
 */
export function generatePrayogshalaActivity(topicId: number, regenerate = false): Promise<PrayogshalaGenerateResult> {
  return request<PrayogshalaGenerateResult>('/generate', { method: 'POST', body: { topic_id: topicId, regenerate } });
}

export interface PrayogshalaReviewItem {
  id: number;
  title: string;
  activity_type: string;
  chapter_name: string | null;
  standard_name: string | null;
  subject_name: string | null;
  /** False when the row has no generated content yet. */
  publishable: boolean;
}

export interface PrayogshalaReviewQueue {
  items: PrayogshalaReviewItem[];
  total: number;
  page: number;
  per_page: number;
}

export function fetchPrayogshalaReviewQueue(page: number): Promise<PrayogshalaReviewQueue> {
  return request<PrayogshalaReviewQueue>(`/review-queue?page=${page}`, { method: 'GET' });
}

export function fetchPrayogshalaActivity(id: number): Promise<PrayogshalaActivity> {
  return request<PrayogshalaActivity>(`/${id}`, { method: 'GET' });
}

export function publishPrayogshalaActivities(ids: number[]): Promise<{ published: number; skipped: number }> {
  return request<{ published: number; skipped: number }>('/publish', { method: 'POST', body: { ids } });
}
