import { z } from 'zod';

import type { PdfExtractionSummary } from './idms-api';

/** Runtime validation of the textbook API responses (contract: textbook-contract.md). Counts are number or null, never invented. */

export const TEXTBOOK_STAGES = [
  'upload_pending',
  'uploaded',
  'queued',
  'extracting_text',
  'running_ocr',
  'matching_chapters',
  'extracting_topics',
  'extracting_concepts',
  'ready_for_review',
  'partially_stored',
  'changes_pending',
  'storing',
  'fully_stored',
  'completed',
  'failed',
] as const;

const count = z.number().nullish().transform((v) => v ?? null);
/** A map of name to count. An older or PHP-encoded empty map arrives as [], which is an empty map, not an error. */
const countMap = z.preprocess((v) => (Array.isArray(v) && v.length === 0 ? {} : v), z.record(z.string(), z.number()));
const text = z.string().nullish().transform((v) => v ?? null);

export const textbookStageSchema = z.enum(TEXTBOOK_STAGES);

export const textbookSummarySchema = z.object({
  chapters_detected: count,
  chapters_matched: count,
  chapters_unmatched: count,
  chapters_skipped: count,
  chapters_stored: count.optional(),
  chapters_partially_stored: count.optional(),
  chapters_unstored: count.optional(),
  topics: count,
  subtopics: count,
  concepts: count,
  review_items: count,
  approved_topics: count,
  approved_concepts: count,
  stored_topics: count,
  stored_concepts: count,
  remaining_unstored_topics: count.optional(),
  remaining_unstored_concepts: count.optional(),
  remaining_approved_topics: count.optional(),
  remaining_approved_concepts: count.optional(),
  pending_updates: count.optional(),
  // Whole-chapter totals read from the same tables Course Master reads, whoever stored the rows.
  db_topics: count,
  db_concepts: count,
});

const extractionSchema = z.custom<PdfExtractionSummary>(
  (v) => typeof v === 'object' && v !== null && typeof (v as { status?: unknown }).status === 'string',
);

export const textbookRowSchema = z.object({
  id: z.number(),
  title: z.string(),
  file_name: z.string(),
  size: z.number(),
  uploaded_at: text,
  stage: textbookStageSchema,
  progress_percent: count,
  processed_pages: count,
  total_pages: count,
  error: text,
  can_retry: z.boolean(),
  can_cancel: z.boolean(),
  can_review: z.boolean(),
  can_rebuild: z.boolean().optional().default(false),
  /** A complete new reading from the original PDF is allowed (nothing is running). */
  can_fresh: z.boolean().optional().default(false),
  can_download: z.boolean(),
  target: z.object({
    standard_id: z.number().nullish().transform((v) => v ?? null),
    standard_name: text,
    subject_id: z.number().nullish().transform((v) => v ?? null),
    subject_name: text,
    syear: count,
  }).nullish().transform((v) => v ?? null),
  extraction: extractionSchema.nullish().transform((v) => v ?? null),
  summary: textbookSummarySchema.nullish().transform((v) => v ?? null),
});

export const COVERAGE_STATUSES = ['covered', 'partial', 'needs_attention', 'not_extracted'] as const;
/** Concept Intelligence storage state of a chapter; 18 of 18 is the final target, not a condition for the first store. */
export const INTELLIGENCE_STATES = ['not_stored', 'partially_stored', 'stored_incomplete', 'stored_complete', 'pending_updates'] as const;

export const CHAPTER_STORAGE_STATUSES = ['not_stored', 'partially_stored', 'stored', 'skipped'] as const;

export const coverageSchema = z.object({
  pages: count,
  topics: count,
  subtopics: count,
  concepts: count,
  included_topics: count.optional(),
  included_concepts: count.optional(),
  approved_topics: count.optional(),
  approved_concepts: count.optional(),
  matched_topics: count,
  new_topics: count,
  matched_concepts: count,
  new_concepts: count,
  review_items: count,
  ready_concepts: count,
  pending_concepts: count,
  approved: count,
  stored: count,
  stored_topics: count.optional(),
  stored_concepts: count.optional(),
  remaining_unstored_topics: count.optional(),
  remaining_unstored_concepts: count.optional(),
  remaining_approved_topics: count.optional(),
  remaining_approved_concepts: count.optional(),
  pending_updates: count.optional(),
  storage_status: z.enum(CHAPTER_STORAGE_STATUSES).optional(),
  intelligence: z
    .object({
      state: z.enum(INTELLIGENCE_STATES),
      stored_concepts: count,
      complete_concepts: count,
      pending_sections: count,
    })
    .optional(),
  status: z.enum(COVERAGE_STATUSES),
  flags: z.array(z.string()).default([]),
});

