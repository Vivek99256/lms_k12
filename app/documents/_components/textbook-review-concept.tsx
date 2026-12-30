'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { flagLabel, setIntelligenceDecision, type DraftConcept } from '../_lib/textbook-helpers';
import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { TextbookConceptIntelligence } from './textbook-concept-intelligence';

const FIELD =
  'mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50 disabled:text-slate-600';

export function TextbookReviewConcept({
  concept,
  readOnly,
  nameError,
  parentHint,
  mergeTargets,
  moveTargets,
  canMoveUp = false,
  canMoveDown = false,
  onMoveOrder,
  onPatch,
}: {
  concept: DraftConcept;
  readOnly: boolean;
  nameError: boolean;
  /** Set when the topic or subtopic is not approved, so this concept would not be stored. */
  parentHint: string | null;
  /** Other concepts of the same chapter this one can be merged into. */
  mergeTargets: Array<{ key: string; name: string }>;
  /** Topics/subtopics of the chapter this concept can be moved under. */
  moveTargets: Array<{ key: string; name: string }>;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveOrder?: (dir: -1 | 1) => void;
  onPatch: (patch: Partial<DraftConcept>) => void;
}) {
  const id = `concept-${concept.key}`;
  return (
    <div className={`rounded border p-2.5 text-xs ${concept.included ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">{concept.kind === 'heading' ? 'sub heading' : concept.kind === 'term' ? 'term card' : concept.kind.replace(/_/g, ' ')}</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${concept.match.status === 'matched' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
            {concept.match.status === 'matched'
              ? concept.match.existing_name
                ? `Course Master: ${concept.match.existing_name}`
                : 'Matches an existing concept'
              : 'New concept'}
          </span>
          {concept.stored && (
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
              Stored{concept.stored_id ? ` (#${concept.stored_id})` : ''}
            </span>
          )}
          {concept.dirty_vs_db && (
            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-800">Pending update</span>
          )}
          {concept.needs_review && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">Needs review</span>}
          {concept.flags.map((f) => (
            <span key={f} className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">{flagLabel(f)}</span>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {!readOnly && onMoveOrder && (
            <span className="inline-flex items-center gap-0.5">
              <button
                type="button"
                disabled={!canMoveUp}
                aria-label={`Move concept ${concept.name} up`}
                onClick={() => onMoveOrder(-1)}
                className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
              >
                <ArrowUp className="size-3" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                aria-label={`Move concept ${concept.name} down`}
                onClick={() => onMoveOrder(1)}
                className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
              >
                <ArrowDown className="size-3" />
              </button>
            </span>
          )}
          <label className="flex items-center gap-1 text-slate-700">
            <input type="checkbox" disabled={readOnly} checked={concept.included} onChange={(e) => onPatch({ included: e.target.checked })} />
            Include
          </label>
          <label className="flex items-center gap-1 text-slate-700">
            <input
              type="checkbox"
              disabled={readOnly || !concept.included}
              checked={concept.approved}
              onChange={(e) => onPatch({ approved: e.target.checked })}
            />
            Approved
          </label>
        </div>
      </div>

      {concept.included && concept.approved && parentHint && <p className="mt-1 text-[11px] text-amber-800">{parentHint}</p>}

      <label htmlFor={`${id}-name`} className="mt-2 block font-medium text-slate-700">
        Name
        <input
          id={`${id}-name`}
          className={`${FIELD} ${nameError ? 'border-red-500' : ''}`}
          value={concept.name}
          disabled={readOnly}
          aria-invalid={nameError}
          aria-describedby={nameError ? `${id}-name-error` : undefined}
          onChange={(e) => onPatch({ name: e.target.value })}
        />
      </label>
      {nameError && (
        <p id={`${id}-name-error`} className="mt-1 text-[11px] text-red-700">Enter a name, or exclude this concept.</p>
      )}

      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
        <label htmlFor={`${id}-desc`} className="block font-medium text-slate-700">
          Description
          <textarea id={`${id}-desc`} rows={2} className={FIELD} disabled={readOnly} value={concept.description ?? ''} onChange={(e) => onPatch({ description: e.target.value || null })} />
        </label>
        <label htmlFor={`${id}-def`} className="block font-medium text-slate-700">
          Definition
          <textarea id={`${id}-def`} rows={2} className={FIELD} disabled={readOnly} value={concept.definition ?? ''} onChange={(e) => onPatch({ definition: e.target.value || null })} />
        </label>
      </div>

      <div className="mt-2 rounded bg-slate-50 p-2">
        <p className="text-[11px] font-medium text-slate-500">
          Source evidence · physical page{concept.pages.length > 1 ? 's' : ''} {concept.pages.length > 0 ? concept.pages.join(', ') : (concept.page ?? '–')}
          {concept.printed_pages && concept.printed_pages.length > 0
            ? ` · printed page${concept.printed_pages.length > 1 ? 's' : ''} ${concept.printed_pages.join(', ')}`
            : ' · printed page numbers not found'}
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-700">
          {concept.evidence ? `“${sanitizeExtractedText(concept.evidence)}”` : 'No evidence quote was recorded.'}
        </p>
      </div>

      {concept.content && (
        <details className="mt-2 rounded border border-slate-200 p-2">
          <summary className="cursor-pointer text-[11px] font-medium text-slate-700">Textbook content under this heading ({concept.content.length.toLocaleString('en-IN')} characters)</summary>
          <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{sanitizeExtractedText(concept.content)}</p>
        </details>
      )}

      <TextbookConceptIntelligence
        conceptKey={concept.key}
        intelligence={concept.intelligence}
        readOnly={readOnly}
        edits={concept.intelligence_edits}
        onDecide={(section, ref, patch) => onPatch({ intelligence_edits: setIntelligenceDecision(concept.intelligence_edits, section, ref, patch) })}
      />

      {!readOnly && (
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
          <label htmlFor={`${id}-merge`} className="block font-medium text-slate-700">
            Merge into
            <select id={`${id}-merge`} className={FIELD} value={concept.merge_into ?? ''} onChange={(e) => onPatch({ merge_into: e.target.value || null })}>
              <option value="">Do not merge</option>
              {mergeTargets.map((t) => (
                <option key={t.key} value={t.key}>{t.name || t.key}</option>
              ))}
            </select>
          </label>
          <label htmlFor={`${id}-move`} className="block font-medium text-slate-700">
            Move to topic
            <select id={`${id}-move`} className={FIELD} value={concept.move_to_topic_key ?? ''} onChange={(e) => onPatch({ move_to_topic_key: e.target.value || null })}>
              <option value="">Keep in current topic</option>
              {moveTargets.map((t) => (
                <option key={t.key} value={t.key}>{t.name || t.key}</option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
