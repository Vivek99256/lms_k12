'use client';

// sideDrawer.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Sparkles, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { waitForTeacherTraining, type TeacherTrainingState } from '@/lib/teacher-training-status';
import { WeakConceptPicker } from './WeakConceptPicker';
import { fetchSemanticIntelligenceResult } from '../../data/chapters';
import type { Chapter, SemanticIntelligenceResult } from '../../data/chapters';
import type { Course } from '../../data/courses';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';
import { getRequestContext, getSyear } from '../../request-context';

const DEFAULT_SLIDE_COUNT = 30;
const GAMMA_GENERATION_TIMEOUT_MS = 10 * 60 * 1000;
// A teacher training deck is written by the agent in the background; the drawer asks how it is getting on this often, for this long.
const TEACHER_DECK_POLL_MS = 8000;
const TEACHER_DECK_POLL_MAX_MS = 20 * 60 * 1000;
const TEACHER_DECK_LANGUAGES = ['English', 'Hindi', 'Gujarati'] as const;
const ALL_CONTENT_TYPES_VALUE = 'All content types';
const CONTENT_TYPE_OPTIONS = [
  { label: 'Presentation', value: 'Presentation', apiValue: 'presentation' },
  { label: 'Revision Notes', value: 'Revision Notes', apiValue: 'Revision Notes' },
  { label: 'Classroom Activity', value: 'Classroom Activity', apiValue: 'Classroom Activity' },
  { label: 'Remedial Class', value: 'Remedial Class', apiValue: 'remedial_class' },
  // Runs every type below, one after another, from this same drawer. The loop
  // is client-side so each type still goes through its own prompt builder here
  // and the templates are never duplicated server-side.
  { label: 'All content types', value: ALL_CONTENT_TYPES_VALUE, apiValue: ALL_CONTENT_TYPES_VALUE },
] as const;
// Mirrors UPLOAD_PRESENTATION_TYPES in the chapters page: the library reads this
// string out of content_category to decide the Teacher Workspace lane.
const TEACHER_TRAINING_CONTENT_CATEGORY = 'Teacher training presentation';
const TEACHER_PRESENTATION_TYPE = 'Teacher Presentation';
/**
 * The study documents the Teacher Workspace tab can also start.
 *
 * They are the same documents the Classroom tab writes (the backend builds them from the chapter's concept data and question
 * bank, whatever the prompt says) and they keep their own content category, so they are READ under Classroom Resource, in the
 * tab named here - the Teacher Workspace library only lists teacher training. `tab` is that library tab's label.
 */
const TEACHER_DOCUMENT_TYPES = [
  { value: 'Revision Notes', tab: 'Revision notes' },
  { value: 'Classroom Activity', tab: 'Classroom activity' },
  { value: 'Remedial Class', tab: 'Remedial class' },
] as const;

/**
 * Order for an "All content types" run.
 *
 * Documents first: they are the quickest, so a run interrupted part-way still
 * leaves usable material and the first result lands early. Teacher training is
 * last because it is the only type that needs a concept, so it is the only one
 * that can be skipped.
 */
const ALL_CONTENT_TYPES_SEQUENCE: string[] = [
  'Revision Notes',
  'Classroom Activity',
  'Remedial Class',
  'Presentation',
  TEACHER_TRAINING_CONTENT_CATEGORY,
];

/**
 * The concept-intelligence dimensions a generated resource can be grounded in.
 *
 * Each one is a list on a concept entry of the chapter's semantic intelligence
 * JSON, flattened to a single line for the prompt. `field` is the key on that
 * entry, `valueKeys` are tried in order for the text inside each list item.
 *
 * A teacher ticks the ones a resource should be built from. Anything unticked
 * is reported to the model as "Not specified" - the same string a genuinely
 * missing list produces - so the prompt templates, which reference these values
 * inline, stay readable instead of developing blank holes.
 */
const INTELLIGENCE_DIMENSIONS = [
  { key: 'knowledge', label: 'Knowledge', promptLabel: 'Knowledge', field: 'knowledge_items', valueKeys: ['knowledge'] },
  { key: 'ability', label: 'Ability', promptLabel: 'Ability', field: 'abilities', valueKeys: ['ability'] },
  { key: 'skill', label: 'Skill', promptLabel: 'Skill', field: 'skills', valueKeys: ['skill'] },
  { key: 'competency', label: 'Competency', promptLabel: 'Competency', field: 'competencies', valueKeys: ['competency'] },
  { key: 'blooms', label: "Bloom's level", promptLabel: 'BloomLevel', field: 'blooms', valueKeys: ['level'] },
  { key: 'dok', label: 'Depth of Knowledge', promptLabel: 'DOKLevel', field: 'dok', valueKeys: ['level'] },
  { key: 'pedagogy', label: 'Suggested pedagogy', promptLabel: 'SuggestedPedagogy', field: 'pedagogy_recommendations', valueKeys: ['strategy'] },
  { key: 'realWorld', label: 'Real-world applications', promptLabel: 'RealTimeApplications', field: 'real_world_applications', valueKeys: ['example', 'application'] },
  { key: 'misconceptions', label: 'Common misconceptions', promptLabel: 'CommonMisconceptions', field: 'misconceptions', valueKeys: ['misconception'] },
  { key: 'objectives', label: 'Learning objectives', promptLabel: 'LearningObjectives', field: 'learning_objectives', valueKeys: ['objective'] },
  { key: 'outcomes', label: 'Learning outcomes', promptLabel: 'LearningOutcomes', field: 'learning_outcomes', valueKeys: ['outcome'] },
  { key: 'prerequisites', label: 'Prerequisites', promptLabel: 'Prerequisites', field: 'prerequisites', valueKeys: ['concept_name'] },
] as const;

type IntelligenceKey = (typeof INTELLIGENCE_DIMENSIONS)[number]['key'];

const ALL_INTELLIGENCE_KEYS: IntelligenceKey[] = INTELLIGENCE_DIMENSIONS.map((dimension) => dimension.key);

/** Which slice of a chapter a teacher training deck is built for. */
type TeacherScope = 'concept' | 'chapter';

/**
 * What one generation is scoped to.
 *
 * Passed explicitly into generateOne rather than read out of component state,
 * so an "All content types" run - where the teacher deck is requested by name
 * from the Classroom tab - can scope its teacher entry independently of
 * whatever the Teacher Workspace tab happens to be left on.
 */
type GenerationScope =
  // conceptNames is set only when a teacher narrowed a study document to some of the chapter's concepts.
  | { kind: 'classroom'; conceptNames?: string[] }
  | { kind: 'teacher-concept'; conceptId: string }
  | { kind: 'teacher-chapter' };

/**
 * Slide budget for a chapter-wide teacher deck: a fixed chapter-level frame
 * plus two slides per concept (snapshot + pedagogy in practice).
 *
 * Floored at the 18 of the single-concept template so a one-concept chapter is
 * never thinner than its concept-scoped equivalent, and capped at 50 because
 * that is the hard ceiling `slide_count` validation enforces server-side in
 * contentController::storeGammaContent. Past ~20 concepts the deck stops
 * scaling, so the prompt tells the model to compress rather than letting it
 * discover the limit by being truncated.
 */
const CHAPTER_TRAINING_FIXED_SLIDES = 12;
const CHAPTER_TRAINING_SLIDES_PER_CONCEPT = 2;
const TEACHER_TRAINING_SLIDE_COUNT = 18;
const MAX_SLIDE_COUNT = 50;

const NOT_SPECIFIED = 'Not specified';
/**
 * What a generated document must look like.
 *
 * Interpolated into the three document prompts below (remedial class,
 * classroom activity, revision notes / generic). The presentation prompts
 * deliberately do NOT carry this: they are consumed by Gamma, which builds its
 * own slides from prose, so asking those for HTML would break them.
 *
 * The class names here are not decoration - both renderers already style them
 * (RendersGeneratedContent::generatedContentCss for print, `.lms-generated-body`
 * in globals.css for screen), and until this block named them the model was
 * only ever asked for bare `<h2>`/`<p>`, so ~270 lines of that CSS styled
 * classes nothing emitted. The data-* attributes are the Content Design System's
 * block metadata; `lms:validate-content` reads them to prove a chapter's
 * concepts were actually covered. See docs/content-design-system/README.md.
 */
const PDF_FORMATTING_INSTRUCTIONS = `Formatting instructions:
- Generate the final answer as clean HTML suitable for direct PDF conversion.
- Use semantic HTML tags such as <h2>, <h3>, <p>, <strong>, <ul>, <ol>, <li> and <table>.
- Do not use Markdown syntax such as #, ##, **, *, backticks, or code fences in the final answer.
- Return only the document body content, without wrapping it in markdown fences.
- Do not use inline styles, colours or emoji. Appearance is handled by the stylesheet.

Use these design-system classes so the document renders correctly:
- <section class="cover"> with <p class="eyebrow">, <h2> and <p class="lede"> for the opening panel.
- <section class="callout callout-key"> for a key idea, callout-warn for a misconception or warning, callout-example for a worked example, callout-try for something the student should do or answer.
- Every callout must open with <span class="callout-label">Short label</span>, so meaning is never carried by colour alone.
- <table class="tiles"> with <span class="tile-num"> and <span class="tile-label"> for a row of headline figures.

Tag each section with what it teaches, using these attributes:
- data-block: one of intro, explain, visual, example, real-world, misconception, check, activity, summary, assess
- data-concept: the concept name exactly as given above
- data-bloom: remember, understand, apply, analyze, evaluate or create (lowercase)
- data-dok: 1, 2, 3 or 4
- data-minutes: an integer

Example:
<section class="callout callout-warn" data-block="misconception" data-concept="Osmosis" data-bloom="understand" data-dok="2" data-minutes="4"><span class="callout-label">Common misconception</span><p>...</p></section>`;