const conceptMatchSchema = z.object({
  status: z.enum(['matched', 'new']),
  existing_concept_id: z.number().nullish().transform((v) => v ?? null),
  existing_name: z.string().nullish(),
  score: count,
});

/** One of the 18 Concept Intelligence sections of a concept, with where it came from or why it is still pending. */
export const intelligenceSectionSchema = z.object({
  key: z.string(),
  label: z.string(),
  status: z.string(),
  source: z.string().default("none"),
  count: z.number().default(0),
  items: z.array(z.record(z.string(), z.unknown())).default([]),
  reason: text,
  note: text,
  needs_review: z.boolean().default(false),
});

export const conceptIntelligenceSchema = z.object({
  sections: z.record(z.string(), intelligenceSectionSchema).default({}),
  summary: z.object({ total: z.number(), populated: z.number(), pending: z.number(), needs_review: z.number(), items: z.number() }),
  warnings: z.array(z.string()).default([]),
});

export const intelligenceCoverageSchema = z.object({
  concepts: z.number().default(0),
  sections: z
    .record(
      z.string(),
      z.object({
        label: z.string(),
        populated: z.number(),
        needs_review: z.number(),
        pending: z.number(),
        items: z.number(),
        reasons: z.array(z.object({ reason: z.string(), concepts: z.number() })).default([]),
      }),
    )
    .default({}),
});

export const reviewConceptSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: text,
  definition: text,
  kind: z.string(),
  page: count,
  pages: z.array(z.number()).default([]),
  evidence: text,
  // The whole text under the heading and its printed page numbers (null when the contents page gave no offset).
  content: text,
  printed_pages: z.array(z.number()).nullish().transform((v) => v ?? null),
  intelligence: conceptIntelligenceSchema.nullish().transform((v) => v ?? null),
  confidence: z.number().default(0),
  match: conceptMatchSchema,
  included: z.boolean(),
  needs_review: z.boolean(),
  flags: z.array(z.string()).default([]),
  approved: z.boolean(),
  stored: z.boolean().optional().default(false),
  stored_id: z.number().nullish().transform((v) => v ?? null),
  dirty_vs_db: z.boolean().optional().default(false),
});

const topicMatchSchema = z.object({
  status: z.enum(['matched', 'new']),
  existing_topic_id: z.number().nullish().transform((v) => v ?? null),
  existing_name: z.string().nullish(),
  score: count,
});

const topicBase = {
  key: z.string(),
  name: z.string(),
  page: count,
  evidence: text,
  content: text,
  match: topicMatchSchema,
  included: z.boolean(),
  // Only included AND approved items are stored; the server defaults this to false.
  approved: z.boolean().default(false),
  stored: z.boolean().optional().default(false),
  stored_id: z.number().nullish().transform((v) => v ?? null),
  dirty_vs_db: z.boolean().optional().default(false),
  needs_review: z.boolean(),
  flags: z.array(z.string()).default([]),
  concepts: z.array(reviewConceptSchema).default([]),
};

export const reviewSubtopicSchema = z.object(topicBase);
export const reviewTopicSchema = z.object({ ...topicBase, subtopics: z.array(reviewSubtopicSchema).default([]) });

export const MAPPING_STATUSES = ['matched', 'suggested', 'unmatched', 'skipped', 'manual'] as const;

/** What the chapter holds in the database now (the rows Course Master lists), with where each topic came from. */
export const chapterDatabaseSchema = z.object({
  chapter_id: z.number(),
  topics: z.number(),
  main_topics: z.number().default(0),
  concepts: z.number(),
  unassigned_concepts: z.number().default(0),
  by_source: z
    .object({
      topics: countMap.default({}),
      concepts: countMap.default({}),
    })
    .default({ topics: {}, concepts: {} }),
  topic_list: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        main_topic_id: z.number().default(0),
        source: z.string(),
        concepts: z.number(),
        concepts_by_source: countMap.default({}),
      }),
    )
    .default([]),
});

