import { fetchLmsCourses, type ApiChapter, type LmsSubject } from './lmsCourses';
import { getRequestContext, getSyear } from '../request-context';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';
import type { PrayogshalaActivity } from './prayogshala';
import { pdfDownloadName, studyDeckPdfRequest } from '@/lib/study-deck/pdf';
import {
  normaliseGeneratableFormats,
  type GeneratableFormat,
} from '@/lib/question-generation/generatable-formats';

export interface Chapter {
  id: string;
  courseId: string;
  number: number;
  title: string;
  content_categories?: Record<string, unknown[]>;
  /** The chapter's topic breakdown (topic_master), in curriculum order. */
  topics?: ChapterTopic[];
  concepts?: ChapterConcept[];
  teachingMethodologies: string[];
  resources: {
    teacherResource: number;
    lessonPlanning: number;
    chapterMapping: number;
    hspContent: number;
    questions: number;
  };
  semantic?: ChapterSemantic;
}

export interface ChapterSemantic {
  semantic_id?: number;
  total_concepts?: number | string;
  learning_objective?: string;
  learning_objectives?: Array<{ objective?: string }>;
  learning_outcomes?: Array<{ outcome?: string }>;
  abilities?: Array<{
    ability?: string;
    verb?: string;
    concept_name?: string;
    description?: string;
    knowledge_refs?: string[];
  }>;
  assessment_blueprint?: Array<{
    assessment_type?: string;
    bloom_level?: string;
    dok_level?: string;
    difficulty?: string;
  }>;
  blooms_level?: Array<{
    level?: string;
    coverage_score?: number;
    concept_name?: string;
  }>;
  competency?: Array<{
    competency?: string;
  }>;
  dok?: Array<{
    level?: string;
    description?: string;
    concept_name?: string;
  }>;
  knowledge?: Array<{
    knowledge?: string;
  }>;
  misconceptions?: Array<{
    misconception?: string;
  }>;
  pedagogy?: Array<{
    strategy?: string;
    activity?: string;
  }>;
  prerequisites?: string[];
  real_world_applications?: Array<{
    application_type?: string;
    application?: string;
    example?: string;
  }>;
  skill?: Array<{
    skill?: string;
    ability_refs?: string[];
  }>;
  full_intelegance_json?: {
    chapter_summary?: string;
    concepts?: unknown[];
    assessments?: unknown[];
    learning_objective?: string;
    learning_objectives?: unknown[];
    learning_outcomes?: unknown[];
    misconceptions?: unknown[];
    pedagogy?: unknown[];
    prerequisites?: unknown[];
    real_world_applications?: unknown[];
    skill?: unknown[];
    knowledge?: unknown[];
    total_concepts?: number | string;
  };
  full_intelligence_json?: ChapterSemantic['full_intelegance_json'];
  md_content?: string;
  // Some Course Master API versions place the full entry directly on a
  // concept's semantic object instead of nesting it in `concepts[]`.
  concept?: ConceptIntelEntry['concept'];
  textbook_source?: ConceptIntelEntry['textbook_source'];
  knowledge_items?: ConceptIntelEntry['knowledge_items'];
  skills?: ConceptIntelEntry['skills'];
  competencies?: ConceptIntelEntry['competencies'];
  blooms?: ConceptIntelEntry['blooms'];
  pedagogy_recommendations?: ConceptIntelEntry['pedagogy_recommendations'];
  concept_relationships?: ConceptIntelEntry['concept_relationships'];
  evidence?: ConceptIntelEntry['evidence'];
  assessment_rubrics?: ConceptIntelEntry['assessment_rubrics'];
  agent_reasoning?: ConceptIntelEntry['agent_reasoning'];
}

/**
 * A topic inside a chapter. Chapters are split into topics, and topics into
 * concepts, so the chapter list drills chapter -> topic -> concept.
 */
export interface ChapterTopic {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  parentId?: string | null;
  sourceDocumentId?: string | null;
  sourceChapterKey?: string | null;
  sourceOrder?: number | null;
}

export interface ChapterConcept {
  id: string;
  title: string;
  description: string;
  /** topic_master.id this concept sits under, or null when it predates the topic split. */
  topicId: string | null;
  sourceDocumentId?: string | null;
  sourceChapterKey?: string | null;
  sourceOrder?: number | null;
  learningObjective?: string;
  semantic?: ChapterSemantic;
}

interface ApiChapterSource {
  id?: number;
  chapter_id?: number;
  chapter_name: string;
  chapter_desc?: string;
  sort_order?: number;
  concepts?: ApiChapterConceptSource[];
  total_content?: number | string;
  total_triz_content?: number | string;
  total_OER_content?: number | string;
  content_categories?: Record<string, unknown[]>;
  topics?: ApiChapterTopicSource[];
  subject_id?: number;
  standard_id?: number;
  semantic?: ChapterSemantic;
  semantic_id?: number;
  concept_description?: string;
  total_concepts?: number | string;
  learning_objective?: string;
  learning_objectives?: ChapterSemantic['learning_objectives'];
  learning_outcomes?: ChapterSemantic['learning_outcomes'];
  abilities?: ChapterSemantic['abilities'];
  knowledge?: ChapterSemantic['knowledge'];
  competency?: ChapterSemantic['competency'];
  dok?: ChapterSemantic['dok'];
  blooms_level?: ChapterSemantic['blooms_level'];
  misconceptions?: ChapterSemantic['misconceptions'];
  pedagogy?: ChapterSemantic['pedagogy'];
  prerequisites?: string[];
  real_world_applications?: ChapterSemantic['real_world_applications'];
  skill?: ChapterSemantic['skill'];
  assessment_blueprint?: ChapterSemantic['assessment_blueprint'];
  full_intelegance_json?: ChapterSemantic['full_intelegance_json'];
}

interface ApiChapterConceptSource {
  concept_id?: number | string;
  topic_id?: number | string | null;
  concept_name?: string;
  concept_description?: string;
  textbook_document_id?: number | string | null;
  textbook_chapter_key?: string | null;
  textbook_order?: number | string | null;
  semantic?: ChapterSemantic;
}

interface ApiChapterTopicSource {
  topic_id?: number | string;
  topic_name?: string;
  topic_description?: string | null;
  topic_sort_order?: number | string | null;
  main_topic_id?: number | string | null;
  textbook_document_id?: number | string | null;
  textbook_chapter_key?: string | null;
  textbook_order?: number | string | null;
}

export interface SubjectWithChapters {
  subject: LmsSubject | null;
  chapters: Chapter[];
}

function mapChapterConcepts(concepts: ApiChapterConceptSource[] | undefined): ChapterConcept[] {
  if (!Array.isArray(concepts)) return [];

  return concepts
    .map((concept, index) => ({
      id: String(concept.concept_id ?? index + 1),
      title: concept.concept_name ?? `Concept ${index + 1}`,
      description: concept.concept_description ?? '',
      topicId: normaliseTopicId(concept.topic_id),
      sourceDocumentId: normaliseTopicId(concept.textbook_document_id),
      sourceChapterKey: concept.textbook_chapter_key ?? null,
      sourceOrder: normaliseOrder(concept.textbook_order),
      learningObjective: concept.semantic?.learning_objective,
      semantic: concept.semantic,
    }))
    .filter((concept) => concept.title.trim());
}

function normaliseOrder(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const order = Number(value);
  return Number.isInteger(order) && order >= 0 ? order : null;
}

/** 0 and '' are "no topic" in the payload, so they normalise to null alongside null itself. */
function normaliseTopicId(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const id = String(value).trim();
  return id && id !== '0' ? id : null;
}

