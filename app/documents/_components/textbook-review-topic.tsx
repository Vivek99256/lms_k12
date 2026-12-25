'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';

import { approvalBlockedBy, otherTopics, type DraftChapter, type DraftConcept, type DraftSubtopic, type DraftTopic } from '../_lib/textbook-helpers';
import { TextbookAddConcept, type NewConceptFields } from './textbook-add-concept';
import { TextbookReviewConcept } from './textbook-review-concept';
import type { ReviewFocus } from './textbook-quality-panel';

const FIELD =
  'rounded border border-slate-300 bg-white px-2 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50 disabled:text-slate-600';

interface ConceptListProps {
  concepts: DraftConcept[];
  ownerKey: string;
  chapter: DraftChapter;
  readOnly: boolean;
  badNames: Set<string>;
  /** Why concepts here cannot be stored yet (parent not approved), or null. */
  parentHint: string | null;
  onMoveConceptOrder: (ownerKey: string, conceptKey: string, dir: -1 | 1) => void;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
}

function ConceptList({ concepts, ownerKey, chapter, readOnly, badNames, parentHint, onMoveConceptOrder, onConcept }: ConceptListProps) {
  const allConcepts = chapter.topics.flatMap((t) => [...t.concepts, ...t.subtopics.flatMap((s) => s.concepts)]);
  const moveTargets = chapter.topics.flatMap((t) => [
    { key: t.key, name: t.name },
    ...t.subtopics.map((s) => ({ key: s.key, name: `${t.name} → ${s.name}` })),
  ]);
  return (
    <div className="space-y-2">
      {concepts.map((c, idx) => (
        <TextbookReviewConcept
          key={c.key}
          concept={c}
          readOnly={readOnly}
          nameError={badNames.has(c.key)}
          parentHint={parentHint}
          mergeTargets={allConcepts.filter((o) => o.key !== c.key)}
          moveTargets={moveTargets}
          canMoveUp={idx > 0}
          canMoveDown={idx < concepts.length - 1}
          onMoveOrder={(dir) => onMoveConceptOrder(ownerKey, c.key, dir)}
          onPatch={(patch) => onConcept(c.key, patch)}
        />
      ))}
    </div>
  );
}