function readErrorMessage(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';

  const record = value as Record<string, unknown>;
  const errors = record.errors;
  if (errors && typeof errors === 'object') {
    for (const errorValue of Object.values(errors as Record<string, unknown>)) {
      if (Array.isArray(errorValue)) {
        const firstMessage = errorValue.map(readErrorMessage).find(Boolean);
        if (firstMessage) return firstMessage;
      } else {
        const message = readErrorMessage(errorValue);
        if (message) return message;
      }
    }
  }

  const nestedError = readErrorMessage(record.error);
  if (nestedError) return nestedError;

  const directMessage = readErrorMessage(record.message);
  if (directMessage) return directMessage;

  return '';
}

/**
 * "<board> Standard <grade>" for the generation prompt. The board comes from the
 * tenant's curriculum record when known, otherwise from a board prefix on the
 * grade itself; with neither available the board is left out rather than guessed.
 */
function getBoardStandardLabel(classGrade?: string, board?: string) {
  const rawGrade = (classGrade || '').replace(/^Class\s+/i, '').trim();
  const boardMatch = rawGrade.match(/^([A-Za-z]+)[-\s]+(.+)$/);

  const resolvedBoard = (board || '').trim() || (boardMatch ? boardMatch[1].toUpperCase() : '');
  const grade = (boardMatch ? boardMatch[2].trim() : rawGrade) || 'Standard';

  return resolvedBoard ? `${resolvedBoard} Standard ${grade}` : `Standard ${grade}`;
}

interface GeneratePresentationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  allChapters: Chapter[];
  courseId: string;
  initialChapterId?: string;
  initialConcept?: string;
  course?: Pick<Course, 'subject' | 'classGrade'>;
  /** Board of the tenant's curriculum (CBSE / ICSE / IB / …), used in the prompt. */
  board?: string;
  onSuccess?: (data: Record<string, unknown>) => void;
  /** Opens the Classroom Resource library on a chapter and tab, where a document started from Teacher Workspace is read. */
  onOpenClassroomResource?: (chapterId: string, tab: string) => void;
}

