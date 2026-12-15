import type { H5pVideoInteraction, VideoInteractionInput, VideoInteractionType } from '@/app/h5p/data/h5p';
import { formatClock, parseTimeToSeconds, roundTenths, validateMarkerTime } from './interactive-video';
import {
  buildMarkup,
  infoTitle,
  MAX_STORED_ANSWER_CHARS,
  pairsToStored,
  parseList,
  parseMarkup,
  storedToPairs,
} from './interactive-video-kinds';

/**
 * The editable row model shared by the interactive video create and edit
 * pages: validation, conversion to the Laravel payload, and the mapping used
 * by the teacher's "preview as student".
 */

export interface RowErrors {
  time?: string;
  question?: string;
  options?: string;
  correct?: string;
  pairs?: string;
}

export interface PairRow {
  left: string;
  right: string;
}

/** Longest info text. The other kinds keep the original 500. */
export const MAX_INFO_CHARS = 1500;
export const MAX_QUESTION_CHARS = 500;
export const MAX_PAIRS = 8;

export interface InteractionRow {
  /** Stable identity: rows are re-sorted by time, so an index cannot be a key. */
  uid: string;
  /** What the teacher sees and types: seconds, mm:ss, or mm:ss.t. */
  time: string;
  type: VideoInteractionType;
  /**
   * The question; for an info card the info text; for fill in the blanks and drag the words the sentence
   * with each answer between asterisks (`The *Sun* is a *star/sun*.`).
   */
  question: string;
  /** Info card heading (optional). */
  title: string;
  /** Drag the words: extra wrong words for the word bank, comma separated. */
  extraWords: string;
  /** Match pairs: the term and its match. */
  pairs: PairRow[];
  /** Multiple-choice option labels. */
  options: string[];
  /** MC: 1-based option index as string. TF: "1" (true) | "2" (false). Info: unused. */
  correct: string;
  errors: RowErrors;
}

/** What the player needs to run an unsaved row. */
export interface PreviewInteraction {
  time: number;
  interaction_type: VideoInteractionType;
  question: string;
  options: string | null;
  correct_answer: string | null;
}

let uidCounter = 0;
function nextUid(): string {
  uidCounter += 1;
  return `row-${uidCounter}`;
}

export function newRow(type: VideoInteractionType = 'multiple_choice', seconds?: number): InteractionRow {
  return {
    uid: nextUid(),
    time: seconds === undefined ? '' : formatClock(seconds, true),
    type,
    question: '',
    title: '',
    extraWords: '',
    pairs: type === 'match_pairs' ? emptyPairs() : [],
    options: type === 'multiple_choice' ? ['', '', '', ''] : [],
    correct: '',
    errors: {},
  };
}

function emptyPairs(): PairRow[] {
  return [
    { left: '', right: '' },
    { left: '', right: '' },
  ];
}

/** The same row with the fields of another type reset, as the teacher switches type. */
export function resetForType(row: InteractionRow, type: VideoInteractionType): InteractionRow {
  return {
    ...row,
    type,
    options: type === 'multiple_choice' ? ['', '', '', ''] : [],
    pairs: type === 'match_pairs' ? emptyPairs() : [],
    extraWords: '',
    correct: '',
    errors: {},
  };
}

export function rowSeconds(row: Pick<InteractionRow, 'time'>): number | null {
  return parseTimeToSeconds(row.time);
}

export function withTime(row: InteractionRow, seconds: number): InteractionRow {
  return { ...row, time: formatClock(roundTenths(seconds), true), errors: { ...row.errors, time: undefined } };
}

export function hasErrors(errors: RowErrors): boolean {
  return Object.values(errors).some(Boolean);
}

