'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { approvalBlockedBy, otherTopics, type DraftChapter, type DraftConcept, type DraftSubtopic, type DraftTopic } from '../_lib/textbook-helpers';
import { TextbookReviewConcept } from './textbook-review-concept';

const FIELD =
  'rounded border border-slate-300 bg-white px-2 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50 disabled:text-slate-600';

interface ConceptListProps {
  concepts: DraftConcept[];
  chapter: DraftChapter;
  readOnly: boolean;
  badNames: Set<string>;
  /** Why concepts here cannot be stored yet (parent not approved), or null. */
  parentHint: string | null;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
}

function ConceptList({ concepts, chapter, readOnly, badNames, parentHint, onConcept }: ConceptListProps) {
  const allConcepts = chapter.topics.flatMap((t) => [...t.concepts, ...t.subtopics.flatMap((s) => s.concepts)]);
  return (
    <div className="space-y-2">
      {concepts.map((c) => (
        <TextbookReviewConcept
          key={c.key}
          concept={c}
          readOnly={readOnly}
          nameError={badNames.has(c.key)}
          parentHint={parentHint}
          mergeTargets={allConcepts.filter((o) => o.key !== c.key)}
          moveTargets={chapter.topics.map((t) => ({ key: t.key, name: t.name }))}
          onPatch={(patch) => onConcept(c.key, patch)}
        />
      ))}
    </div>
  );
}

export function TextbookReviewTopic({
  topic,
  chapter,
  readOnly,
  badNames,
  onTopic,
  onSubtopic,
  onConcept,
}: {
  topic: DraftTopic;
  chapter: DraftChapter;
  readOnly: boolean;
  badNames: Set<string>;
  onTopic: (patch: Partial<DraftTopic>) => void;
  onSubtopic: (subKey: string, patch: Partial<DraftSubtopic>) => void;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const conceptCount = topic.concepts.length + topic.subtopics.reduce((n, s) => n + s.concepts.length, 0);
  const nameBad = badNames.has(topic.key);

  return (
    <div className={`rounded-lg border ${topic.included ? 'border-slate-200' : 'border-slate-200 bg-slate-50'}`}>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} topic ${topic.name}`}
          onClick={() => setOpen((v) => !v)}
          className="rounded p-0.5 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <Chevron className="size-4" />
        </button>
        <input
          aria-label={`Topic name, ${topic.name}`}
          aria-invalid={nameBad}
          className={`${FIELD} min-w-[12rem] flex-1 ${nameBad ? 'border-red-500' : ''}`}
          value={topic.name}
          disabled={readOnly}
          onChange={(e) => onTopic({ name: e.target.value })}
        />
        <span className="text-[11px] text-slate-500">
          {conceptCount} concepts · page {topic.page ?? '–'}
        </span>
        {topic.match.status === 'matched' ? (
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">Matches an existing topic</span>
        ) : (
          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">New topic</span>
        )}
        {topic.needs_review && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">Needs review</span>}
        <label className="flex items-center gap-1 text-xs text-slate-700">
          <input type="checkbox" disabled={readOnly} checked={topic.included} onChange={(e) => onTopic({ included: e.target.checked })} />
          Include
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-700">
          <input type="checkbox" disabled={readOnly || !topic.included} checked={topic.approved} onChange={(e) => onTopic({ approved: e.target.checked })} />
          Approved
        </label>
        {!readOnly && (
          <label className="flex items-center gap-1 text-xs text-slate-700">
            Merge into
            <select
              aria-label={`Merge topic ${topic.name} into`}
              className={FIELD}
              value={topic.merge_into ?? ''}
              onChange={(e) => onTopic({ merge_into: e.target.value || null })}
            >
              <option value="">Do not merge</option>
              {otherTopics(chapter.topics, topic.key).map((t) => (
                <option key={t.key} value={t.key}>{t.name || t.key}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {nameBad && <p className="px-3 pb-1 text-[11px] text-red-700">Enter a name, or exclude this topic.</p>}

      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          {topic.evidence && <p className="rounded bg-slate-50 p-2 text-[11px] text-slate-600">Evidence, page {topic.page ?? '–'}: “{topic.evidence}”</p>}
          {topic.concepts.length > 0 && (
            <ConceptList concepts={topic.concepts} chapter={chapter} readOnly={readOnly} badNames={badNames} parentHint={approvalBlockedBy(topic.approved, null)} onConcept={onConcept} />
          )}
          {topic.subtopics.map((s) => (
            <div key={s.key} className="rounded border border-slate-200 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500">Subtopic</span>
                <input
                  aria-label={`Subtopic name, ${s.name}`}
                  aria-invalid={badNames.has(s.key)}
                  className={`${FIELD} min-w-[10rem] flex-1 ${badNames.has(s.key) ? 'border-red-500' : ''}`}
                  value={s.name}
                  disabled={readOnly}
                  onChange={(e) => onSubtopic(s.key, { name: e.target.value })}
                />
                <label className="flex items-center gap-1 text-xs text-slate-700">
                  <input type="checkbox" disabled={readOnly} checked={s.included} onChange={(e) => onSubtopic(s.key, { included: e.target.checked })} />
                  Include
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-700">
                  <input type="checkbox" disabled={readOnly || !s.included} checked={s.approved} onChange={(e) => onSubtopic(s.key, { approved: e.target.checked })} />
                  Approved
                </label>
              </div>
              {s.concepts.length > 0 && (
                <div className="mt-2">
                  <ConceptList concepts={s.concepts} chapter={chapter} readOnly={readOnly} badNames={badNames} parentHint={approvalBlockedBy(topic.approved, s.approved)} onConcept={onConcept} />
                </div>
              )}
            </div>
          ))}
          {conceptCount === 0 && <p className="text-xs italic text-slate-500">This topic has no sub headings in the textbook, so it has no concepts.</p>}
        </div>
      )}
    </div>
  );
}