export function TextbookReviewTopic({
  topic,
  focus = null,
  chapter,
  readOnly,
  badNames,
  canMoveUp = false,
  canMoveDown = false,
  onMoveTopicOrder,
  onMoveSubtopicOrder,
  onMoveConceptOrder,
  onTopic,
  onSubtopic,
  onConcept,
  onAddConcept,
  addDisabledReason = null,
}: {
  topic: DraftTopic;
  /** Set by the automatic-checks panel (already limited to this chapter). */
  focus?: ReviewFocus | null;
  chapter: DraftChapter;
  readOnly: boolean;
  badNames: Set<string>;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveTopicOrder: (dir: -1 | 1) => void;
  onMoveSubtopicOrder: (subKey: string, dir: -1 | 1) => void;
  onMoveConceptOrder: (ownerKey: string, conceptKey: string, dir: -1 | 1) => void;
  onTopic: (patch: Partial<DraftTopic>) => void;
  onSubtopic: (subKey: string, patch: Partial<DraftSubtopic>) => void;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
  /** Adds a concept by hand to this topic; resolves true when it was added. */
  onAddConcept?: (topicKey: string, fields: NewConceptFields) => Promise<boolean>;
  addDisabledReason?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const conceptCount = topic.concepts.length + topic.subtopics.reduce((n, s) => n + s.concepts.length, 0);
  // The chapter summary counts included concepts only; the topic line says so when some are held out.
  const includedCount =
    topic.concepts.filter((c) => c.included).length + topic.subtopics.reduce((n, s) => n + s.concepts.filter((c) => c.included).length, 0);
  const nameBad = badNames.has(topic.key);
  const holdsFocus =
    focus !== null &&
    (focus.topic === topic.key ||
      (focus.concept !== null && (topic.concepts.some((c) => c.key === focus.concept) || topic.subtopics.some((s) => s.concepts.some((c) => c.key === focus.concept)))));
  const [seenFocus, setSeenFocus] = useState<number | null>(null);
  if (focus && holdsFocus && focus.nonce !== seenFocus) {
    setSeenFocus(focus.nonce);
    setOpen(true);
  }
  useEffect(() => {
    if (!focus || !holdsFocus) return;
    // The children render after the state change: wait one frame, then bring the concept (or the topic) into view.
    const frame = window.requestAnimationFrame(() => {
      const el = document.getElementById(focus.concept ? `concept-${focus.concept}-name` : `topic-${topic.key}`) ?? document.getElementById(`topic-${topic.key}`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focus, holdsFocus, topic.key]);

  return (
    <div id={`topic-${topic.key}`} tabIndex={-1} className={`rounded-lg border outline-none ${topic.included ? 'border-slate-200' : 'border-slate-200 bg-slate-50'}`}>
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
          {includedCount === conceptCount ? `${conceptCount} concepts` : `${includedCount} of ${conceptCount} concepts included`} · page {topic.page ?? '–'}
        </span>
        {topic.match.status === 'matched' ? (
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
            {topic.match.existing_name ? `Course Master: ${topic.match.existing_name}` : 'Matches an existing topic'}
          </span>
        ) : (
          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">New topic</span>
        )}
        {topic.stored && (
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
            Stored{topic.stored_id ? ` (#${topic.stored_id})` : ''}
          </span>
        )}
        {topic.dirty_vs_db && (
          <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-800">Pending update</span>
        )}
        {topic.needs_review && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">Needs review</span>}
        {!readOnly && (
          <span className="inline-flex items-center gap-0.5">
            <button
              type="button"
              disabled={!canMoveUp}
              aria-label={`Move topic ${topic.name} up`}
              onClick={() => onMoveTopicOrder(-1)}
              className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
            >
              <ArrowUp className="size-3" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              aria-label={`Move topic ${topic.name} down`}
              onClick={() => onMoveTopicOrder(1)}
              className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
            >
              <ArrowDown className="size-3" />
            </button>
          </span>
        )}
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
            <ConceptList
              concepts={topic.concepts}
              ownerKey={topic.key}
              chapter={chapter}
              readOnly={readOnly}
              badNames={badNames}
              parentHint={approvalBlockedBy(topic.approved, null)}
              onMoveConceptOrder={onMoveConceptOrder}
              onConcept={onConcept}
            />
          )}
          {!readOnly && onAddConcept && (
            <TextbookAddConcept
              topicName={topic.name}
              empty={conceptCount === 0}
              disabledReason={addDisabledReason}
              onAdd={(fields) => onAddConcept(topic.key, fields)}
            />
          )}
          {topic.subtopics.map((s, sIdx) => (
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
                {s.stored && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                    Stored{s.stored_id ? ` (#${s.stored_id})` : ''}
                  </span>
                )}
                {s.dirty_vs_db && (
                  <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-800">Pending update</span>
                )}
                {s.match.status === 'matched' && s.match.existing_name && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                    Course Master: {s.match.existing_name}
                  </span>
                )}
                {!readOnly && (
                  <span className="inline-flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={sIdx === 0}
                      aria-label={`Move subtopic ${s.name} up`}
                      onClick={() => onMoveSubtopicOrder(s.key, -1)}
                      className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                    >
                      <ArrowUp className="size-3" />
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === topic.subtopics.length - 1}
                      aria-label={`Move subtopic ${s.name} down`}
                      onClick={() => onMoveSubtopicOrder(s.key, 1)}
                      className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                    >
                      <ArrowDown className="size-3" />
                    </button>
                  </span>
                )}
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
                  <ConceptList
                    concepts={s.concepts}
                    ownerKey={s.key}
                    chapter={chapter}
                    readOnly={readOnly}
                    badNames={badNames}
                    parentHint={approvalBlockedBy(topic.approved, s.approved)}
                    onMoveConceptOrder={onMoveConceptOrder}
                    onConcept={onConcept}
                  />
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
