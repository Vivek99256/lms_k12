'use client';

import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import { buildSearchParams, type ImageSearchParams } from '@/lib/image-library/view';
import { ApiError, type DocumentPagination } from './idms-api';

/**
 * Client for the Image Library API (/api/v1/image-library).
 *
 * Its own module, like question-papers-api.ts: the Images tab lives inside the Document Library screen but shares nothing
 * with documents beyond the session and the error type. Calls go straight to Laravel with the user's Bearer token, as the
 * Document Library does; the server takes identity and school from the token, never from anything sent here.
 */

export type ImageStatus = 'candidate' | 'quarantine' | 'active' | 'rejected' | 'archived' | 'takedown';

export interface CurriculumRef {
  standard_id: number | null;
  standard: string | null;
  subject_id: number | null;
  subject: string | null;
  chapter_id: number | null;
  chapter: string | null;
  topic_id: number | null;
  topic: string | null;
  concept_id: number | null;
  relevance: 'primary' | 'supporting';
}

export interface ImageCard {
  id: number;
  title: string;
  caption: string | null;
  alt_text: string | null;
  teaches: string | null;
  image_type: string | null;
  style: string | null;
  format: string;
  width: number | null;
  height: number | null;
  aspect_ratio: number | null;
  byte_size: number;
  resolution_tier: string | null;
  has_alpha: boolean;
  status: ImageStatus;
  visibility: 'platform' | 'tenant_private';
  accuracy_status: 'unreviewed' | 'ai_checked' | 'teacher_verified' | 'needs_fix' | 'rejected';
  source_system: string;
  license_tier: string;
  license_label: string | null;
  allow_deck: boolean;
  allow_video: boolean;
  credit_required: boolean;
  attribution: string | null;
  rights_note: string | null;
  usage_count: number;
  is_own: boolean;
  is_duplicate: boolean;
  score: number | null;
  thumbnail_url: string | null;
  preview_url: string | null;
  hd_url: string | null;
  url: string | null;
  curriculum: CurriculumRef[];
  created_at: string | null;
}

export interface ImageHistoryEntry {
  action: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  by: string;
  at: string | null;
}

export interface ImageDetail extends ImageCard {
  long_description: string | null;
  keywords_en: string[];
  synonyms: string[];
  keywords_i18n: Record<string, string[]>;
  depicts: Array<{ label?: string; qid?: string }>;
  background: string | null;
  has_text: boolean;
  sensitivity_tags: string[];
  source_url: string | null;
  provenance: {
    license_code: string;
    license_url: string | null;
    license_decision: string;
    license_reason: string | null;
    creator: string | null;
    creator_url: string | null;
    unmodified_only: boolean;
    verification_status: string;
    verified_at: string | null;
    retrieved_at: string | null;
    ai_generated: boolean;
    third_party_flags: Record<string, boolean>;
  } | null;
  history: ImageHistoryEntry[];
}

export interface FacetOption {
  key: string;
  label: string;
  count: number;
  review_required?: boolean | null;
  definition?: string | null;
}

export interface ImageFacets {
  image_types: FacetOption[];
  styles: FacetOption[];
  backgrounds: Array<{ key: string; label: string }>;
  sensitivity_tags: string[];
  license_tiers: Array<{ key: string; count: number }>;
  total_listed: number;
  queue: { candidate: number; quarantine: number };
  can_publish_to_platform: boolean;
  include_publisher_textbook: boolean;
}

export interface NamedOption {
  id: number;
  name: string;
}

export interface CurriculumOptions {
  standards: NamedOption[];
  subjects: NamedOption[];
  chapters: NamedOption[];
  topics: NamedOption[];
}

export interface TopicBrief {
  id: number;
  standard_id: number | null;
  subject_id: number | null;
  chapter_id: number | null;
  topic_id: number;
  topic_name: string;
  concept_names: string | null;
  visual_terms: string[];
  image_types: string[];
  styles: string[];
  avoid: string[];
  hi_terms: string[];
  gu_terms: string[];
  priority: 1 | 2 | 3;
  review_status: 'draft' | 'approved' | 'needs_change';
  reviewed_at: string | null;
}

export type ReviewAction = 'approve' | 'reject' | 'needs_fix' | 'archive' | 'takedown';

