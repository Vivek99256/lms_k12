import { z } from 'zod';

/**
 * The offline source data as the screen reads it (Laravel `SourceDataBuilder`, schema 1.1). Only what the screen shows is described; the
 * copy and download actions use the server's JSON untouched.
 */

/** A web address the screen may link to or show. Anything else (a path, another scheme) is dropped. */
const webUrl = z
  .string()
  .nullish()
  .transform((value) => (value && /^https?:\/\//i.test(value) ? value : null));

const source = z.object({ table: z.string(), id: z.union([z.number(), z.string()]) });
const section = z.object({ items: z.array(z.unknown()), source: z.object({ id: z.number(), llm_model: z.string().nullish() }).loose() });
/** PHP sends an empty map as an empty list. */
const sectionMap = z.union([z.record(z.string(), section), z.array(z.never()).transform(() => ({}) as Record<string, z.infer<typeof section>>)]);

const outcome = z.object({ id: z.number(), code: z.string(), description: z.string(), source_page: z.number().nullish(), source });

export const sourceDataSchema = z.object({
  schema_version: z.string(),
  generated_at: z.string(),
  chapter: z.object({
    id: z.number(),
    name: z.string(),
    description: z.string().nullable(),
    standard: z.object({ id: z.number(), name: z.string().nullable() }),
    subject: z.object({ id: z.number(), name: z.string().nullable() }),
  }),
  section_catalogue: z.array(z.object({ key: z.string(), label: z.string() })),
  topics: z.array(z.object({ id: z.number(), name: z.string(), description: z.string().nullable(), parent_id: z.number().nullable() })),
  concepts: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      definition: z.string().nullable(),
      description: z.string().nullable(),
      definition_is_placeholder: z.boolean().default(false),
      description_is_placeholder: z.boolean().default(false),
      topic_id: z.number().nullable(),
      review_status: z.string().nullable(),
      source,
      intelligence: z.object({ matched: z.boolean(), sections: sectionMap }),
      linked_outcomes: z.array(z.object({ outcome_id: z.number(), type: z.string().nullable(), code: z.string(), match_source: z.string().nullable() })),
    }),
  ),
  unmatched_intelligence: z.array(z.object({ concept_name: z.string() })),
  curriculum: z.object({
    goals: z.array(outcome),
    competencies: z.array(outcome),
    learning_outcomes: z.array(outcome),
    framework_links: z.array(
      z.object({
        theme: z.object({ name: z.string().nullable(), source_page: z.number().nullish() }),
        goals: z.array(outcome),
        competencies: z.array(outcome),
        learning_outcomes: z.array(outcome),
      }),
    ),
  }),
  textbook: z.object({
    status: z.string(),
    reason: z.string(),
    page_reference: z.enum(['per_block', 'chapter_range', 'none']),
    page_range: z.object({ from: z.number(), to: z.number() }).nullable(),
    truncated: z.boolean(),
    passages: z.array(z.object({ page: z.number().nullable(), kind: z.string(), text: z.string() })),
    pdf: z.object({ recorded: z.boolean(), url: webUrl, file_name: z.string().nullable(), note: z.string() }),
  }),
  lesson_plans: z.object({
    periods: z.array(
      z.object({
        period_type: z.string().nullable(),
        concept: z.string().nullable(),
        minutes: z.number().nullable(),
        learning_objectives: z.unknown(),
        plan: z.unknown(),
        source,
      }),
    ),
    chapter_plans: z.array(z.object({ fields: z.array(z.object({ label: z.string(), text: z.unknown() })), source })),
  }),
  images: z.object({
    library: z.array(
      z.object({
        id: z.number(),
        title: z.string().nullable(),
        caption: z.string().nullable(),
        alt_text: z.string().nullable(),
        license_label: z.string().nullable(),
        attribution: z.string().nullable(),
        thumbnail_url: webUrl,
        usable_in_video: z.boolean(),
        blocked_reason: z.string().nullable(),
      }),
    ),
    teacher_uploads: z.array(z.object({ id: z.uuid(), title: z.string(), caption: z.string().nullable(), credit: z.string().nullable(), width: z.number(), height: z.number() })),
    generated_slides: z.object({ count: z.number(), note: z.string(), references: z.array(z.object({ id: z.number(), source_url: webUrl })) }),
    textbook_figures: z.array(z.object({ page: z.number().nullable(), caption: z.string(), nearby_text: z.string() })),
  }),
  section_coverage: z.array(z.object({ key: z.string(), label: z.string(), concepts: z.number(), total: z.number() })),
  availability: z.array(
    z.object({ key: z.string(), label: z.string(), status: z.enum(['available', 'partial', 'missing']), count: z.number(), total: z.number().nullable(), detail: z.string().nullable() }),
  ),
  gaps: z.array(z.object({ code: z.string(), severity: z.enum(['blocker', 'warning', 'info']), message: z.string(), items: z.array(z.string()) })),
});