/**
 * Topics come back already sorted by topic_sort_order, but the sort column is
 * nullable, so ties fall back to payload order rather than jumping around.
 */
function mapChapterTopics(topics: ApiChapterTopicSource[] | undefined): ChapterTopic[] {
  if (!Array.isArray(topics)) return [];

  return topics
    .map((topic, index) => ({
      id: String(topic.topic_id ?? index + 1),
      title: topic.topic_name ?? `Topic ${index + 1}`,
      description: topic.topic_description ?? '',
      sortOrder: Number(topic.topic_sort_order) || index + 1,
      parentId: normaliseTopicId(topic.main_topic_id),
      sourceDocumentId: normaliseTopicId(topic.textbook_document_id),
      sourceChapterKey: topic.textbook_chapter_key ?? null,
      sourceOrder: normaliseOrder(topic.textbook_order),
    }))
    .filter((topic) => topic.title.trim());
}

function mapConceptCategories(concepts: ChapterConcept[], fallback?: Record<string, unknown[]>) {
  if (fallback && Object.keys(fallback).length > 0) return fallback;

  return concepts.reduce<Record<string, unknown[]>>((categories, concept) => {
    categories[concept.title] = concept.description ? [concept.description] : [];
    return categories;
  }, {});
}

function buildChapterSemantic(source: ApiChapterSource): ChapterSemantic | undefined {
  const nested = source.semantic ?? {};

  const stringifyLevel = (value: unknown): string | undefined => {
    if (value === null || value === undefined || value === '') return undefined;
    return String(value);
  };

  return {
    semantic_id: source.semantic_id ?? nested.semantic_id,
    total_concepts: source.total_concepts ?? nested.total_concepts,
    learning_objective: source.learning_objective ?? nested.learning_objective,
    learning_objectives: source.learning_objectives ?? nested.learning_objectives,
    learning_outcomes: source.learning_outcomes ?? nested.learning_outcomes,
    abilities: source.abilities ?? nested.abilities,
    knowledge: source.knowledge ?? nested.knowledge,
    competency: source.competency ?? nested.competency,
    // Normalised because the payload does not guarantee an array here.
    dok: asArray<NonNullable<ChapterSemantic['dok']>[number]>(source.dok ?? nested.dok).map((entry) => ({
      level: stringifyLevel(entry?.level),
      description: entry?.description,
      concept_name: entry?.concept_name,
    })),
    blooms_level: source.blooms_level ?? nested.blooms_level,
    misconceptions: source.misconceptions ?? nested.misconceptions,
    pedagogy: source.pedagogy ?? nested.pedagogy,
    prerequisites: source.prerequisites ?? nested.prerequisites,
    real_world_applications: source.real_world_applications ?? nested.real_world_applications,
    skill: source.skill ?? nested.skill,
    assessment_blueprint: source.assessment_blueprint ?? nested.assessment_blueprint,
    full_intelegance_json: source.full_intelegance_json ?? nested.full_intelegance_json,
  };
}

export interface ConceptIntelAbility {
  ability?: string;
  verb?: string;
  description?: string;
  knowledge_refs?: string[];
  concept_name?: string;
}

export interface ConceptIntelSkill {
  skill?: string;
  ability_refs?: string[];
  concept_name?: string;
}

export interface ConceptIntelKnowledge {
  knowledge?: string;
  [key: string]: unknown;
}

export interface ConceptIntelCompetency {
  competency?: string;
  [key: string]: unknown;
}

export interface ConceptIntelObjective {
  objective?: string;
  [key: string]: unknown;
}

export interface ConceptIntelOutcome {
  outcome?: string;
  [key: string]: unknown;
}

export interface ConceptIntelBloom {
  level?: string;
  coverage_score?: number;
  [key: string]: unknown;
}

export interface ConceptIntelDok {
  level?: string;
  description?: string;
  [key: string]: unknown;
}

export interface ConceptIntelPrerequisite {
  concept_name?: string;
  prerequisite_type?: string;
  [key: string]: unknown;
}

export interface ConceptIntelMisconception {
  misconception?: string;
  [key: string]: unknown;
}

export interface ConceptIntelRealWorld {
  application_type?: string;
  application?: string;
  example?: string;
  [key: string]: unknown;
}

export interface ConceptIntelPedagogy {
  strategy?: string;
  [key: string]: unknown;
}

export interface ConceptIntelAssessment {
  assessment_type?: string;
  bloom_level?: string;
  dok_level?: string;
  difficulty?: string;
  marks?: number;
  recommended_question?: string;
  [key: string]: unknown;
}

export interface ConceptIntelEntry {
  /** Set on entries written by the textbook extraction (document, pages, which sections it wrote). */
  textbook_source?: Record<string, unknown>;
  concept?: { concept_id?: string; concept_name?: string; [key: string]: unknown };
  knowledge_items?: ConceptIntelKnowledge[];
  abilities?: ConceptIntelAbility[];
  skills?: ConceptIntelSkill[];
  competencies?: ConceptIntelCompetency[];
  learning_objectives?: ConceptIntelObjective[];
  learning_outcomes?: ConceptIntelOutcome[];
  blooms?: ConceptIntelBloom[];
  dok?: ConceptIntelDok[];
  prerequisites?: ConceptIntelPrerequisite[];
  misconceptions?: ConceptIntelMisconception[];
  real_world_applications?: ConceptIntelRealWorld[];
  pedagogy_recommendations?: ConceptIntelPedagogy[];
  assessment_blueprint?: ConceptIntelAssessment[];
  concept_relationships?: Array<{
    source_concept?: string;
    target_concept?: string;
    relation_type?: string;
    [key: string]: unknown;
  }>;
  evidence?: Array<{
    source_type?: string;
    source_text?: string;
    [key: string]: unknown;
  }>;
  assessment_rubrics?: {
    concept_name?: string;
    teaching_notes?: string;
    items?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
  agent_reasoning?: {
    cognitive?: string;
    pedagogy?: string;
    assessment?: string;
    rubrics?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ConceptIntelligenceData {
  learningObjective: string;
  totalConcepts: number;
  knowledge: string[];
  abilities: ConceptIntelAbility[];
  skills: ConceptIntelSkill[];
  competencies: ConceptIntelCompetency[];
  learningObjectives: ConceptIntelObjective[];
  learningOutcomes: ConceptIntelOutcome[];
  blooms: ConceptIntelBloom[];
  dok: ConceptIntelDok[];
  prerequisites: string[];
  misconceptions: ConceptIntelMisconception[];
  realWorld: ConceptIntelRealWorld[];
  pedagogy: ConceptIntelPedagogy[];
  assessmentBlueprint: ConceptIntelAssessment[];
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/**
 * The semantic-intelligence payload is generated per chapter and its list fields
 * are not guaranteed to arrive as arrays â€” a single entry can come through as a
 * bare object, and a list can arrive as a JSON string. Everything downstream maps
 * and filters these, so they are normalised to arrays at the boundary.
 */
function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value === null || value === undefined || value === '') return [];

  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed as T[];
      return parsed === null || parsed === undefined ? [] : [parsed as T];
    } catch {
      return [value as T];
    }
  }

  return [value as T];
}

/**
 * Text out of a list whose entries may be objects keyed by `key`, or plain strings.
 */
function asTextList(value: unknown, key: string): string[] {
  return asArray<unknown>(value)
    .map((item) =>
      item && typeof item === 'object' ? asText((item as Record<string, unknown>)[key]) : asText(item)
    )
    .filter(Boolean);
}

