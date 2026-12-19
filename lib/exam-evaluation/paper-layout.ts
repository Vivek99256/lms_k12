// ---------------------------------------------------------------------------
// Maps a printed Question Paper template layout (`ResolvedPaper`) onto the
// flat `EvaluationAnswer[]` rows returned by the Exam Evaluation API.
//
// Why this exists: the printed PDF groups questions into sections (PART A,
// PART B, PART C) and, when `groupAsParts` is enabled on a section, puts
// multiple questions under one parent number (Q.1 -> (A), (B), (C)). Without
// this mapping, the evaluation review screen fell back to a flat 1..N list in
// raw `question_paper.question_ids` order.
//
// Pure and stateless so it can be reused and unit-tested without React.
// ---------------------------------------------------------------------------

import type { EvaluationAnswer } from '@/app/lms/exam/_exam-evaluation/types';
import type { ResolvedPaper } from '@/app/lms/exam/_question-paper-templates/types';
import { splitSectionsByContent } from '@/lib/question-paper/sections';

export type LayoutQuestionItem = {
  answer: EvaluationAnswer;
  /** Full printed label used in PDFs, dialogs, and accessibility (e.g. "Q.1(A)", "Q.2"). */
  displayLabel: string;
  /** Label shown on the card inside its parent group (e.g. "(A)" inside Q.1, or "Q.2"). */
  shortLabel: string;
  /** Parent group label when grouped (e.g. "Q.1"), else empty string. */
  parentLabel: string;
};

export type LayoutSection = {
  id: string;
  title: string;
  subtitle: string;
  marksLabel: string;
  optionalLabel: string;
  /** Parent question number when the whole section is grouped under one Q# (e.g. "Q.1"). */
  groupLabel: string;
  isGrouped: boolean;
  items: LayoutQuestionItem[];
  totalMarks: number;
};

export type PaperEvaluationLayout = {
  sections: LayoutSection[];
  unplaced: LayoutQuestionItem[];
  /** Paper position (`question_no`) -> exact printed label (`Q.1(A)`, `Q.2`, ...). */
  labelByQuestionNo: Record<number, string>;
};

export function buildPaperLayout(
  resolved: ResolvedPaper,
  answers: readonly EvaluationAnswer[]
): PaperEvaluationLayout {
  const byQuestionId = new Map<number, EvaluationAnswer>();
  for (const answer of answers) {
    if (answer.question_id != null) {
      byQuestionId.set(answer.question_id, answer);
    }
  }

  const placedNos = new Set<number>();
  const labelByQuestionNo: Record<number, string> = {};
  const sections: LayoutSection[] = [];

  for (const section of splitSectionsByContent(resolved.sections).printable) {
    const groupLabel = (section.groupLabel ?? '').trim();
    const isGrouped = Boolean(section.section.numbering.groupAsParts) && groupLabel !== '';
    const items: LayoutQuestionItem[] = [];
    let totalMarks = 0;

    for (const placed of section.questions) {
      const answer = byQuestionId.get(placed.question.id);
      if (!answer || placedNos.has(answer.question_no)) {
        continue;
      }

      const rawLabel = (placed.label ?? '').trim();
      const displayLabel = isGrouped
        ? `${groupLabel}${rawLabel}`
        : rawLabel || answer.display_label || `Q.${answer.question_no}`;
      const shortLabel = isGrouped ? rawLabel || displayLabel : displayLabel;

      placedNos.add(answer.question_no);
      labelByQuestionNo[answer.question_no] = displayLabel;
      totalMarks += Number(answer.max_marks) || 0;

      items.push({
        answer,
        displayLabel,
        shortLabel,
        parentLabel: isGrouped ? groupLabel : '',
      });
    }

    if (items.length === 0) {
      continue;
    }

    sections.push({
      id: section.section.id || section.title,
      title: section.title || 'Questions',
      subtitle: section.subtitle || '',
      marksLabel: section.marksLabel || '',
      optionalLabel: section.optionalLabel || '',
      groupLabel,
      isGrouped,
      items,
      totalMarks: Math.round(totalMarks * 100) / 100,
    });
  }

  const unplaced: LayoutQuestionItem[] = [];
  for (const answer of answers) {
    if (placedNos.has(answer.question_no)) {
      continue;
    }
    const fallback = answer.display_label || `Q.${answer.question_no}`;
    labelByQuestionNo[answer.question_no] = fallback;
    unplaced.push({
      answer,
      displayLabel: fallback,
      shortLabel: fallback,
      parentLabel: '',
    });
  }

  return { sections, unplaced, labelByQuestionNo };
}

/**
 * Compute earned marks (teacher override if valid & entered, else AI mark) and max marks
 * for a subset of questions — used for section / grouped-question summary badges.
 */
export function summarizeItems(
  items: readonly LayoutQuestionItem[],
  marks: Record<number, string>
): { earned: number; max: number } {
  let earned = 0;
  let max = 0;

  for (const { answer } of items) {
    max += Number(answer.max_marks) || 0;
    const raw = (marks[answer.question_no] ?? '').trim();
    const typed = raw !== '' ? Number(raw) : Number.NaN;
    if (Number.isFinite(typed) && typed >= 0 && typed <= answer.max_marks) {
      earned += typed;
    } else if (answer.ai_marks !== null && Number.isFinite(answer.ai_marks)) {
      earned += answer.ai_marks;
    }
  }

  return {
    earned: Math.round(earned * 100) / 100,
    max: Math.round(max * 100) / 100,
  };
}
