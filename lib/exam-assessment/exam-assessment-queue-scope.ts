export interface ChapterQueueOption {
  id: number;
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