/**
 * Teaching-pedagogy strategy names for a chapter, deduped in first-seen order.
 *
 * The generator writes these per concept, inside the heavy intelligence blob at
 * `full_intelegance_json.concepts[].pedagogy_recommendations[].strategy` - not
 * at the top level of the blob, and not on the chapter list payload at all
 * (`/lms/new_chapter_master` deliberately strips the blob, so a Chapter from
 * getSubjectAndChapters() carries no pedagogy). Callers must therefore pass a
 * result from fetchSemanticIntelligenceResult(); the other two shapes are read
 * defensively because older extractions did put pedagogy higher up.
 */
export function extractTeachingMethodologies(
  semantic: ChapterSemantic | SemanticIntelligenceResult | null | undefined
): string[] {
  if (!semantic) return [];

  const blob = semantic.full_intelegance_json ?? semantic.full_intelligence_json;

  return Array.from(
    new Set([
      ...asTextList(semantic.pedagogy, 'strategy'),
      ...asTextList(blob?.pedagogy, 'strategy'),
      ...asArray<Record<string, unknown>>(blob?.concepts).flatMap((concept) =>
        asTextList(concept?.pedagogy_recommendations, 'strategy')
      ),
    ])
  );
}

export function getConceptIntelligenceData(
  chapter: Chapter,
  conceptTitle: string,
  conceptId?: string
): ConceptIntelligenceData {
  const semantic = chapter.semantic ?? {};
  const concept = (chapter.concepts ?? []).find((item) => conceptId && item.id === conceptId)
    ?? (chapter.concepts ?? []).find((item) => item.title === conceptTitle);
  const conceptSemantic = concept?.semantic as ChapterSemantic | undefined;

  // new_chapter_master now returns the concept list beside the chapter semantic
  // payload. Prefer a legacy concept-level payload when present, then fall back
  // to the chapter-level intelligence returned by the new response shape.
  const directEntry = conceptSemantic && (
    conceptSemantic.textbook_source ||
    conceptSemantic.concept ||
    conceptSemantic.knowledge_items ||
    conceptSemantic.abilities ||
    conceptSemantic.skills ||
    conceptSemantic.competencies ||
    conceptSemantic.blooms ||
    conceptSemantic.dok ||
    conceptSemantic.learning_objectives ||
    conceptSemantic.learning_outcomes
  ) ? conceptSemantic as ConceptIntelEntry : undefined;
  const entries = asArray<ConceptIntelEntry>(
    conceptSemantic?.full_intelegance_json?.concepts ??
      conceptSemantic?.full_intelligence_json?.concepts ??
      semantic.full_intelegance_json?.concepts ??
      semantic.full_intelligence_json?.concepts
  );
  // Match by name (trimmed, case-insensitive). The old "first entry" fallback stays only for a single generator-written
  // entry; a textbook-extracted entry (it carries textbook_source) is never shown under a different concept.
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const only = entries.length === 1 && !entries[0]?.textbook_source ? entries[0] : undefined;
  const entry = directEntry ??
    (conceptId ? entries.find((item) => String(item?.concept?.concept_id ?? '') === conceptId) : undefined) ??
    entries.find((item) => item?.concept?.concept_name === conceptTitle) ??
    entries.find((item) => norm(item?.concept?.concept_name) === norm(conceptTitle)) ??
    only ??
    {};

  const knowledgeFromItems = asTextList(entry.knowledge_items, 'knowledge');
  const knowledge = knowledgeFromItems.length > 0
    ? knowledgeFromItems
    : asTextList(conceptSemantic?.knowledge ?? semantic.knowledge, 'knowledge');

  const prerequisitesFromEntry = asTextList(entry.prerequisites, 'concept_name');
  const prerequisites =
    prerequisitesFromEntry.length > 0
      ? prerequisitesFromEntry
      : asTextList(conceptSemantic?.prerequisites ?? semantic.prerequisites, 'concept_name');

  // Each list prefers the concept-level entry and falls back to the chapter-level
  // payload, so an entry that is present but empty must not mask the fallback.
  const pick = <T,>(entryValue: unknown, semanticValue: unknown): T[] => {
    const fromEntry = asArray<T>(entryValue);
    return fromEntry.length > 0 ? fromEntry : asArray<T>(semanticValue);
  };

  return {
    learningObjective: asText(conceptSemantic?.learning_objective) || asText(semantic.learning_objective) || asText(semantic.full_intelegance_json?.chapter_summary),
    totalConcepts: Number(conceptSemantic?.total_concepts ?? semantic.total_concepts) || (chapter.concepts ?? []).length || 0,
    knowledge,
    abilities: pick(entry.abilities, conceptSemantic?.abilities ?? semantic.abilities),
    skills: pick(entry.skills, conceptSemantic?.skill ?? semantic.skill),
    competencies: pick(entry.competencies, conceptSemantic?.competency ?? semantic.competency),
    learningObjectives: pick(entry.learning_objectives, conceptSemantic?.learning_objectives ?? semantic.learning_objectives),
    learningOutcomes: pick(entry.learning_outcomes, conceptSemantic?.learning_outcomes ?? semantic.learning_outcomes),
    blooms: pick(entry.blooms, conceptSemantic?.blooms_level ?? semantic.blooms_level),
    dok: pick(entry.dok, conceptSemantic?.dok ?? semantic.dok),
    prerequisites,
    misconceptions: pick(entry.misconceptions, conceptSemantic?.misconceptions ?? semantic.misconceptions),
    realWorld: pick(entry.real_world_applications, conceptSemantic?.real_world_applications ?? semantic.real_world_applications),
    pedagogy: pick(entry.pedagogy_recommendations, conceptSemantic?.pedagogy ?? semantic.pedagogy),
    assessmentBlueprint: pick(entry.assessment_blueprint, conceptSemantic?.assessment_blueprint ?? semantic.assessment_blueprint),
  };
}

export interface NewChapterMasterResponse {
  status?: boolean;
  status_code?: number;
  message?: string;
  /** The names behind the ids in the request, from the subject and standard tables. */
  subject_name?: string | null;
  standard_name?: string | null;
  pagination?: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    from: number;
    to: number;
  };
  data: ApiChapterSource[];
}

export interface NewChapterMasterRequest {
  sub_institute_id: number;
  standard_id: number;
  subject_id: number;
}

export interface ChapterContentAsset {
  /**
   * content_master.id for stored content.
   *
   * H5P assets are merged into this list by the backend H5PContentAdapter and carry a
   * NAMESPACED string id ("h5p:scenario:7") instead, so an H5P item can never be
   * mistaken for a content_master row by anything that writes back. Their real primary
   * key is exposed separately as h5p_source_id.
   */
  id: number | string;
  title: string;
  description: string | null;
  filename: string | null;
  url: string | null;
  file_type: string | null;
  content_category: string | null;
  concept_id?: number | string | null;
  /** lms_concept.name, resolved through content_master.concept_id. */
  concept_name?: string | null;
  created_at: string | null;
  source?: string | null;

  /**
   * Ownership overlay (tracker row 4). Added by ContentOwnershipDecorator; absent on
   * deployments where the provenance backfill has not run.
   */
  ownership?: 'platform' | 'school' | 'teacher' | null;
  layer?: 'platform' | 'school' | 'mine' | 'unclassified';

