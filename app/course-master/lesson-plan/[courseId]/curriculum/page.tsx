'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  FlaskConical,
} from 'lucide-react';
import { ConceptIntelligenceTabs } from '@/components/intelligence/ConceptIntelligenceTabs';
import { useConceptIntelligenceEntry } from '@/app/course-master/[courseId]/chapters/_coherence-map/conceptIntelligence';
import { getRequestContext, getSyear } from '../../../request-context';
import { getSubjectAndChapters, type Chapter, type SubjectWithChapters } from '../../../data/chapters';
import type { Course } from '../../../data/courses';
import { fetchLmsCourses, type LmsSubject } from '../../../data/lmsCourses';
import {
  fetchChapterMapping,
  fetchCurriculumData,
  getCurriculumLabel,
  getCurriculumSession,
  saveChapterMapping,
  type ChapterMappingSnapshot,
  type CurriculumApiResult,
  type CurriculumAssessment,
  type CurriculumConcept,
  type OutcomeNode,
  type UnitChapter,
} from '../../../data/curriculum';
import { Tooltip } from '@/components/ui/tooltip';
import { CourseMasterTabs } from '../../../_components/CourseMasterTabs';
import { ChapterSourceBadge, UnitMappingPanel, linkShareLabel, type MappingDecision } from './unit-mapping-panel';

type ResolvedCurriculumTarget = {
  subjectId: string;
  standardId?: string;
  subjectData: SubjectWithChapters | null;
};

function getCourseGradeLabel(standardName?: string | null) {
  // Matches the Lesson plans and Chapters tabs: with no grade to show, render
  // nothing rather than a bare "Grade" with no number after it.
  const grade = String(standardName ?? '').replace('Class', '').trim();
  return grade ? `Grade ${grade}` : '';
}

/**
 * Concepts stored for a chapter, counted the same way the Lesson plans tab
 * counts them: prefer the expanded concept rows, else the semantic total.
 */
function getChapterConceptCount(chapter: Chapter): number {
  const conceptRows = chapter.concepts?.length ?? 0;
  if (conceptRows > 0) return conceptRows;

  const semanticTotal = Number(chapter.semantic?.total_concepts);
  return Number.isFinite(semanticTotal) && semanticTotal > 0 ? semanticTotal : 0;
}

function getTotalConceptCount(chapters: Chapter[], subject?: LmsSubject | null): number {
  const chapterTotal = chapters.reduce((total, chapter) => total + getChapterConceptCount(chapter), 0);
  if (chapterTotal > 0) return chapterTotal;

  const subjectTotal = Number(
    subject?.key_concepts_count ??
      subject?.key_concept_count ??
      subject?.concepts_count ??
      subject?.total_concepts ??
      0
  );

  return Number.isFinite(subjectTotal) && subjectTotal > 0 ? subjectTotal : 0;
}

function normalizeNumericString(value?: string | null): string | undefined {
  if (!value) return undefined;
  return /^\d+$/.test(value) ? value : undefined;
}

function parseUnitChapters(value: string | string[] | null): string[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}


async function resolveCurriculumTarget(
  rawCourseId: string,
  fallbackCourse?: Course
): Promise<ResolvedCurriculumTarget | null> {
  const courseIdParts = rawCourseId.includes('-') ? rawCourseId.split('-', 2) : [rawCourseId];
  const routeSubjectId = normalizeNumericString(courseIdParts[0]);
  const routeStandardId = normalizeNumericString(courseIdParts[1]);

  if (routeSubjectId) {
    const subjectData = await getSubjectAndChapters(routeSubjectId, routeStandardId);
    if (subjectData.subject) {
      return {
        subjectId: String(subjectData.subject.subject_id),
        standardId: String(subjectData.subject.standard_id),
        subjectData,
      };
    }
  }

  const requestContext = getRequestContext();
  if (!requestContext || !fallbackCourse) {
    return null;
  }

  const response = await fetchLmsCourses({
    type: 'API',
    sub_institute_id: requestContext.sub_institute_id,
    syear: getSyear(),
    user_id: requestContext.user_id,
    user_profile_name: requestContext.user_profile_name,
    user_profile_id: requestContext.user_profile_id,
    client_id: requestContext.client_id,
  });

  const fallbackGrade = fallbackCourse.classGrade.replace('Class', '').trim();
  const matchedSubject = response.lms_subject.find((subject: LmsSubject) => {
    const sameSubject = subject.subject_name.toLowerCase() === fallbackCourse.subject.toLowerCase();
    const sameStandard = String(subject.standard_name).trim() === fallbackGrade;
    return sameSubject && sameStandard;
  });

  if (!matchedSubject) {
    return null;
  }

  const subjectData = await getSubjectAndChapters(
    String(matchedSubject.subject_id),
    String(matchedSubject.standard_id)
  );

  return {
    subjectId: String(matchedSubject.subject_id),
    standardId: String(matchedSubject.standard_id),
    subjectData,
  };
}

