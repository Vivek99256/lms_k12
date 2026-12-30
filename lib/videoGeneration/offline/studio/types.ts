import { z } from 'zod';

/** Offline drafts as the scene builder reads them (Laravel `OfflineDraftController`). */

const person = z.object({ id: z.number(), name: z.string() }).nullable();

export const draftSummarySchema = z.object({
  id: z.number(),
  chapter_id: z.number(),
  title: z.string(),
  origin: z.string(),
  language: z.string(),
  status: z.enum(['draft', 'validating', 'validation_failed', 'ready_for_review', 'in_review', 'changes_requested', 'approved']),
  revision: z.number(),
  version: z.number(),
  approved_version: z.number().nullable(),
  scene_count: z.number(),
  duration_seconds: z.number(),
  created_by: person,
  updated_by: person,
  created_at: z.string(),
  updated_at: z.string(),
  archived: z.boolean(),
});

const ref = z.object({ table: z.string(), id: z.union([z.number(), z.string()]), field: z.string().nullish() }).loose();
const narrationPart = z.object({ text: z.string(), refs: z.array(ref).default([]) }).loose();

export const sceneSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  narration: z.string(),
  subtitle: z.string(),
  teacher_notes: z.string(),
  source_note: z.string(),
  kind: z.string(),
  enabled: z.boolean(),
  duration_seconds: z.number().nullable(),
  // PHP sends an empty map as an empty list.
  visual: z.object({ template: z.string(), params: z.union([z.record(z.string(), z.unknown()), z.array(z.unknown()).transform(() => ({}) as Record<string, unknown>)]) }),
  concept_ids: z.array(z.number()),
  asset: z.object({ type: z.enum(['upload', 'library']), id: z.string() }).nullable(),
  narration_parts: z.array(narrationPart).default([]),
  origin: z.string(),
  question_origin: z.string().nullish(),
  copied_from: z.string().optional(),
});

const concept = z.object({ id: z.number(), name: z.string() });

export const issueSchema = z.object({
  key: z.string(),
  code: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  category: z.string(),
  scene_id: z.string().nullable(),
  scene_number: z.number().nullable(),
  field: z.string().nullable(),
  concept: concept.nullable(),
  message: z.string(),
  detail: z.string().nullable(),
  recommendation: z.string(),
  source: z.object({ table: z.string(), id: z.union([z.number(), z.string()]), page: z.number().nullish() }).loose().nullable().catch(null),
  evidence: z.string().nullable(),
  acknowledgeable: z.boolean(),
  human_review: z.boolean(),
  acknowledgement: z.object({ reason: z.string(), user_id: z.number(), at: z.string() }).nullable(),
});

const coverageItem = z.object({
  id: z.number().nullable(),
  name: z.string(),
  status: z.enum(['covered', 'partial', 'missing', 'held_back', 'teacher_supplied', 'unverified', 'not_applicable']),
  scene_ids: z.array(z.string()),
  flagged: z.boolean().optional(),
  stored_definition: z.string().nullish(),
  placeholder: z.boolean().optional(),
});

export const validationSchema = z.object({
  id: z.number(),
  version: z.number(),
  at: z.string(),
  validator_version: z.string(),
  status: z.enum(['passed', 'failed']),
  stale: z.enum(['content', 'source', 'validator']).nullable(),
  counts: z.object({ error: z.number(), warning: z.number(), info: z.number(), passed: z.number() }),
  truncated: z.boolean(),
  issues: z.array(issueSchema),
  fixed: z.array(issueSchema),
  coverage: z.array(z.object({ key: z.string(), label: z.string(), note: z.string().nullable(), items: z.array(coverageItem) })),
  summary: z.object({
    scenes: z.object({ total: z.number(), enabled: z.number() }),
    estimated_seconds: z.number(),
    concepts: z.object({ total: z.number(), explained: z.number() }),
    source_data: z.object({ class: z.enum(['READY', 'PARTIAL', 'NOT_READY']), missing: z.array(z.string()) }),
  }),
});

export const draftDetailSchema = z.object({
  draft: draftSummarySchema,
  scenes: z.array(sceneSchema),
  confirmed_concept_ids: z.array(z.number()),
  duration: z.object({ estimated_seconds: z.number(), scene_count: z.number(), enabled_count: z.number() }),
  validation: validationSchema.nullable(),
  you_contributed: z.boolean(),
  self_approval_allowed: z.boolean(),
  reviews: z.array(z.object({ action: z.string(), version: z.number(), comment: z.string().nullable(), user: z.string(), at: z.string() })),
});

export const settingsSchema = z.object({ allow_self_approval: z.boolean(), reason: z.string().nullable(), set_by: z.number().nullable(), set_at: z.string().nullable() });

export const versionSchema = z.object({ number: z.number(), title: z.string(), summary: z.string().nullable(), created_by: z.string(), created_at: z.string() });

export const animationSchema = z.object({
  key: z.string(),
  label: z.string(),
  group: z.string(),
  support: z.enum(['template', 'partial', 'none']),
  preview: z.enum(['layout', 'none']),
  note: z.string().optional(),
  params: z.union([z.record(z.string(), z.string()), z.array(z.never()).transform(() => ({}) as Record<string, string>)]),
});

export const pictureSchema = z.object({
  type: z.enum(['upload', 'library']),
  id: z.string(),
  title: z.string(),
  usable: z.boolean(),
  blocked_reason: z.string().nullable(),
  credit: z.string().nullable(),
  licence: z.string().nullable(),
  thumbnail_url: z.string().nullable(),
});

export const builderOptionsSchema = z.object({
  animations: z.array(animationSchema),
  kinds: z.array(z.string()),
  concepts: z.array(concept),
  pictures: z.array(pictureSchema),
  words_per_second: z.record(z.string(), z.number()),
});

export type DraftSummary = z.infer<typeof draftSummarySchema>;
export type DraftDetail = z.infer<typeof draftDetailSchema>;
export type DraftScene = z.infer<typeof sceneSchema>;
export type DraftVersion = z.infer<typeof versionSchema>;
export type Animation = z.infer<typeof animationSchema>;
export type Picture = z.infer<typeof pictureSchema>;
export type BuilderOptions = z.infer<typeof builderOptionsSchema>;

export type Issue = z.infer<typeof issueSchema>;
export type Validation = z.infer<typeof validationSchema>;
export type ReviewSettings = z.infer<typeof settingsSchema>;
export type { OfflineCan } from '../api';
