/**
 * Draws a paper from the question bank to a saved blueprint: each blueprint row
 * asks for `count` questions of one form at one mark value. Whatever the bank
 * cannot supply is returned as a gap, never filled with a different form or mark.
 */

export interface PoolQuestion {
  id: string;
  title: string;
  points: number;
  questionTypeId: string;
  chapterId: string;
}

export interface BlueprintShape {
  sections: {
    name: string;
    rows: { question_type: string; label: string; count: number; total_marks: number }[];
  }[];
  content_weightage: { name: string; chapter_id: number | null; marks: number; weight_pct: number }[];
}

export interface BlueprintPaper {
  sections: { name: string; questions: (PoolQuestion & { marks: number })[]; totalMarks: number }[];
  questionIds: string[];
  totalMarks: number;
  gaps: string[];
}

/** Blueprint question forms mapped to the bank's question_type_id. An empty list is not drawn from the bank. */
const BANK_TYPES: Record<string, string[]> = {
  mcq: ['1'],
  objective_other: ['1', '2'],
  assertion_reason: ['8'],
  vsa: ['2'],
  sa1: ['2'],
  sa2: ['2'],
  sa: ['2'],
  la: ['2'],
  case_based: ['7'],
  competency: ['7'],
  practical: [],
  internal: [],
};

const round = (value: number) => Math.round(value * 100) / 100;

export function buildBlueprintPaper(
  blueprint: BlueprintShape,
  pool: PoolQuestion[],
  random: () => number = Math.random
): BlueprintPaper {
  const gaps: string[] = [];
  const used = new Set<string>();
  const shuffled = pool
    .map((question) => ({ question, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.question);

  const wanted = blueprint.sections.reduce(
    (sum, section) => sum + section.rows.reduce((total, row) => total + row.total_marks, 0),
    0
  );
  const targets = blueprint.content_weightage
    .filter((area) => area.chapter_id != null)
    .map((area) => ({
      chapterId: String(area.chapter_id),
      name: area.name || `Chapter ${area.chapter_id}`,
      marks: area.marks || round((wanted * area.weight_pct) / 100),
    }))
    .filter((target) => target.marks > 0);
  const remaining = new Map(targets.map((target) => [target.chapterId, target.marks]));

  const sections = blueprint.sections.map((section, sectionIndex) => {
    const sectionName = section.name || `Section ${sectionIndex + 1}`;
    const questions: (PoolQuestion & { marks: number })[] = [];

    for (const row of section.rows) {
      if (row.count <= 0) continue;
      const marks = round(row.total_marks / row.count);
      const label = row.label || row.question_type;
      const types = BANK_TYPES[row.question_type] ?? [];
      if (types.length === 0) {
        gaps.push(`${sectionName}: ${row.count} × ${label} (${marks} marks) is not taken from the question bank.`);
        continue;
      }

      const candidates = shuffled.filter(
        (q) => !used.has(q.id) && types.includes(q.questionTypeId) && q.points === marks
      );
      let found = 0;
      while (found < row.count && candidates.length > 0) {
        // Prefer the chapter that is furthest below its blueprint weightage.
        let best = 0;
        for (let i = 1; i < candidates.length; i += 1) {
          if ((remaining.get(candidates[i].chapterId) ?? 0) > (remaining.get(candidates[best].chapterId) ?? 0)) {
            best = i;
          }
        }
        const [question] = candidates.splice(best, 1);
        used.add(question.id);
        questions.push({ ...question, marks });
        const left = remaining.get(question.chapterId);
        if (left !== undefined) remaining.set(question.chapterId, round(left - marks));
        found += 1;
      }
      if (found < row.count) {
        gaps.push(`${sectionName}: ${label} (${marks} marks) needs ${row.count}, the bank has ${found}.`);
      }
    }

    return {
      name: sectionName,
      questions,
      totalMarks: round(questions.reduce((sum, q) => sum + q.marks, 0)),
    };
  });

  for (const target of targets) {
    const got = round(target.marks - (remaining.get(target.chapterId) ?? 0));
    if (got !== target.marks) {
      gaps.push(`${target.name}: blueprint asks for ${target.marks} marks, the paper has ${got}.`);
    }
  }

  return {
    sections,
    questionIds: sections.flatMap((section) => section.questions.map((q) => q.id)),
    totalMarks: round(sections.reduce((sum, section) => sum + section.totalMarks, 0)),
    gaps,
  };
}
