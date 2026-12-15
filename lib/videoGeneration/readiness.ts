import type { Chapter, ChapterContentAsset, SemanticIntelligenceResult } from '@/app/course-master/data/chapters';
import type { CoherenceMap } from '@/app/course-master/data/coherenceMap';
import type { CurriculumApiResult } from '@/app/course-master/data/curriculum';
import { getCurriculumLabel } from '@/app/course-master/data/curriculum';
import {
  buildApiChapterContentItems,
  isTeacherTrainingContent,
} from '@/app/course-master/[courseId]/chapters/classroomResourceModel';
import type {
  ChapterSourceReadiness,
  SourceReadinessItem,
  VideoProjectStatus,
} from './types';

export interface AssessReadinessInput {
  chapter: Chapter;
  curriculum?: CurriculumApiResult | null;
  curriculumFailed?: boolean;
  semantic?: SemanticIntelligenceResult | null;
  semanticFailed?: boolean;
  coherenceMap?: CoherenceMap | null;
  coherenceFailed?: boolean;
  contentCategories?: Record<string, ChapterContentAsset[]> | null;
  contentFailed?: boolean;
  nowIso?: string;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function asArrayCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Computes chapter source readiness purely from fetched LMS records without
 * inventing missing curriculum or textbook signals.
 */
export function assessChapterSourceReadiness(input: AssessReadinessInput): ChapterSourceReadiness {
  const {
    chapter,
    curriculum,
    curriculumFailed = false,
    semantic,
    semanticFailed = false,
    coherenceMap,
    coherenceFailed = false,
    contentCategories,
    contentFailed = false,
    nowIso = new Date().toISOString(),
  } = input;

  const concepts = chapter.concepts ?? [];
  const topics = chapter.topics ?? [];
  const conceptCount = concepts.length;
  const topicCount = topics.length;
  const boardLabel = getCurriculumLabel(curriculum?.curriculum_data ?? null);

  // 1. Curriculum readiness
  const normalizedTitle = normalizeText(chapter.title);
  const matchingUnitChapter = (curriculum?.unit_data ?? [])
    .flatMap((unit) => unit.chapters ?? [])
    .find(
      (uc) =>
        (uc.chapter_id != null && String(uc.chapter_id) === String(chapter.id)) ||
        (normalizedTitle !== '' && normalizeText(uc.chapter_name) === normalizedTitle)
    );

  let curriculumItem: SourceReadinessItem;
  if (curriculumFailed) {
    curriculumItem = {
      key: 'curriculum',
      label: 'Curriculum',
      status: 'unavailable',
      detail: 'Curriculum service could not be reached right now.',
      count: null,
    };
  } else if (curriculum?.curriculum_data && matchingUnitChapter) {
    const unitConcepts = matchingUnitChapter.concept_count ?? matchingUnitChapter.concepts?.length ?? 0;
    curriculumItem = {
      key: 'curriculum',
      label: 'Curriculum',
      status: 'ready',
      detail: `${boardLabel || curriculum.curriculum_data.curriculum_name} · mapped unit chapter (${unitConcepts} curriculum concepts).`,
      count: unitConcepts,
    };
  } else if (curriculum?.curriculum_data) {
    curriculumItem = {
      key: 'curriculum',
      label: 'Curriculum',
      status: 'partial',
      detail: `${boardLabel || curriculum.curriculum_data.curriculum_name} loaded, but this chapter is not linked to a unit row yet.`,
      count: 0,
    };
  } else {
    curriculumItem = {
      key: 'curriculum',
      label: 'Curriculum',
      status: 'missing',
      detail: 'No curriculum record found for this subject and standard.',
      count: 0,
    };
  }

  // 2. Textbook content readiness (document_extractions.md_content via semantic/chapter)
  const mdText = (semantic?.md_content ?? chapter.semantic?.md_content ?? '').trim();
  const mdChars = mdText.length;
  let textbookItem: SourceReadinessItem;
  if (semanticFailed && mdChars === 0) {
    textbookItem = {
      key: 'textbook',
      label: 'Textbook Content',
      status: 'unavailable',
      detail: 'Textbook extraction could not be loaded right now.',
      count: null,
    };
  } else if (mdChars >= 1000) {
    textbookItem = {
      key: 'textbook',
      label: 'Textbook Content',
      status: 'ready',
      detail: `Extracted textbook text available (${mdChars.toLocaleString('en-IN')} characters).`,
      count: mdChars,
    };
  } else if (mdChars > 0) {
    textbookItem = {
      key: 'textbook',
      label: 'Textbook Content',
      status: 'partial',
      detail: `Short textbook extract (${mdChars.toLocaleString('en-IN')} characters); some scenes may rely on concept records.`,
      count: mdChars,
    };
  } else {
    textbookItem = {
      key: 'textbook',
      label: 'Textbook Content',
      status: 'missing',
      detail: 'No extracted textbook text (md_content) is linked to this chapter.',
      count: 0,
    };
  }

  // 3. Concept Intelligence readiness
  const intelBlob = semantic?.full_intelegance_json ?? semantic?.full_intelligence_json ?? chapter.semantic?.full_intelegance_json;
  const intelConcepts = asArrayCount(intelBlob?.concepts);
  const semanticTotal = Number(semantic?.total_concepts ?? chapter.semantic?.total_concepts ?? 0) || 0;
  const effectiveIntelCount = intelConcepts > 0 ? intelConcepts : semanticTotal;

  let intelligenceItem: SourceReadinessItem;
  if (semanticFailed && effectiveIntelCount === 0) {
    intelligenceItem = {
      key: 'conceptIntelligence',
      label: 'Concept Intelligence',
      status: 'unavailable',
      detail: 'Concept Intelligence API could not be reached.',
      count: null,
    };
  } else if (intelConcepts > 0) {
    const coverageRatio = conceptCount > 0 ? `${intelConcepts}/${conceptCount}` : `${intelConcepts}`;
    const isPartial = conceptCount > 0 && intelConcepts < conceptCount;
    intelligenceItem = {
      key: 'conceptIntelligence',
      label: 'Concept Intelligence',
      status: isPartial ? 'partial' : 'ready',
      detail: `${coverageRatio} concepts have semantic intelligence (misconceptions, Bloom, DOK, real-world links).`,
      count: intelConcepts,
    };
  } else if (conceptCount > 0) {
    intelligenceItem = {
      key: 'conceptIntelligence',
      label: 'Concept Intelligence',
      status: 'partial',
      detail: `${conceptCount} chapter concepts exist, but detailed Concept Intelligence JSON is not extracted yet.`,
      count: conceptCount,
    };
  } else {
    intelligenceItem = {
      key: 'conceptIntelligence',
      label: 'Concept Intelligence',
      status: 'missing',
      detail: 'No concepts or Concept Intelligence data found for this chapter.',
      count: 0,
    };
  }

  // 4. Learning Outcomes & Objectives readiness
  const chapterOutcomes = (curriculum?.outcomes ?? []).filter(
    (node) => normalizedTitle !== '' && normalizeText(node.chapter) === normalizedTitle
  );
  const semanticOutcomesCount =
    asArrayCount(semantic?.learning_outcomes ?? chapter.semantic?.learning_outcomes) +
    asArrayCount(semantic?.learning_objectives ?? chapter.semantic?.learning_objectives) +
    (semantic?.learning_objective || chapter.semantic?.learning_objective ? 1 : 0);
  const totalOutcomesCount = chapterOutcomes.length + semanticOutcomesCount;

  let outcomesItem: SourceReadinessItem;
  if (curriculumFailed && semanticFailed) {
    outcomesItem = {
      key: 'learningOutcomes',
      label: 'Learning Outcomes',
      status: 'unavailable',
      detail: 'Learning outcomes could not be loaded.',
      count: null,
    };
  } else if (totalOutcomesCount > 0) {
    outcomesItem = {
      key: 'learningOutcomes',
      label: 'Learning Outcomes',
      status: 'ready',
      detail: `${totalOutcomesCount} learning objective/outcome entries available for alignment.`,
      count: totalOutcomesCount,
    };
  } else {
    outcomesItem = {
      key: 'learningOutcomes',
      label: 'Learning Outcomes',
      status: 'missing',
      detail: 'No chapter-specific learning outcomes recorded yet.',
      count: 0,
    };
  }

  // 5. Concept Prerequisites readiness
  const chapterConceptRefs = new Set(concepts.map((c) => `concept:${c.id}`));
  const prerequisiteEdges = (coherenceMap?.edges ?? []).filter(
    (edge) =>
      edge.kind === 'prerequisite' &&
      edge.status !== 'rejected' &&
      (chapterConceptRefs.has(edge.source) || chapterConceptRefs.has(edge.target))
  );
  const semanticPrereqCount = asArrayCount(semantic?.prerequisites ?? chapter.semantic?.prerequisites);
  const totalPrereqs = prerequisiteEdges.length > 0 ? prerequisiteEdges.length : semanticPrereqCount;

  let prereqItem: SourceReadinessItem;
  if (coherenceFailed && semanticPrereqCount === 0) {
    prereqItem = {
      key: 'prerequisites',
      label: 'Concept Prerequisites',
      status: 'unavailable',
      detail: 'Coherence Map prerequisites could not be loaded.',
      count: null,
    };
  } else if (totalPrereqs > 0) {
    prereqItem = {
      key: 'prerequisites',
      label: 'Concept Prerequisites',
      status: 'ready',
      detail: `${totalPrereqs} prerequisite link${totalPrereqs === 1 ? '' : 's'} mapped for learning-sequence ordering.`,
      count: totalPrereqs,
    };
  } else {
    prereqItem = {
      key: 'prerequisites',
      label: 'Concept Prerequisites',
      status: 'partial',
      detail: 'No explicit prerequisite edges mapped; sequence will follow topic & concept order.',
      count: 0,
    };
  }

  // 6. Approved Classroom Resources readiness
  let resourcesItem: SourceReadinessItem;
  let existingClassroomVideoCount = 0;
  if (contentFailed) {
    resourcesItem = {
      key: 'classroomResources',
      label: 'Classroom Resources',
      status: 'unavailable',
      detail: 'Approved Classroom Resources could not be loaded.',
      count: null,
    };
  } else if (contentCategories) {
    const items = buildApiChapterContentItems({ id: chapter.id, title: chapter.title }, contentCategories);
    const classroomItems = items.filter((item) => !isTeacherTrainingContent(item));
    existingClassroomVideoCount = classroomItems.filter((item) => item.type === 'Video').length;
    resourcesItem = {
      key: 'classroomResources',
      label: 'Classroom Resources',
      status: classroomItems.length > 0 ? 'ready' : 'partial',
      detail:
        classroomItems.length > 0
          ? `${classroomItems.length} approved classroom asset${classroomItems.length === 1 ? '' : 's'} (${existingClassroomVideoCount} existing video${existingClassroomVideoCount === 1 ? '' : 's'}).`
          : 'No approved Classroom Resources yet (ready for first published video).',
      count: classroomItems.length,
    };
  } else {
    resourcesItem = {
      key: 'classroomResources',
      label: 'Classroom Resources',
      status: 'partial',
      detail: 'Classroom resource counts not loaded.',
      count: 0,
    };
  }

  const items: SourceReadinessItem[] = [
    curriculumItem,
    textbookItem,
    intelligenceItem,
    outcomesItem,
    prereqItem,
    resourcesItem,
  ];

  const hasCoreTextOrConcepts = textbookItem.status === 'ready' || textbookItem.status === 'partial' || conceptCount > 0;
  const anyMissingCore = textbookItem.status === 'missing' && conceptCount === 0;
  const allCoreReady =
    (textbookItem.status === 'ready' || textbookItem.status === 'partial') &&
    (intelligenceItem.status === 'ready' || intelligenceItem.status === 'partial') &&
    conceptCount > 0;

  const overallStatus: ChapterSourceReadiness['overallStatus'] = anyMissingCore
    ? 'insufficient'
    : allCoreReady
      ? 'ready'
      : hasCoreTextOrConcepts
        ? 'partial'
        : 'insufficient';

  const summaryText =
    overallStatus === 'ready'
      ? 'Chapter textbook, concepts, and intelligence sources are ready for video plan generation.'
      : overallStatus === 'partial'
        ? 'Core chapter data is available; missing optional sources will be noted in the plan coverage report.'
        : 'This chapter lacks both extracted textbook content and concept records. Add or extract chapter content before generating a video plan.';

  return {
    chapterId: chapter.id,
    chapterTitle: chapter.title,
    boardLabel,
    overallStatus,
    summaryText,
    items,
    conceptCount,
    topicCount,
    existingClassroomVideoCount,
    complexityDurationLabel: estimateComplexityDuration(chapter),
    fetchedAt: nowIso,
  };
}

/**
 * Estimates target video duration range from chapter concept count without
 * fabricating unsupported scene counts.
 */
export function estimateComplexityDuration(chapter: Chapter): string {
  const count = chapter.concepts?.length ?? 0;
  if (count === 0) {
    return 'Automatic (determined from chapter complexity)';
  }
  const minMinutes = Math.max(4, Math.round(count * 0.45));
  const maxMinutes = Math.max(minMinutes + 2, Math.round(count * 0.75));
  return `Automatic · est. ${minMinutes}–${maxMinutes} min (${count} concept${count === 1 ? '' : 's'})`;
}

export function statusLabelForVideoProject(status: VideoProjectStatus): string {
  switch (status) {
    case 'plan_queued':
      return 'Planning queued';
    case 'plan_ready':
      return 'Plan draft ready';
    case 'plan_approved':
      return 'Plan approved';
    case 'render_queued':
      return 'Render queued';
    case 'rendering':
      return 'Rendering video';
    case 'ready':
      return 'Ready for preview';
    case 'published':
      return 'Published';
    case 'unpublished':
      return 'Unpublished';
    case 'failed':
      return 'Failed';
  }
}

export function isActiveVideoGeneration(status: VideoProjectStatus): boolean {
  return status === 'plan_queued' || status === 'render_queued' || status === 'rendering';
}

export function canDeleteVideoDraft(status: VideoProjectStatus): boolean {
  return status !== 'published' && !isActiveVideoGeneration(status);
}

