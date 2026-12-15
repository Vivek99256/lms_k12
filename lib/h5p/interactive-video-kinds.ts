/**
 * Pure rules for the three typed-answer interaction kinds of the interactive
 * video: fill in the blanks, drag the words and match pairs. React-free so the
 * parsing and grading can be unit tested, and mirrored by
 * `InteractiveVideoAssessment` on the server (the server is the authority for
 * learners; this copy grades the teacher's own preview and draws the per-blank
 * marks once the server has revealed the answer).
 *
 * Storage reuses the existing columns, no schema change:
 *   fill_blanks  question = sentence with `___`; correct_answer = JSON [["alt","alt"],["alt"]] (<= 255 chars)
 *   drag_words   question = sentence with `___`; options = {"1":"word",...} (answers + extra words);
 *                correct_answer = JSON ["word", "word"] per blank
 *   match_pairs  question = instruction; options = {"left":{"1":".."},"right":{"1":".."}} (right side stored shuffled);
 *                correct_answer = JSON ["rightKey", ...] per left item, in order
 *   text_input   question = the info text; options = {"title":".."} (optional)
 * A learner's answer is always a JSON array in a string:
 *   fill_blanks = typed texts, drag_words = option keys ("" when empty), match_pairs = right keys ("" when unmatched).
 */

export const BLANK = '___';
export const TYPED_KINDS = ['fill_blanks', 'drag_words', 'match_pairs'] as const;
export type TypedKind = (typeof TYPED_KINDS)[number];

/** The correct answer is a varchar(255) column. */
export const MAX_STORED_ANSWER_CHARS = 255;

export function isTypedKind(type: string | null | undefined): type is TypedKind {
  return (TYPED_KINDS as readonly string[]).includes(String(type));
}

/** Trim, collapse inner whitespace, ignore case: what "the same answer" means. */
export function normalizeAnswer(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLocaleLowerCase();
}

/** The text between the blanks of a stored sentence; one more entry than there are blanks. */
export function splitSentence(question: string | null | undefined): string[] {
  return String(question ?? '').split(BLANK);
}

export function countBlanks(question: string | null | undefined): number {
  return splitSentence(question).length - 1;
}

export interface ParsedMarkup {
  /** The sentence with every marked answer replaced by a blank. */
  text: string;
  /** Accepted answers per blank (the first is the one shown to the teacher). */
  answers: string[][];
}

/**
 * The teacher writes `The *Sun* is a *star/sun*.`; the marked words become blanks.
 * A slash inside the asterisks lists alternative accepted answers.
 */
export function parseMarkup(markup: string): ParsedMarkup {
  const answers: string[][] = [];
  const text = markup.replace(/\*([^*]+)\*/g, (_match, inner: string) => {
    const alternatives = inner
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    answers.push(alternatives);
    return BLANK;
  });
  return { text, answers };
}

/** The reverse of `parseMarkup`, used when a saved interaction is opened for editing. */
export function buildMarkup(question: string, answers: readonly (readonly string[])[]): string {
  const parts = splitSentence(question);
  return parts.reduce((acc, part, index) => {
    const answer = answers[index];
    return acc + part + (index < parts.length - 1 ? `*${answer ? answer.join('/') : ''}*` : '');
  }, '');
}

export interface PairItem {
  key: string;
  label: string;
}

export function parsePairOptions(raw: string | null | undefined): { left: PairItem[]; right: PairItem[] } {
  const empty = { left: [] as PairItem[], right: [] as PairItem[] };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as { left?: Record<string, unknown>; right?: Record<string, unknown> };
    const toItems = (side: Record<string, unknown> | undefined) =>
      Object.entries(side ?? {}).map(([key, label]) => ({ key, label: String(label) }));
    return { left: toItems(parsed.left), right: toItems(parsed.right) };
  } catch {
    return empty;
  }
}

/** The stored shape of a list of pairs (the right side is left in order here; the server shuffles it on save). */
export function pairsToStored(pairs: readonly { left: string; right: string }[]): { options: string; correct: string } {
  const left: Record<string, string> = {};
  const right: Record<string, string> = {};
  pairs.forEach((pair, index) => {
    left[String(index + 1)] = pair.left;
    right[String(index + 1)] = pair.right;
  });
  return {
    options: JSON.stringify({ left, right }),
    correct: JSON.stringify(pairs.map((_pair, index) => String(index + 1))),
  };
}

export function storedToPairs(
  options: string | null | undefined,
  correct: string | null | undefined
): Array<{ left: string; right: string }> {
  const { left, right } = parsePairOptions(options);
  const mapping = parseList(correct);
  return left.map((item, index) => ({
    left: item.label,
    right: right.find((candidate) => candidate.key === String(mapping?.[index] ?? ''))?.label ?? '',
  }));
}