export const reviewChapterSchema = z.object({
  key: z.string(),
  chapter_order: z.number().optional(),
  printed_number: text,
  name: z.string(),
  pages: z.object({ from: z.number(), to: z.number(), count: z.number() }),
  mapping: z.object({
    chapter_id: z.number().nullish().transform((v) => v ?? null),
    chapter_name: text,
    status: z.enum([...MAPPING_STATUSES, 'selected']),
    score: count,
    candidates: z.array(z.object({ id: z.number(), name: z.string(), score: z.number(), content: z.number().optional(), outcomes: z.number().optional() })).default([]),
    reason: text,
  }),
  skip: z.boolean(),
  /** The chapter row a not yet mapped chapter was stored under; null when it is mapped or was never stored. */
  own_chapter_id: z.number().nullish().transform((v) => v ?? null),
  coverage: coverageSchema,
  database: chapterDatabaseSchema.nullish().transform((v) => v ?? null),
  intelligence_coverage: intelligenceCoverageSchema.nullish().transform((v) => v ?? null),
  topics: z.array(reviewTopicSchema).default([]),
  flagged: z.array(z.object({ page: z.number(), text: z.string(), reason: z.string() })).default([]),
});

const completenessSchema = z.object({
  book: z.object({
    chapters: z.number(), topics: z.number(), concepts: z.number(), topics_without_concepts: z.number(),
    concepts_complete: z.number(), concepts_incomplete: z.number(), sections_total: z.number(), sections_complete: z.number(),
    percent: z.number(), status: z.string(),
    section_gaps: z.record(z.string(), z.object({ label: z.string(), missing: z.number(), needs_review: z.number() })),
  }),
  chapters: z.array(z.object({
    key: z.string(), name: z.string(), topics: z.number(), concepts: z.number(), concepts_complete: z.number(), percent: z.number(), status: z.string(),
    topics_without_concepts: z.array(z.object({ key: z.string(), name: z.string() })),
    concepts_detail: z.array(z.object({
      key: z.string(), name: z.string(), topic: z.string(), populated: z.number(), total: z.number(), complete: z.boolean(),
      missing: z.array(z.object({ section: z.string(), label: z.string(), state: z.string() })),
    })),
  })),
});

const qualityIssueSchema = z.object({
  type: z.string(),
  chapter_key: z.string(),
  topic_key: z.string().nullish().transform((v) => v ?? null),
  concept_key: z.string().nullish().transform((v) => v ?? null),
  topic: z.string().default(''),
  name: z.string().default(''),
  message: z.string(),
});

/** What the automatic validation and self-healing did to this draft, and what still needs a person (each issue carries the keys to jump to it). */
const qualitySchema = z.object({
  topics_total: z.number(), topics_valid: z.number(), topics_without_concepts: z.number(), concepts_total: z.number(),
  concepts_recovered: z.number(), structural_excluded: z.number(), duplicate_concepts: z.number(), invalid_concepts: z.number(), corrected_concepts: z.number(),
  intelligence: z.object({ concepts_complete: z.number(), concepts_incomplete: z.number(), sections_total: z.number(), sections_complete: z.number() }),
  // Validity and confirmation are separate axes: a valid section can still wait for a person to confirm it.
  intelligence_quality: z.object({ sections_total: z.number().optional(), sections_valid: z.number(), sections_missing: z.number(), sections_invalid: z.number(), sections_pending_confirmation: z.number().optional() }).nullish().catch(null).transform((v) => v ?? null),
  structural_headings: z.array(z.object({ chapter_key: z.string(), topic_key: z.string(), name: z.string(), included: z.boolean() })).default([]),
  automatic_repair: z.object({ ran: z.boolean(), recovered_topics: z.number(), status: z.string() }),
  unresolved: z.number(),
  issues: z.array(qualityIssueSchema).default([]),
  intelligence_policy: z.object({ mode: z.string(), require_complete: z.boolean(), draft_fill: z.boolean(), plan_fill: z.boolean(), conflict: z.string().nullish().transform((v) => v ?? null) }).nullish().transform((v) => v ?? null),
});
export type TextbookQuality = z.infer<typeof qualitySchema>;
export type TextbookQualityIssue = z.infer<typeof qualityIssueSchema>;

