/** How many of the learning outcome codes available in the chosen scope a paper actually tests. */
export function outcomeCoverage(
  pool: { id: string; outcomeCode?: string }[],
  paperIds: string[]
): { covered: number; available: number } {
  const inPaper = new Set(paperIds);
  const available = new Set<string>();
  const covered = new Set<string>();
  for (const question of pool) {
    if (!question.outcomeCode) continue;
    available.add(question.outcomeCode);
    if (inPaper.has(question.id)) covered.add(question.outcomeCode);
  }
  return { covered: covered.size, available: available.size };
}