/** A JSON array (possibly of arrays) in a string, or null when it is not one. */
export function parseList(raw: string | null | undefined): unknown[] | null {
  if (raw === null || raw === undefined || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseTextList(raw: string | null | undefined): string[] | null {
  const list = parseList(raw);
  return list ? list.map((value) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '')) : null;
}

export interface GradableInteraction {
  interaction_type: string | null;
  options: string | null;
}

export interface GradeResult {
  /** null when there is nothing to grade against (no stored answer, or an info card). */
  correct: boolean | null;
  /** Per blank / per pair, for the marks drawn after submitting. */
  details: boolean[];
}

/**
 * Grade an answer against a correct answer. For choice questions the answer and
 * the key are option keys; for the typed kinds both are JSON arrays (see top).
 */
export function gradeInteraction(
  interaction: GradableInteraction,
  answer: string | null | undefined,
  correct: string | null | undefined
): GradeResult {
  const type = interaction.interaction_type;
  if (correct === null || correct === undefined || String(correct).trim() === '' || type === 'text_input') {
    return { correct: null, details: [] };
  }
  if (!isTypedKind(type)) {
    return { correct: String(answer ?? '').trim() === String(correct).trim(), details: [] };
  }

  const expected = parseList(correct);
  const given = parseTextList(answer);
  if (!expected) return { correct: null, details: [] };
  const given_ = given ?? [];

  let details: boolean[];
  if (type === 'fill_blanks') {
    details = expected.map((alternatives, index) => {
      const typed = normalizeAnswer(given_[index]);
      if (typed === '') return false;
      const accepted = Array.isArray(alternatives) ? alternatives : [alternatives];
      return accepted.some((candidate) => normalizeAnswer(candidate) === typed);
    });
  } else if (type === 'drag_words') {
    const labels = new Map(
      Object.entries(safeObject(interaction.options)).map(([key, label]) => [key, normalizeAnswer(label)])
    );
    details = expected.map((word, index) => {
      const placed = labels.get(String(given_[index] ?? ''));
      return placed !== undefined && placed === normalizeAnswer(word);
    });
  } else {
    const { right } = parsePairOptions(interaction.options);
    details = expected.map((key, index) => {
      const picked = String(given_[index] ?? '');
      if (picked === '') return false;
      if (picked === String(key)) return true;
      // Two pairs may share the same right-hand text; either is then right.
      const label = (k: string) => normalizeAnswer(right.find((item) => item.key === k)?.label);
      return label(picked) !== '' && label(picked) === label(String(key));
    });
  }
  return { correct: details.length > 0 && details.every(Boolean), details };
}

function safeObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The optional heading of an info card (stored in `options`). */
export function infoTitle(options: string | null | undefined): string {
  const title = safeObject(options).title;
  return typeof title === 'string' ? title : '';
}

/** Whether every blank / pair has an answer, so the check button can be enabled. */
export function isComplete(type: string | null | undefined, answer: string | null | undefined, expectedCount: number): boolean {
  if (!isTypedKind(type)) return answer !== null && answer !== undefined;
  const given = parseTextList(answer);
  return given !== null && given.length === expectedCount && given.every((value) => normalizeAnswer(value) !== '');
}

/** The correct answer as a short readable line for the feedback after a wrong answer. */
export function describeCorrect(interaction: GradableInteraction, correct: string | null | undefined): string {
  const expected = parseList(correct);
  if (!expected) return '';
  if (interaction.interaction_type === 'fill_blanks') {
    return expected.map((alternatives) => String(Array.isArray(alternatives) ? alternatives[0] : alternatives)).join(', ');
  }
  if (interaction.interaction_type === 'drag_words') return expected.map(String).join(', ');
  if (interaction.interaction_type === 'match_pairs') {
    const { left, right } = parsePairOptions(interaction.options);
    return expected
      .map((key, index) => `${left[index]?.label ?? ''} – ${right.find((item) => item.key === String(key))?.label ?? ''}`)
      .join('; ');
  }
  return '';
}

/** What the learner submitted for a typed kind, as a short readable line (for the results review). */
export function describeAnswer(interaction: GradableInteraction, answer: string | null | undefined): string {
  const given = parseTextList(answer);
  if (!given) return '';
  if (interaction.interaction_type === 'fill_blanks') return given.join(', ');
  if (interaction.interaction_type === 'drag_words') {
    const labels = safeObject(interaction.options);
    return given.map((key) => (key === '' ? '—' : String(labels[key] ?? ''))).join(', ');
  }
  if (interaction.interaction_type === 'match_pairs') {
    const { left, right } = parsePairOptions(interaction.options);
    return left
      .map((item, index) => `${item.label} – ${right.find((candidate) => candidate.key === given[index])?.label ?? '—'}`)
      .join('; ');
  }
  return '';
}
