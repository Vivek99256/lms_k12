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
export function approveValidated(draft: DraftChapter[], onlyChapterKey?: string): DraftChapter[] {
  const ok = (x: { included: boolean; needs_review: boolean }) => x.included && !x.needs_review;
  const mark = (list: DraftConcept[], parentApproved: boolean) => list.map((k) => (parentApproved && ok(k) ? { ...k, approved: true } : k));
  return draft.map((c) => {
    if (onlyChapterKey && c.key !== onlyChapterKey) return c;
    return {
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
    };
  });
}

function swapItem<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const nextIdx = index + dir;
  if (index < 0 || nextIdx < 0 || nextIdx >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
  return copy;
}

export function reorderTopic(draft: DraftChapter[], chapterKey: string, topicKey: string, dir: -1 | 1): DraftChapter[] {
  return draft.map((c) => {
    if (c.key !== chapterKey) return c;
    const idx = c.topics.findIndex((t) => t.key === topicKey);
    return { ...c, topics: swapItem(c.topics, idx, dir) };
  });
}

export function reorderSubtopic(draft: DraftChapter[], chapterKey: string, topicKey: string, subKey: string, dir: -1 | 1): DraftChapter[] {
  return draft.map((c) =>
    c.key !== chapterKey
      ? c
      : {
          ...c,
          topics: c.topics.map((t) =>
            t.key !== topicKey
              ? t
              : { ...t, subtopics: swapItem(t.subtopics, t.subtopics.findIndex((s) => s.key === subKey), dir) },
          ),
        },
  );
}

export function reorderConcept(draft: DraftChapter[], chapterKey: string, ownerKey: string, conceptKey: string, dir: -1 | 1): DraftChapter[] {
  return draft.map((c) => {
    if (c.key !== chapterKey) return c;
    return {
      ...c,
      topics: c.topics.map((t) => {
        if (t.key === ownerKey) {
          return { ...t, concepts: swapItem(t.concepts, t.concepts.findIndex((k) => k.key === conceptKey), dir) };
        }
        return {
          ...t,
          subtopics: t.subtopics.map((s) =>
            s.key === ownerKey
              ? { ...s, concepts: swapItem(s.concepts, s.concepts.findIndex((k) => k.key === conceptKey), dir) }
              : s,
          ),
        };
      }),
    };
  });
}

export function countChapterItems(ch: DraftChapter): { approvedTopics: number; approvedConcepts: number; totalTopics: number; totalConcepts: number } {
  let approvedTopics = 0;
  let approvedConcepts = 0;
  let totalTopics = 0;
  let totalConcepts = 0;
  for (const t of ch.topics) {
    if (t.included) {
      totalTopics += 1;
      if (t.approved) approvedTopics += 1;
    }
    for (const k of t.concepts) {
      if (!k.included) continue;
      totalConcepts += 1;
      if (k.approved) approvedConcepts += 1;
    }
    for (const s of t.subtopics) {
      if (s.included) {
        totalTopics += 1;
        if (s.approved) approvedTopics += 1;
      }
      for (const k of s.concepts) {
        if (!k.included) continue;
        totalConcepts += 1;
        if (k.approved) approvedConcepts += 1;
      }
    }
  }
  return { approvedTopics, approvedConcepts, totalTopics, totalConcepts };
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
