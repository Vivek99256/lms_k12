// ---------------------------------------------------------------------------
// Mandatory completeness check before a question paper is finalized (PDF
// download, print, or preview sign-off).
//
// Compares the database paper (`context.questions`, sourced from
// `question_paper.question_ids`) against the resolved paper layout:
//   - every stored question appears exactly once (no missing, no duplicate),
//   - individual question marks and total printed marks match the database,
//   - explicit optional attempt rules do not conflict with section counts.
//
// Pure and framework-free so it can run identically in React, PDF export, and
// Node unit tests.
// ---------------------------------------------------------------------------

import type { PaperContext, ResolvedPaper } from '@/app/lms/exam/_question-paper-templates/types';
import { splitSectionsByContent } from './sections';

export type PaperValidationResult = {
  valid: boolean;
  errors: string[];
  expectedCount: number;
  printedCount: number;
  missingIds: number[];
  duplicateIds: number[];
  unexpectedIds: number[];
  markMismatches: Array<{ questionId: number; expected: number; printed: number }>;
  expectedMarks: number;
  printedMarks: number;
  maxObtainableMarks: number;
  optionalConflicts: string[];
};

const round2 = (value: number): number => Math.round(value * 100) / 100;
const fmt = (value: number): string =>
  Number.isInteger(value) ? String(value) : String(round2(value));

export function validateResolvedPaper(
  context: PaperContext,
  resolved: ResolvedPaper
): PaperValidationResult {
  const errors: string[] = [];
  const expectedById = new Map<number, number>();
  let expectedMarks = 0;

  for (const question of context.questions) {
    const marks = round2(Number(question.points) || 0);
    expectedById.set(question.id, marks);
    expectedMarks += marks;
  }
  expectedMarks = round2(expectedMarks);

  const printable = splitSectionsByContent(resolved.sections).printable;
  const seenCounts = new Map<number, number>();
  const printedMarksById = new Map<number, number>();
  const unexpectedIds: number[] = [];
  let printedCount = 0;
  let printedMarks = 0;

  for (const section of printable) {
    for (const placed of section.questions) {
      const id = placed.question.id;
      const marks = round2(Number(placed.marks) || 0);
      printedCount += 1;
      printedMarks += marks;
      seenCounts.set(id, (seenCounts.get(id) ?? 0) + 1);
      if (!printedMarksById.has(id)) {
        printedMarksById.set(id, marks);
      }
      if (!expectedById.has(id) && !unexpectedIds.includes(id)) {
        unexpectedIds.push(id);
      }
    }
  }
  printedMarks = round2(printedMarks);

  const missingIds: number[] = [];
  for (const id of expectedById.keys()) {
    if (!seenCounts.has(id)) {
      missingIds.push(id);
    }
  }

  const duplicateIds: number[] = [];
  for (const [id, count] of seenCounts.entries()) {
    if (count > 1) {
      duplicateIds.push(id);
    }
  }

  const markMismatches: Array<{ questionId: number; expected: number; printed: number }> = [];
  for (const [id, expected] of expectedById.entries()) {
    const printed = printedMarksById.get(id);
    if (printed !== undefined && Math.abs(printed - expected) > 0.001) {
      markMismatches.push({ questionId: id, expected, printed });
    }
  }

  const optionalConflicts: string[] = [];
  for (const section of printable) {
    const { optional } = section.section;
    if (!optional.enabled) continue;

    const label = section.title || section.section.id || 'Section';
    const count = section.questions.length;

    if (optional.attempt <= 0) {
      optionalConflicts.push(
        `“${label}” has optional questions enabled, but the required attempt count must be at least 1.`
      );
    } else if (optional.attempt > count) {
      optionalConflicts.push(
        `“${label}” requires attempting ${optional.attempt} question(s), but only ${count} question(s) are placed in that section.`
      );
    }

    if (optional.outOf > 0 && optional.outOf !== count) {
      optionalConflicts.push(
        `“${label}” specifies “out of ${optional.outOf}”, but ${count} question(s) are placed in that section.`
      );
    }
  }

  const expectedCount = expectedById.size;

  if (expectedCount === 0) {
    errors.push('This question paper has no stored questions to print.');
  }
  if (missingIds.length > 0) {
    errors.push(
      `Missing ${missingIds.length} stored question(s) from the paper: ID ${missingIds.join(', ')}.`
    );
  }
  if (duplicateIds.length > 0) {
    errors.push(
      `Duplicate question(s) found on the paper: ID ${duplicateIds.join(', ')}.`
    );
  }
  if (unexpectedIds.length > 0) {
    errors.push(
      `Unexpected question(s) not in the database paper: ID ${unexpectedIds.join(', ')}.`
    );
  }
  if (expectedCount !== printedCount && missingIds.length === 0 && duplicateIds.length === 0 && unexpectedIds.length === 0) {
    errors.push(
      `Question count mismatch: database has ${expectedCount}, rendered paper has ${printedCount}.`
    );
  }
  if (markMismatches.length > 0) {
    const detail = markMismatches
      .map((m) => `ID ${m.questionId} (${fmt(m.printed)} vs ${fmt(m.expected)})`)
      .join(', ');
    errors.push(`Question mark mismatch: ${detail}.`);
  }
  if (Math.abs(expectedMarks - printedMarks) > 0.001) {
    errors.push(
      `Total printed marks mismatch: database total is ${fmt(expectedMarks)}, rendered total is ${fmt(printedMarks)}.`
    );
  }
  if (optionalConflicts.length > 0) {
    errors.push(...optionalConflicts);
  }

  return {
    valid: errors.length === 0,
    errors,
    expectedCount,
    printedCount,
    missingIds,
    duplicateIds,
    unexpectedIds,
    markMismatches,
    expectedMarks,
    printedMarks,
    maxObtainableMarks: round2(Number(resolved.maxObtainableMarks ?? resolved.totalMarks) || 0),
    optionalConflicts,
  };
}