/** What a user can say about a picture on upload or edit. Lists are sent as JSON; the server decodes them. */
export interface ImageFields {
  title?: string;
  caption?: string;
  alt_text?: string;
  long_description?: string;
  teaches?: string;
  image_type?: string;
  style?: string;
  license_code?: string;
  creator?: string;
  source_url?: string;
  visibility?: 'platform' | 'tenant_private';
  keywords_en?: string[];
  synonyms?: string[];
  alignments?: Array<{ standard_id?: number; subject_id?: number; chapter_id?: number; topic_id?: number; concept_id?: number }>;
}

const PREFIX = '/api/v1/image-library';

function messageFor(json: { message?: string }, status: number): string {
  return json.message || `Request failed with code ${status}`;
}

async function send<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const session = buildSessionContext();
  const { json, ...rest } = init;
  const headers: Record<string, string> = {
    ...(createAuthHeaders(session, json !== undefined ? 'application/json' : undefined) as Record<string, string>),
    ...((rest.headers as Record<string, string> | undefined) ?? {}),
  };

  let response: Response;
  try {
    response = await fetch(`${session.baseUrl || ''}${PREFIX}${path}`, {
      ...rest,
      headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError('the server could not be reached. Check your connection and try again', 0);
  }

  const body = (await response.json().catch(() => ({}))) as { status?: number; message?: string };
  if (!response.ok || body.status === 0) {
    throw new ApiError(messageFor(body, response.status), response.status, Number(response.headers.get('Retry-After')) || undefined);
  }

  return body as T;
}

/** Arrays and objects cannot ride a multipart form, so they travel as JSON strings the server decodes. */
function toForm(file: File, fields: ImageFields): FormData {
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    form.append(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
  return form;
}

export const ImageLibraryApi = {
  search(params: ImageSearchParams) {
    return send<{ status: number; data: ImageCard[]; pagination: DocumentPagination }>(`/assets?${buildSearchParams(params).toString()}`);
  },

  async get(id: number): Promise<ImageDetail> {
    return (await send<{ data: ImageDetail }>(`/assets/${id}`)).data;
  },

  /** `duplicate` is true when the exact picture was already in the library; `near_duplicates` lists look-alike ids. */
  upload(file: File, fields: ImageFields) {
    return send<{ status: number; message: string; duplicate: boolean; near_duplicates: number[]; data: ImageDetail }>('/assets', {
      method: 'POST',
      body: toForm(file, fields),
    });
  },

  async update(id: number, changes: ImageFields): Promise<ImageDetail> {
    return (await send<{ data: ImageDetail }>(`/assets/${id}`, { method: 'PATCH', json: changes })).data;
  },

  async review(id: number, action: ReviewAction, options: { note?: string; mapBoundaryVerified?: boolean } = {}): Promise<ImageDetail> {
    const result = await send<{ data: ImageDetail }>(`/assets/${id}/review`, {
      method: 'POST',
      json: { action, note: options.note, map_boundary_verified: options.mapBoundaryVerified },
    });
    return result.data;
  },

  remove(id: number) {
    return send<{ status: number; message: string }>(`/assets/${id}`, { method: 'DELETE' });
  },

  async facets(): Promise<ImageFacets> {
    return (await send<{ data: ImageFacets }>('/facets')).data;
  },

  async curriculum(params: { scope?: 'platform' | 'mine'; standard_id?: number; subject_id?: number; chapter_id?: number } = {}): Promise<CurriculumOptions> {
    const q = new URLSearchParams();
    if (params.scope) q.set('scope', params.scope);
    for (const key of ['standard_id', 'subject_id', 'chapter_id'] as const) {
      const value = params[key];
      if (value && value > 0) q.set(key, String(value));
    }
    return (await send<{ data: CurriculumOptions }>(`/curriculum?${q.toString()}`)).data;
  },

  topics(params: { standard_id?: number; subject_id?: number; chapter_id?: number; review_status?: string; priority?: number; q?: string; page?: number; per_page?: number } = {}) {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '' && !(typeof value === 'number' && value <= 0)) q.set(key, String(value));
    }
    return send<{ status: number; data: TopicBrief[]; pagination: DocumentPagination }>(`/topics?${q.toString()}`);
  },

  async updateTopic(
    topicId: number,
    changes: Partial<Pick<TopicBrief, 'visual_terms' | 'image_types' | 'styles' | 'avoid' | 'hi_terms' | 'gu_terms' | 'priority' | 'review_status'>>,
  ): Promise<TopicBrief> {
    return (await send<{ data: TopicBrief }>(`/topics/${topicId}`, { method: 'PATCH', json: changes })).data;
  },
};