function buildLiveCourse(
  courseId: string,
  subjectData: SubjectWithChapters | null,
  fallbackCourse?: Course
): Course | undefined {
  if (subjectData?.subject) {
    return {
      id: courseId,
      title: subjectData.subject.subject_name,
      code: '',
      subject: subjectData.subject.subject_name,
      category: subjectData.subject.content_category,
      classGrade: `Class ${subjectData.subject.standard_name}`,
      status: 'Active',
      chapters: subjectData.chapters.length ?? 0,
      enrollments: 0,
      progress: 0,
      instructor: '',
      createdAt: '',
      accentColor: '#5648E8',
      icon: 'book-open',
    };
  }

  return fallbackCourse;
}

/** Two-column "label ... value" rows, shared by both marks tooltips. */
function WeightRows({ rows }: { rows: Array<{ label: React.ReactNode; value: string; key: string }> }) {
  return (
    <table className="w-full table-fixed border-collapse">
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td className="py-0.5 pr-3 align-top font-normal text-[#475569]">{row.label}</td>
            {/* w-12 + nowrap: the value column keeps its place whatever the
                label does. Left to size itself it loses to labels like
                "Demonstrate Knowledge and Understanding", which alone are wider
                than the tooltip's own max-w-xs — the number then lands outside
                the box and the row reads as having no value at all. */}
            <td className="w-12 whitespace-nowrap py-0.5 text-right align-top font-semibold tabular-nums text-[#0F172A]">
              {row.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * What the internal marks are made of.
 *
 * Mined out of the syllabus prose rather than read from a field, so when the
 * components do not add up to the internal_marks on record that is said out
 * loud. A silently wrong split is worse than none here — these are the numbers
 * a coordinator carries into an assessment plan.
 */
function InternalMarksTooltip({
  assessment,
  internalMarks,
}: {
  assessment: CurriculumAssessment | null;
  internalMarks: number;
}) {
  if (!assessment || assessment.internal_breakdown.length === 0) {
    return (
      <p className="max-w-[15rem] text-[#64748B]">
        The extracted syllabus does not record how these {internalMarks} internal marks are split.
      </p>
    );
  }

  return (
    <div className="w-[17rem]">
      <p className="mb-1.5 font-semibold text-[#0F172A]">Internal assessment · {internalMarks} marks</p>

      <WeightRows
        rows={assessment.internal_breakdown.map((row, index) => ({
          key: `${row.component ?? 'unnamed'}-${index}`,
          // The syllabus states this allocation without a label the extract
          // could keep. Saying so bea5ts attributing its marks to the component
          // above it, which is what the total alone would never reveal.
          label: row.component ?? (
            <span className="italic text-[#94A3B8]">Not named in the syllabus extract</span>
          ),
          value: String(row.marks),
        }))}
      />

      <div className="mt-1 flex justify-between gap-3 border-t border-[#E2E8F0] pt-1 font-semibold text-[#0F172A]">
        <span>Total</span>
        <span className="shrink-0 tabular-nums">{assessment.internal_breakdown_total}</span>
      </div>

      {assessment.internal_reconciles === false ? (
        <p className="mt-1.5 text-[#B45309]">
          These add up to {assessment.internal_breakdown_total}, not the {internalMarks} on record.
        </p>
      ) : null}
    </div>
  );
}

/** How the theory paper is weighted across competencies. */
function TheoryTooltip({
  assessment,
  theoryMarks,
}: {
  assessment: CurriculumAssessment | null;
  theoryMarks: number;
}) {
  const competencies = assessment?.competencies ?? [];

  return (
    <div className="w-[17rem]">
      <p className="mb-1.5 font-semibold text-[#0F172A]">Theory paper · {theoryMarks} marks</p>

      {competencies.length === 0 ? (
        <p className="max-w-[15rem] text-[#64748B]">
          The extracted syllabus does not record a competency weighting for this paper.
        </p>
      ) : (
        <>
          <WeightRows
            rows={competencies.map((row, index) => ({
              key: `${row.competency}-${index}`,
              label: row.competency,
              value: `${row.percentage}%`,
            }))}
          />
          <div className="mt-1 flex justify-between gap-3 border-t border-[#E2E8F0] pt-1 font-semibold text-[#0F172A]">
            <span>Total</span>
            <span className="shrink-0 tabular-nums">{assessment?.competency_total_percent}%</span>
          </div>
        </>
      )}

      {assessment?.theory_marks_source === 'derived' ? (
        <p className="mt-1.5 text-[#64748B]">
          {theoryMarks} is total minus internal — the syllabus does not state it directly.
        </p>
      ) : null}
    </div>
  );
}

/**
 * A concept, its competencies, and the learning outcomes mapped under each one
 * — the flow's last two levels, both read from the real concept_id ->
 * outcome_id mapping (lms_concept_outcome), never inferred by name.
 */
function ConceptRow({
  concept,
  chapterId,
  chapterTitle,
}: {
  concept: CurriculumConcept;
  chapterId: number | null;
  chapterTitle: string;
}) {
  const competencies = concept.competencies ?? [];
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);
  // Same component the Chapters tab already renders for this concept, keyed by
  // the same (chapterId, concept name) lookup — it was factored out precisely
  // so the Curriculum tab could render it too (see ConceptIntelligenceTabs.tsx's
  // own re-export comment), it just never got wired in here until now.
  const { entry: intelligenceEntry, loading: intelligenceLoading } = useConceptIntelligenceEntry(
    chapterId,
    concept.name
  );

  return (
    <li>
      <div className="flex items-start gap-2">
        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#4F46E5]" />
        <span className="text-[13px] leading-6 text-[#334155]">{concept.name}</span>
      </div>
      {chapterId ? (
        <div className="ml-3.5 mt-1.5">
          <button
            type="button"
            onClick={() => setIntelligenceOpen((open) => !open)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900"
          >
            <Brain size={12} strokeWidth={2.2} />
            {intelligenceOpen ? 'Hide AI Concept Intelligence' : 'AI Concept Intelligence'}
          </button>
          {intelligenceOpen ? (
            intelligenceLoading ? (
              <p className="mt-1 text-[11px] text-[#94A3B8]">Loading…</p>
            ) : intelligenceEntry ? (
              <div className="mt-1.5 h-[420px] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                <ConceptIntelligenceTabs entry={intelligenceEntry} chapterTitle={chapterTitle} />
              </div>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] text-[#94A3B8]">
                <Brain size={11} strokeWidth={2.2} />
                Concept Intelligence — not generated yet for this concept
              </p>
            )
          ) : null}
        </div>
      ) : null}
      {competencies.length > 0 ? (
        <ul className="ml-3.5 mt-1 space-y-2 border-l-2 border-[#EEF2FF] pl-3">
          {competencies.map((competency, index) => (
            <li key={`${competency.code ?? index}-${index}`}>
              <div className="flex flex-wrap items-baseline gap-1.5">
                {competency.code ? (
                  <span className="rounded bg-[#EEF2FF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4338CA]">
                    {competency.code}
                  </span>
                ) : null}
                <span className="text-[12px] font-semibold leading-5 text-[#4338CA]">
                  {competency.label ?? <span className="italic font-normal text-[#94A3B8]">Competency not mapped to this concept</span>}
                </span>
              </div>
              {competency.learning_outcomes.length > 0 ? (
                <ul className="ml-2 mt-1 space-y-1 border-l border-[#E2E8F0] pl-3">
                  {competency.learning_outcomes.map((outcome, outcomeIndex) => (
                    <li key={`${outcome.code ?? outcomeIndex}-${outcomeIndex}`} className="text-[12px] leading-5 text-[#475569]">
                      {outcome.code ? <span className="mr-1.5 font-mono text-[10px] font-semibold text-[#64748B]">{outcome.code}</span> : null}
                      {outcome.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * One chapter, and the topics -> concepts -> competencies beneath it — the
 * rest of the tree.
 *
 * Collapsed by default, and it has to be: these chapters carry forty to sixty
 * concepts eacch, so a single expanded unit would run to two hundred rows and
 * bury every other unit on the page.
 */
function ChapterRow({
  chapter,
  onUnlink,
  busy,
}: {
  chapter: UnitChapter;
  /** Present only for a linked textbook chapter the viewer may unlink. */
  onUnlink?: () => void;
  busy?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [openTopicId, setOpenTopicId] = useState<number | null>(null);
  const topics = chapter.topics ?? [];
  const ToggleIcon = isOpen ? ChevronDown : ChevronRight;
  const hasChapterDetail = chapter.concept_count > 0 || topics.length > 0;
  // Some chapters carry topic_master rows whose lms_concept.topic_id link was
  // never set, so every topic opens empty even though the chapter has
  // concepts. The flat concepts list is the only place they still show up.
  const topicsCoverConcepts = topics.some((topic) => topic.concepts.length > 0);

  return (
    <div className="rounded-[12px] border border-[#E2E8F0]">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        disabled={!hasChapterDetail}
        className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-[#F8FAFC] disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span className="mt-0.5 shrink-0 text-[#94A3B8]">
          {hasChapterDetail ? <ToggleIcon size={16} /> : <span className="block h-4 w-4" />}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[14px] leading-6 text-[#0F172A] sm:text-[15px]">
            {chapter.chapter_name}
          </span>
          {/* The longer extracted title for the same chapter, where the two
              lists could be lined up. Kept visible because that is the name the
              rest of the LMS shows for it. */}
          {chapter.extracted_name && chapter.extracted_name !== chapter.chapter_name ? (
            <span className="mt-0.5 block text-[12px] text-[#94A3B8]">{chapter.extracted_name}</span>
          ) : null}
          {/* A linked chapter carries only its share of the unit; the unit's own periods and hours stay on the unit. */}
          {linkShareLabel(chapter) ? (
            <span className="mt-0.5 block text-[12px] text-[#64748B]" title={chapter.link?.evidence_note ?? undefined}>
              {linkShareLabel(chapter)}
            </span>
          ) : null}
          {chapter.source === 'curriculum' ? (
            <span className="mt-0.5 block text-[12px] italic text-[#94A3B8]">
              No textbook chapter is linked to this yet
              {chapter.declared_page ? ` · curriculum page ${chapter.declared_page}` : ''}
            </span>
          ) : null}
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          <ChapterSourceBadge source={chapter.source} />
          {chapter.periods != null ? (
            <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5]">
              {chapter.periods} {chapter.periods === 1 ? 'period' : 'periods'}
            </span>
          ) : null}
          {topics.length > 0 ? (
            <span className="rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
              {topics.length} {topics.length === 1 ? 'topic' : 'topics'}
            </span>
          ) : null}
          {chapter.concept_count > 0 ? (
            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-semibold text-[#475569]">
              {chapter.concept_count} concepts
            </span>
          ) : null}
        </span>
      </button>

      {onUnlink ? (
        <div className="flex justify-end border-t border-[#E2E8F0] px-3 py-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={onUnlink}
            className="rounded-md px-2 py-1 text-[12px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4F46E5] disabled:opacity-50"
          >
            Unlink from this unit
          </button>
        </div>
      ) : null}

      {isOpen && hasChapterDetail ? (
        <div className="border-t border-[#E2E8F0] px-3 py-3">
          {/* Topic -> concept -> competency, in that order: the tree this
              screen now follows end to end. */}
          <div className="space-y-2">
            {topics.map((topic, index) => {
              const isTopicOpen = openTopicId === topic.topic_id;
              return (
                <div key={topic.topic_id} className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                  <button
                    type="button"
                    aria-expanded={isTopicOpen}
                    onClick={() => setOpenTopicId(isTopicOpen ? null : topic.topic_id)}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-[#F8FAFC]"
                  >
                    {isTopicOpen ? <ChevronDown size={15} className="mt-0.5 shrink-0 text-[#64748B]" /> : <ChevronRight size={15} className="mt-0.5 shrink-0 text-[#64748B]" />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold leading-5 text-[#0F172A]">{topicLabel(topic.name, index)}</span>
                      {topic.description ? <span className="mt-0.5 block text-[12px] leading-5 text-[#64748B]">{topic.description}</span> : null}
                    </span>
                    <span className="shrink-0 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569]">{topic.concepts.length} {topic.concepts.length === 1 ? 'concept' : 'concepts'}</span>
                  </button>
                  {isTopicOpen ? (
                    topic.concepts.length === 0 ? (
                      <p className="border-t border-[#E2E8F0] px-3 py-3 text-[12px] italic text-[#94A3B8]">No concepts are mapped to this topic.</p>
                    ) : (
                      <ul className="space-y-2 border-t border-[#E2E8F0] px-3 py-3">
                        {topic.concepts.map((concept, conceptIndex) => (
                          <ConceptRow
                            key={`${concept.name}-${conceptIndex}`}
                            concept={concept}
                            chapterId={chapter.chapter_id}
                            chapterTitle={chapter.chapter_name}
                          />
                        ))}
                      </ul>
                    )
                  ) : null}
                </div>
              );
            })}
            {/* Some chapters carry topics with no concept linked to any of
                them (lms_concept.topic_id never set for that chapter) - the
                flat list is the only place those concepts, and the
                competencies on them, still surface. */}
            {!topicsCoverConcepts && chapter.concepts.length > 0 ? (
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">Unassigned concepts</p>
                <ul className="mt-2 space-y-2 border-l-2 border-[#E2E8F0] pl-3">
                  {chapter.concepts.map((concept, index) => (
                    <ConceptRow
                      key={`${concept.name}-${index}`}
                      concept={concept}
                      chapterId={chapter.chapter_id}
                      chapterTitle={chapter.chapter_name}
                    />
                  ))}
                </ul>
              </div>
            ) : null}
            {topics.length === 0 && chapter.concepts.length === 0 ? <p className="text-[13px] text-[#64748B]">No topics are available for this chapter.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OutcomeTree({
  nodes,
  level = 0,
}: {
  nodes: OutcomeNode[];
  level?: number;
}) {
  return (
    <div className={level === 0 ? 'mt-3' : 'mt-4 border-l border-[#E2E8F0] pl-4'}>
      {nodes.map((node, index) => (
        <div
          key={node.id}
          className={index === 0 ? 'overflow-visible' : 'overflow-visible border-t border-[#E2E8F0] pt-4'}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-w-12 items-center justify-center rounded-md border border-[#D8E1F0] bg-[#F8FAFC] px-2.5 py-1 text-[12px] font-semibold text-[#475569]">
              {node.code || 'No code'}
            </span>
            {node.type ? (
              <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4F46E5]">
                {node.type}
              </span>
            ) : null}
          </div>

          <div className="group relative mt-2 min-w-0 overflow-visible">
            <p className="truncate text-[14px] leading-6 text-[#0F172A] sm:text-[15px]">
              {node.description || 'No description available'}
            </p>
            <div
              className={`pointer-events-none absolute left-0 z-[9999] hidden w-max max-w-[420px] whitespace-normal rounded-lg bg-slate-900 px-3 py-2 text-xs leading-5 text-white shadow-xl group-hover:block ${
                index >= nodes.length - 2 ? 'bottom-full mb-2' : 'top-full mt-2'
              }`}
            >
              {node.description || 'No description available'}
            </div>
          </div>

          {node.children?.length > 0 ? (
            <OutcomeTree nodes={node.children} level={level + 1} />
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * How a topic is labelled in the curriculum tree.
 *
 * Most topic names already carry the textbook's own section number - "2.1
 * Introduction", "4.6 Factorisation without using algebra tiles". Prefixing a
 * running index on top of that produced "1. 2.1 Introduction", and for a
 * sub-section "1.1.1" appearing under "2.1.2", which reads as two competing
 * numbering schemes. The book's own number always wins; the running index is
 * only a fallback for names that carry none, such as the thematic strands used
 * by the literature subjects ("Theme and Content").
 */
function topicLabel(name: string, index: number): string {
  const trimmed = (name ?? '').trim();
  // A leading "2.1", "2.1.1" or "7." - optionally followed by punctuation.
  if (/^\d+(\.\d+)*[.)]?\s/.test(trimmed)) return trimmed;
  return `${index + 1}. ${trimmed}`;
}

/** The PDF's unit prose split at sentence ends so it reads as a list; the words themselves are untouched. */
function syllabusPoints(blocks: string[]): string[] {
  return blocks
    .flatMap((block) => {
      const sentences = block.split(/(?<=[.;])\s+(?=[A-Z\u0900-\u0DFF])/u);
      // A unit written as one long comma-separated topic list (Chemistry) has a single sentence; each item is a topic.
      // A multi-sentence unit keeps its commas, which there sit inside a topic.
      if (sentences.length === 1 && (block.match(/,\s/g)?.length ?? 0) >= 4 && !block.includes(':')) {
        return block.replace(/\.\s*$/, '').split(/,\s+(?![^()]*\))/u);
      }
      return sentences;
    })
    .map((point) => point.trim())
    .filter((point) => point.length > 0);
}

export default function CurriculumPage() {
  const router = useRouter();
  const params = useParams();
  const courseIdParam = params?.courseId;
  const courseId = Array.isArray(courseIdParam) ? courseIdParam[0] : String(courseIdParam ?? '');
  const [subjectData, setSubjectData] = useState<SubjectWithChapters | null>(null);
  const [curriculumResponse, setCurriculumResponse] = useState<CurriculumApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openUnitId, setOpenUnitId] = useState<number | null>(null);
  const [openOutcomeId, setOpenOutcomeId] = useState<number | null>(null);
  const [mapping, setMapping] = useState<ChapterMappingSnapshot | null>(null);
  const [mappingBusy, setMappingBusy] = useState(false);
  const [mappingError, setMappingError] = useState<string | null>(null);
  // What the units were loaded for, kept so a mapping change can refresh them in place (no spinner, nothing collapses).
  const [loadedFor, setLoadedFor] = useState<{ subjectId: string; standardId?: string; subInstituteId?: string | number } | null>(null);

  // Same courseId parsing the Lesson plans tab uses: "<subjectId>-<standardId>",
  // passed through verbatim rather than through normalizeNumericString, which
  // drops any part that is not purely digits.
  const courseIdParts = courseId.includes('-') ? courseId.split('-', 2) : [];
  const subjectId = courseIdParts[0] ?? '';
  const standardId = courseIdParts[1];
  const isLmsRoute = Boolean(subjectId && standardId);

  // The heading names the subject and grade exactly like Lesson plans and
  // Chapters, so it loads on its own. Previously the only path to the subject
  // ran inside the curriculum effect below, behind a getCurriculumSession()
  // guard that returns early — with no session, or with a curriculum record
  // that fails to load, the header was left with no subject and no grade.
  useEffect(() => {
    if (!isLmsRoute) return;
    let cancelled = false;

    getSubjectAndChapters(subjectId, standardId).then((data) => {
      if (!cancelled && data.subject) setSubjectData(data);
    });

    return () => {
      cancelled = true;
    };
  }, [isLmsRoute, subjectId, standardId]);

  useEffect(() => {
    let cancelled = false;

    async function loadCurriculum() {
      const session = getCurriculumSession();

      if (!session || !courseId) {
        if (!cancelled) {
          setError('Couldn’t load curriculum data.');
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const target = await resolveCurriculumTarget(courseId);
        if (!target) {
          throw new Error('Curriculum target not resolved');
        }

        if (cancelled) return;

        // Publish the subject as soon as it resolves. The heading reads the
        // subject and grade from here, so holding it back until the curriculum
        // call returns leaves the header blank whenever that call fails or
        // returns nothing — Lesson plans and Chapters name the subject
        // regardless of their own content loading.
        if (target.subjectData?.subject) {
          setSubjectData(target.subjectData);
        }

        const curriculumResult = await fetchCurriculumData(
          session,
          target.subjectId,
          target.standardId,
          target.subjectData?.subject?.sub_institute_id
        );

        if (cancelled) return;

        setCurriculumResponse(curriculumResult);
        setOpenUnitId(curriculumResult.unit_data[0]?.unit_number ?? null);
        setOpenOutcomeId(curriculumResult.outcomes[0]?.id ?? null);
        setLoadedFor({ subjectId: target.subjectId, standardId: target.standardId, subInstituteId: target.subjectData?.subject?.sub_institute_id });

        // Suggestions for the units come from a separate, read-only call; the units show without it if it fails.
        if (target.standardId) {
          fetchChapterMapping(target.standardId, target.subjectId, session.academicYearId)
            .then((snapshot) => {
              if (!cancelled) setMapping(snapshot);
            })
            .catch(() => {
              if (!cancelled) setMapping(null);
            });
        }
      } catch {
        if (!cancelled) {
          setError('Couldn’t load curriculum data.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadCurriculum();

    return () => {
      cancelled = true;
    };
  }, [courseId]);

  // Approve, reject or unlink one chapter of one unit, then re-read the units and suggestions so the page matches the server.
  async function decideMapping(decision: MappingDecision) {
    const session = getCurriculumSession();
    if (!session || !loadedFor?.standardId) return;
    setMappingBusy(true);
    setMappingError(null);
    try {
      await saveChapterMapping({
        standard_id: Number(loadedFor.standardId),
        subject_id: Number(loadedFor.subjectId),
        theme_record_key: decision.themeRecordKey,
        academic_year: decision.academicYear,
        chapter_id: decision.chapterId,
        decision: decision.decision,
        evidence_type: decision.evidenceType,
        share_percent: decision.sharePercent,
      });
      const [fresh, snapshot] = await Promise.all([
        fetchCurriculumData(session, loadedFor.subjectId, loadedFor.standardId, loadedFor.subInstituteId),
        fetchChapterMapping(loadedFor.standardId, loadedFor.subjectId, session.academicYearId),
      ]);
      setCurriculumResponse(fresh);
      setMapping(snapshot);
    } catch (e) {
      setMappingError(e instanceof Error ? e.message : 'The chapter link could not be saved.');
    } finally {
      setMappingBusy(false);
    }
  }

  const course = buildLiveCourse(courseId, subjectData);
  const curriculumData = curriculumResponse?.curriculum_data ?? null;
  const unitData = curriculumResponse?.unit_data ?? [];
  const outcomes = curriculumResponse?.outcomes ?? [];
  const gradeLabel = getCourseGradeLabel(subjectData?.subject?.standard_name ?? course?.classGrade);

  // "Mathematics - Grade 7", identical to the Lesson plans and Chapters tabs.
  // Only when the subject has not resolved do we fall back to naming the
  // curriculum, so the header is never left as a bare "Grade".
  const headerTitle =
    [course?.subject, gradeLabel].filter(Boolean).join(' - ') ||
    curriculumData?.curriculum_name ||
    'Curriculum';

  // "16 chapters - 406 key concepts - CBSE curriculum", the same three parts the
  // other two tabs show beneath the heading. The board comes from the tenant's
  // curriculum record, so when there is none the label is dropped rather than
  // replaced with a placeholder.
  const headerMeta = useMemo(() => {
    const chapters = subjectData?.chapters ?? [];
    const conceptCount = getTotalConceptCount(chapters, subjectData?.subject);
    const curriculumLabel = curriculumResponse ? getCurriculumLabel(curriculumData) : '';

    return [
      `${chapters.length} chapters`,
      `${conceptCount} key concepts`,
      curriculumLabel,
    ]
      .filter(Boolean)
      .join(' - ');
  }, [subjectData?.chapters, subjectData?.subject, curriculumResponse, curriculumData]);

  if (!courseId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50/50">
        <div className="text-center">
          <h2 className="mb-2 text-xl font-semibold text-slate-900">Course not found</h2>
          <p className="text-slate-500">The requested course couldn’t be found.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen rounded-t-3xl bg-[#E9EEF7]">
      <div className="mx-auto max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-center gap-2 text-[15px] text-[#475569]">
          <span className="inline-flex items-center gap-2">
            <BookOpen size={14} className="text-[#475569]" />
            Teach / learn
          </span>
          <ChevronRight size={14} className="text-[#94A3B8]" />
          <span>Subjects</span>
          <ChevronRight size={14} className="text-[#94A3B8]" />
          <span className="font-medium text-[#0F172A]">
            {headerTitle}
          </span>
        </div>

        <div className="mb-5 rounded-[18px] bg-transparent">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] bg-white text-[#4F46E5] shadow-[0_1px_6px_rgba(15,23,42,0.06)]">
                <FlaskConical size={26} />
              </div>
              <div>
                <h1 className="text-[30px] font-semibold tracking-tight text-[#0F172A] sm:text-[34px]">
                  {headerTitle}
                </h1>
                {headerMeta ? (
                  <p className="mt-1 text-[15px] text-[#475569] sm:text-[16px]">{headerMeta}</p>
                ) : null}
                
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {curriculumData?.internal_marks != null ? (
                <Tooltip
                  side="bottom"
                  focusable
                  content={
                    <InternalMarksTooltip
                      assessment={curriculumData.assessment}
                      internalMarks={curriculumData.internal_marks}
                    />
                  }
                >
                  <span className="cursor-help rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#4F46E5] underline decoration-dotted decoration-[#A5B4FC] underline-offset-4 shadow-[0_1px_6px_rgba(15,23,42,0.06)]">
                    Internal marks {curriculumData.internal_marks}
                  </span>
                </Tooltip>
              ) : null}
              {curriculumData?.assessment?.theory_marks != null ? (
                <Tooltip
                  side="bottom"
                  focusable
                  content={
                    <TheoryTooltip
                      assessment={curriculumData.assessment}
                      theoryMarks={curriculumData.assessment.theory_marks}
                    />
                  }
                >
                  <span className="cursor-help rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#4F46E5] underline decoration-dotted decoration-[#A5B4FC] underline-offset-4 shadow-[0_1px_6px_rgba(15,23,42,0.06)]">
                    Theory {curriculumData.assessment.theory_marks}
                  </span>
                </Tooltip>
              ) : null}
              {curriculumData?.status ? (
                <span className="rounded-full border border-[#D8E1F0] bg-white px-4 py-2 text-[13px] font-semibold capitalize text-[#334155] shadow-[0_1px_6px_rgba(15,23,42,0.06)]">
                  {curriculumData.status}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <CourseMasterTabs courseId={courseId} active="curriculum" />

        {loading ? (
          <div className="rounded-[18px] border border-[#D8E1F0] bg-white px-6 py-14 text-center text-[15px] text-[#64748B] shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
            Loading curriculum...
          </div>
        ) : error ? (
          <div className="rounded-[18px] border border-[#D8E1F0] bg-white px-6 py-14 text-center text-[15px] text-[#64748B] shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
            {error}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <section className="flex min-h-[560px] flex-col overflow-hidden rounded-[18px] border border-[#D8E1F0] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
              <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
                {unitData.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#D8E1F0] bg-[#F8FAFC] px-5 py-12 text-center text-[14px] text-[#64748B]">
                    No units available.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {unitData.map((unit) => {
                      const isOpen = openUnitId === unit.unit_number;
                      // The unit's chapters, named as lms_units names them and
                      // carrying the concepts read from lms_concept. The raw
                      // unit_chapters list stays as a fallback for the case
                      // where the API returns no enriched chapters at all.
                      const chapters = unit.chapters ?? [];
                      const fallbackNames = parseUnitChapters(unit.unit_chapters);
                      const hasChapters = chapters.length > 0;
                      const chapterCount = hasChapters ? chapters.length : fallbackNames.length;
                      const unitPeriods = chapters.reduce(
                        (total, chapter) => total + (chapter.periods ?? 0),
                        0
                      );
                      const ToggleIcon = isOpen ? ChevronDown : ChevronRight;
                      // A unit read from the stored curriculum states its own periods and hours once, at unit level.
                      const isStoredUnit = unit.required_periods !== undefined;
                      const subtitleParts = [
                        chapterCount > 0 ? `${chapterCount} chapter${chapterCount === 1 ? '' : 's'}` : null,
                        unit.total_marks != null ? `${unit.total_marks} marks` : null,
                        isStoredUnit
                          ? (unit.required_periods != null ? `${unit.required_periods} periods` : null)
                          : unitPeriods > 0 ? `${unitPeriods} periods` : (unit.planned_periods ? String(unit.planned_periods) : null),
                        isStoredUnit && unit.instructional_hours != null ? `${unit.instructional_hours} h` : null,
                        isStoredUnit && (unit.learning_outcome_count ?? 0) > 0 ? `${unit.learning_outcome_count} learning outcomes` : null,
                      ].filter(Boolean);

                      return (
                        <div
                          key={`${unit.unit_number}-${unit.name}`}
                          className="overflow-hidden rounded-[16px] border border-[#D8E1F0] bg-white"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenUnitId((current) =>
                                current === unit.unit_number ? null : unit.unit_number
                              )
                            }
                            className="flex w-full items-start gap-3 px-4 py-4 text-left sm:px-5"
                          >
                            <span className="mt-0.5 shrink-0 text-[#64748B]">
                              <ToggleIcon size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-[16px] font-bold leading-6 text-[#0F172A] sm:text-[17px]">
                                Unit {unit.unit_number} · {unit.name || `Unit ${unit.unit_number}`}
                              </h3>
                              {subtitleParts.length > 0 ? (
                                <p className="mt-1 text-[13px] leading-5 text-[#64748B] sm:text-[14px]">
                                  {subtitleParts.join(' · ')}
                                </p>
                              ) : null}
                            </div>
                          </button>

                          {isOpen ? (
                            <div className="border-t border-[#E2E8F0] px-4 py-5 sm:px-5">
                              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                                Chapters
                              </p>
                              {chapterCount === 0 ? (
                                <p className="mt-3 text-[14px] text-[#64748B]">
                                  {isStoredUnit
                                    ? 'No chapters are mapped to this unit yet. The curriculum does not name chapters for it; approve a textbook chapter below once one is uploaded.'
                                    : 'No chapters available.'}
                                </p>
                              ) : hasChapters ? (
                                <div className="mt-3 space-y-2">
                                  {chapters.map((chapter, index) => (
                                    <ChapterRow
                                      key={chapter.chapter_id ?? `${unit.unit_number}-${index}`}
                                      chapter={chapter}
                                      busy={mappingBusy}
                                      onUnlink={
                                        mapping?.can_manage && chapter.link && chapter.chapter_id != null
                                          ? () =>
                                              void decideMapping({
                                                themeRecordKey: chapter.link!.theme_record_key,
                                                academicYear: unit.academic_year,
                                                chapterId: chapter.chapter_id as number,
                                                decision: 'unlinked',
                                              })
                                          : undefined
                                      }
                                    />
                                  ))}
                                </div>
                              ) : (
                                <div className="mt-3 space-y-3">
                                  {fallbackNames.map((chapterName, index) => (
                                    <div
                                      key={`${unit.unit_number}-${chapterName}-${index}`}
                                      className="py-2 text-[14px] text-[#0F172A] sm:text-[15px]"
                                    >
                                      <span className="leading-6">{chapterName}</span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {(unit.syllabus_text?.length ?? 0) > 0 ? (
                                <div className="mt-4">
                                  <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                                    Topics in the curriculum
                                  </p>
                                  <ul className="mt-2 space-y-1.5">
                                    {syllabusPoints(unit.syllabus_text ?? []).map((point, pointIndex) => (
                                      <li key={pointIndex} className="flex gap-2 text-[13px] leading-5 text-[#0F172A]">
                                        <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#4F46E5]" />
                                        <span>
                                          {(() => {
                                            // "Heading: details" is the PDF's own topic heading; a sentence without a colon is shown whole.
                                            const colon = point.indexOf(':');
                                            return colon > 2 && colon < 90 ? (
                                              <>
                                                <strong className="font-semibold">{point.slice(0, colon)}</strong>
                                                {point.slice(colon)}
                                              </>
                                            ) : (
                                              point
                                            );
                                          })()}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}

                              {(unit.practical_sections ?? []).map((section, sectionIndex) => (
                                <div key={`${section.name}-${sectionIndex}`} className="mt-4">
                                  <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                                    {section.name || 'Practicals'}
                                  </p>
                                  {([['Experiments', section.experiments], ['Activities', section.activities]] as const).map(([label, items]) =>
                                    items.length > 0 ? (
                                      <div key={label} className="mt-2">
                                        <p className="text-[13px] font-semibold text-[#334155]">{label} ({items.length})</p>
                                        <ol className="mt-1 space-y-1.5">
                                          {items.map((item, itemIndex) => (
                                            <li key={itemIndex} className="flex gap-2 text-[13px] leading-5 text-[#0F172A]">
                                              <span className="w-5 shrink-0 text-right font-mono text-[12px] text-[#64748B]">{item.number ?? itemIndex + 1}</span>
                                              <span>{item.text}</span>
                                            </li>
                                          ))}
                                        </ol>
                                      </div>
                                    ) : null
                                  )}
                                </div>
                              ))}

                              {mappingError ? (
                                <p role="alert" className="mt-3 text-[13px] text-[#B91C1C]">{mappingError}</p>
                              ) : null}
                              <UnitMappingPanel unit={unit} mapping={mapping} busy={mappingBusy} onDecide={(d) => void decideMapping(d)} />

                              {(unit.learning_outcomes?.length ?? 0) > 0 ? (
                                <details className="mt-4">
                                  <summary className="cursor-pointer text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                                    Learning outcomes ({unit.learning_outcomes?.length})
                                  </summary>
                                  <ul className="mt-2 space-y-1.5">
                                    {unit.learning_outcomes?.map((lo, loIndex) => (
                                      <li key={`${lo.code ?? 'lo'}-${loIndex}`} className="flex gap-2 text-[13px] leading-5 text-[#0F172A]">
                                        <span className="shrink-0 font-mono text-[12px] text-[#64748B]">{lo.code ?? '—'}</span>
                                        <span>{lo.description}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <section className="flex min-h-[560px] flex-col overflow-visible rounded-[18px] border border-[#D8E1F0] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.05)]">
              <div className="flex-1 overflow-y-auto overflow-x-visible px-4 py-4 sm:px-5">
                {outcomes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#D8E1F0] bg-[#F8FAFC] px-5 py-12 text-center text-[14px] text-[#64748B]">
                    No outcomes available.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {outcomes.map((outcome) => {
                      const isOpen = openOutcomeId === outcome.id;
                      const ToggleIcon = isOpen ? ChevronDown : ChevronRight;
                      const childCount = outcome.children?.length ?? 0;
                      const subtitle =
                        childCount > 0
                          ? `${childCount} ${childCount === 1 ? 'competency' : 'competencies'}`
                          : null;

                      return (
                        <div
                          key={outcome.id}
                          className="overflow-visible rounded-[16px] border border-[#D8E1F0] bg-white"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenOutcomeId((current) => (current === outcome.id ? null : outcome.id))
                            }
                            className="flex w-full items-start gap-3 px-4 py-4 text-left sm:px-5"
                          >
                            <span className="mt-0.5 shrink-0 text-[#64748B]">
                              <ToggleIcon size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-[16px] font-bold leading-6 text-[#0F172A] sm:text-[17px]">
                                {(outcome.code || 'No code')} · {outcome.description || 'No description available'}
                              </h3>
                              {subtitle ? (
                                <p className="mt-1 text-[13px] leading-5 text-[#64748B] sm:text-[14px]">
                                  {subtitle}
                                </p>
                              ) : null}
                            </div>
                          </button>

                          {isOpen && childCount > 0 ? (
                            <div className="overflow-visible border-t border-[#E2E8F0] px-4 py-5 sm:px-5">
                              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                                Competencies
                              </p>
                              {childCount > 0 ? (
                                <OutcomeTree nodes={outcome.children} />
                              ) : (
                                <p className="text-[14px] text-[#64748B]">No child outcomes available.</p>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
