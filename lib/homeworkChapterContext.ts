import { z } from "zod";

/**
 * Chapter context carried from the course chapter list to /lms/homework.
 * Every id is a system id; nothing here is ever trusted until the homework page
 * has confirmed it against the same dropdown endpoints a manual selection uses.
 */
export type HomeworkChapterContext = {
  section: string;
  standard: string;
  division: string;
  subject: string;
  chapter: string;
};

const numericId = z.string().trim().regex(/^\d{1,12}$/);

function readId(value: string | null | undefined): string {
  const parsed = numericId.safeParse(value ?? "");
  return parsed.success ? parsed.data : "";
}

/** Query-string keys, shared by the link builder and the parser. */
export const HOMEWORK_CONTEXT_KEYS = ["section", "standard", "division", "subject", "chapter"] as const;

/** Parses the URL. Returns null unless a standard, subject and chapter are all present and numeric. */
export function parseHomeworkChapterContext(
  get: (key: string) => string | null | undefined
): HomeworkChapterContext | null {
  const context: HomeworkChapterContext = {
    section: readId(get("section")),
    standard: readId(get("standard")),
    division: readId(get("division")),
    subject: readId(get("subject")),
    chapter: readId(get("chapter")),
  };
  if (!context.standard || !context.subject || !context.chapter) return null;
  return context;
}

/** Builds the Homework/Assignment link; empty ids are left out. */
export function buildHomeworkChapterHref(input: Partial<Record<(typeof HOMEWORK_CONTEXT_KEYS)[number], unknown>>): string {
  const params = new URLSearchParams();
  for (const key of HOMEWORK_CONTEXT_KEYS) {
    const id = readId(input[key] == null ? "" : String(input[key]));
    if (id) params.set(key, id);
  }
  const query = params.toString();
  return query ? `/lms/homework?${query}` : "/lms/homework";
}

export type DatedPaper = { id: number; createdOn: string };

function createdTime(paper: DatedPaper): number {
  // MySQL "YYYY-MM-DD HH:MM:SS" has no zone; the swap to "T" keeps the comparison consistent.
  const time = Date.parse(paper.createdOn.replace(" ", "T"));
  return Number.isNaN(time) ? 0 : time;
}

/** Newest first by creation time, ties and missing times falling back to the higher id. */
export function sortPapersNewestFirst<T extends DatedPaper>(papers: readonly T[]): T[] {
  return [...papers].sort((a, b) => createdTime(b) - createdTime(a) || b.id - a.id);
}

/**
 * Which paper the dropdown should hold after a (re)load: a still-valid current
 * choice always wins; otherwise the newest paper unless the teacher has made a
 * choice of their own (including clearing it) for this chapter.
 */
export function chooseHomeworkPaper<T extends DatedPaper>(
  papers: readonly T[],
  currentId: string,
  teacherChose: boolean
): string {
  if (currentId && papers.some((paper) => String(paper.id) === currentId)) return currentId;
  if (teacherChose || papers.length === 0) return "";
  return String(sortPapersNewestFirst(papers)[0].id);
}
