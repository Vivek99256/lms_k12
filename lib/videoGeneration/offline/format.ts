import type { OfflineConcept, OfflineSourceData } from './types';

/** Pure display helpers for the source data screen. They arrange stored text; they never write any. */

/** Which stored field reads best as an item's heading, by preference. `concept_name` leads only where the item is another concept. */
const HEADLINE_KEYS = ['knowledge', 'ability', 'skill', 'competency', 'outcome', 'objective', 'misconception', 'strategy', 'example', 'bloom_level', 'level', 'question', 'criterion', 'definition', 'statement', 'text', 'description', 'name'];

export interface ItemView {
  headline: string;
  fields: Array<{ label: string; value: string }>;
}

export const humanise = (key: string): string => {
  const words = key.replace(/^_+/, '').replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
};

/** A stored value as one readable string: lists joined, nested objects as "Label: value" parts. */
export function asText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join('; ');
  return Object.entries(value)
    .map(([key, inner]) => (asText(inner) ? `${humanise(key)}: ${asText(inner)}` : ''))
    .filter(Boolean)
    .join(' · ');
}

/** One item of an intelligence section. `ownerName` is the concept being viewed, so its own name is not repeated on every item. */
export function viewItem(item: unknown, ownerName: string): ItemView {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return { headline: asText(item), fields: [] };
  }
  const entries = Object.entries(item as Record<string, unknown>).filter(([key, value]) => {
    if (key.startsWith('_') || !asText(value)) return false;
    return !(key === 'concept_name' && asText(value).trim().toLowerCase() === ownerName.trim().toLowerCase());
  });
  const headKey = entries.some(([key]) => key === 'concept_name') ? 'concept_name' : HEADLINE_KEYS.find((key) => entries.some(([k]) => k === key));
  return {
    headline: headKey ? asText((item as Record<string, unknown>)[headKey]) : '',
    fields: entries.filter(([key]) => key !== headKey).map(([key, value]) => ({ label: humanise(key), value: asText(value) })),
  };
}

export interface ConceptGroup {
  key: string;
  title: string;
  depth: number;
  concepts: OfflineConcept[];
}

/** Concepts under their topics in topic order, subtopics after their parent; concepts with no listed topic come last. */
export function groupConcepts(data: Pick<OfflineSourceData, 'topics' | 'concepts'>, search = ''): ConceptGroup[] {
  const needle = search.trim().toLocaleLowerCase();
  const wanted = data.concepts.filter((c) => !needle || c.name.toLocaleLowerCase().includes(needle));
  const ids = new Set(data.topics.map((t) => t.id));
  const groups: ConceptGroup[] = [];
  const visited = new Set<number>();
  const visit = (parent: number | null, depth: number) => {
    for (const topic of data.topics) {
      const isChild = parent === null ? topic.parent_id === null || !ids.has(topic.parent_id) : topic.parent_id === parent;
      if (!isChild || visited.has(topic.id)) continue;
      visited.add(topic.id);
      groups.push({ key: `topic-${topic.id}`, title: topic.name, depth, concepts: wanted.filter((c) => c.topic_id === topic.id) });
      visit(topic.id, depth + 1);
    }
  };
  visit(null, 0);
  const loose = wanted.filter((c) => c.topic_id === null || !visited.has(c.topic_id));
  if (loose.length) groups.push({ key: 'no-topic', title: 'Not under a topic', depth: 0, concepts: loose });
  // While searching, a topic with no match is only noise.
  return needle ? groups.filter((g) => g.concepts.length > 0) : groups;
}

/** How a concept came to be linked to an outcome, in plain words. */
export function linkBasis(matchSource: string | null): string {
  switch (matchSource) {
    case 'reference':
      return 'Named in a source document';
    case 'llm':
      return 'Assigned by AI earlier';
    case 'textbook_rule':
      return 'Textbook rule';
    case 'chapter_scope':
      return 'Applies to the whole chapter';
    case 'inherited':
      return 'Follows from its competency';
    case 'token_overlap':
      return 'Guessed from shared words';
    default:
      return 'Basis not recorded';
  }
}

export const exportFileName = (chapterId: number) => `chapter-${chapterId}-source-data.json`;

/** The JSON to copy or download: the server's, except temporary signed addresses, which would let whoever gets the file open private pictures. */
export function exportJson(raw: unknown): string {
  return JSON.stringify(raw, (_key, value) => (typeof value === 'string' && /[?&](X-Amz-Signature|Signature)=/i.test(value) ? null : value), 2);
}
