'use client';

/**
 * Curriculum metadata for the selected tenant (sub-institute).
 *
 * The board (CBSE / ICSE / GSEB / IB / state boards / …) is tenant + subject +
 * academic-year specific and lives on the `lms/new_curriculum` record, so nothing in
 * the UI may assume a board. Both the curriculum screen and the chapter screens read
 * it from here.
 */
import { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';

/**
 * Optional local-development override for the ERP host — same escape hatch
 * lib/erp-client.ts's buildSessionContext() already provides for the rest of
 * the app. Without it, getCurriculumSession() below uses the session's own
 * host_name (set at login) ahead of anything else, so a backend change made
 * only locally never reaches this screen even while the frontend itself runs
 * on localhost — the exact trap this override exists to route around.
 */
const ERP_BASE_URL_OVERRIDE = (process.env.NEXT_PUBLIC_ERP_BASE_URL || '').replace(/\/$/, '');

export type CurriculumSession = {
  token: string;
  hostName: string;
  subInstituteId: string;
  academicYearId: string;
};

export type CurriculumData = {
  curriculum_id: number;
  extraction_id: number;
  sub_institute_id: number;
  grade_id: number | null;
  standard_id: number;
  subject_id: number;
  board_id: number | null;
  curriculum_name: string;
  curriculum_alignment: string | null;
  holistic_curriculum: string | null;
  model_integration: string | null;
  syear: number;
  board: string | null;
  framework: string | null;
  internal_marks: number | null;
  total_marks: number | null;
  /** How those two figures are made up, mined out of the extracted syllabus. */
  assessment: CurriculumAssessment | null;
  status: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * The marks structure behind internal_marks and total_marks.
 *
 * `lms_curriculum` stores only those two scalars; the split of the internal
 * marks and the competency weighting of the theory paper exist only as prose
 * and HTML tables inside the extracted syllabus. Any field here can be absent
 * for a document that never states it.
 */
export type CurriculumAssessment = {
  theory_marks: number | null;
  /** 'document' when the syllabus states it, 'derived' when it is total - internal. */
  theory_marks_source: 'document' | 'derived' | null;
  /**
   * component is null where the syllabus states an allocation with no
   * reecoverable label - the CBSE Science extract loses the "Multiple
   * Assessment" bullet but keeps its five marks.
   */
  internal_breakdown: Array<{ component: string | null; marks: number }>;
  internal_breakdown_total: number | null;
  /** Whether the parsed components add up. null means none were found at all. */
  internal_reconciles: boolean | null;
  competencies: Array<{ competency: string; percentage: number }>;
  competency_total_percent: number | null;
};

/**
 * One learning outcome mapped to a concept under a competency, from
 * lms_concept_outcome (outcome_type = 'learning_outcome') joined to its
 * lms_learning_outcomes row.
 */
export type ConceptLearningOutcome = {
  code: string | null;
  label: string;
};

/**
 * One competency mapped to a concept, from lms_concept_outcome
 * (concept_id -> outcome_id, an real FK pair - never inferred by name) joined
 * to its lms_learning_outcomes row. `label` is null when this concept's own
 * learning outcomes carry a competency_code whose competency row itself
 * wasn't mapped to this concept - the code and its outcomes still show.
 */
export type ConceptCompetency = {
  code: string | null;
  goal_code: string | null;
  label: string | null;
  learning_outcomes: ConceptLearningOutcome[];
};

/** A concept, and the competencies (with their learning outcomes) it develops. */
export type CurriculumConcept = {
  name: string;
  competencies: ConceptCompetency[];
};

/** A topic_master row and the concepts mapped to it for one chapter. */
export type CurriculumTopic = {
  topic_id: number;
  name: string;
  description: string | null;
  concepts: CurriculumConcept[];
};

/** A chapter of a unit, with topic_master topics and concepts beneath them. */
export type UnitChapter = {
  /**
   * The chapter_master row the concepts were read from. null when the unit's
   * declared chapters could not be lined up with the extracted ones, in which
   * case the chapter has a name and nothing else.
   */
  chapter_id: number | null;
  /** The unit's own name for the chapter, from lms_units.unit_chapters. */
  chapter_name: string;
  /**
   * The longer extracted title for the same chapter - "Cell: The Building Block
   * of Life" for "Cell" - where the two lists could be lined up.
   */
  extracted_name: string | null;
  /**
   * Topic -> concept -> competency -> learning-outcome hierarchy, sourced
   * from topic_master, lms_concept.topic_id and lms_concept_outcome (the real
   * concept_id -> outcome_id mapping).
   */
  topics: CurriculumTopic[];
  topic_count: number;
  /** Only the C-* / C=* codes found in this chapter's extracted markdown. */
  competency_codes: string[];
  /** Concepts from lms_concept with their own competencies/outcomes; a flat fallback for chapters whose topics carry none. */
  concepts: CurriculumConcept[];
  concept_count: number;
  /** Periods the syllabus plans for this chapter. */
  periods: number | null;
  /**
   * Where the row comes from: a name the curriculum PDF itself prints, a textbook chapter a person linked to the unit, or
   * both when they are the same chapter. Absent on curricula read from the older lms_units tables.
   */
  source?: 'curriculum' | 'textbook' | 'curriculum_and_textbook';
  declared_number?: string | null;
  declared_page?: number | null;
  /** Set for a linked textbook chapter: its share of the unit (the unit's own periods and hours are never repeated). */
  link?: ChapterLinkMeta | null;
};

export type ChapterLinkMeta = {
  share_percent: number;
  allocated_periods: number | null;
  allocated_hours: number | null;
  evidence_type: string | null;
  evidence_note: string | null;
  evidence_page: number | null;
  theme_record_key: string;
};

export type UnitData = {
  unit_number: number;
  name: string;
  unit_chapters: string | string[] | null;
  total_marks: number | null;
  planned_periods: number | string | null;
  chapter_id: number;
  /** The unit's chapters, each with its concepts. */
  chapters?: UnitChapter[];
  /** Stored-curriculum units only. */
  theme_kind?: 'theory' | 'practical';
  academic_year?: string;
  theme_record_key?: string | null;
  theme_record_keys?: string[];
  required_periods?: number | null;
  instructional_hours?: number | null;
  learning_outcome_count?: number;
  /** The unit's content exactly as the curriculum PDF prints it (stored units only). */
  syllabus_text?: string[];
  /** Practical units: numbered experiments and activities by section, as printed. */
  practical_sections?: Array<{
    name: string;
    experiments: Array<{ number: number | null; text: string }>;
    activities: Array<{ number: number | null; text: string }>;
  }>;
  learning_outcomes?: Array<{ code: string | null; description: string }>;
};

export type ChapterMappingSuggestion = {
  chapter_id: number;
  chapter_name: string;
  theme_record_key: string;
  academic_year: string;
  unit_number: number;
  unit_name: string;
  score: number;
  confidence: 'high' | 'medium' | 'low';
  ambiguous: boolean;
  shared_terms: string[];
  also_matches: Array<{ theme_record_key: string; unit_number: number; unit_name: string; score: number }>;
  /** Estimate of how much of the unit's outcomes this chapter covers; null when the unit lists too few outcomes to tell. */
  share_estimate?: ChapterShareEstimate | null;
};

export type ChapterShareEstimate = {
  percent: number;
  possible_percent: number;
  covered: string[];
  partial: string[];
  uncovered: string[];
  total: number;
  needs_review: boolean;
  unit_hours: number | null;
  unit_periods: number | null;
  hours: number | null;
  periods: number | null;
};

export type ChapterMappingSnapshot = {
  available: boolean;
  can_manage: boolean;
  units: Array<{
    unit_number: number;
    name: string;
    academic_year: string;
    theme_record_keys: string[];
    themes: Array<{ theme_record_key: string; name: string }>;
  }>;
  chapters: Array<{ id: number; name: string; mapped: boolean }>;
  suggestions: ChapterMappingSuggestion[];
};

async function mappingRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = buildSessionContext();
  const response = await fetch(`${session.baseUrl || ''}/api/v1${path}`, {
    ...init,
    headers: { ...createAuthHeaders(session), ...(init.headers || {}) },
  });
  const json = (await response.json().catch(() => ({}))) as { status?: number; message?: string; data?: T };
  if (!response.ok || json.status === 0) {
    throw new Error(json.message || 'The chapter mapping request failed.');
  }
  return json.data as T;
}

/** Suggestions and approved mappings between the school's stored textbook chapters and the curriculum units. Read only. */
export function fetchChapterMapping(standardId: string, subjectId: string, syear?: string): Promise<ChapterMappingSnapshot> {
  const q = new URLSearchParams({ standard_id: standardId, subject_id: subjectId, ...(syear && /^\d{4}$/.test(syear) ? { syear } : {}) });
  return mappingRequest<ChapterMappingSnapshot>(`/curriculum/chapter-mapping?${q.toString()}`);
}

/** Approve, reject or unlink one (unit, textbook chapter) pair. Stores a reference only; no chapter, topic or concept is copied. */
export function saveChapterMapping(body: {
  standard_id: number;
  subject_id: number;
  theme_record_key: string;
  academic_year?: string;
  chapter_id: number;
  decision: 'approved' | 'rejected' | 'unlinked';
  evidence_type?: 'content_match' | 'manual';
  /** Share of the unit's hours this chapter carries (0-100). Required by the server when a chapter covers only part of a unit. */
  share_percent?: number;
}): Promise<{ theme_record_key: string; chapter_id: number; decision: string }> {
  return mappingRequest(`/curriculum/chapter-mapping`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export type OutcomeNode = {
  id: number;
  code: string | null;
  type: string | null;
  parent_id: number | null;
  description: string | null;
  objective: string | null;
  chapter: string | null;
  outcome: string | null;
  assessment_tool: string | null;
  children: OutcomeNode[];
};

export type CurriculumApiResult = {
  curriculum_data: CurriculumData | null;
  unit_data: UnitData[];
  outcomes: OutcomeNode[];
};

function readString(value: unknown): string {
  return value != null && value !== '' ? String(value) : '';
}

export function getCurriculumSession(): CurriculumSession | null {
  if (typeof window === 'undefined') return null;

  try {
    const userData = JSON.parse(localStorage.getItem('userData') || '{}') as Record<string, unknown>;
    const menuContext = JSON.parse(localStorage.getItem('menuContext') || '{}') as Record<string, unknown>;

    const token = readString(userData.user_token ?? userData.token);
    const hostName = ERP_BASE_URL_OVERRIDE || readString(userData.host_name) || API_BASE_URL;
    const subInstituteId = readString(userData.sub_institute_id ?? menuContext.sub_institute_id);
    const academicYearId =
      readString(localStorage.getItem('selectedAcademicYear')) ||
      readString(userData.academic_year_id ?? userData.academicYearId);

    if (!token || !hostName || !subInstituteId || !academicYearId) {
      return null;
    }

    return {
      token,
      hostName,
      subInstituteId,
      academicYearId,
    };
  } catch {
    return null;
  }
}

export async function fetchCurriculumData(
  session: CurriculumSession,
  subjectId: string,
  standardId?: string,
  subInstituteId?: string | number
): Promise<CurriculumApiResult> {
  const attempt = async (targetSubInstituteId: string, includeSyear: boolean): Promise<CurriculumApiResult> => {
    const query = new URLSearchParams({
      type: 'API',
      subject_id: subjectId,
      sub_institute_id: targetSubInstituteId,
      ...(includeSyear && session.academicYearId ? { syear: session.academicYearId } : {}),
      ...(standardId ? { standard_id: standardId } : {}),
    });

    const response = await fetch(
      `${session.hostName.replace(/\/$/, '')}/lms/new_curriculum?${query.toString()}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
      }
    );

    const responseData = (await response.json()) as unknown;
    if (!response.ok) {
      throw new Error('Curriculum request failed');
    }

    const result = Array.isArray(responseData) ? responseData[0] : responseData;

    const curriculumData =
      result && typeof result === 'object' && 'curriculum_data' in result
        ? ((result as Record<string, unknown>).curriculum_data as CurriculumData | null) ?? null
        : null;
    const unitData =
      result && typeof result === 'object' && Array.isArray((result as Record<string, unknown>).unit_data)
        ? ((result as Record<string, unknown>).unit_data as UnitData[])
        : [];
    const outcomes =
      result && typeof result === 'object' && Array.isArray((result as Record<string, unknown>).outcomes)
        ? ((result as Record<string, unknown>).outcomes as OutcomeNode[])
        : [];

    return {
      curriculum_data: curriculumData,
      unit_data: unitData,
      outcomes,
    };
  };

  const isEmptyResult = (res: CurriculumApiResult) =>
    !res.curriculum_data && res.unit_data.length === 0 && res.outcomes.length === 0;

  const primarySubId =
    subInstituteId != null && String(subInstituteId).trim() !== '' && Number(subInstituteId) > 0
      ? String(subInstituteId)
      : session.subInstituteId;

  let result = await attempt(primarySubId, true);

  // When school_setup shares content from sub_institute_id = 1, the curriculum
  // record may live under sub_institute_id = 1 (and potentially a different syear).
  if (isEmptyResult(result) && primarySubId !== '1') {
    try {
      const sharedWithSyear = await attempt('1', true);
      if (!isEmptyResult(sharedWithSyear)) {
        result = sharedWithSyear;
      } else {
        const sharedAnySyear = await attempt('1', false);
        if (!isEmptyResult(sharedAnySyear)) {
          result = sharedAnySyear;
        }
      }
    } catch {
      // Keep the primary empty result if the shared fallback fails.
    }
  } else if (isEmptyResult(result) && primarySubId === '1') {
    try {
      const anySyear = await attempt('1', false);
      if (!isEmptyResult(anySyear)) {
        result = anySyear;
      }
    } catch {
      // Keep the primary empty result.
    }
  }

  return result;
}

/**
 * Board name for the tenant's curriculum, e.g. "CBSE", "ICSE", "IB".
 * Returns '' when the tenant has no curriculum record yet — callers must then
 * omit the board rather than substituting a default.
 */
/**
 * The fields these labels read. Structural so callers holding their own curriculum
 * shape - the student screen keeps a local copy of this record - can label it
 * without re-deriving the rule or converting the type.
 */
export type CurriculumLabelSource = {
  board?: string | null;
  framework?: string | null;
  curriculum_name?: string | null;
} | null;

export function getCurriculumBoard(curriculum: CurriculumLabelSource): string {
  return readString(curriculum?.board).trim();
}

/**
 * Header label for the tenant's curriculum — "CBSE curriculum", "ICSE curriculum",
 * "GSEB curriculum", and so on for whichever board the tenant has configured.
 * Falls back to the framework or the curriculum name when the board itself isn't
 * set, and to '' when nothing is known, in which case callers omit the label
 * rather than substituting a default board.
 */
export function getCurriculumLabel(curriculum: CurriculumLabelSource): string {
  const board = getCurriculumBoard(curriculum);
  if (board) return `${board} curriculum`;

  const framework = readString(curriculum?.framework).trim();
  if (framework) return `${framework} curriculum`;

  return readString(curriculum?.curriculum_name).trim();
}

/**
 * Fetch just the curriculum record for a subject, ignoring units and outcomes.
 * Resolves to null (never throws) so a missing curriculum can't break a page
 * that only needs the board for a label.
 */
export async function fetchCurriculumMeta(
  subjectId: string,
  standardId?: string
): Promise<CurriculumData | null> {
  const session = getCurriculumSession();
  if (!session || !subjectId) return null;

  try {
    const result = await fetchCurriculumData(session, subjectId, standardId);
    return result.curriculum_data;
  } catch {
    return null;
  }
}

/**
 * The tenant's curriculum for a subject, as a header-ready label.
 *
 * `loading` separates "not fetched yet" from "fetched, nothing configured" so the
 * header can stay quiet while the request is in flight instead of flashing a
 * label that is about to change.
 */
export function useCurriculumMeta(
  subjectId: string,
  standardId?: string
): { curriculum: CurriculumData | null; board: string; label: string; loading: boolean } {
  const key = `${subjectId}|${standardId ?? ''}`;
  // The resolved subject is stored with its result, so switching subjects reports
  // `loading` again without a synchronous setState in the effect.
  const [resolved, setResolved] = useState<{ key: string; curriculum: CurriculumData | null } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;

    fetchCurriculumMeta(subjectId, standardId).then((data) => {
      if (!cancelled) setResolved({ key, curriculum: data });
    });

    return () => {
      cancelled = true;
    };
  }, [key, standardId, subjectId]);

  const loading = resolved?.key !== key;
  const curriculum = loading ? null : resolved?.curriculum ?? null;
  const label = getCurriculumLabel(curriculum);

  return {
    curriculum,
    board: getCurriculumBoard(curriculum),
    label: loading ? '' : label,
    loading,
  };
}