/** `duration` of 0 means the video has not loaded, so only the time's shape is checked. */
export function validateRow(row: InteractionRow, duration: number): RowErrors {
  const errors: RowErrors = {};
  const timeError = validateMarkerTime(rowSeconds(row), duration);
  if (timeError) errors.time = timeError;

  const limit = row.type === 'text_input' ? MAX_INFO_CHARS : MAX_QUESTION_CHARS;
  if (!row.question.trim()) {
    errors.question = row.type === 'text_input' ? 'Info text is required.' : 'Question is required.';
  } else if (row.question.length > limit) {
    errors.question = `Maximum ${limit} characters.`;
  }

  if (row.type === 'multiple_choice') {
    if (row.options.length < 4 || row.options.some((option) => !option.trim())) {
      errors.options = 'All options are required (minimum 4).';
    }
    if (!row.correct) errors.correct = 'Select the correct answer.';
  } else if (row.type === 'true_false' && !row.correct) {
    errors.correct = 'Select True or False.';
  } else if ((row.type === 'fill_blanks' || row.type === 'drag_words') && !errors.question) {
    const { answers } = parseMarkup(row.question);
    if (answers.length === 0 || answers.some((alternatives) => alternatives.length === 0)) {
      errors.question = 'Put each answer between asterisks, for example: The *Sun* is a star.';
    } else if (JSON.stringify(answers).length > MAX_STORED_ANSWER_CHARS) {
      errors.correct = 'The answers are too long. Use fewer or shorter blanks.';
    }
  } else if (row.type === 'match_pairs') {
    const complete = row.pairs.filter((pair) => pair.left.trim() && pair.right.trim());
    if (complete.length < 2 || complete.length !== row.pairs.length) {
      errors.pairs = 'Add at least two pairs and fill in both sides of every pair.';
    }
  }
  return errors;
}

export function rowToInput(row: InteractionRow): VideoInteractionInput {
  const base = { time: roundTenths(rowSeconds(row) ?? 0), interaction_type: row.type };
  if (row.type === 'fill_blanks' || row.type === 'drag_words') {
    const { text, answers } = parseMarkup(row.question.trim());
    const words = answers.map((alternatives) => alternatives[0]);
    return {
      ...base,
      question: text,
      options: row.type === 'drag_words' ? [...words, ...splitWords(row.extraWords)] : [],
      correct_answer: JSON.stringify(row.type === 'drag_words' ? words : answers),
    };
  }
  if (row.type === 'match_pairs') {
    const pairs = row.pairs.map((pair) => [pair.left.trim(), pair.right.trim()]);
    return { ...base, question: row.question.trim(), options: [], correct_answer: JSON.stringify(pairs) };
  }
  return {
    ...base,
    question: row.question.trim(),
    options:
      row.type === 'multiple_choice'
        ? row.options.map((option) => option.trim())
        : row.type === 'text_input' && row.title.trim()
          ? [row.title.trim()]
          : [],
    correct_answer: row.correct,
  };
}

function splitWords(raw: string): string[] {
  return raw
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
}

/** Earliest first; rows with an unreadable time go last. Stable for equal times. */
export function sortRowsByTime(rows: readonly InteractionRow[]): InteractionRow[] {
  return rows
    .map((row, position) => ({ row, position, seconds: rowSeconds(row) }))
    .sort((a, b) => {
      if (a.seconds === null && b.seconds === null) return a.position - b.position;
      if (a.seconds === null) return 1;
      if (b.seconds === null) return -1;
      return a.seconds - b.seconds || a.position - b.position;
    })
    .map((entry) => entry.row);
}

function normalizeType(type: string | null | undefined): VideoInteractionType {
  return type === 'true_false' ||
    type === 'text_input' ||
    type === 'fill_blanks' ||
    type === 'drag_words' ||
    type === 'match_pairs'
    ? type
    : 'multiple_choice';
}

function normalizeTrueFalseCorrect(value: string | null | undefined): string {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return '1';
  if (normalized === 'false' || normalized === '2' || normalized === '0') return '2';
  return '';
}

function parseOptionLabels(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).map(([, label]) => String(label));
  } catch {
    return [];
  }
}