export const textbookReviewSchema = z.object({
  textbook: z.object({ id: z.number(), title: z.string(), total_pages: count }),
  standalone: z.boolean().optional().default(false),
  target: z.object({
    curriculum_id: z.number().nullish().transform((v) => v ?? null),
    standard_id: z.number().nullish().transform((v) => v ?? null),
    standard_name: text,
    subject_id: z.number().nullish().transform((v) => v ?? null),
    subject_name: text,
    syear: count,
    standard_candidates: z.array(z.object({ id: z.number(), name: z.string() })).optional().default([]),
    subject_candidates: z.array(z.object({ id: z.number(), name: z.string() })).optional().default([]),
  }),
  chapters: z.array(reviewChapterSchema),
  /** Topic and Concept Intelligence completeness, recalculated by the server on every load. */
  // Auxiliary numbers: a mismatch here must never stop the review itself from opening.
  completeness: completenessSchema.nullish().catch(null).transform((v) => v ?? null),
  quality: qualitySchema.nullish().catch(null).transform((v) => v ?? null),
  /** What the last "Read topics again" changed; null for a textbook that was only read once. */
  rebuild: z
    .object({
      concepts_before: count,
      concepts_after: count,
      added: z.array(z.string()).default([]),
      removed: z.array(z.string()).default([]),
      edits_carried: count,
      edits_dropped: count,
    })
    .nullish()
    .transform((v) => v ?? null),
  chapter_options: z
    .array(z.object({ id: z.number(), name: z.string(), sort_order: count, has_topics: z.boolean() }))
    .default([]),
  totals: textbookSummarySchema,
  textbook_status: z.string().optional(),
  stage: textbookStageSchema.optional(),
  read_only: z.boolean(),
});

const storedConceptSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: text,
  definition: text,
  source_evidence: text,
  page: count,
  textbook_ids: z.array(z.number()).default([]),
  // Where the row came from (curriculum, textbook, ai_content, other) and whether this textbook stored it.
  source: z.string().default('other'),
  from_this_textbook: z.boolean().default(false),
});

const storedSubtopicSchema = z.object({
  id: z.number(),
  name: z.string(),
  concept_count: z.number().default(0),
  concepts: z.array(storedConceptSchema).default([]),
  source: z.string().default('other'),
  from_this_textbook: z.boolean().default(false),
});

const outcomeLinkSchema = z.object({
  concept_id: z.number(),
  concept: text,
  code: z.string(),
  type: z.string(),
  score: z.number().nullish().transform((v) => v ?? null),
  competency_code: z.string().nullish().transform((v) => v ?? null),
});

const outcomeSuggestionSchema = z.object({
  concept_id: z.number(),
  concept: text,
  outcome_code: z.string(),
  outcome_type: z.string(),
  score: z.number().default(0),
});

export const storedTreeSchema = z.object({
  chapters: z.array(
    z.object({
      chapter_id: z.number(),
      chapter_key: z.string().optional(),
      name: z.string(),
      outcomes: z.array(outcomeLinkSchema).default([]),
      outcome_suggestions: z.array(outcomeSuggestionSchema).default([]),
      topics: z.number().default(0),
      subtopics: z.number().default(0),
      concepts: z.number().default(0),
      // The share of the totals above that this textbook stored; the totals are the whole chapter, as Course Master counts it.
      textbook_topics: z.number().default(0),
      textbook_concepts: z.number().default(0),
      topic_list: z
        .array(
          z.object({
            id: z.number(),
            name: z.string(),
            concept_count: z.number().default(0),
            subtopics: z.array(storedSubtopicSchema).default([]),
            concepts: z.array(storedConceptSchema).default([]),
            source: z.string().default('other'),
            from_this_textbook: z.boolean().default(false),
          }),
        )
        .default([]),
    }),
  ),
});

/** ChapterStoreResult is not specified in the contract; only optional, display-safe fields are read. */
export const chapterStoreResultSchema = z.object({
  key: z.string().nullish().transform((v) => v ?? null),
  chapter_id: z.number().nullish().transform((v) => v ?? null),
  name: text,
  status: text,
  message: text,
});

export const textbookLimitsSchema = z.object({
  max_upload_bytes: z.number().positive(),
  max_pages: z.number().nullish().transform((v) => v ?? null),
  configured_max_upload_bytes: z.number().nullish().transform((v) => v ?? null),
  limited_by_server: z.boolean().nullish().transform((v) => v ?? false),
  batch_size: z.number().nullish().transform((v) => v ?? null),
});

export type TextbookLimits = z.infer<typeof textbookLimitsSchema>;

export const approveResultSchema = z.object({
  summary: textbookSummarySchema,
  chapters: z.array(chapterStoreResultSchema).default([]),
  textbook_status: z.string().optional(),
});

