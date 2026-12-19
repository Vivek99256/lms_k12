export interface ChapterQueueOption {
  id: number;
}

export interface ChapterQueueCandidate extends ChapterQueueOption {
  valid?: number;
  target?: number;
}

export function chaptersForExamAssessmentQueue<T extends ChapterQueueOption>(
  options: readonly T[],
  selectedChapterId: number | null,
  continueOn: boolean,
): T[] {
  const startIndex = selectedChapterId === null
    ? 0
    : options.findIndex((chapter) => chapter.id === selectedChapterId);

  if (startIndex < 0) return [];

  return continueOn
    ? options.slice(startIndex)
    : options.slice(startIndex, startIndex + 1);
}

export function filterExamAssessmentQueueCandidates<T extends ChapterQueueCandidate>(
  chapters: readonly T[],
  opts: {
    onlyReadyBank?: boolean;
    skipCompletedIds?: ReadonlySet<number>;
  },
): T[] {
  return chapters.filter((chapter) => {
    if (opts.skipCompletedIds?.has(chapter.id)) return false;
    if (opts.onlyReadyBank) {
      const valid = chapter.valid ?? 0;
      const target = chapter.target ?? 100;
      return target > 0 && valid >= target;
    }
    return true;
  });
}
