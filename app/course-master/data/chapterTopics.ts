'use client';

/**
 * The Chapter -> Topic -> Concept split, shared by the teacher's chapter list and
 * the student's.
 *
 * Both sections show the same hierarchy over the same chapters, so the rule for
 * when a topic level appears at all lives here rather than in either page. The
 * two differ only in what a "concept" is to them — the teacher addresses concepts
 * by their index into `content_categories`, the student by the concept row — so
 * this is generic over the concept item.
 */

export const UNGROUPED_TOPIC_ID = '__ungrouped__';

export type ChapterTopicRef = {
  id: string;
  title: string;
  description: string;
  parentId?: string | null;
  sourceDocumentId?: string | null;
  sourceChapterKey?: string | null;
  sortOrder?: number;
};

export type TopicGroup<TConcept> = ChapterTopicRef & {
  concepts: TConcept[];
  children: TopicGroup<TConcept>[];
  totalConcepts: number;
};

/**
 * Split a chapter's concepts across its topics.
 *
 * Chapters extracted before the topic split have no topic_master rows, and even
 * where topics exist some concepts still carry no topic_id. No case may hide a
 * concept: partly-tagged chapters collect the rest under an "Other concepts" row.
 * Textbook-owned topics remain visible even when the approved topic has no concepts.
 */
export function groupConceptsByTopic<TConcept>(
  topics: ReadonlyArray<ChapterTopicRef> | undefined,
  concepts: ReadonlyArray<TConcept>,
  topicIdOf: (concept: TConcept) => string | null | undefined
): Array<TopicGroup<TConcept>> {
  if (!topics || topics.length === 0) return [];

  const rows = new Map<string, TopicGroup<TConcept>>();
  topics.forEach((topic) => {
    rows.set(topic.id, {
      ...topic,
      concepts: [],
      children: [],
      totalConcepts: 0,
    });
  });

  const ungrouped: TConcept[] = [];
  concepts.forEach((concept) => {
    const topicId = topicIdOf(concept);
    const row = topicId ? rows.get(String(topicId)) : undefined;
    if (row) row.concepts.push(concept);
    else ungrouped.push(concept);
  });

  const roots: TopicGroup<TConcept>[] = [];
  rows.forEach((row) => {
    const parent = row.parentId ? rows.get(row.parentId) : undefined;
    if (parent && parent.id !== row.id) parent.children.push(row);
    else roots.push(row);
  });

  const hasTextbookTopics = topics.some((topic) => topic.sourceDocumentId !== null && topic.sourceDocumentId !== undefined);
  const hasGroupedConcepts = concepts.length > ungrouped.length;
  if (!hasTextbookTopics && !hasGroupedConcepts) return [];

  const countTree = (topic: TopicGroup<TConcept>): number => {
    topic.children.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    topic.totalConcepts = topic.concepts.length + topic.children.reduce((sum, child) => sum + countTree(child), 0);
    return topic.totalConcepts;
  };
  roots.forEach(countTree);

  const result = roots;
  if (ungrouped.length > 0) {
    result.push({
      id: UNGROUPED_TOPIC_ID,
      title: 'Other concepts',
      description: 'Concepts that are not mapped to a topic yet.',
      concepts: ungrouped,
      children: [],
      totalConcepts: ungrouped.length,
    });
  }

  return result;
}
