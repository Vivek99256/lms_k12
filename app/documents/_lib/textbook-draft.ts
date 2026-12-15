import type { DraftChapter, DraftConcept, DraftSubtopic, DraftTopic } from './textbook-helpers';

/** Pure immutable updates of the review draft, so the dialog components stay small. */

export function patchChapter(draft: DraftChapter[], key: string, patch: Partial<DraftChapter>): DraftChapter[] {
  return draft.map((c) => (c.key === key ? { ...c, ...patch } : c));
}

export function patchTopic(draft: DraftChapter[], chapterKey: string, topicKey: string, patch: Partial<DraftTopic>): DraftChapter[] {
  return draft.map((c) =>
    c.key === chapterKey ? { ...c, topics: c.topics.map((t) => (t.key === topicKey ? { ...t, ...patch } : t)) } : c,
  );
}

export function patchSubtopic(
  draft: DraftChapter[],
  chapterKey: string,
  topicKey: string,
  subKey: string,
  patch: Partial<DraftSubtopic>,
): DraftChapter[] {
  return draft.map((c) =>
    c.key !== chapterKey
      ? c
      : {
          ...c,
          topics: c.topics.map((t) =>
            t.key === topicKey ? { ...t, subtopics: t.subtopics.map((s) => (s.key === subKey ? { ...s, ...patch } : s)) } : t,
          ),
        },
  );
}

/** Concept keys are unique inside a chapter, whether the concept sits under a topic or a subtopic. */
export function patchConcept(draft: DraftChapter[], chapterKey: string, conceptKey: string, patch: Partial<DraftConcept>): DraftChapter[] {
  const fix = (list: DraftConcept[]) => list.map((k) => (k.key === conceptKey ? { ...k, ...patch } : k));
  return draft.map((c) =>
    c.key !== chapterKey
      ? c
      : {
          ...c,
          topics: c.topics.map((t) => ({
            ...t,
            concepts: fix(t.concepts),
            subtopics: t.subtopics.map((s) => ({ ...s, concepts: fix(s.concepts) })),
          })),
        },
  );
}

/** A concept the rules placed with no doubts: included, not flagged, not waiting for review. */
export function isValidated(c: DraftConcept): boolean {
  return c.included && !c.needs_review && c.flags.length === 0;
}

/**
 * Marks every included item without needs_review approved, as the server does. A concept is approved only under a topic or
 * subtopic that is approved too, so the result never fails the server's validation; the rest stay for the reviewer.
 */
export function approveValidated(draft: DraftChapter[]): DraftChapter[] {
  const ok = (x: { included: boolean; needs_review: boolean }) => x.included && !x.needs_review;
  const mark = (list: DraftConcept[], parentApproved: boolean) => list.map((k) => (parentApproved && ok(k) ? { ...k, approved: true } : k));
  return draft.map((c) => ({
    ...c,
    topics: c.topics.map((t) => {
      const topicApproved = ok(t) ? true : t.approved;
      return {
        ...t,
        approved: topicApproved,
        concepts: mark(t.concepts, topicApproved),
        subtopics: t.subtopics.map((s) => {
          const subApproved = topicApproved && ok(s) ? true : s.approved;
          return { ...s, approved: subApproved, concepts: mark(s.concepts, subApproved) };
        }),
      };
    }),
  }));
}

export function countApproved(draft: DraftChapter[]): { approved: number; total: number } {
  let approved = 0;
  let total = 0;
  for (const c of draft) {
    for (const t of c.topics) {
      const lists = [t.concepts, ...t.subtopics.map((s) => s.concepts)];
      for (const l of lists) {
        for (const k of l) {
          if (!k.included) continue;
          total += 1;
          if (k.approved) approved += 1;
        }
      }
    }
  }
  return { approved, total };
}

/** Names that would be sent empty: shown inline per field, and they block saving. */
export function emptyNameKeys(draft: DraftChapter[]): Set<string> {
  const out = new Set<string>();
  for (const c of draft) {
    for (const t of c.topics) {
      if (t.included && t.name.trim() === '') out.add(t.key);
      for (const s of t.subtopics) if (s.included && s.name.trim() === '') out.add(s.key);
      for (const k of [...t.concepts, ...t.subtopics.flatMap((s) => s.concepts)]) {
        if (k.included && k.name.trim() === '') out.add(k.key);
      }
    }
  }
  return out;
}
