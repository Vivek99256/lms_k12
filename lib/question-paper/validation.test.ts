import test from 'node:test';
import assert from 'node:assert/strict';

import { validateResolvedPaper } from './validation';
import type { PaperContext, PaperQuestion, ResolvedPaper } from '@/app/lms/exam/_question-paper-templates/types';

const makeQuestion = (id: number, points: number, type = 'narrative'): PaperQuestion => ({
  id,
  question_type_id: type === 'multiple' ? 1 : 2,
  question_type: type,
  question_type_code: type === 'multiple' ? 'mcq' : 'short',
  question_type_label: type,
  question_title: `Question ${id}`,
  points,
  multiple_answer: 0,
  chapter_id: 1,
  chapter_name: 'Algebra',
  figures: [],
  options: [],
});

const makeSection = (
  id: string,
  title: string,
  questions: PaperQuestion[],
  optional = { enabled: false, attempt: 0, outOf: 0, label: 'Any {{attempt}} out of {{outOf}}' }
): ResolvedPaper['sections'][number] => {
  const printedMarks = questions.reduce((sum, q) => sum + q.points, 0);
  const marks = optional.enabled && optional.attempt > 0
    ? [...questions].map((q) => q.points).sort((a, b) => b - a).slice(0, optional.attempt).reduce((s, m) => s + m, 0)
    : printedMarks;

  return {
    section: {
      id,
      title,
      subtitle: '',
      note: '',
      instructions: [],
      marksLabel: '',
      source: { mode: 'rest', questionTypes: [], points: [], chapterIds: [], questionIds: [], limit: 0 },
      numbering: { prefix: 'Q.', style: 'decimal', start: 1, restart: false, groupAsParts: false, subStyle: 'upper-alpha' },
      layout: 'list',
      showMarks: true,
      showQuestionType: false,
      optional,
      answerSpace: { mode: 'none', lines: 0 },
    },
    groupLabel: '',
    title,
    subtitle: '',
    note: '',
    instructions: [],
    marksLabel: '',
    optionalLabel: '',
    questions: questions.map((question, idx) => ({ question, label: `Q.${idx + 1}`, marks: question.points })),
    marks,
    printedMarks,
  };
};

const makePaper = (
  questions: PaperQuestion[],
  sections: ResolvedPaper['sections']
): { context: PaperContext; resolved: ResolvedPaper } => {
  const totalPrintedMarks = sections.reduce((s, sec) => s + sec.printedMarks, 0);
  const maxObtainableMarks = sections.reduce((s, sec) => s + sec.marks, 0);
  const totalQuestions = sections.reduce((s, sec) => s + sec.questions.length, 0);

  return {
    context: {
      paper: {
        id: 1,
        paper_name: 'Test Paper',
        paper_desc: '',
        exam_type: 'offline',
        grade_id: 1,
        grade_name: 'SEC',
        standard_id: 1,
        standard_name: '9',
        subject_id: 1,
        subject_name: 'Math',
        syear: '2022',
        open_date: '',
        close_date: '',
        timelimit_enable: 0,
        time_allowed: 30,
        total_ques: questions.length,
        total_marks: questions.reduce((s, q) => s + q.points, 0),
      },
      questions,
    },
    resolved: {
      header: {
        schoolName: '',
        logoUrl: null,
        title: '',
        subtitle: '',
        metaLeft: [],
        metaRight: [],
        studentFields: [],
        rule: 'single',
        align: 'center',
      },
      instructions: { title: '', numbering: 'decimal', items: [] },
      sections,
      footer: { text: '', showPageNumbers: false },
      totalMarks: maxObtainableMarks,
      totalPrintedMarks,
      maxObtainableMarks,
      totalQuestions,
      unplaced: [],
    },
  };
};

test('passes when every stored question is rendered once with matching marks', () => {
  const qs = [makeQuestion(1, 1, 'multiple'), makeQuestion(2, 3), makeQuestion(3, 5)];
  const { context, resolved } = makePaper(qs, [
    makeSection('a', 'PART A', [qs[0]]),
    makeSection('b', 'PART B', [qs[1]]),
    makeSection('c', 'PART C', [qs[2]]),
  ]);

  const result = validateResolvedPaper(context, resolved);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.expectedCount, 3);
  assert.equal(result.printedCount, 3);
  assert.equal(result.printedMarks, 9);
  assert.equal(result.maxObtainableMarks, 9);
});

test('flags missing stored questions and marks mismatch', () => {
  const qs = [makeQuestion(10, 1), makeQuestion(20, 1), makeQuestion(30, 5)];
  const { context, resolved } = makePaper(qs, [makeSection('a', 'PART C', [qs[0]])]);

  const result = validateResolvedPaper(context, resolved);
  assert.equal(result.valid, false);
  assert.deepEqual(result.missingIds, [20, 30]);
  assert.equal(result.expectedMarks, 7);
  assert.equal(result.printedMarks, 1);
  assert.ok(result.errors.some((e) => e.includes('Missing 2 stored question(s)')));
});

test('flags duplicate questions rendered more than once', () => {
  const qs = [makeQuestion(1, 2), makeQuestion(2, 3)];
  const { context, resolved } = makePaper(qs, [
    makeSection('a', 'PART A', [qs[0], qs[0]]),
    makeSection('b', 'PART B', [qs[1]]),
  ]);

  const result = validateResolvedPaper(context, resolved);
  assert.equal(result.valid, false);
  assert.deepEqual(result.duplicateIds, [1]);
  assert.ok(result.errors.some((e) => e.includes('Duplicate question(s)')));
});

test('passes explicit valid optional rule while preserving full printed marks', () => {
  const qs = [makeQuestion(1, 2), makeQuestion(2, 3), makeQuestion(3, 5)];
  const { context, resolved } = makePaper(qs, [
    makeSection('c', 'PART C', qs, { enabled: true, attempt: 2, outOf: 3, label: 'Any {{attempt}} out of {{outOf}}' }),
  ]);

  const result = validateResolvedPaper(context, resolved);
  assert.equal(result.valid, true);
  assert.equal(result.printedMarks, 10);
  assert.equal(result.maxObtainableMarks, 8);
});

test('flags conflicting optional attempt and outOf rules', () => {
  const qs = [makeQuestion(1, 2), makeQuestion(2, 3)];
  const { context, resolved } = makePaper(qs, [
    makeSection('c', 'PART C', qs, { enabled: true, attempt: 3, outOf: 4, label: 'Any {{attempt}} out of {{outOf}}' }),
  ]);

  const result = validateResolvedPaper(context, resolved);
  assert.equal(result.valid, false);
  assert.equal(result.optionalConflicts.length, 2);
});