  /**
   * Format axis (tracker row 2). 'h5p' marks an interactive item merged in from the
   * h5p_* tables rather than stored in content_master.
   */
  format?: string | null;
  h5p_source_id?: number;
  h5p_kind?: string;
  h5p_type?: string;
  /** Route of the existing H5P editor this item opens in. */
  deep_link?: string;
  /**
   * Prayogshala items are merged in by the backend like H5P ones: a namespaced string id
   * ("prayogshala:7"), content_category 'Prayogshala', and the whole activity under
   * `prayogshala` so opening one needs no second request.
   */
  prayogshala?: PrayogshalaActivity;
  topic_name?: string | null;
  /** Canonical URL of a study deck's classroom PDF. Only present when the PDF is really stored. */
  pdf_url?: string;
  /** Section of the Videos tab this video is filed under ('chapter', 'concept', 'morning-circle', 'sustainable-cities'), or null. */
  video_group?: string | null;
  /**
   * Set by the server on a stored study deck (Classroom Presentation or branching scenario), read from the item's own file
   * name and from the run that stored it. A value the server cannot tell is null; see lib/coursePresentation/resourceCard.
   */
  content_id?: number | null;
  teaching_method?: string | null;
  teaching_method_label?: string | null;
  teaching_method_short?: string | null;
  content_format?: string | null;
  content_format_label?: string | null;
  generation_status?: string | null;
  generation_run_id?: string | null;
  /**
   * Set by the server on a study document: revision notes, a remedial class or classroom activities written by the study
   * pipeline, whose PDF is the primary file and which open in place with an online practice (see lib/study-document).
   * Absent on every other row, and never guessed from a title or a category.
   */
  study_doc_kind?: 'revision_notes' | 'remedial' | 'activities' | null;
  /**
   * Set by the server on an interactive classroom activity (a stored task card with steps and a worksheet): the printed
   * activity code ("A1") and how many steps it has. Its deep_link opens the activity player. Absent on every other row,
   * including the PDF task cards filed under the same category.
   */
  activity_code?: string;
  activity_steps?: number;
}

/**
 * Download a study deck's classroom PDF. The server finds the file from the content item and checks that the item
 * belongs to this chapter and school; the browser only receives the bytes.
 */