/** A stored interaction as an editable row (for the edit page). */
export function interactionToRow(
  interaction: Pick<H5pVideoInteraction, 'time' | 'interaction_type' | 'question' | 'options' | 'correct_answer'>
): InteractionRow {
  const type = normalizeType(interaction.interaction_type);
  const stored = interaction.correct_answer;
  let options: string[] = [];
  let correct = '';
  if (type === 'multiple_choice') {
    options = parseOptionLabels(interaction.options);
    while (options.length < 4) options.push('');
    correct = stored !== null && stored !== undefined ? String(stored) : '';
  } else if (type === 'true_false') {
    correct = normalizeTrueFalseCorrect(stored);
  }
  let question = interaction.question ?? '';
  let extraWords = '';
  let pairs: PairRow[] = [];
  if (type === 'fill_blanks') {
    const answers = (parseList(stored) ?? []).map((alt) => (Array.isArray(alt) ? alt.map(String) : [String(alt)]));
    question = buildMarkup(question, answers);
  } else if (type === 'drag_words') {
    const words = (parseList(stored) ?? []).map(String);
    question = buildMarkup(question, words.map((word) => [word]));
    const spare = [...parseOptionLabels(interaction.options)];
    for (const word of words) {
      const at = spare.findIndex((label) => label === word);
      if (at >= 0) spare.splice(at, 1);
    }
    extraWords = spare.join(', ');
  } else if (type === 'match_pairs') {
    pairs = storedToPairs(interaction.options, stored);
  }
  return {
    uid: nextUid(),
    time: formatClock(roundTenths(Number(interaction.time ?? 0)), true),
    type,
    question,
    title: type === 'text_input' ? infoTitle(interaction.options) : '',
    extraWords,
    pairs,
    options,
    correct,
    errors: {},
  };
}

/**
 * The rows complete enough to run in the preview, in the shape the player
 * reads. `skipped` counts rows left out so the UI can say so.
 */
export function rowsToPreview(
  rows: readonly InteractionRow[],
  duration: number
): { items: PreviewInteraction[]; skipped: number } {
  const items: PreviewInteraction[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (hasErrors(validateRow(row, duration))) {
      skipped += 1;
      continue;
    }
    const input = rowToInput(row);
    let options: string | null = null;
    let correctAnswer: string | null = row.type === 'text_input' ? null : input.correct_answer;
    if (row.type === 'text_input') {
      options = row.title.trim() ? JSON.stringify({ title: row.title.trim() }) : null;
    } else if (row.type === 'fill_blanks') {
      options = null;
    } else if (row.type === 'drag_words') {
      options = JSON.stringify(Object.fromEntries(input.options.map((label, index) => [String(index + 1), label])));
    } else if (row.type === 'match_pairs') {
      const stored = pairsToStored(row.pairs.map((pair) => ({ left: pair.left.trim(), right: pair.right.trim() })));
      options = stored.options;
      correctAnswer = stored.correct;
    } else if (row.type === 'multiple_choice') {
      options = JSON.stringify(Object.fromEntries(input.options.map((label, index) => [String(index + 1), label])));
    } else if (row.type === 'true_false') {
      options = JSON.stringify({ '1': 'true', '2': 'false' });
    }
    items.push({
      time: input.time,
      interaction_type: row.type,
      question: input.question,
      options,
      correct_answer: correctAnswer,
    });
  }
  return { items, skipped };
}

/**
 * Rows that share a time with another row (compared at 0.1 s, what the
 * timeline can show). Two questions at the same instant would otherwise be
 * hard to tell apart on the timeline and easy to lose.
 */
export function findDuplicateTimes(rows: readonly InteractionRow[]): Set<string> {
  const byTime = new Map<number, string[]>();
  for (const row of rows) {
    const seconds = rowSeconds(row);
    if (seconds === null) continue;
    const key = Math.round(seconds * 10);
    byTime.set(key, [...(byTime.get(key) ?? []), row.uid]);
  }
  const duplicates = new Set<string>();
  for (const uids of byTime.values()) {
    if (uids.length > 1) uids.forEach((uid) => duplicates.add(uid));
  }
  return duplicates;
}

/** The nearest free tenth of a second at or after `seconds`, so an added row never lands on another. */
export function nextFreeTime(rows: readonly InteractionRow[], seconds: number, limit: number): number {
  const taken = new Set(
    rows.map((row) => rowSeconds(row)).filter((value): value is number => value !== null).map((value) => Math.round(value * 10))
  );
  let tenths = Math.round(roundTenths(seconds) * 10);
  while (taken.has(tenths) && tenths / 10 < limit) tenths += 1;
  return tenths / 10;
}