export type OfflineSourceData = z.infer<typeof sourceDataSchema>;
export type OfflineConcept = OfflineSourceData['concepts'][number];

export const imageDetailsSchema = z.object({
  title: z.string().trim().min(1, 'Give the picture a title.').max(150, 'Use 150 characters or fewer.'),
  caption: z.string().trim().max(300, 'Use 300 characters or fewer.'),
  credit: z.string().trim().max(200, 'Use 200 characters or fewer.'),
  rightsConfirmed: z.boolean().refine((value) => value, 'Confirm that the school may use this picture in a video.'),
});

export type ImageDetails = z.infer<typeof imageDetailsSchema>;

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Why a chosen file cannot be uploaded, or null. The server checks again; this only saves a wasted upload. */
export function imageFileProblem(file: { type: string; size: number } | null): string | null {
  if (!file) return 'Choose a picture.';
  if (!IMAGE_TYPES.includes(file.type)) return 'Only PNG, JPEG and WebP pictures can be uploaded.';
  if (file.size > MAX_IMAGE_BYTES) return 'The picture is too large. The limit is 8 MB.';
  return null;
}

/** A draft plan (Laravel `OfflinePlanner`). Only what the preview shows is described; the download keeps the server's JSON. */

const planRef = z.object({ table: z.string(), id: z.number(), field: z.string(), llm_model: z.string().nullish() });
const planPart = z.object({ text: z.string(), origin: z.enum(['copied', 'excerpt', 'composed']), refs: z.array(planRef) });
const namedConcept = z.object({ id: z.number(), name: z.string() });

export const planSchema = z.object({
  chapter_id: z.number(),
  title: z.string(),
  language: z.enum(['en', 'hi', 'gu']),
  stored_language: z.enum(['en', 'hi', 'gu']),
  readiness: z.object({ class: z.enum(['READY', 'PARTIAL', 'NOT_READY']), missing: z.array(z.object({ rule: z.string(), message: z.string() })) }),
  duration: z.object({ min_seconds: z.number(), max_seconds: z.number(), estimated_seconds: z.number(), status: z.enum(['within', 'short', 'long']) }),
  scenes: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      priority: z.enum(['must', 'should', 'could']),
      title: z.string(),
      narration_parts: z.array(planPart),
      on_screen_text: z.array(z.string()),
      visual: z.object({ template: z.string() }),
      estimated_seconds: z.number(),
    }),
  ),
  parts: z.array(z.object({ number: z.number(), scene_ids: z.array(z.string()), estimated_seconds: z.number() })),
  omitted: z.array(z.object({ what: z.string(), reason: z.string(), message: z.string(), concept: z.string().nullable(), count: z.number() })),
  warnings: z.array(z.object({ code: z.string(), message: z.string(), needs_acknowledgement: z.boolean(), concepts: z.array(namedConcept) })),
  confirmed_concept_ids: z.array(z.number()),
});

export type OfflinePlan = z.infer<typeof planSchema>;
export type OfflinePlanScene = OfflinePlan['scenes'][number];

export const planOptionsSchema = z
  .object({
    language: z.enum(['auto', 'en', 'hi', 'gu']),
    length: z.enum(['concise', 'standard', 'detailed', 'custom']),
    minutes: z.string().trim(),
  })
  .refine((o) => o.length !== 'custom' || (/^\d+$/.test(o.minutes) && Number(o.minutes) >= 3 && Number(o.minutes) <= 60), {
    message: 'Enter whole minutes from 3 to 60.',
    path: ['minutes'],
  });

export type PlanOptions = z.infer<typeof planOptionsSchema>;
export const DEFAULT_PLAN_OPTIONS: PlanOptions = { language: 'auto', length: 'standard', minutes: '12' };