export async function downloadStudyDeckPdf(chapterId: number, contentId: number, subInstituteId: number, fileName?: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lms-study-deck/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/pdf' },
    body: JSON.stringify(studyDeckPdfRequest(chapterId, contentId, subInstituteId)),
  });
  if (!res.ok) {
    let message = 'Couldn’t download the PDF.';
    try {
      message = ((await res.json()) as { message?: string }).message || message;
    } catch {
      /* keep the default */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = pdfDownloadName(res.headers.get('Content-Disposition'), fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface ChapterContentResponse {
  id: number;
  chapter_name: string;
  content_categories: Record<string, ChapterContentAsset[]>;
}

export interface SemanticIntelligenceChapter {
  id: number;
  document_tittle?: string;
  subject_name?: string;
  standard?: string;
  syear?: string;
  chapter_number?: string | number;
  created_at?: string;
  is_processed?: boolean | number;
}

export interface SemanticIntelligenceResult extends ChapterSemantic {
  id?: number;
  extraction_id?: number;
  chapter_id?: number;
  md_content?: string;
}

export type IntelligenceQuestionType = 'mcq' | 'narrative';

export type IntelligenceBloomLevel =
  | 'Remember'
  | 'Understand'
  | 'Apply'
  | 'Analyze'
  | 'Evaluate'
  | 'Create';

/**
 * One row of the binding quota table the generator works to: how many questions
 * to write at a given Bloom level, and the difficulty and marks they carry.
 *
 * Sending `quota` makes the mix explicit. Omitting it leaves the server to
 * distribute the total itself - from the chapter's intelligence slice where one
 * exists, otherwise from its own default Bloom weighting.
 */
export interface IntelligenceQuestionQuotaRow {
  level: IntelligenceBloomLevel;
  count: number;
  difficulty?: string;
  /** Ignored for MCQ, which the server always scores at 1 mark. */
  points?: number;
}

/**
 * NOTE: `sub_institute_id` and `created_by` are deliberately absent.
 *
 * The endpoint now runs behind `api.session`, which derives the tenant and the
 * author from the verified JWT. Posting them was how any caller could write AI
 * questions into any school attributed to any user; the server ignores them now
 * (they are not in the validator), so sending them would be misleading.
 */
export interface GenerateIntelligenceQuestionsRequest {
  concept_id: number;
  subject_id: number;
  standard_id: number;
  chapter_id: number;
  /**
   * The `question_type_catalog.code` to generate, from the formats endpoint
   * (fetchGeneratableQuestionFormats). The teacher picks it; the model never does.
   *
   * There is deliberately no `question_type_id` here: the server resolves it from
   * the catalogue, and ignores one if it is sent. `question_type` ('mcq' |
   * 'narrative') still works as a legacy alias for callers that predate formats.
   */
  question_format_code?: string;
  /**
   * Several catalogue codes in one request. The server validates each against the
   * same registry + catalogue rules, splits `total_questions` evenly across them
   * (registry order, remainder to the first formats) and generates each share through
   * the ordinary single-format path. One entry behaves exactly like `question_format_code`.
   * Wins over `question_format_code` when both are sent.
   */
  question_format_codes?: string[];
  question_type?: IntelligenceQuestionType;
  total_questions: number;
  grade_id?: number;
  quota?: IntelligenceQuestionQuotaRow[];
}

export interface GeneratedQuestionPreview {
  id: number;
  /** The catalogue code the question was generated as ('mcq', 'true_false', ...). */
  question_type: string;
  question_title: string;
  description?: string;
  subconcept?: string;
  points?: number;
  hint_text?: string | null;
  learning_outcome?: string[];
  answer?: {
    sub_type?: string;
    bloom_level?: string;
    dok_level?: number;
    difficulty?: string;
    options?: Array<{
      label?: string;
      text?: string;
      is_correct?: boolean;
      distractor_type?: string;
      rationale?: string;
    }>;
    correct_option?: string;
    explanation?: string;
    remediation?: string;
    model_answer?: string;
    marking_points?: Array<{
      criterion?: string;
      knowledge_ref?: string;
      mark?: number;
    }>;
    /** fill_blank: one answer per gap, in order. */
    answers?: string[];
    /** match_following: the structured pairs, in answer-key order. */
    pairs?: Array<{ left: string; right: string }>;
    /** assertion_reason: the two halves, kept apart. */
    assertion?: string;
    reason?: string;
    /** numerical: the unit and the working. */
    unit?: string | null;
    solution_steps?: string[];
    /** case_study: the context and its lettered parts. */
    stimulus?: string | null;
    sub_parts?: Array<{ label?: string; text?: string; marks?: number; model_answer?: string }>;
    /** true_false: the verdict as a boolean. */
    statement_truth?: boolean;
  };
}

/** One format's outcome inside a multi-format generation run. */
export interface GeneratedFormatResult {
  question_format_code: string;
  label: string;
  question_type_id?: number | null;
  /** False when this format produced nothing (the others may still have succeeded). */
  status: boolean;
  message: string;
  requested: number;
  generated: number;
  inserted: number;
  skipped_duplicate: number;
  skipped_invalid: number;
}

export interface GenerateIntelligenceQuestionsResponse {
  status: boolean;
  message: string;
  data?: {
    requested?: number;
    generated?: number;
    inserted?: number;
    skipped_duplicate?: number;
    skipped_invalid?: number;
    question_ids?: number[];
    questions?: GeneratedQuestionPreview[];
    /** The catalogue code the run generated, echoed by the server. Null for the legacy narrative alias, and for a multi-format run. */
    question_format_code?: string | null;
    /** Every format the run covered, in the order the server ran them. */
    question_format_codes?: string[];
    /** One entry per format of a multi-format run: what each was asked for and what it produced. */
    formats?: GeneratedFormatResult[];
    /** Resolved server-side from the catalogue, never taken from the request. */
    question_type_id?: number;
    missing_slice?: boolean;
    [key: string]: unknown;
  };
}

function responseContext(res: Response) {
  const status = [res.status, res.statusText].filter(Boolean).join(' ');
  const source = res.url ? ` from ${res.url}` : '';
  return status || source ? ` (${status}${source})` : '';
}

function extractHtmlMessage(text: string) {
  const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (title?.trim()) {
    return title.replace(/\s+/g, ' ').trim();
  }

  return text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

async function readApiJson(res: Response, fallback: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  const trimmed = text.trim();

  if (!trimmed) {
    return {};
  }

  const contentType = res.headers.get('content-type') ?? '';
  const looksLikeJson =
    contentType.toLowerCase().includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return { data: parsed };
    } catch {
      // Fall through so HTML error pages that start with "<" become readable messages.
    }
  }

  const message = extractHtmlMessage(trimmed) || 'The server returned a non-JSON response.';
  throw new Error(`${fallback}: ${message}${responseContext(res)}`);
}

// TODO(backend): confirm the real store endpoint + field contract with the API team.
// Once known, uncomment the fetch in `uploadChapterContent` below and remove the stub return.
export const CHAPTER_CONTENT_STORE_ENDPOINT = '/api/lms-chapter-content/upload';

export interface UploadChapterContentInput {
  chapter_id: number;
  sub_institute_id: number;
  user_id: number;
  /**
   * Role of the signed-in user. The store endpoint only accepts Admin / Teacher /
   * LMS Teacher, and has no Laravel session to read it from on an API call, so it
   * has to travel with the request or the upload is rejected as unauthorized.
   */
  user_profile_name: string;
  subject_id?: number;
  standard_id?: number;
  syear?: string;
  /** Presentation | Video | Revision notes | Classroom activity */
  content_type: string;
  /** Presentation type / Video type kept as the stored content_category. */
  content_category: string;
  /** Selected concept id, or null for chapter-wise content. */
  concept_id?: number | string | null;
  title: string;
  /** File upload (Upload file tab). */
  file?: File | null;
  /** External link (Add link tab). */
  url?: string | null;
}

export interface UploadChapterContentResult {
  status: boolean;
  message: string;
  asset?: ChapterContentAsset;
}

/**
 * Persists an uploaded content item for a chapter.
 *
 * NOTE: The backend store endpoint is not wired yet (see task decision:
 * "frontend only for now"). This assembles the multipart payload exactly as the
 * API is expected to receive it and is ready to switch on â€” flip `PERSIST_ENABLED`
 * to true (and confirm CHAPTER_CONTENT_STORE_ENDPOINT) once the endpoint exists.
 */
export async function uploadChapterContent(
  input: UploadChapterContentInput
): Promise<UploadChapterContentResult> {
  const form = new FormData();
  form.append('chapter_id', String(input.chapter_id));
  form.append('sub_institute_id', String(input.sub_institute_id));
  form.append('user_id', String(input.user_id));
  form.append('user_profile_name', input.user_profile_name);
  if (input.subject_id != null) form.append('subject_id', String(input.subject_id));
  if (input.standard_id != null) form.append('standard_id', String(input.standard_id));
  if (input.syear) form.append('syear', input.syear);
  form.append('content_type', input.content_type);
  form.append('content_category', input.content_category);
  if (input.concept_id != null && input.concept_id !== '') {
    form.append('concept_id', String(input.concept_id));
  }
  form.append('title', input.title);
  if (input.file) form.append('filename', input.file);
  if (input.url) form.append('link', input.url);

  const PERSIST_ENABLED = true;
  if (!PERSIST_ENABLED) {
    return { status: true, message: 'Saved on this device only.' };
  }

  const res = await fetch(`${API_BASE_URL}${CHAPTER_CONTENT_STORE_ENDPOINT}`, {
    method: 'POST',
    body: form,
  });
  const raw = await readApiJson(res, 'Couldn’t save content');
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t save content'));
  }
  return {
    status: true,
    message: (raw.message as string) || 'Content saved.',
    asset: (raw.data ?? undefined) as ChapterContentAsset | undefined,
  };
}

export async function fetchChapterContent(
  chapterId: number,
  subInstituteId: number,
  options?: {
    contentCategory?: string;
    conceptWise?: boolean;
    source?: string;
  }
): Promise<ChapterContentResponse> {
  const body: Record<string, unknown> = {
    chapter_id: chapterId,
    sub_institute_id: subInstituteId,
  };

  if (options?.contentCategory) {
    body.content_category = options.contentCategory;
  }
  if (options?.conceptWise !== undefined) {
    body.concept_wise = options.conceptWise;
  }
  if (options?.source) {
    body.source = options.source;
  }

  // The token is what scopes Prayogshala to the caller's institute on the server; the
  // sub_institute_id in the body is only honoured for the older content types.
  const { token } = buildSessionContext();
  const res = await fetch(`${API_BASE_URL}/api/lms-chapter-content`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const raw = await readApiJson(res, 'Failed to fetch chapter content');
  if (!res.ok || Number(raw.status_code) !== 1) {
    throw new Error((raw.message as string) || 'Failed to fetch chapter content');
  }

  const data = (raw.data ?? {}) as Record<string, unknown>;
  return {
    id: Number(data.id ?? chapterId),
    chapter_name: String(data.chapter_name ?? ''),
    content_categories: (data.content_categories ?? {}) as Record<string, ChapterContentAsset[]>,
  };
}

function getApiErrorMessage(raw: Record<string, unknown>, fallback: string) {
  const errors = raw.errors;
  if (errors && typeof errors === 'object') {
    for (const value of Object.values(errors as Record<string, unknown>)) {
      if (Array.isArray(value) && value.length > 0) {
        return String(value[0]);
      }
      if (typeof value === 'string' && value.trim()) {
        return value;
      }
    }
  }

  return (raw.message as string) || fallback;
}

export async function generateIntelligenceQuestions(
  request: GenerateIntelligenceQuestionsRequest
): Promise<GenerateIntelligenceQuestionsResponse> {
  const session = buildSessionContext();

  if (!session.token) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  const res = await fetch(`${API_BASE_URL}/api/intelligence/questions/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      // Required: the endpoint is behind `api.session`, and the tenant/author
      // written to lms_question_master come from this token, not the body.
      Authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify(request),
  });

  const raw = await readApiJson(res, 'Couldn’t generate questions');
  if (res.status === 401) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (res.status === 403) {
    throw new Error(
      getApiErrorMessage(raw, 'You are not authorised to generate questions for this concept.')
    );
  }
  if (res.status === 429) {
    throw new Error(
      getApiErrorMessage(raw, 'Too many generation requests. Please wait a moment and try again.')
    );
  }
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t generate questions'));
  }

  return {
    status: Boolean(raw.status),
    message: (raw.message as string) || 'Questions generated successfully.',
    data: raw.data as GenerateIntelligenceQuestionsResponse['data'],
  };
}

/**
 * The question formats a teacher can generate.
 *
 * Served by the backend as the formats that are BOTH in `question_type_catalog` and
 * implemented by the generator, so the modal lists exactly what will work and
 * nothing is hardcoded here. Behind the same bearer-token gate as generation, but
 * not rate limited: it spends nothing.
 */
export async function fetchGeneratableQuestionFormats(): Promise<GeneratableFormat[]> {
  const session = buildSessionContext();

  if (!session.token) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  const res = await fetch(`${API_BASE_URL}/api/intelligence/questions/formats`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
  });

  const raw = await readApiJson(res, 'Failed to load the question formats');
  if (res.status === 401) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (res.status === 403) {
    throw new Error(
      getApiErrorMessage(raw, 'You are not authorised to generate questions.')
    );
  }
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Failed to load the question formats'));
  }

  // Defensive: an entry that is not a usable format is dropped, never rendered as a
  // card the teacher could pick and then watch fail.
  return normaliseGeneratableFormats(raw.data);
}

export async function fetchSemanticIntelligenceChapters(init?: RequestInit): Promise<SemanticIntelligenceChapter[]> {
  const res = await fetch(`${API_BASE_URL}/api/semantic-intelligence`, init);
  const raw = await readApiJson(res, 'Failed to fetch semantic intelligence chapters');

  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Failed to fetch semantic intelligence chapters'));
  }

  const data = Array.isArray(raw.data) ? raw.data : Array.isArray(raw) ? raw : [];
  return data as SemanticIntelligenceChapter[];
}

export async function fetchSemanticIntelligenceResult(
  extractionId: string | number,
  init?: RequestInit
): Promise<SemanticIntelligenceResult | null> {
  const res = await fetch(`${API_BASE_URL}/api/semantic-intelligence/${extractionId}/result`, init);
  const raw = await readApiJson(res, 'Failed to fetch semantic intelligence result');

  if (res.status === 404) {
    return null;
  }

  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Failed to fetch semantic intelligence result'));
  }

  const data = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as SemanticIntelligenceResult;
  return data;
}

export async function fetchNewChapterMaster(
  request: NewChapterMasterRequest
): Promise<NewChapterMasterResponse> {
  const { token } = buildSessionContext();

  const url = new URL(`${API_BASE_URL}/lms/new_chapter_master`);
  url.searchParams.set('type', 'API');
  url.searchParams.set('sub_institute_id', String(request.sub_institute_id));
  url.searchParams.set('standard_id', String(request.standard_id));
  url.searchParams.set('subject_id', String(request.subject_id));

  const res = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const raw = await readApiJson(res, 'Failed to fetch chapters');
  if (!res.ok) {
    throw new Error((raw.message as string) || 'Failed to fetch chapters');
  }
  if ((raw.status as boolean) === false) {
    throw new Error((raw.message as string) || 'Chapter master request failed');
  }
  if ((raw.status_code as number) && (raw.status_code as number) !== 1) {
    throw new Error((raw.message as string) || 'Chapter master request failed');
  }

  return {
    status: (raw.status as boolean) ?? true,
    status_code: raw.status_code as number | undefined,
    message: raw.message as string | undefined,
    subject_name: typeof raw.subject_name === 'string' && raw.subject_name.trim() ? raw.subject_name : null,
    standard_name: typeof raw.standard_name === 'string' && raw.standard_name.trim() ? raw.standard_name : null,
    pagination: raw.pagination as NewChapterMasterResponse['pagination'] | undefined,
    data: (raw.data as ApiChapterSource[]) ?? [],
  };
}

export interface QuestionBankApiQuestion {
  id: number;
  chapter_id: number;
  /** topic_master.id â€” a different id space from concept_id. */
  topic_id?: number | null;
  /** lms_concept.id the question is filed under. */
  concept_id?: number | null;
  /** Concept name stored on the question itself, for rows whose ids don't resolve. */
  concept?: string | null;
  /** PAL learning-flow category, e.g. 'misconception_detection'. Null on rows
   *  generated before the category column existed. */
  category?: string | null;
  question: string;
  /** Collapsed to 'MCQ' | 'Narrative' -- what the grading engine and the
   *  edit dialog understand. */
  question_type: string;
  /** Display label from question_type_catalog, e.g. 'Assertion & Reason'. */
  question_type_raw?: string;
  /** Stable machine code from question_type_catalog, e.g. 'assertion_reason'.
   *  Null on AI-generated rows, which have no extraction sidecar. */
  question_type_code?: string | null;
  options?: Array<{
    label: string;
    text: string;
    is_correct?: boolean;
  }>;
  model_answer?: string;
  marks?: number;
  bloom?: string | null;
  difficulty?: string | null;
  dok?: string | null;
  publisher?: string | null;

  /** Everything below is recorded by the extraction pipeline and is
   *  null/empty on AI-generated rows. */
  exam_section?: string | null;
  item_number?: string | null;
  attribution?: string | null;
  licence?: string | null;
  validation_status?: string | null;
  figure_required?: boolean;
  figures?: Array<{
    url: string | null;
    sha256: string | null;
    width: number | null;
    height: number | null;
    caption: string | null;
    ocr_text: string | null;
    page: number | null;
  }>;
  concept_confidence?: number | null;
  /** 0 = a validator held it: visible to a teacher, not servable to a learner. */
  status?: number;
  source?: 'extracted' | 'ai_generated';
  assertion?: string | null;
  reason?: string | null;
  sub_part_labels?: string[];
  /** Structured match-the-following pairs; null on every row written before the format-driven generator. */
  pairs?: Array<{ left: string; right: string }> | null;
  /** Drag-the-words word bank; null on every row that has none. */
  distractors?: string[] | null;
  /** Image-based Drag & Drop payload; null on every row that has none. Checked again by readDragDrop(). */
  drag_drop?: import('@/lib/h5p/question-bank-h5p-map').DragDropData | null;
  hotspots?: Array<{ label: string; x: number; y: number; feedback?: string }> | null;
  image_ref?: { file?: string; title?: string; source?: string; url?: string } | null;
  interaction_settings?: Record<string, unknown> | null;
  correct_option?: string | null;
}

/** One row of question_type_catalog -- the question-form vocabulary. */
export interface QuestionTypeCatalogEntry {
  code: string;
  label: string;
  exam_section?: string | null;
  default_marks?: number | null;
  is_standard?: number;
  /** The coarse type this form belongs to (1 = MCQ, 2 = Narrative), for
   *  filtering the Format dropdown by the Question Type already chosen. */
  lms_question_type_id?: number | null;
  /** Set when this form belongs to one publisher rather than the standard set. */
  publisher?: string | null;
  /** 1 = active catalogue form. 0 = in use by existing questions but not an
   *  active catalogue form, so it must not be offered when adding a question. */
  status?: number;
  total?: number;
}

/**
 * The question-form vocabulary, for the bank's type dropdown.
 *
 * Served by ApiQuestionBankController rather than derived from the loaded
 * page, so a form that exists but has no question on screen is still spelled
 * and ordered the way the catalogue defines it.
 */
export async function fetchQuestionTypeCatalog(
  subInstituteId?: number | string
): Promise<QuestionTypeCatalogEntry[]> {
  const res = await fetch(`${API_BASE_URL}/api/question-bank/question-types`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subInstituteId ? { sub_institute_id: subInstituteId } : {}),
  });

  const raw = await readApiJson(res, 'Failed to fetch question types');
  if (!res.ok || raw.status === false) {
    throw new Error((raw.message as string) || 'Failed to fetch question types');
  }

  return (raw.data as QuestionTypeCatalogEntry[]) ?? [];
}

/** A dropdown option with how many questions currently carry it. */
export interface CountedOption {
  id?: number;
  code?: string;
  value?: string | number;
  name?: string;
  label?: string;
  total?: number;
  publisher?: string | null;
  short_name?: string | null;
}

/**
 * Every facet the bank can filter on, for one scope.
 *
 * Sourced from the server rather than from the questions currently on screen:
 * a chapter whose questions are all AI-generated still needs a Bloom dropdown,
 * and deriving the options from the loaded page is what made the filter set
 * appear only on the one chapter that had extracted questions.
 */
export interface QuestionBankFacets {
  standards: CountedOption[];
  subjects: CountedOption[];
  chapters: CountedOption[];
  concepts: CountedOption[];
  question_types: QuestionTypeCatalogEntry[];
  publishers: CountedOption[];
  bloom_levels: CountedOption[];
  difficulty_levels: CountedOption[];
  dok_levels: CountedOption[];
  exam_sections: CountedOption[];
}

export const EMPTY_QUESTION_BANK_FACETS: QuestionBankFacets = {
  standards: [],
  subjects: [],
  chapters: [],
  concepts: [],
  question_types: [],
  publishers: [],
  bloom_levels: [],
  difficulty_levels: [],
  dok_levels: [],
  exam_sections: [],
};

export async function fetchQuestionBankFacets(
  scope: {
    sub_institute_id?: number | string;
    standard_id?: number | string;
    subject_id?: number | string;
    chapter_id?: number | string;
  },
  signal?: AbortSignal
): Promise<QuestionBankFacets> {
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(scope)) {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') {
      body[key] = value;
    }
  }

  const res = await fetch(`${API_BASE_URL}/api/question-bank/filters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const raw = await readApiJson(res, 'Failed to fetch question bank filters');
  if (!res.ok || raw.status === false) {
    throw new Error((raw.message as string) || 'Failed to fetch question bank filters');
  }

  return { ...EMPTY_QUESTION_BANK_FACETS, ...((raw.data as Partial<QuestionBankFacets>) ?? {}) };
}

export interface QuestionBankApiResponse {
  status: boolean;
  message: string;
  data: QuestionBankApiQuestion[];
}

export async function fetchQuestionBank(chapterId: number): Promise<QuestionBankApiResponse> {
  const res = await fetch(`${API_BASE_URL}/api/lms-question-bank`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chapter_id: chapterId }),
  });

  const raw = await readApiJson(res, 'Failed to fetch question bank');
  if (!res.ok || raw.status === false) {
    throw new Error((raw.message as string) || 'Failed to fetch question bank');
  }

  return {
    status: Boolean(raw.status),
    message: (raw.message as string) || 'Questions fetched successfully.',
    data: (raw.data as QuestionBankApiQuestion[]) ?? [],
  };
}

