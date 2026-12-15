import type { ReviewChapter, ReviewConcept, StoredChapter, StoredConcept } from './textbook-schemas';

/** One shape for the Chapters hierarchy, whether it comes from the extraction (review) or from the database. */
export interface TreeConcept {
  key: string;
  name: string;
  description: string | null;
  definition: string | null;
  evidence: string | null;
  page: number | null;
  /** Extracted (not yet stored) concepts only: all text under the heading, pages, and the 18 Concept Intelligence sections. */
  content?: string | null;
  pages?: number[];
  printedPages?: number[] | null;
  intelligence?: ReviewConcept['intelligence'];
}

export interface TreeSubtopic {
  key: string;
  name: string;
  concepts: TreeConcept[];
}

export interface TreeTopic {
  key: string;
  name: string;
  concepts: TreeConcept[];
  subtopics: TreeSubtopic[];
}

export type TreeSource = 'stored' | 'extracted';

export function topicConceptCount(t: { concepts: unknown[]; subtopics: Array<{ concepts: unknown[] }> }): number {
  return t.concepts.length + t.subtopics.reduce((n, s) => n + s.concepts.length, 0);
}

function fromReviewConcept(c: ReviewConcept): TreeConcept {
  return { key: c.key, name: c.name, description: c.description, definition: c.definition, evidence: c.evidence, page: c.page, content: c.content, pages: c.pages, printedPages: c.printed_pages, intelligence: c.intelligence };
}

function fromStoredConcept(c: StoredConcept): TreeConcept {
  return { key: `s${c.id}`, name: c.name, description: c.description, definition: c.definition, evidence: c.source_evidence, page: c.page };
}

/** Extracted items the reviewer has not excluded; excluded items are not part of what would be stored. */
export function treeFromReviewChapter(ch: ReviewChapter): TreeTopic[] {
  return ch.topics
    .filter((t) => t.included)
    .map((t) => ({
      key: t.key,
      name: t.name,
      concepts: t.concepts.filter((c) => c.included).map(fromReviewConcept),
      subtopics: t.subtopics
        .filter((s) => s.included)
        .map((s) => ({ key: s.key, name: s.name, concepts: s.concepts.filter((c) => c.included).map(fromReviewConcept) })),
    }));
}

export function treeFromStoredChapter(ch: StoredChapter): TreeTopic[] {
  return ch.topic_list.map((t) => ({
    key: `t${t.id}`,
    name: t.name,
    concepts: t.concepts.map(fromStoredConcept),
    subtopics: t.subtopics.map((s) => ({ key: `st${s.id}`, name: s.name, concepts: s.concepts.map(fromStoredConcept) })),
  }));
}

/** The stored chapter that belongs to a review chapter, by the curriculum chapter it was mapped to. */
export function storedChapterFor(review: ReviewChapter, stored: StoredChapter[]): StoredChapter | null {
  const id = review.mapping.chapter_id;
  if (id === null) return null;
  return stored.find((s) => s.chapter_id === id) ?? null;
}