const approvalPlanItemSchema = z.object({
  id: z.number().nullish().transform((value) => value ?? null),
  key: z.string(),
  name: z.string(),
  parent_key: z.string().nullish().transform((value) => value ?? null),
  order: z.number().nullish().transform((value) => value ?? null),
  action: z.enum(['add', 'adopt', 'update', 'unchanged', 'hide']),
});

export const textbookApprovalPlanSchema = z.object({
  fingerprint: z.string().length(64),
  summary: z.object({
    add_topics: z.number(),
    update_topics: z.number(),
    hide_topics: z.number(),
    adopt_topics: z.number(),
    add_concepts: z.number(),
    update_concepts: z.number(),
    hide_concepts: z.number(),
    adopt_concepts: z.number(),
    unchanged_topics: z.number(),
    unchanged_concepts: z.number(),
  }),
  // Approved concepts that will be stored now with some Concept Intelligence sections still pending.
  intelligence_pending: z
    .array(z.object({
      chapter: z.string(),
      topic: z.string(),
      concept: z.string(),
      stored: z.boolean(),
      populated: z.number(),
      total: z.number(),
      pending: z.array(z.object({ section: z.string(), label: z.string(), state: z.string() })),
    }))
    .default([]),
  chapters: z.array(z.object({
    key: z.string(),
    name: z.string(),
    chapter_id: z.number(),
    topics: z.array(approvalPlanItemSchema).default([]),
    concepts: z.array(approvalPlanItemSchema).default([]),
  })),
});

export type TextbookStage = z.infer<typeof textbookStageSchema>;
export type ChapterStorageStatus = (typeof CHAPTER_STORAGE_STATUSES)[number];
export type TextbookSummary = z.infer<typeof textbookSummarySchema>;
export type TextbookRow = z.infer<typeof textbookRowSchema>;

/** One earlier or current reading of a textbook (an extraction version), for read-only comparison. */
export const textbookVersionSchema = z.object({
  id: z.number(),
  number: z.number(),
  kind: z.enum(['original', 'fresh']),
  status: z.string(),
  extraction_status: z.string(),
  created_at: text,
  finished_at: text,
  is_current: z.boolean(),
  abandoned: z.boolean(),
  readable: z.boolean(),
  started_from: z.number().nullish().transform((v) => v ?? null),
  chapters: count,
  topics: count,
  concepts: count,
});
export type TextbookVersion = z.infer<typeof textbookVersionSchema>;
export type Coverage = z.infer<typeof coverageSchema>;
export type CoverageStatus = Coverage['status'];
export type ReviewConcept = z.infer<typeof reviewConceptSchema>;
export type ReviewSubtopic = z.infer<typeof reviewSubtopicSchema>;
export type ReviewTopic = z.infer<typeof reviewTopicSchema>;
export type ReviewChapter = z.infer<typeof reviewChapterSchema>;
export type ChapterDatabase = z.infer<typeof chapterDatabaseSchema>;
export type TextbookReview = z.infer<typeof textbookReviewSchema>;
export type StoredTree = z.infer<typeof storedTreeSchema>;
export type StoredChapter = StoredTree['chapters'][number];
export type StoredTopic = StoredChapter['topic_list'][number];
export type StoredConcept = z.infer<typeof storedConceptSchema>;
export type TextbookApproveResult = z.infer<typeof approveResultSchema>;
export type TextbookApprovalPlan = z.infer<typeof textbookApprovalPlanSchema>;

/** Throws a safe message (never the raw validation error) when the server answer has the wrong shape. */
export function parseResponse<T>(schema: z.ZodType<T, unknown>, data: unknown, what: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    // Which field failed (paths only, no data) so a wrong shape can be found from the browser console.
    console.warn(`Unexpected answer for ${what}:`, result.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`));
    throw new Error(`The server sent an unexpected answer for ${what}. Refresh and try again.`);
  }
  return result.data;
}

/** What a fresh re-extraction would spend: the paid AI steps that run by themselves, and whether an extraction-only start is offered. */
export const freshOptionsSchema = z.object({
  ai_concept_recovery: z.boolean(),
  auto_fill_intelligence: z.boolean(),
  max_ai_requests: z.number(),
  would_use_paid_ai: z.boolean(),
  extraction_only_available: z.boolean(),
  message: z.string(),
});
export type FreshOptions = z.infer<typeof freshOptionsSchema>;
