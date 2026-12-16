'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { TextbookConceptIntelligence } from './textbook-concept-intelligence';
import { topicConceptCount, type TreeConcept, type TreeTopic } from '../_lib/textbook-tree';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';

const SOURCE_LABEL: Record<string, string> = {
  curriculum: 'Curriculum',
  textbook: 'Textbook',
  ai_content: 'AI content',
  other: 'Other source',
};

/** Names where a stored row came from, so a count that mixes sources is never unexplained. */
function SourceTag({ source }: { source?: string }) {
  if (!source) return null;
  return <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-600">{SOURCE_LABEL[source] ?? SOURCE_LABEL.other}</span>;
}

function ConceptNode({ concept }: { concept: TreeConcept }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs hover:bg-slate-50 ${FOCUS}`}>
        <Chevron className="size-3 text-slate-400" aria-hidden="true" />
        <span className="text-slate-800">{concept.name}</span>
        <SourceTag source={concept.source} />
        {concept.page !== null && <span className="ml-auto text-[10px] text-slate-500">page {concept.page}</span>}
      </button>
      {open && (
        <dl className="ml-5 mt-1 space-y-1 rounded bg-slate-50 p-2 text-[11px] text-slate-700">
          <div>
            <dt className="font-medium text-slate-500">Description</dt>
            <dd>{concept.description ? sanitizeExtractedText(concept.description) : 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Definition</dt>
            <dd>{concept.definition ? sanitizeExtractedText(concept.definition) : 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Source evidence</dt>
            <dd>{concept.evidence ? `“${sanitizeExtractedText(concept.evidence)}”` : 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Textbook page</dt>
            <dd>
              {concept.pages && concept.pages.length > 0 ? `physical ${concept.pages.join(', ')}` : (concept.page ?? 'Not recorded')}
              {concept.pages ? (concept.printedPages && concept.printedPages.length > 0 ? ` · printed ${concept.printedPages.join(', ')}` : ' · printed page numbers not found') : ''}
            </dd>
          </div>
          {concept.content && (
            <div>
              <dt className="font-medium text-slate-500">Textbook content ({concept.content.length.toLocaleString('en-IN')} characters)</dt>
              <dd className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words">{sanitizeExtractedText(concept.content)}</dd>
            </div>
          )}
          {concept.intelligence && (
            <div>
              <TextbookConceptIntelligence intelligence={concept.intelligence} defaultOpen />
            </div>
          )}
        </dl>
      )}
    </li>
  );
}

function ConceptList({ concepts }: { concepts: TreeConcept[] }) {
  return (
    <ul className="space-y-0.5">
      {concepts.map((c) => (
        <ConceptNode key={c.key} concept={c} />
      ))}
    </ul>
  );
}

function TopicNode({ topic }: { topic: TreeTopic }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const total = topicConceptCount(topic);
  return (
    <li className="rounded border border-slate-200 bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-xs ${FOCUS}`}>
        <Chevron className="size-3.5 text-slate-500" aria-hidden="true" />
        <span className="font-medium text-slate-900">{topic.name}</span>
        <SourceTag source={topic.source} />
        <span className="ml-auto text-[10px] text-slate-500">
          {topic.subtopics.length > 0 ? `${topic.subtopics.length} subtopics · ` : ''}
          {total} concepts
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-100 px-2 py-2">
          {topic.concepts.length > 0 && <ConceptList concepts={topic.concepts} />}
          {topic.subtopics.map((s) => (
            <div key={s.key} className="rounded bg-slate-50 p-1.5">
              <p className="px-1.5 text-[11px] font-medium text-slate-600">
                Subtopic: {s.name} <span className="font-normal text-slate-500">({s.concepts.length} concepts)</span>
              </p>
              <ConceptList concepts={s.concepts} />
            </div>
          ))}
          {total === 0 && <p className="text-[11px] italic text-slate-500">No concepts under this topic.</p>}
        </div>
      )}
    </li>
  );
}

export function TopicTree({ topics }: { topics: TreeTopic[] }) {
  if (topics.length === 0) return <p className="text-xs italic text-slate-500">No topics.</p>;
  return (
    <ul className="space-y-1.5">
      {topics.map((t) => (
        <TopicNode key={t.key} topic={t} />
      ))}
    </ul>
  );
}