export function GeneratePresentationDrawer({
  isOpen,
  onClose,
  allChapters,
  courseId,
  initialChapterId = '',
  initialConcept = '',
  course,
  board,
  onSuccess,
  onOpenClassroomResource,
}: GeneratePresentationDrawerProps) {
  const [presentationMode, setPresentationMode] = useState<'Classroom' | 'Teacher training'>('Classroom');
  // A teacher training deck is built either for one concept - the original
  // behaviour, an 18-slide template threaded with that concept's intelligence -
  // or for the whole chapter, synthesising every selected concept into one
  // training session. Chapter is the default: it matches how Classroom Resource
  // already works, and it is the scope an "All content types" run uses.
  const [teacherScope, setTeacherScope] = useState<TeacherScope>('chapter');
  const [contentType, setContentType] = useState('Presentation');
  const [teacherContentType, setTeacherContentType] = useState<string>(TEACHER_PRESENTATION_TYPE);
  const [presentationChapterId, setPresentationChapterId] = useState(initialChapterId);
  const [presentationConcept, setPresentationConcept] = useState(initialConcept);
  // What the session must achieve and the language of a teacher training deck; both go to the agent that writes it.
  const [teachingObjective, setTeachingObjective] = useState('');
  const [teacherLanguage, setTeacherLanguage] = useState<(typeof TEACHER_DECK_LANGUAGES)[number]>('English');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationSuccess, setGenerationSuccess] = useState<string | null>(null);
  // A full run is minutes long, so the drawer reports which type is in flight
  // and what each one ended up doing.
  const [generationProgress, setGenerationProgress] = useState<{ done: number; total: number; current: string } | null>(null);
  const [typeResults, setTypeResults] = useState<{ type: string; ok: boolean; message: string }[]>([]);
  // Which intelligence dimensions the resource is grounded in. Everything is
  // ticked by default, which is exactly what was sent before this was selectable.
  const [selectedIntelligence, setSelectedIntelligence] = useState<IntelligenceKey[]>(ALL_INTELLIGENCE_KEYS);
  // Classroom Resource covers the whole chapter, so it gets a concept picker of
  // its own. Empty means "every concept", so a chapter whose intelligence has
  // not loaded yet still generates exactly as it did before.
  const [selectedConceptNames, setSelectedConceptNames] = useState<string[]>([]);
  // Loaded when the chapter is chosen rather than at Generate, because the
  // options a teacher picks from come out of it.
  const [chapterIntelligence, setChapterIntelligence] = useState<SemanticIntelligenceResult | null>(null);
  const [isLoadingIntelligence, setIsLoadingIntelligence] = useState(false);

  // Get concept options for the selected chapter from API-loaded chapter data
  const presentationConceptOptions = useMemo(() => {
    if (!presentationChapterId || !allChapters.length) return [];
    const chapter = allChapters.find((ch) => ch.id === presentationChapterId);
    const concepts = chapter?.concepts ?? [];
    return concepts.map((concept) => ({
      id: concept.id,
      title: concept.title,
    }));
  }, [presentationChapterId, allChapters]);

  // The Teacher Workspace tab starts either a teacher training deck or one of the study documents; everything that used to
  // test "is this the Teacher Workspace tab" to mean "this is a deck" tests isTeacherDeck instead.
  const teacherDocument = TEACHER_DOCUMENT_TYPES.find((type) => type.value === teacherContentType) ?? null;
  const isTeacherDocument = presentationMode === 'Teacher training' && teacherDocument !== null;
  const isTeacherDeck = presentationMode === 'Teacher training' && !isTeacherDocument;

  // The chapter's own concepts (lms_concept rows), which are what the backend matches a narrowed study document against.
  // Concept intelligence can name concepts more coarsely than the chapter lists them, so it is not the list to pick from here.
  const chapterConceptNames = useMemo(
    () => Array.from(new Set(presentationConceptOptions.map((concept) => concept.title.trim()).filter(Boolean))),
    [presentationConceptOptions]
  );

  // The chapters page seeds initialConcept with a concept *title* -- its content
  // library groups concepts by name and carries no ids -- while the Select below is
  // keyed by concept id. Matching on either means a seeded title still resolves to
  // its concept instead of leaving the trigger stuck on its placeholder, which read
  // as "no concept selected" even on chapters that had concepts.
  const resolveConceptId = useCallback(
    (chapterId: string, conceptIdOrTitle: string) => {
      if (!chapterId || !conceptIdOrTitle) return '';
      const concepts = allChapters.find((ch) => ch.id === chapterId)?.concepts ?? [];
      const needle = conceptIdOrTitle.trim().toLowerCase();
      const match = concepts.find(
        (concept) =>
          concept.id === conceptIdOrTitle || concept.title.trim().toLowerCase() === needle
      );
      return match?.id ?? '';
    },
    [allChapters]
  );

  // Update concept selection when chapter changes in teacher training mode.
  // Chapter scope ignores the concept entirely, so forcing concepts[0] into
  // state there would put a concept on the wire for a deck that covers all of
  // them - which is what content_master.concept_id would then claim.
  useEffect(() => {
    if (!presentationChapterId || !isTeacherDeck) return;
    if (teacherScope === 'chapter') return;

    const chapter = allChapters.find((ch) => ch.id === presentationChapterId);
    const concepts = chapter?.concepts ?? [];
    const currentConceptExists = concepts.some((concept) => concept.id === presentationConcept);
    const nextConcept = !currentConceptExists && concepts.length > 0
      ? concepts[0].id
      : concepts.length === 0
        ? ''
        : null;
    
    if (nextConcept === null) return;

    const timeoutId = window.setTimeout(() => setPresentationConcept(nextConcept), 0);
    return () => window.clearTimeout(timeoutId);
  }, [presentationChapterId, isTeacherDeck, teacherScope, allChapters, presentationConcept]);

  // Reset form when drawer opens
  useEffect(() => {
    if (!isOpen) return;

    const timeoutId = window.setTimeout(() => {
      setPresentationChapterId(initialChapterId);
      setPresentationConcept(resolveConceptId(initialChapterId, initialConcept));
      setTeacherScope('chapter');
      setGenerationError(null);
      setGenerationSuccess(null);
      setIsGenerating(false);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [isOpen, initialChapterId, initialConcept, resolveConceptId]);

  const extractAnyText = (arr: unknown[] | undefined, keys: string[]): string => {
    if (!Array.isArray(arr) || arr.length === 0) return 'Not specified';
    for (const key of keys) {
      const text = arr.map((a) => (a as Record<string, unknown>)?.[key]).filter(Boolean).join('; ');
      if (text) return text;
    }
    return 'Not specified';
  };

  const getSemanticPayload = (chapter: Chapter, result?: SemanticIntelligenceResult | null) => {
    const raw = result?.full_intelligence_json ?? result?.full_intelegance_json ?? chapter.semantic?.full_intelligence_json ?? chapter.semantic?.full_intelegance_json;
    const intelligence = raw && typeof raw === 'object' && 'intelligence' in raw
      ? (raw as Record<string, unknown>).intelligence as Record<string, unknown>
      : raw;

    return {
      intelligence: (intelligence ?? {}) as Record<string, unknown>,
      mdContent: result?.md_content ?? chapter.semantic?.md_content ?? '',
    };
  };

  const getConceptEntries = (semantic: Record<string, unknown>) => {
    const list = semantic.concepts ?? semantic.topics ?? semantic.teaching_units;
    return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
  };

  const getEntryConceptName = (entry: Record<string, unknown>) => {
    const concept = entry.concept as Record<string, unknown> | undefined;
    return String(concept?.concept_name ?? entry.topic_title ?? entry.topic_name ?? 'Concept');
  };

  /**
   * One dimension of a concept entry, flattened for the prompt.
   *
   * Returns NOT_SPECIFIED when the teacher has not selected the dimension, so
   * the value reads to the model exactly like intelligence that was never
   * captured - which every prompt template already knows how to handle.
   */
  const dimensionValue = (
    entry: Record<string, unknown> | undefined,
    dimension: (typeof INTELLIGENCE_DIMENSIONS)[number],
    selected: IntelligenceKey[]
  ): string => {
    if (!selected.includes(dimension.key)) return NOT_SPECIFIED;
    return extractAnyText(entry?.[dimension.field] as unknown[] | undefined, [...dimension.valueKeys]);
  };

  /** The concepts the chapter's intelligence actually describes, for the picker. */
  const intelligenceConceptNames = useMemo(() => {
    const chapter = allChapters.find((ch) => ch.id === presentationChapterId);
    if (!chapter) return [];
    const payload = getSemanticPayload(chapter, chapterIntelligence);
    const names = getConceptEntries(payload.intelligence).map(getEntryConceptName).filter(Boolean);
    return Array.from(new Set(names));
  }, [allChapters, presentationChapterId, chapterIntelligence]);

  /** What the "Concepts to cover" list offers: the chapter's concepts for a study document, concept intelligence's otherwise. */
  const pickerConceptNames = isTeacherDocument ? chapterConceptNames : intelligenceConceptNames;

  /** Empty selection means "all of them", so a chapter with no picker still works. */
  const effectiveConceptNames =
    selectedConceptNames.length > 0 ? selectedConceptNames : pickerConceptNames;

  // Pull the chapter's intelligence as soon as a chapter is picked: the options
  // below are built from it, and handleGenerate then reuses it instead of
  // fetching the same thing again.
  useEffect(() => {
    if (!isOpen || !presentationChapterId) {
      return;
    }

    let cancelled = false;

    // Deferred rather than called straight from the effect body, so the loading
    // flag does not trigger a second render inside this one.
    queueMicrotask(() => {
      if (cancelled) return;
      setIsLoadingIntelligence(true);

      fetchSemanticIntelligenceResult(presentationChapterId)
        .then((result) => {
          if (!cancelled) setChapterIntelligence(result);
        })
        .catch(() => {
          // A chapter with no extraction is a normal state, not an error: the
          // picker simply has nothing to offer and generation falls back to
          // whatever semantic data the chapter row itself carries.
          if (!cancelled) setChapterIntelligence(null);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingIntelligence(false);
        });
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, presentationChapterId]);

  // Concepts belong to a chapter, so a selection cannot survive changing one. Nor can it survive switching to or from a study
  // document, which lists the chapter's own concepts rather than the ones concept intelligence names.
  useEffect(() => {
    queueMicrotask(() => setSelectedConceptNames([]));
  }, [presentationChapterId, isTeacherDocument]);

  const toggleIntelligence = (key: IntelligenceKey) => {
    setSelectedIntelligence((current) =>
      current.includes(key) ? current.filter((value) => value !== key) : [...current, key]
    );
  };

  const toggleConceptName = (name: string) => {
    setSelectedConceptNames((current) => {
      // '[] means all', so the first untick has to start from the full list and
      // remove one, otherwise unticking a concept would silently select it.
      const base = current.length > 0 ? current : pickerConceptNames;
      if (!base.includes(name)) return [...base, name];

      const next = base.filter((value) => value !== name);
      // Refuse to empty the list: [] is the "all concepts" sentinel, so removing
      // the last tick would silently turn "none" back into "everything".
      return next.length > 0 ? next : base;
    });
  };

  const constructPrompt = (chapter: Chapter, semanticResult?: SemanticIntelligenceResult | null): string => {
    const standard = course?.classGrade || 'Standard';
    const subject = course?.subject || 'Subject';
    const chapterName = chapter.title || 'Chapter';

    const semanticPayload = getSemanticPayload(chapter, semanticResult);
    const entries = getConceptEntries(semanticPayload.intelligence);

    // Only the concepts the teacher ticked, and within each of those only the
    // intelligence dimensions they ticked. An unticked dimension is left out of
    // the block entirely rather than written as "Not specified", so the model is
    // not handed a long list of blanks to invent around.
    const chosenEntries = entries.filter((entry) =>
      effectiveConceptNames.length === 0 || effectiveConceptNames.includes(getEntryConceptName(entry))
    );

    let conceptsYaml = '';
    for (const entry of chosenEntries) {
      conceptsYaml += `  - Concept: ${getEntryConceptName(entry)}\n`;
      for (const dimension of INTELLIGENCE_DIMENSIONS) {
        if (!selectedIntelligence.includes(dimension.key)) continue;
        conceptsYaml += `    ${dimension.promptLabel}: ${dimensionValue(entry, dimension, selectedIntelligence)}\n`;
      }
      conceptsYaml += '\n';
    }

    return `You are an expert instructional designer, curriculum architect, competency-based education specialist, and classroom presentation generator aligned with NCERT, NEP 2020, NCF, NCTE, and NPST principles.
Objective
Generate a complete classroom presentation for an entire chapter.
The presentation must help learners progressively develop Knowledge, Ability, Skill, Competency, Concept Mastery, and Chapter Mastery while achieving the specified Learning Objectives and Learning Outcomes.

Inputs
Standard: ${standard}
Subject: ${subject}
Chapter: ${chapterName}
ChapterConcepts:
${conceptsYaml}

Chapter Intelligence Synthesis
Before generating slides, determine:
Chapter Big Idea
Concept Clusters
Chapter Competencies
Chapter Learning Objectives
Chapter Learning Outcomes
Bloom Progression
DOK Progression

Presentation Generation Rules
Concept-Driven Chapter Design
Cover all available concepts
Build conceptual progression
Prevent fragmented learning
Avoid concept isolation, content dumping, and textbook summarization

Slide Planning Logic
Determine the most effective slide sequence based on:
number of concepts
concept complexity
competency complexity
Bloom levels
DOK levels
Recommended range:
5-10 slides per concept cluster
20-60 slides per chapter

Generation Compliance Contract
You must follow the prompt requirements exactly. Do not add unrelated pedagogical theory, generic instructional strategy explanations, or extra content sections unless they directly satisfy one of the required slide fields below.
Every major concept must have visible competency mapping, assessment design, classroom interaction, and image guidance.
Every slide must be usable by a teacher without additional interpretation.
If a required data item is "Not specified", write a brief classroom-appropriate placeholder based only on the Ground Truth Chapter Content and clearly keep it within the chapter scope.

Output Requirements
For every slide, generate exactly these sections in this order:
Slide Number
Slide Title
Concept Coverage: list the concept or concept cluster addressed.
Concept Intelligence Mapping:
Knowledge:
Ability:
Skill:
Competency:
BloomLevel:
DOKLevel:
Purpose: explain why this slide is needed in the learning progression.
Content: detailed classroom-ready explanation using the Ground Truth Chapter Content.
Speaker Notes: facilitation guidance for the teacher.
Student Interaction: include a question, discussion, investigation, reflection, pair task, or class activity.
Assessment Design: include assessment type, observable evidence, success criteria, and one quick teacher check.
Lesson Planning Link: include timing, materials/preparation, grouping, and transition to the next slide or activity.
Digital Tool Integration: include a relevant tool or "No digital tool required" with a reason.
Image Prompt: provide one detailed visual prompt with age-appropriate style, realistic classroom or contextual scene, no readable text, no labels, no UI screenshots, no decorative abstract-only image.

Final Slide Audit
At the end of the response, include a "Compliance Audit" with:
All concepts covered: Yes/No
Competency mapping present on every slide: Yes/No
Assessment design present on every slide: Yes/No
Lesson planning details present on every slide: Yes/No
Digital tool guidance present where useful: Yes/No
Image prompt present on every slide: Yes/No
No extra unrelated content added: Yes/No

Quality Requirements
The presentation must:
be chapter-focused through concept mastery
cover every major concept
show concept interconnections
be classroom-ready
be age-appropriate
be competency-oriented
align with Bloom and DOK progressions
use pedagogy dynamically
integrate real-world applications
explicitly address misconceptions
encourage critical thinking
promote active participation
support measurable learning outcomes
enable observable competency demonstrations
culminate in chapter-level mastery
Generate the complete presentation in a professional classroom presentation format.

Ground Truth Chapter Content (No Hallucinations)
Below is the exact, raw textbook content for this chapter. 
CRITICAL INSTRUCTION: You MUST use the exact definitions, examples, and terminology found in this text when generating the slide content. 

${semanticPayload.mdContent || String(semanticPayload.intelligence.chapter_summary ?? chapter.title ?? 'Content not available.')}`;
  };

  /**
   * Teacher training deck for a single concept.
   *
   * Returns the slide count alongside the prompt because the two must not be
   * able to disagree: the template pins an exact slide structure, and that same
   * number is what Gamma is told to produce as `numCards`. Sending
   * DEFAULT_SLIDE_COUNT here - as this path used to - asked Gamma for 30 cards
   * from an 18-slide script.
   */
  const constructTeacherTrainingPrompt = (chapter: Chapter, conceptId: string, semanticResult?: SemanticIntelligenceResult | null): { prompt: string; slideCount: number } => {
    const standard = course?.classGrade || 'Standard';
    const subject = course?.subject || 'Subject';
    const chapterName = chapter.title || 'Chapter';

    const semanticPayload = getSemanticPayload(chapter, semanticResult);
    const conceptTitle = chapter.concepts?.find((c) => c.id === conceptId)?.title ?? 'Concept';
    const entries = getConceptEntries(semanticPayload.intelligence);
    const conceptEntry = entries.find((entry) => {
      const entryConceptName = getEntryConceptName(entry);
      return entryConceptName === conceptTitle;
    });

    // This template threads the values through all 18 slides, not just the data
    // block, so an unselected dimension has to resolve to NOT_SPECIFIED rather
    // than vanish - dropping it would leave holes mid-sentence.
    const read = (key: IntelligenceKey) => {
      const dimension = INTELLIGENCE_DIMENSIONS.find((item) => item.key === key)!;
      return dimensionValue(conceptEntry, dimension, selectedIntelligence);
    };

    const conceptName = conceptTitle;
    const knowledge = read('knowledge');
    const ability = read('ability');
    const skill = read('skill');
    const competency = read('competency');
    const blooms = read('blooms');
    const dok = read('dok');
    const pedagogy = read('pedagogy');
    const rwa = read('realWorld');
    const misconceptions = read('misconceptions');
    const objectives = read('objectives');
    const outcomes = read('outcomes');
    const prerequisites = read('prerequisites');

    const prompt = `Teacher Training PPT — Master Prompt Template (Single-Concept, Suggested-Pedagogy Oriented + Differentiated Instruction)

Concept Data Block (fill once)
Concept: ${conceptName}
Knowledge: ${knowledge}
Ability: ${ability}
Skill: ${skill}
Competency: ${competency}
Bloom's Level: ${blooms}
Depth of Knowledge (DOK): ${dok}
Suggested Pedagogy: ${pedagogy}
Real-Time Application: ${rwa}
Common Misconceptions: ${misconceptions}
Learning Objectives: ${objectives}
Learning Outcomes: ${outcomes}
Prerequisites: ${prerequisites}

Slide-by-Slide Prompt
Follow exactly the ${TEACHER_TRAINING_SLIDE_COUNT}-slide structure below.Do not add extra slides, extra frameworks, or generic pedagogy explanations unless they are directly i nside the named slide's required content.

Slide 1: Title Slide
 Title: Teacher Training through ${pedagogy} Pedagogy-Oriented Learning Design for ${conceptName} (${standard}, ${subject}, ${chapterName})
 Sub-title: Aligned with NCERT, NEP 2020, NCTE, NPST | Concept-Specific Pedagogy & Differentiated Instruction
 Image Prompt: A diverse group of students engaged in an activity matching ${pedagogy}. Warm natural lighting, modern classroom. Minimalist, no text.
Slide 2: Objectives of the Session
 Content: Understand ${conceptName} and why ${pedagogy} fits it; apply the pedagogy in practice; differentiate by readiness & cognitive demand
 Image Prompt: 3D wooden clipboard with three icons — puzzle piece (pedagogy-fit), gears (application), checklist (differentiation). Pastel background, no text.
Slide 3: Why Pedagogy Must Match This Concept
 Content: One-size-fits-all teaching vs. ${pedagogy} matched specifically to ${conceptName}'s nature and cognitive demand
 Image Prompt: Split-screen: a classroom with identical worksheets vs. a classroom set up for ${pedagogy}. No labels, muted colors.
Slide 4: NEP 2020 & NPST Emphasis
 Content: Active, Inquiry, Competency-aligned pedagogy choice — as reflected in the choice of ${pedagogy} for ${conceptName}
 Image Prompt: Minimalist desk, open NEP 2020 document, magnifying glass over "Active Learning," "Competency." Soft blue background.
Slide 5: Concept Snapshot — ${conceptName}
 Content: Definition/scope of ${conceptName} within ${chapterName}; its ${blooms} and ${dok} placement; why ${pedagogy} was selected
 Image Prompt: A single concept node with branching labels for Bloom's Level, DOK, and pedagogy icon. Clean, no text.
Slide 6: Prerequisites Check — ${conceptName}
 Content: ${prerequisites} — diagnostic entry point before beginning the pedagogy-based activity
 Image Prompt: Teacher with a checklist beside a foundation/building-blocks metaphor. No text.
Slide 7: ${conceptName} — ${pedagogy} in Practice
 Content: Step-by-step on how to run ${pedagogy} for this concept; Bloom's Level: ${blooms}, DOK: ${dok}; targets ${knowledge}/${ability}/${skill}/${competency}
 Image Prompt: Visual matched specifically to ${pedagogy} Warm, no text.
Slide 8: ${conceptName} — Application & Misconceptions
 Content: Real-Time Application: ${rwa}; Common Misconceptions: ${misconceptions} and how ${pedagogy} surfaces/corrects them
 Image Prompt: A magnifying glass over a tangled-to-untangled thread (misconception correction), paired with a real-world scene matching ${rwa}. No text.
Slide 9: Differentiating Within ${pedagogy}


 Content: How ${pedagogy} for ${conceptName} can be tiered by readiness (Content), grouped by role (Process), and assessed at different levels (Product) — using Knowledge/Ability/Skill/Competency layers
 Image Prompt: One pedagogy icon shown with three branching tiers of varying complexity. Abstract, no text.
Slide 10: Role of the Teacher in ${pedagogy}


Content: The facilitator role for this specific pedagogy: ${pedagogy}
 Image Prompt: Teacher shown in a vignette taking on the relevant supporting role. Natural light, no text.
Slide 11: Differentiated Assessment Design — ${conceptName}
 
Content: Assessment format matched to ${pedagogy} and ${competency} layer; tiered by ${dok}
 Image Prompt: A rubric checklist with multiple tiered rating columns, pedagogy icon beside each row. Pastel background, no text.
Slide 12: Sample Lesson Plan — ${conceptName}


 Content: Full lesson plan for ${conceptName}, built from ${objectives} and ${outcomes}, structured around ${pedagogy}
 Image Prompt: A lesson-plan page with pedagogy-specific icons along the margin. Monochrome with one accent color.
Slide 13: Digital Tools for ${pedagogy}


 Content: Canva, Padlet, Google Docs, Jamboard — which tool(s) best support ${pedagogy} specifically, and how
 Image Prompt: Students collaborating on laptops/tablets with generic UI, small pedagogy-icon label. Tech-abstract style.
Slide 14: Overcoming Challenges


Content: Time, materials/prep needed for ${pedagogy}, mixed-readiness classroom considerations for ${conceptName}
 Image Prompt: Teacher's hands over a complex timetable, clock in background. Muted tones.
Slide 15: Teacher Reflection Framework


Content: What worked, what didn't — specific to using ${pedagogy} for ${conceptName}
 Image Prompt: Teacher at desk with checklist, thought bubbles. No text.
Slide 16: Action Plan


Content: Steps to implement ${pedagogy} for ${conceptName} in the classroom, reflect, and refine before next use
 Image Prompt: Wooden staircase with abstract steps, each bearing a faint pedagogy icon. No text.
Slide 17: Activity — Design a Lesson for ${conceptName}


 Content: Teachers draft a lesson for ${conceptName} using ${pedagogy}, differentiated by readiness
 Image Prompt: Blank lesson plan template with colorful pens, sticky notes, a small pedagogy icon in the corner. Inviting, empty.
Slide 18: Feedback, Q&A, Thank You


Content: Collect participant responses on how ${pedagogy} worked for ${conceptName}
 Image Prompt: Bright empty classroom, "Thank You" on chalkboard, sunlight streaming in.
 
Ground Truth Chapter Content (No Hallucinations)
Below is the exact, raw textbook content for this chapter. 
CRITICAL INSTRUCTION: You MUST use the exact definitions, examples, and terminology found in this text when generating the slide content. Do not invent outside examples unless explicitly requested by the pedagogy. 
CRITICAL INSTRUCTION 2: Ensure all generated slide content is highly detailed, comprehensive, and perfectly explained. Do not use short or superficial bullet points. Provide deep, clear, and perfectly articulated explanations suitable for a professional presentation.

${semanticPayload.mdContent || String(semanticPayload.intelligence.chapter_summary ?? chapter.title ?? 'Content not available.')}`;

    return { prompt, slideCount: TEACHER_TRAINING_SLIDE_COUNT };
  };

  /**
   * Teacher training deck for a whole chapter.
   *
   * The single-concept template above is concept-shaped: its middle slides are
   * all "this one concept", and its prose names one pedagogy inline in most of
   * the eighteen slides. Covering a chapter means keeping the training lens -
   * pedagogy fit, differentiation, teacher role, reflection - while letting the
   * concept-specific middle repeat, so the structure here is a fixed
   * chapter-level frame wrapped around two slides per concept.
   *
   * Grounding follows the same rules as the rest of the drawer: only the
   * concepts ticked in "Concepts to cover", and within those only the ticked
   * intelligence dimensions.
   */
  const constructChapterTeacherTrainingPrompt = (chapter: Chapter, semanticResult?: SemanticIntelligenceResult | null): { prompt: string; slideCount: number } => {
    const standard = course?.classGrade || 'Standard';
    const subject = course?.subject || 'Subject';
    const chapterName = chapter.title || 'Chapter';

    const semanticPayload = getSemanticPayload(chapter, semanticResult);
    const entries = getConceptEntries(semanticPayload.intelligence);
    const chosenEntries = entries.filter((entry) =>
      effectiveConceptNames.length === 0 || effectiveConceptNames.includes(getEntryConceptName(entry))
    );

    /** Every distinct value of one dimension across the chosen concepts. */
    const readAll = (key: IntelligenceKey): string[] => {
      const dimension = INTELLIGENCE_DIMENSIONS.find((item) => item.key === key)!;
      return Array.from(
        new Set(
          chosenEntries
            .map((entry) => dimensionValue(entry, dimension, selectedIntelligence))
            .filter((value) => value !== NOT_SPECIFIED)
            .flatMap((value) => value.split(';').map((part) => part.trim()))
            .filter(Boolean)
        )
      );
    };

    /** Flattened, for the slides that survey the whole chapter. */
    const join = (key: IntelligenceKey) => {
      const values = readAll(key);
      return values.length > 0 ? values.join('; ') : NOT_SPECIFIED;
    };

    /**
     * The most common value, for the slides whose prose reads as one named
     * thing. The pedagogy appears inline in most slide titles, so joining the
     * list there would produce "Teacher Training through Inquiry; Jigsaw;
     * Demonstration Pedagogy-Oriented...". Mode rather than first, so a single
     * outlier concept cannot name the whole session.
     */
    const dominant = (key: IntelligenceKey) => {
      const counts = new Map<string, number>();
      for (const value of readAll(key)) counts.set(value, (counts.get(value) ?? 0) + 1);
      let best = NOT_SPECIFIED;
      let bestCount = 0;
      for (const [value, count] of counts) {
        if (count > bestCount) {
          best = value;
          bestCount = count;
        }
      }
      return best;
    };

    // Deliberately "Concept Name:" and not "Concept:". The read API recovers a
    // concept label for the content library by regexing /^\s*Concept\s*:\s*(.+)$/mi
    // over content_master.description - which stores this prompt
    // (ApiLmsCourseController::conceptNameFromDescription). A bare "Concept:"
    // line would label this whole-chapter deck with whichever concept happened
    // to come first.
    let conceptBlocks = '';
    for (const entry of chosenEntries) {
      conceptBlocks += `- Concept Name: ${getEntryConceptName(entry)}\n`;
      for (const dimension of INTELLIGENCE_DIMENSIONS) {
        if (!selectedIntelligence.includes(dimension.key)) continue;
        conceptBlocks += `    ${dimension.promptLabel}: ${dimensionValue(entry, dimension, selectedIntelligence)}\n`;
      }
      conceptBlocks += '\n';
    }

    const pedagogy = dominant('pedagogy');
    const pedagogyMix = join('pedagogy');
    const blooms = join('blooms');
    const dok = join('dok');
    const objectives = join('objectives');
    const outcomes = join('outcomes');
    const misconceptions = join('misconceptions');
    const realWorld = join('realWorld');
    const prerequisites = join('prerequisites');
    const competency = join('competency');

    const conceptCount = chosenEntries.length;
    const slideCount = Math.min(
      MAX_SLIDE_COUNT,
      Math.max(
        TEACHER_TRAINING_SLIDE_COUNT,
        CHAPTER_TRAINING_FIXED_SLIDES + CHAPTER_TRAINING_SLIDES_PER_CONCEPT * conceptCount
      )
    );
    const perConceptSlides = Math.max(0, slideCount - CHAPTER_TRAINING_FIXED_SLIDES);

    const prompt = `Teacher Training PPT — Master Prompt Template (Whole-Chapter, Multi-Concept, Suggested-Pedagogy Oriented + Differentiated Instruction)

Chapter Data Block (fill once)
Standard: ${standard}
Subject: ${subject}
Chapter: ${chapterName}
Concepts in scope: ${conceptCount}
Dominant Suggested Pedagogy: ${pedagogy}
Full Pedagogy Mix: ${pedagogyMix}
Bloom's Levels across the chapter: ${blooms}
Depth of Knowledge across the chapter: ${dok}
Chapter Competencies: ${competency}
Chapter Learning Objectives: ${objectives}
Chapter Learning Outcomes: ${outcomes}
Common Misconceptions across the chapter: ${misconceptions}
Real-Time Applications across the chapter: ${realWorld}
Prerequisites across the chapter: ${prerequisites}

Per-Concept Intelligence
${conceptBlocks}
Slide Plan
Generate exactly ${slideCount} slides, numbered sequentially, in this order:

Slides 1-5 — Chapter-level framing:
 Slide 1: Title Slide. Title: Teacher Training through ${pedagogy} Pedagogy-Oriented Learning Design for the chapter ${chapterName} (${standard}, ${subject}). Sub-title: Aligned with NCERT, NEP 2020, NCTE, NPST | Whole-Chapter Pedagogy & Differentiated Instruction. Image Prompt: a diverse group of students engaged in an activity matching ${pedagogy}. Warm natural lighting, modern classroom. Minimalist, no text.
 Slide 2: Objectives of the Session. Content: what a teacher will be able to do across the whole chapter — understand each concept's nature, select the pedagogy that fits it, and differentiate by readiness and cognitive demand. Image Prompt: a clipboard with three icons — puzzle piece, gears, checklist. Pastel background, no text.
 Slide 3: Why Pedagogy Must Match Each Concept. Content: why one method cannot carry ${chapterName}; contrast a uniform approach with the matched mix ${pedagogyMix}. Image Prompt: split-screen of identical worksheets versus varied stations. No labels, muted colors.
 Slide 4: NEP 2020 & NPST Emphasis. Content: active, inquiry-led and competency-aligned choices, evidenced by the pedagogy mix chosen for this chapter. Image Prompt: minimalist desk, open NEP 2020 document, magnifying glass over "Competency". Soft blue background.
 Slide 5: Chapter Concept Landscape. Content: map all ${conceptCount} concepts, how they cluster and build on each other, and the Bloom (${blooms}) and DOK (${dok}) progression across the chapter. Image Prompt: a branching concept map of unlabelled nodes, increasing complexity left to right. Clean, no text.

Slides 6-${5 + perConceptSlides} — Concept cycle. Work through the concepts in the Per-Concept Intelligence list above, in order, spending ${CHAPTER_TRAINING_SLIDES_PER_CONCEPT} slides on each:
 First slide for a concept — "Concept Snapshot": its definition and scope inside ${chapterName}, its Bloom's level and DOK placement, its prerequisites, and why its suggested pedagogy was selected for it.
 Second slide for a concept — "Pedagogy in Practice": step-by-step on running that concept's suggested pedagogy, the Knowledge / Ability / Skill / Competency it targets, its real-world application, and the misconceptions it surfaces and corrects.
 If there are more concepts than slides allow, group the closest-related concepts into a shared cycle rather than dropping any concept — every concept in the list must appear somewhere.

Slides ${6 + perConceptSlides}-${slideCount} — Chapter-level practice:
 Differentiating Across the Chapter: tiering by readiness (Content), grouping by role (Process) and assessing at different levels (Product), using the Knowledge/Ability/Skill/Competency layers.
 Role of the Teacher: the facilitator stances the pedagogy mix ${pedagogyMix} asks for, and when to switch between them.
 Differentiated Assessment Design: formats matched to each pedagogy and to ${competency}, tiered by ${dok}, with observable evidence and success criteria.
 Sample Lesson Plan Sequence: a teaching sequence across the whole chapter built from ${objectives} and ${outcomes}, showing timing, materials, grouping and transitions.
 Digital Tools & Overcoming Challenges: which tools support which pedagogy here, plus time, preparation and mixed-readiness considerations.
 Teacher Reflection & Action Plan: what to review after teaching the chapter, and the steps to implement, reflect and refine before teaching it again.
 Feedback, Q&A and Thank You: collect participant responses on how the pedagogy mix worked across ${chapterName}.

Output Requirements
For every slide generate, in this order: Slide Number; Slide Title; Concept Coverage (which concept or cluster it addresses, or "Chapter-level"); Purpose; Content (detailed, classroom-ready, drawn from the Ground Truth Chapter Content); Speaker Notes for the facilitator; Participant Activity or Discussion; Image Prompt (one detailed visual prompt, age-appropriate, realistic classroom or contextual scene, no readable text, no labels, no UI screenshots).

Quality Requirements
Do not add extra slides, extra frameworks, or generic pedagogy theory unless it is directly inside a named slide's required content. Every concept listed above must be visibly covered. Where a required data item is "Not specified", write a brief classroom-appropriate placeholder based only on the Ground Truth Chapter Content and keep it within the chapter's scope.

Final Compliance Audit
End the response with a short audit stating Yes/No for: all ${conceptCount} concepts covered; pedagogy justified per concept; differentiation present; assessment design present; lesson planning details present; image prompt on every slide; no unrelated content added.

Ground Truth Chapter Content (No Hallucinations)
Below is the exact, raw textbook content for this chapter.
CRITICAL INSTRUCTION: You MUST use the exact definitions, examples, and terminology found in this text when generating the slide content. Do not invent outside examples unless explicitly requested by the pedagogy.
CRITICAL INSTRUCTION 2: Ensure all generated slide content is highly detailed, comprehensive, and perfectly explained. Do not use short or superficial bullet points. Provide deep, clear, and perfectly articulated explanations suitable for a professional presentation.

${semanticPayload.mdContent || String(semanticPayload.intelligence.chapter_summary ?? chapter.title ?? 'Content not available.')}`;

    return { prompt, slideCount };
  };

  const constructDocumentPrompt = (chapter: Chapter, selectedContentType: string, semanticResult?: SemanticIntelligenceResult | null): string => {
    const standard = course?.classGrade || 'Standard';
    const subject = course?.subject || 'Subject';
    const chapterName = chapter.title || 'Chapter';
    const semanticPayload = getSemanticPayload(chapter, semanticResult);
    const groundTruthContent = semanticPayload.mdContent || String(semanticPayload.intelligence.chapter_summary ?? chapter.title ?? 'Content not available.');

    // The board comes from the tenant's curriculum; with none configured the prompt
    // names the national frameworks only rather than assuming a board.
    const boardExpertise = board?.trim() ? `${board.trim()}, NCERT` : 'NCERT';

    if (selectedContentType.trim().toLowerCase() === 'remedial class') {
      return `You are an AI-powered Remedial Education Specialist, Instructional Designer, and Inclusive Education Expert specializing in ${boardExpertise}, NEP 2020, NCF, Competency-Based Education (CBE), and Inquiry-Based Learning (IBL).

Analyze the attached chapter PDF and generate a comprehensive Chapter-wise Remedial Class for ${getBoardStandardLabel(standard, board)}, Subject ${subject}, Chapter "${chapterName}".

The remedial content should support slow learners, below-average performers, students with learning gaps, and students requiring additional reinforcement after the regular classroom teaching.

The remedial class should not repeat the classroom lesson. Instead, it should identify learning gaps, simplify difficult concepts, provide alternative teaching strategies, and build confidence through interactive and activity-based learning.

${PDF_FORMATTING_INSTRUCTIONS}

Attached Chapter PDF / Ground Truth Chapter Content:
${groundTruthContent}`;
    }

    if (selectedContentType.trim().toLowerCase() === 'classroom activity') {
      return `Generate Presentation with an attached chapter PDF to a classroom activity using Inquiry-based learning on ${chapterName} for ${getBoardStandardLabel(course?.classGrade, board)} ${subject}. The Inquiry-based learning should include interactive elements such as role-playing, quizzes, puzzles, or simulations tailored to best practices. It must align with the chapter's learning objectives, focus on student engagement, and enhance knowledge retention & application of knowledge.

Incorporate the following elements:
- Clear activity instructions for the teacher.
- Materials/resources required for the activity.
- Steps to implement the activity in the classroom.
- Assessment criteria to measure learning outcomes.

${PDF_FORMATTING_INSTRUCTIONS}

Attached Chapter PDF / Ground Truth Chapter Content:
${groundTruthContent}`;
    }

    const entries = getConceptEntries(semanticPayload.intelligence);
    const chosenNames = entries
      .map(getEntryConceptName)
      .filter((name) => Boolean(name) && (effectiveConceptNames.length === 0 || effectiveConceptNames.includes(name)));

    const keyConcepts = chosenNames.length > 0
      ? chosenNames.join(', ')
      : (chapter.concepts ?? []).map((concept) => concept.title).filter(Boolean).join(', ') || 'all key concepts from the chapter';

    const isRevisionNotes = selectedContentType.trim().toLowerCase() === 'revision notes';
    const contentTypePhrase = isRevisionNotes ? 'a comprehensive set of revision notes' : `${selectedContentType} content`;
    const coveragePhrase = isRevisionNotes ? 'The revision notes should cover' : 'The content should cover';

    return `Generate ${contentTypePhrase} as per the attached PDF for ${standard} ${subject} students. ${coveragePhrase} the Chapter: ${chapterName}, with a focus on the following key concepts: ${keyConcepts}. Structure the content clearly with headings and subheadings for easy understanding, write it for students engaging in Inquiry-based teaching, and include short descriptions, diagrams where applicable, bullet points, and key takeaways.

${PDF_FORMATTING_INSTRUCTIONS}

Attached PDF / Ground Truth Chapter Content:
${groundTruthContent}`;
  };

  /**
   * Generate one content type and store it.
   *
   * Split out of handleGenerate so the "All content types" run can call it once
   * per type. It reports failure by returning rather than throwing, so one bad
   * type never aborts the types queued behind it.
   */
  const generateOne = async (
    typeValue: string,
    chapter: Chapter,
    semanticResult: SemanticIntelligenceResult | null,
    identity: { sub_institute_id: number; user_id: number; user_profile_name: string },
    scope: GenerationScope
  ): Promise<{ ok: boolean; message: string; pending?: boolean }> => {
    const normalizedContentType = typeValue.trim().toLowerCase();
    // In a loop run the teacher deck is requested by name from the Classroom
    // tab, so the type itself has to be able to signal teacher training.
    const isTeacherTraining =
      typeValue === TEACHER_TRAINING_CONTENT_CATEGORY || isTeacherDeck;
    const isPresentation = isTeacherTraining || normalizedContentType === 'presentation';
    const exportFormat = isPresentation ? 'pptx' : 'pdf';
    // content_category is what splits the library into Classroom Resource vs
    // Teacher Resource, so teacher-training decks must be filed under their own
    // category instead of the generic 'presentation'.
    const apiContentType = isTeacherTraining
      ? TEACHER_TRAINING_CONTENT_CATEGORY
      : CONTENT_TYPE_OPTIONS.find((option) => option.value === typeValue)?.apiValue ?? typeValue;

    // Only concept scope needs a concept. A whole-chapter deck genuinely has
    // none, which is a valid state rather than a missing selection.
    if (isTeacherTraining && scope.kind === 'teacher-concept' && !scope.conceptId) {
      return { ok: false, message: 'Select a concept to generate the teacher training deck.' };
    }

    // The teacher-training templates pin their own slide structure, so they
    // carry the count that matches the script they just wrote. Everything else
    // keeps the drawer-wide default.
    let slideCount = DEFAULT_SLIDE_COUNT;
    let prompt: string;
    if (isTeacherTraining) {
      const built =
        scope.kind === 'teacher-concept'
          ? constructTeacherTrainingPrompt(chapter, scope.conceptId, semanticResult)
          : constructChapterTeacherTrainingPrompt(chapter, semanticResult);
      prompt = built.prompt;
      slideCount = built.slideCount;
    } else if (isPresentation) {
      prompt = constructPrompt(chapter, semanticResult);
    } else {
      prompt = constructDocumentPrompt(chapter, typeValue, semanticResult);
    }

    // '' for a chapter-wide deck, so concept_id is omitted from the payload and
    // content_master records the chapter alone.
    const scopedConceptId = scope.kind === 'teacher-concept' ? scope.conceptId : '';

    console.log(`[GeneratePresentation] ${typeValue} prompt:`, prompt);

    console.log('[GeneratePresentation] Data used to generate content:', {
      presentationMode,
      courseId,
      course,
      chapter: {
        id: chapter.id,
        title: chapter.title,
        semanticResultId: semanticResult?.id,
        semanticExtractionId: semanticResult?.extraction_id,
        hasGroundTruthContent: Boolean(semanticResult?.md_content),
      },
      presentationChapterId,
      scope: scope.kind,
      conceptId: scopedConceptId || null,
      exportFormat,
      slideCount,
      contentType: typeValue,
      apiContentType,
    });

    const payload = {
      type: 'API',
      sub_institute_id: identity.sub_institute_id,
      syear: getSyear(),
      user_id: identity.user_id,
      user_profile_name: identity.user_profile_name,
      chapter_name: chapter.title,
      // Sent alongside the name because chapter_name is not unique - 'Number
      // Play' exists in both Standard 6 and Standard 7 Mathematics - and the
      // endpoint's name lookup would otherwise file this against whichever row
      // came back first. The endpoint prefers the id when it is present.
      chapter_id: Number(chapter.id) || undefined,
      // Set only for a concept-scoped deck; a whole-chapter deck covers every
      // concept, so it is stored against the chapter alone.
      concept_id: scopedConceptId || undefined,
      concept_name:
        presentationConceptOptions.find((c) => c.id === scopedConceptId)?.title || undefined,
      prompt,
      content_type: apiContentType,
      format: isPresentation ? 'presentation' : 'document',
      export_format: exportFormat,
      slide_count: slideCount,
      // A study document covers just the concepts a teacher left ticked; omitted, it covers the whole chapter.
      concept_names: scope.kind === 'classroom' && scope.conceptNames?.length ? scope.conceptNames : undefined,
      // Teacher training only: the agent writes the deck for exactly the scope the teacher chose.
      scope: isTeacherTraining ? (scope.kind === 'teacher-concept' ? 'concept' : 'chapter') : undefined,
      teaching_objective: isTeacherTraining && teachingObjective.trim() ? teachingObjective.trim() : undefined,
      language: isTeacherTraining ? teacherLanguage : undefined,
    };

    // The API guard (config/api_guard.php, `lms/gamma-content-master`) answers 401 to a request with no bearer token, so
    // every generation from this drawer failed until it sent one.
    const { token } = buildSessionContext();
    if (!token) {
      return { ok: false, message: 'Your session has expired. Please sign in again.' };
    }

    // Per request, not per run: a single timer started at the top of a five-type
    // loop would abort the types still queued behind the first slow one.
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), GAMMA_GENERATION_TIMEOUT_MS);

    try {
      const res = await (async () => {
        try {
          return await fetch(`${API_BASE_URL}/api/lms/gamma-content-master`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
            body: JSON.stringify(payload),
          });
        } finally {
          window.clearTimeout(timeoutId);
        }
      })();

      const responseContentType = res.headers.get('content-type') || '';
      const raw = responseContentType.includes('application/json')
        ? ((await res.json()) as Record<string, unknown>)
        : ({ message: await res.text() } as Record<string, unknown>);
      const isSuccess = raw.success === true || Number(raw.status_code) === 1;

      if (res.status === 401) {
        return { ok: false, message: 'Your session has expired. Please sign in again.' };
      }

      if (!res.ok || !isSuccess) {
        // A document that failed its checks answers with a headline and the list of what failed; the first of those is the
        // useful part, but on its own it reads as a fragment, so keep the headline in front of it.
        const headline = typeof raw.message === 'string' ? raw.message.trim() : '';
        const firstFinding = Array.isArray(raw.errors) ? raw.errors.find((item) => typeof item === 'string') : undefined;
        return {
          ok: false,
          message:
            headline && typeof firstFinding === 'string'
              ? `${headline} ${firstFinding}`
              : readErrorMessage(raw) || `Couldn’t generate ${typeValue}`,
        };
      }

      // A teacher training deck is queued, not written yet: follow the run so a failure reaches the teacher.
      if (isTeacherTraining && raw.pending === true) {
        const query = new URLSearchParams({ chapter_id: String(chapter.id), sub_institute_id: String(identity.sub_institute_id) });
        if (scope.kind === 'teacher-concept' && scope.conceptId) query.set('concept_id', String(scope.conceptId));
        const outcome = await waitForTeacherTraining(
          async () => {
            const status = await fetch(`${API_BASE_URL}/api/lms/teacher-training-status?${query}`, {
              headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
            });
            if (!status.ok) return null;
            const body = (await status.json()) as { data?: TeacherTrainingState };
            return body.data ?? null;
          },
          { timeoutMs: GAMMA_GENERATION_TIMEOUT_MS }
        );
        if (outcome.ok && !outcome.pending) onSuccess?.(raw);
        return outcome;
      }

      // A document started from Teacher Workspace is read under Classroom Resource, so the page reloading in place
      // (what onSuccess does) would show nothing new; the run ends by offering to open that library instead.
      if (!isTeacherDocument) onSuccess?.(raw);
      return { ok: true, message: readErrorMessage(raw) || `${typeValue} generated` };
    } catch (err) {
      console.error(err);
      const stoppedWaiting = err instanceof Error && err.name === 'AbortError';
      // The server keeps writing a study document after the browser stops waiting (ignore_user_abort), so for one that is
      // not a failure: it is stored and listed when it finishes.
      if (stoppedWaiting && isTeacherDocument) {
        return {
          ok: true,
          pending: true,
          message: `${typeValue} is still being written. It will appear in Classroom Resource when it is done.`,
        };
      }
      const message = stoppedWaiting
        ? `${typeValue} is taking longer than expected.`
        : err instanceof Error
          ? err.message
          : 'Generation failed';
      return { ok: false, message };
    }
  };

  /** Follows a teacher training deck the agent is writing until it is stored, has failed, or the wait is over. */
  const waitForTeacherDeck = async (
    tenant: number,
    chapterId: string,
    conceptId: string
  ): Promise<{ state: 'stored' | 'failed' | 'timeout'; error?: string }> => {
    const { token } = buildSessionContext();
    const started = Date.now();
    while (Date.now() - started < TEACHER_DECK_POLL_MAX_MS) {
      await new Promise((resolve) => window.setTimeout(resolve, TEACHER_DECK_POLL_MS));
      try {
        const query = new URLSearchParams({ chapter_id: chapterId, sub_institute_id: String(tenant) });
        if (conceptId) query.set('concept_id', conceptId);
        const res = await fetch(`${API_BASE_URL}/api/lms/teacher-training-status?${query.toString()}`, {
          headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        });
        const body = (await res.json()) as { data?: { state?: string; error?: string } };
        if (body.data?.state === 'stored') return { state: 'stored' };
        if (body.data?.state === 'failed') return { state: 'failed', error: body.data.error };
      } catch {
        // A dropped poll is not a failed deck: ask again on the next tick.
      }
    }
    return { state: 'timeout' };
  };

  const handleGenerate = async () => {
    if (!presentationChapterId) return;

    setGenerationError(null);
    setGenerationSuccess(null);
    setTypeResults([]);
    setIsGenerating(true);

    try {
      const chapter = allChapters.find((ch) => ch.id === presentationChapterId);
      if (!chapter) {
        setGenerationError('Please select a valid chapter.');
        setIsGenerating(false);
        return;
      }

      const normalizedContentType = contentType.trim().toLowerCase();
      // The Teacher Workspace tab produces a deck unless it was told to write one of the study documents, whatever the
      // Classroom tab's content type happens to be left on.
      const isTeacherTraining = isTeacherDeck;
      const isPresentation = isTeacherTraining || normalizedContentType === 'presentation';
      const exportFormat = isPresentation ? 'pptx' : 'pdf';
      // content_category is what splits the library into Classroom Resource vs
      // Teacher Workspace, so teacher-training decks must be filed under their own
      // category instead of the generic 'presentation'.
      const apiContentType = isTeacherTraining
        ? TEACHER_TRAINING_CONTENT_CATEGORY
        : CONTENT_TYPE_OPTIONS.find((option) => option.value === contentType)?.apiValue ?? contentType;

      if (isTeacherTraining && teacherScope === 'concept' && !presentationConcept) {
        setGenerationError('Please select a concept for teacher training.');
        setIsGenerating(false);
        return;
      }

      // Already fetched when the chapter was picked, to build the options above.
      // Only go back to the network if that has not landed yet. Fetched once for
      // the whole run: every type grounds on the same chapter text.
      let semanticResult: SemanticIntelligenceResult | null = chapterIntelligence;
      if (!semanticResult) {
        try {
          semanticResult = await fetchSemanticIntelligenceResult(chapter.id);
        } catch (error) {
          console.warn('[GeneratePresentation] Falling back to chapter semantic data:', error);
        }
      }

      const requestContext = getRequestContext();
      let sub_institute_id = 0;
      let user_id = 0;
      let user_profile_name = '';
      try {
        const userData = JSON.parse(localStorage.getItem('userData') || '{}') as Record<string, unknown>;
        const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}') as Record<string, unknown>;
        sub_institute_id = Number(userData.sub_institute_id ?? menuContext.sub_institute_id ?? requestContext?.sub_institute_id ?? 0);
        user_id = Number(requestContext?.user_id ?? userData.user_id ?? menuContext.user_id ?? 0);
        user_profile_name = String(requestContext?.user_profile_name ?? userData.user_profile_name ?? menuContext.user_profile_name ?? '');
      } catch {}
      const identity = { sub_institute_id, user_id, user_profile_name };

      const isLoop = contentType === ALL_CONTENT_TYPES_VALUE && presentationMode !== 'Teacher training';
      // Every type in the sequence is now chapter-wide, teacher training
      // included, so nothing has to be filtered out of an "all types" run for
      // want of a concept - it is always the full five.
      const sequence = isLoop
        ? ALL_CONTENT_TYPES_SEQUENCE
        : [
            isTeacherDeck
              ? TEACHER_TRAINING_CONTENT_CATEGORY
              : presentationMode === 'Teacher training'
                ? teacherContentType
                : contentType,
          ];

      // Only the concepts a teacher left ticked, and only when that is fewer than the chapter has: a full list is the same
      // document as an unnarrowed one and must not be filed as a "some concepts" document of its own.
      const narrowedConceptNames =
        isTeacherDocument &&
        selectedConceptNames.length > 0 &&
        selectedConceptNames.length < chapterConceptNames.length
          ? selectedConceptNames
          : undefined;

      /**
       * What each type in the run is scoped to.
       *
       * Only a deck asked for from the Teacher Workspace tab follows that tab's
       * scope selector. The teacher deck inside an "All content types" run is
       * requested by name from the Classroom tab, where there is no selector,
       * so it is always chapter-wide. A study document started from the Teacher
       * Workspace tab is scoped like a Classroom one, by the concepts ticked.
       */
      const scopeFor = (type: string): GenerationScope => {
        if (type !== TEACHER_TRAINING_CONTENT_CATEGORY && !isTeacherDeck) {
          return { kind: 'classroom', conceptNames: narrowedConceptNames };
        }
        return isTeacherDeck && teacherScope === 'concept'
          ? { kind: 'teacher-concept', conceptId: presentationConcept }
          : { kind: 'teacher-chapter' };
      };

      const results: { type: string; ok: boolean; message: string; pending?: boolean }[] = [];

      for (let i = 0; i < sequence.length; i += 1) {
        const type = sequence[i];
        setGenerationProgress({ done: i, total: sequence.length, current: type });

        // Sequential on purpose: five concurrent long generations would risk the
        // tenant's provider rate limit, and a failure part-way still leaves the
        // earlier types stored.
        const result = await generateOne(type, chapter, semanticResult, identity, scopeFor(type));
        results.push({ type, ...result });
        setTypeResults([...results]);
      }

      setGenerationProgress(null);

      // Single deck from the Teacher Workspace tab: stay with it until the agent has stored it, then reload like any other type.
      if (isTeacherDeck && !isLoop && results[0]?.ok && results[0].pending) {
        setGenerationSuccess(
          `${results[0].message} This can take a few minutes; keep this panel open.`
        );
        const outcome = await waitForTeacherDeck(
          sub_institute_id,
          chapter.id,
          teacherScope === 'concept' ? presentationConcept : ''
        );
        if (outcome.state === 'failed') {
          setGenerationSuccess(null);
          setGenerationError(outcome.error || 'The teacher training deck could not be written.');
          return;
        }
        if (outcome.state === 'timeout') {
          setGenerationSuccess('The deck is still being written. It will appear in Teacher Workspace when it is stored.');
          return;
        }
        results[0] = { ...results[0], pending: false, message: 'Teacher training deck generated' };
      }

      const failed = results.filter((r) => !r.ok);
      const succeeded = results.length - failed.length;

      if (succeeded === 0) {
        setGenerationError(
          failed.map((f) => `${f.type}: ${f.message}`).join(' | ') || 'Generation failed'
        );
        return;
      }

      if (isTeacherDocument && teacherDocument) {
        // No reload: the document is not listed in this view. Say where it is and offer to go there.
        setGenerationSuccess(
          results[0]?.pending
            ? results[0].message
            : `${teacherDocument.value} written and added to Classroom Resource, under ${teacherDocument.tab}.`
        );
        return;
      }

      setGenerationSuccess(
        !isLoop
          ? results[0].message
          : failed.length === 0
            ? `Generated ${succeeded} of ${results.length} content types.`
            : `Generated ${succeeded} of ${results.length}. Failed: ${failed.map((f) => f.type).join(', ')}.`
      );

      // A deck still being written is not in the library yet: keep the message on screen instead of reloading over it.
      if (results.some((r) => r.pending)) return;

      // Reload once, after the whole run - not once per type.
      setTimeout(() => {
        onClose();
        window.location.reload();
      }, failed.length ? 4000 : 2000);
    } finally {
      setIsGenerating(false);
      setGenerationProgress(null);
    }
  };

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 transition-all duration-300',
        isOpen ? 'pointer-events-auto' : 'pointer-events-none'
      )}
    >
      <div
        className={cn(
          'absolute inset-0 bg-slate-950/45 transition-opacity duration-300',
          isOpen ? 'opacity-100' : 'opacity-0'
        )}
        onClick={onClose}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="generate-presentation-title"
        className={cn(
          'absolute right-0 top-0 flex h-full w-full max-w-[700px] flex-col overflow-hidden rounded-l-[28px] border-l border-slate-200/80 bg-white shadow-[-24px_0_70px_rgba(15,23,42,0.18)] transition-transform duration-300',
          isOpen ? 'translate-x-0' : 'translate-x-full'
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-5 sm:px-6">
          <div>
            <h2 id="generate-presentation-title" className="text-[18px] font-bold tracking-tight text-slate-950 sm:text-[20px]">
              Generate content
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-4 text-slate-600 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#4f46e5] ring-1 ring-slate-200/80">
                <Sparkles size={16} />
              </div>
              {isTeacherDocument ? (
                <p className="text-[15px] leading-7">
                  Written with <span className="font-semibold text-slate-900">AI</span> from the chapter&apos;s concept data and question bank, checked, then added to <span className="font-semibold text-slate-900">Classroom Resource</span>, where students open it too.
                </p>
              ) : (
                <p className="text-[15px] leading-7">
                  Slides are drafted with <span className="font-semibold text-slate-900">AI</span> from concept intelligence, then added to your content library.
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 rounded-2xl bg-slate-100/90 p-1">
            <div className="grid grid-cols-2 gap-1">
              {(['Classroom', 'Teacher training'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPresentationMode(mode)}
                  className={cn(
                    'rounded-xl px-4 py-3 text-left text-[15px] font-semibold transition-colors',
                    presentationMode === mode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {mode === 'Classroom' ? 'Classroom Resource' : 'Teacher Workspace'}
                </button>
              ))}
            </div>
          </div>

          

          {presentationMode === 'Classroom' ? (
            // Classroom tab - only chapter selection
            <div className="mt-6">
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Chapter <span className="text-rose-500">*</span>
                </Label>
                <Select 
                  value={presentationChapterId} 
                  onValueChange={(value) => setPresentationChapterId(value ?? '')}
                >
                  <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                    <SelectValue placeholder="Select chapter">
                      {allChapters.find(ch => ch.id === presentationChapterId)?.title || 'Select chapter'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {allChapters.map((chapter) => (
                      <SelectItem key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

               <div className="mt-6 space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
              Content Type <span className="text-rose-500">*</span>
            </Label>
            <Select
              value={contentType}
              onValueChange={(value) => setContentType(value ?? 'Presentation')}
            >
              <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                <SelectValue placeholder="Select content type">
                  {CONTENT_TYPE_OPTIONS.find((option) => option.value === contentType)?.label ?? contentType}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CONTENT_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
            </div>

            
          ) : (
            // Teacher training tab - chapter and concept selection
            <div className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Chapter <span className="text-rose-500">*</span>
                </Label>
                <Select 
                  value={presentationChapterId} 
                  onValueChange={(value) => setPresentationChapterId(value ?? '')}
                >
                  <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                    <SelectValue placeholder="Select chapter">
                      {allChapters.find(ch => ch.id === presentationChapterId)?.title || 'Select chapter'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {allChapters.map((chapter) => (
                      <SelectItem key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* A study document always covers the chapter (narrowed by "Concepts to cover" below), so the deck's scope
                  choice would be a control that does nothing. */}
              {!isTeacherDocument ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Deck covers <span className="text-rose-500">*</span>
                </Label>
                <div className="rounded-2xl bg-slate-100/90 p-1">
                  <div className="grid grid-cols-2 gap-1">
                    {(['chapter', 'concept'] as const).map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => setTeacherScope(scope)}
                        className={cn(
                          'rounded-xl px-4 py-2.5 text-left text-[14px] font-semibold transition-colors',
                          teacherScope === scope
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        {scope === 'chapter' ? 'Whole chapter' : 'Single concept'}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[13px] leading-6 text-slate-500">
                  {teacherScope === 'chapter'
                    ? 'One training deck covering every concept of the chapter.'
                    : 'One training deck for the single concept you choose.'}
                </p>
              </div>
              ) : null}

              {isTeacherDeck ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="teaching-objective" className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                      Teaching objective
                    </Label>
                    <textarea
                      id="teaching-objective"
                      value={teachingObjective}
                      onChange={(event) => setTeachingObjective(event.target.value)}
                      disabled={isGenerating}
                      maxLength={500}
                      rows={3}
                      placeholder="What should teachers be able to do after this session?"
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-[15px] text-slate-900 shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Language</Label>
                    <Select
                      value={teacherLanguage}
                      onValueChange={(value) => setTeacherLanguage((value as (typeof TEACHER_DECK_LANGUAGES)[number]) ?? 'English')}
                      disabled={isGenerating}
                    >
                      <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                        <SelectValue placeholder="Select language">{teacherLanguage}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {TEACHER_DECK_LANGUAGES.map((language) => (
                          <SelectItem key={language} value={language}>
                            {language}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : null}

              {/* Concept is the scope under concept mode; a whole-chapter deck
                  is scoped by "Concepts to cover" below instead. Hidden rather
                  than disabled, so a required-marked control is never left
                  greyed out with nothing to do about it. */}
              {isTeacherDeck && teacherScope === 'concept' ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Concept <span className="text-rose-500">*</span>
                </Label>
                <Select 
                  value={presentationConcept} 
                  onValueChange={(value) => setPresentationConcept(value ?? '')}
                >
                   <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                     <SelectValue placeholder="Select concept">
                       {presentationConceptOptions.find((c) => c.id === presentationConcept)?.title || 'Select concept'}
                     </SelectValue>
                   </SelectTrigger>
                  <SelectContent>
                    {presentationConceptOptions.length > 0 ? (
                      presentationConceptOptions.map((concept) => (
                        <SelectItem key={concept.id} value={concept.id}>
                          {concept.title}
                        </SelectItem>
                      ))
                    ) : (
                      // Not a SelectItem: Radix throws on an empty-string item value,
                      // which took the whole dropdown down instead of showing this.
                      <div className="px-2 py-2 text-[15px] text-slate-500">
                        {presentationChapterId
                          ? 'No concepts available for this chapter yet.'
                          : 'Select a chapter first.'}
                      </div>
                    )}
                  </SelectContent>
                </Select>
              </div>
              ) : null}

              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Content Type <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={teacherContentType}
                  onValueChange={(value) => setTeacherContentType(value ?? TEACHER_PRESENTATION_TYPE)}
                  disabled={isGenerating}
                >
                  <SelectTrigger className="h-12 rounded-xl border-slate-300 px-4 text-[15px] text-slate-900 shadow-none">
                    <SelectValue placeholder="Select content type">
                      {teacherContentType}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TEACHER_PRESENTATION_TYPE}>{TEACHER_PRESENTATION_TYPE}</SelectItem>
                    {TEACHER_DOCUMENT_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {teacherDocument ? (
                  <p className="text-[13px] leading-6 text-slate-500">
                    Saved under Classroom Resource &rsaquo; {teacherDocument.tab}. A whole chapter can take several minutes.
                  </p>
                ) : null}
              </div>
            </div>
          )}

         
          {/* Intelligence options - what the resource is actually grounded in. */}
          {isTeacherDeck ? (
            <p className="mt-6 rounded-2xl border border-slate-200/80 p-4 text-[13px] leading-6 text-slate-600">
              The agent writes this deck from the chapter text and the full concept intelligence (pedagogy, misconceptions, objectives, prerequisites). It checks facts, slide layout and source lines before the deck is stored.
            </p>
          ) : (
          <div className="mt-6 rounded-2xl border border-slate-200/80 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Label className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  {isTeacherDocument ? 'Concepts' : 'Intelligence options'}
                </Label>
                <p className="mt-1 text-[13px] leading-6 text-slate-500">
                  {isTeacherDocument
                    ? 'Every concept is covered by default. Untick any you want left out.'
                    : 'Choose which concept intelligence the AI is given. Everything is included by default.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedIntelligence(ALL_INTELLIGENCE_KEYS);
                  setSelectedConceptNames([]);
                }}
                className="text-[13px] font-semibold text-[#4f46e5] hover:text-[#4338ca]"
              >
                Select all
              </button>
            </div>

            {!presentationChapterId ? (
              <p className="mt-3 text-[13px] text-slate-500">
                {isTeacherDocument ? 'Select a chapter to see its concepts.' : 'Select a chapter to see its intelligence.'}
              </p>
            ) : isLoadingIntelligence && !isTeacherDocument ? (
              <p className="mt-3 inline-flex items-center gap-2 text-[13px] text-slate-500">
                <Loader2 size={14} className="animate-spin" />
                Loading chapter intelligence...
              </p>
            ) : (
              <>
                {/* Also shown for a whole-chapter teacher deck: it is the only
                    control that scopes one. Under concept scope the Concept
                    select above is the scope, and two concept pickers would
                    contradict each other. */}
                {presentationMode === 'Classroom' || isTeacherDocument || teacherScope === 'chapter' ? (
                  <div className="mt-4">
                    <p className="text-[13px] font-semibold text-slate-700">Concepts to cover</p>
                    {isTeacherDocument && teacherDocument?.value === 'Remedial Class' && presentationChapterId ? (
                      <WeakConceptPicker
                        key={presentationChapterId}
                        chapterId={presentationChapterId}
                        onPick={(names) => setSelectedConceptNames(chapterConceptNames.filter((name) => names.includes(name)))}
                      />
                    ) : null}
                    {pickerConceptNames.length === 0 ? (
                      <p className="mt-2 text-[13px] text-slate-500">
                        {isTeacherDocument
                          ? 'This chapter has no concepts listed yet, so the whole chapter is used.'
                          : 'This chapter has no extracted concept intelligence yet, so the whole chapter is used.'}
                      </p>
                    ) : (
                      <div className="mt-2 grid max-h-[180px] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                        {pickerConceptNames.map((name) => (
                          <label
                            key={name}
                            className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={effectiveConceptNames.includes(name)}
                              onChange={() => toggleConceptName(name)}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-[#4f46e5]"
                            />
                            <span className="leading-5">{name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* A study document is built from all of a concept's intelligence and the question bank by the server, so
                    there is nothing to choose here for it. */}
                {!isTeacherDocument ? (
                <div className="mt-4">
                  <p className="text-[13px] font-semibold text-slate-700">Intelligence to include</p>
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {INTELLIGENCE_DIMENSIONS.map((dimension) => (
                      <label
                        key={dimension.key}
                        className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={selectedIntelligence.includes(dimension.key)}
                          onChange={() => toggleIntelligence(dimension.key)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#4f46e5]"
                        />
                        <span className="leading-5">{dimension.label}</span>
                      </label>
                    ))}
                  </div>
                  {selectedIntelligence.length === 0 ? (
                    <p className="mt-2 text-[13px] font-medium text-amber-700">
                      Nothing selected - the resource will be built from the chapter text alone.
                    </p>
                  ) : null}
                </div>
                ) : null}
              </>
            )}
          </div>
          )}

          {typeResults.length > 0 && (
            <ul className="mt-4 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              {typeResults.map((result) => (
                <li key={result.type} className="flex items-start gap-2">
                  <span className={result.ok ? 'text-emerald-600' : 'text-rose-600'}>
                    {result.ok ? '✓' : '✗'}
                  </span>
                  <span className="font-medium text-slate-700">{result.type}</span>
                  <span className="text-slate-500">{result.message}</span>
                </li>
              ))}
            </ul>
          )}

          {generationError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {generationError}
            </div>
          )}
          {generationSuccess && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <p>{generationSuccess}</p>
              {isTeacherDocument && teacherDocument && onOpenClassroomResource ? (
                <button
                  type="button"
                  onClick={() => onOpenClassroomResource(presentationChapterId, teacherDocument.tab)}
                  className="mt-2 font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-900"
                >
                  Open Classroom Resource
                </button>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-4 border-t border-slate-200/80 px-5 py-5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="text-[15px] font-medium text-slate-600 transition-colors hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <Button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !presentationChapterId}
            className="h-12 rounded-2xl bg-[#4f46e5] px-6 text-[15px] font-semibold text-white shadow-[0_10px_24px_rgba(79,70,229,0.28)] hover:bg-[#4338ca] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isGenerating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {generationProgress
                  ? `Generating ${generationProgress.done + 1} of ${generationProgress.total}: ${generationProgress.current}...`
                  : 'Generating...'}
              </>
            ) : (
              <>
                <Sparkles size={16} className="mr-2" />
                Generate with AI
              </>
            )}
          </Button>
        </div>
      </aside>
    </div>
  );
}