export interface CreateQuestionBankPayload {
  chapter_id: number;
  subject_id: number;
  standard_id: number;
  sub_institute_id: number;
  question: string;
  question_type: 'MCQ' | 'Narrative';
  marks: number;
  concept_id?: number | null;
  concept?: string | null;
  model_answer?: string | null;
  question_type_code?: string | null;
  /** Set together: the question's content lives in this h5p_<type> row
   *  rather than in `options`/`model_answer`, which are omitted entirely. */
  h5p_content_type?: string | null;
  h5p_content_id?: number | null;
  options?: Array<{ label: string; text: string; is_correct: boolean }>;
}

/**
 * Insert a brand-new Question Bank question. Previously there was no such
 * endpoint -- a newly "added" question only ever lived in local React state
 * and vanished on refresh. Also what an H5P-authored question calls, once the
 * H5P content itself has already been created and its id is known.
 */
export async function createQuestionBankQuestion(
  payload: CreateQuestionBankPayload
): Promise<{ id: number }> {
  const res = await fetch(`${API_BASE_URL}/api/lms-question-bank/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const raw = await readApiJson(res, 'Couldn’t add the question');
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t add the question'));
  }

  const data = raw.data as { id?: number } | undefined;
  return { id: Number(data?.id ?? 0) };
}

export interface UpdateQuestionBankPayload {
  id: number;
  sub_institute_id: number;
  question: string;
  question_type: 'MCQ' | 'Narrative';
  marks: number;
  concept_id?: number | null;
  concept?: string | null;
  model_answer?: string | null;
  /** question_type_catalog.code picked in the Question Format dropdown. Same
   *  field an extracted question reports read-only as question_type_code
   *  (QuestionBankApiQuestion above) -- a manual edit now writes it too, just
   *  to lms_question_master.question_format_code rather than the extraction
   *  sidecar. */
  question_type_code?: string | null;
  options?: Array<{ label: string; text: string; is_correct: boolean }>;
}

/**
 * Persist an edited Question Bank question. Writes to the same rows
 * fetchQuestionBank reads, so the caller only has to re-fetch to show the
 * stored result.
 */
export async function updateQuestionBankQuestion(
  payload: UpdateQuestionBankPayload
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lms-question-bank/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const raw = await readApiJson(res, 'Couldn’t save the question');
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t save the question'));
  }
}

export interface ReviewQuestionBankPayload {
  id: number;
  sub_institute_id: number;
  /** approve publishes the question; hold puts it back in the review queue. */
  action: 'approve' | 'hold';
  user_id?: number;
}

/**
 * Clear or re-raise the hold on a question a validator flagged.
 *
 * Held questions are visible to a teacher but not servable, and before this
 * there was no way to release one -- a validator false positive stranded the
 * question permanently.
 */
export async function reviewQuestionBankQuestion(
  payload: ReviewQuestionBankPayload
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lms-question-bank/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const raw = await readApiJson(res, 'Couldn’t update the question');
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t update the question'));
  }
}

export interface DeleteQuestionBankPayload {
  id: number;
  sub_institute_id: number;
}

/**
 * Remove a Question Bank question. The API soft-deletes it â€” the row keeps its
 * id and gets a deleted_at stamp â€” so papers and exam answers that reference the
 * question still resolve, while fetchQuestionBank no longer returns it.
 */
export async function deleteQuestionBankQuestion(
  payload: DeleteQuestionBankPayload
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/lms-question-bank/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const raw = await readApiJson(res, 'Couldn’t delete the question');
  if (!res.ok || raw.status === false) {
    throw new Error(getApiErrorMessage(raw, 'Couldn’t delete the question'));
  }
}

export async function getSubjectAndChapters(
  subjectId: string,
  standardId?: string,
  options?: { resolveDisplayNames?: boolean; subInstituteId?: number }
): Promise<SubjectWithChapters> {
  // Display-name resolution calls fetchLmsCourses, which pulls the whole course
  // catalog (~1.3MB / several seconds). It only supplies cosmetic subject/standard
  // names. Callers that want the page to render immediately can pass
  // { resolveDisplayNames: false } and enrich the names separately via
  // resolveSubjectDisplayName().
  const resolveDisplayNames = options?.resolveDisplayNames ?? true;
  const requestContext = getRequestContext();
  if (!requestContext) return { subject: null, chapters: [] };

  try {
    const numericSubjectId = Number(subjectId);
    const numericStandardId = standardId != null && standardId !== '' ? Number(standardId) : numericSubjectId;
    const explicitSubInstituteId =
      options?.subInstituteId != null && Number.isFinite(options.subInstituteId) && options.subInstituteId > 0
        ? Number(options.subInstituteId)
        : undefined;
    let effectiveSubInstituteId = explicitSubInstituteId ?? requestContext.sub_institute_id;

    const tryFetchChapters = async (
      subInstituteId: number,
      targetStandardId = numericStandardId,
      targetSubjectId = numericSubjectId
    ) => {
      try {
        return await fetchNewChapterMaster({
          sub_institute_id: subInstituteId,
          standard_id: targetStandardId,
          subject_id: targetSubjectId,
        });
      } catch {
        return null;
      }
    };

    let response = await tryFetchChapters(effectiveSubInstituteId);

    // When school_setup shares content from sub_institute_id = 1 into another institute,
    // /lms/new_chapter_master may return empty or an error for the signed-in institute.
    // Fall back to sub_institute_id = 1 immediately before doing a full catalog lookup.
    if ((!response || response.data.length === 0) && effectiveSubInstituteId !== 1) {
      const sharedResponse = await tryFetchChapters(1);
      if (sharedResponse && sharedResponse.data.length > 0) {
        effectiveSubInstituteId = 1;
        response = sharedResponse;
      }
    }

    let matchedCourse: LmsSubject | undefined;
    const shouldLookupCatalog =
      resolveDisplayNames || !response || response.data.length === 0;
    if (shouldLookupCatalog) {
      try {
        const coursesResponse = await fetchLmsCourses({
          type: 'API',
          sub_institute_id: requestContext.sub_institute_id,
          syear: getSyear(),
          user_id: requestContext.user_id,
          user_profile_name: requestContext.user_profile_name,
          user_profile_id: requestContext.user_profile_id,
          client_id: requestContext.client_id,
        });
        matchedCourse = coursesResponse.lms_subject.find(
          (course) =>
            Number(course.subject_id) === numericSubjectId &&
            Number(course.standard_id) === numericStandardId
        );

        const catalogSubInstituteId = Number(matchedCourse?.sub_institute_id);
        if (
          (!response || response.data.length === 0) &&
          Number.isFinite(catalogSubInstituteId) &&
          catalogSubInstituteId > 0 &&
          catalogSubInstituteId !== effectiveSubInstituteId &&
          catalogSubInstituteId !== 1
        ) {
          const catalogResponse = await tryFetchChapters(catalogSubInstituteId);
          if (catalogResponse && catalogResponse.data.length > 0) {
            effectiveSubInstituteId = catalogSubInstituteId;
            response = catalogResponse;
          }
        }

        // If the catalog's chapters carry a different source subject_id/standard_id
        // (e.g. mapped from sub_institute_id = 1), try fetching chapter_master with those IDs.
        const firstCatalogChapter = matchedCourse?.chapters?.[0];
        if ((!response || response.data.length === 0) && firstCatalogChapter) {
          const mappedSubjectId = Number(firstCatalogChapter.subject_id ?? numericSubjectId);
          const mappedStandardId = Number(firstCatalogChapter.standard_id ?? numericStandardId);
          const mappedSubInstituteId =
            Number.isFinite(catalogSubInstituteId) && catalogSubInstituteId > 0
              ? catalogSubInstituteId
              : 1;
          if (mappedSubjectId !== numericSubjectId || mappedStandardId !== numericStandardId) {
            const mappedResponse = await tryFetchChapters(
              mappedSubInstituteId,
              mappedStandardId,
              mappedSubjectId
            );
            if (mappedResponse && mappedResponse.data.length > 0) {
              effectiveSubInstituteId = mappedSubInstituteId;
              response = mappedResponse;
            }
          }
        }
      } catch {
        // Chapter data remains usable if the course catalog is temporarily unavailable.
      }
    }

    const rawChapters =
      response && Array.isArray(response.data) && response.data.length > 0
        ? response.data
        : Array.isArray(matchedCourse?.chapters)
          ? (matchedCourse.chapters as unknown as ApiChapterSource[])
          : [];

    if (!matchedCourse && rawChapters.length === 0) {
      return { subject: null, chapters: [] };
    }

    const firstChapter = rawChapters[0];
    const subject: LmsSubject | null =
      firstChapter || matchedCourse
        ? {
            // The catalog is scoped to the signed-in user, so it can lack a row for a
            // subject that exists; the chapter API's own names come next, and the id
            // is only the last resort.
            standard_name:
              matchedCourse?.standard_name ??
              response?.standard_name ??
              String(firstChapter?.standard_id ?? numericStandardId),
            subject_name:
              matchedCourse?.subject_name ??
              response?.subject_name ??
              String(firstChapter?.subject_id ?? numericSubjectId),
            subject_id: matchedCourse?.subject_id ?? firstChapter?.subject_id ?? numericSubjectId,
            standard_id: matchedCourse?.standard_id ?? firstChapter?.standard_id ?? numericStandardId,
            section_id: matchedCourse?.section_id,
            section_name: matchedCourse?.section_name,
            division_id: matchedCourse?.division_id,
            division_name: matchedCourse?.division_name,
            display_image: matchedCourse?.display_image ?? '',
            content_category: matchedCourse?.content_category ?? '',
            sub_institute_id:
              effectiveSubInstituteId !== requestContext.sub_institute_id
                ? effectiveSubInstituteId
                : Number(matchedCourse?.sub_institute_id) || effectiveSubInstituteId,
            chapters: rawChapters as ApiChapter[],
            // Subject-level concept totals from the catalog, so screens can fall back
            // to the API's own count when chapter rows don't carry their concepts.
            key_concepts_count: matchedCourse?.key_concepts_count,
            key_concept_count: matchedCourse?.key_concept_count,
            concepts_count: matchedCourse?.concepts_count,
            total_concepts: matchedCourse?.total_concepts,
          }
        : null;

    const chapters: Chapter[] = rawChapters.map((chapter, index) => {
      const concepts = mapChapterConcepts(chapter.concepts);
      const totalConcepts = concepts.length;
      const totalAssessments = concepts.reduce((sum, concept) => {
        const assessments = concept.semantic?.full_intelegance_json?.assessments;
        return sum + (Array.isArray(assessments) ? assessments.length : 0);
      }, 0);

      return {
        id: String(chapter.chapter_id ?? chapter.id ?? index + 1),
        courseId: String(numericSubjectId),
        number: Number(chapter.sort_order) || index + 1,
        title: chapter.chapter_name || '',
        content_categories: mapConceptCategories(concepts, chapter.content_categories),
        topics: mapChapterTopics(chapter.topics),
        concepts,
        teachingMethodologies: [],
        resources: {
          teacherResource: Number(chapter.total_OER_content) || 0,
          lessonPlanning: Number(chapter.total_triz_content) || 0,
          chapterMapping: totalConcepts,
          hspContent: totalConcepts,
          questions: Number(chapter.total_content) || totalAssessments,
        },
        semantic: buildChapterSemantic(chapter),
      };
    });

    return { subject, chapters };
  } catch {
    return { subject: null, chapters: [] };
  }
}

/**
 * Resolve only the cosmetic display fields for a subject (subject_name,
 * standard_name, section/division names, etc.) from the course catalog.
 * This is the slow part of getSubjectAndChapters, isolated so a page can render
 * chapters first and enrich the header names afterwards without blocking.
 * Returns the matched course, or null if it can't be resolved.
 */
export async function resolveSubjectDisplayName(
  subjectId: string,
  standardId?: string
): Promise<LmsSubject | null> {
  const requestContext = getRequestContext();
  if (!requestContext) return null;

  const numericSubjectId = Number(subjectId);
  const numericStandardId = standardId != null && standardId !== '' ? Number(standardId) : numericSubjectId;

  try {
    const coursesResponse = await fetchLmsCourses({
      type: 'API',
      sub_institute_id: requestContext.sub_institute_id,
      syear: getSyear(),
      user_id: requestContext.user_id,
      user_profile_name: requestContext.user_profile_name,
      user_profile_id: requestContext.user_profile_id,
      client_id: requestContext.client_id,
    });

    return (
      coursesResponse.lms_subject.find(
        (course) =>
          Number(course.subject_id) === numericSubjectId &&
          Number(course.standard_id) === numericStandardId
      ) ?? null
    );
  } catch {
    return null;
  }
}

export async function fetchChapterSemantic(
  subjectId: string | number,
  standardId: string | number,
  chapterId: string | number,
  subInstituteId?: number
): Promise<ChapterSemantic | null> {
  try {
    const response = await fetchNewChapterMaster({
      sub_institute_id: subInstituteId ?? getRequestContext()?.sub_institute_id ?? 0,
      standard_id: Number(standardId),
      subject_id: Number(subjectId),
    });

    const match = response.data.find(
      (chapter) =>
        String(chapter.chapter_id ?? chapter.id) === String(chapterId)
    );

    return match ? buildChapterSemantic(match) ?? null : null;
  } catch {
    return null;
  }
}




