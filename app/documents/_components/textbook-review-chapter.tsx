'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCheck, ChevronDown, ChevronRight, Eye, Pencil, RefreshCw } from 'lucide-react';

import { sanitizeExtractedText } from '../_lib/extraction-helpers';
import { countChapterItems } from '../_lib/textbook-draft';
import {
  CHAPTER_STORAGE_BADGE,
  CHAPTER_STORAGE_LABEL,
  MAPPING_LABEL,
  type DraftChapter,
  type DraftConcept,
  type DraftSubtopic,
  type DraftTopic,
  type TextbookReview,
} from '../_lib/textbook-helpers';
import type { NewConceptFields } from './textbook-add-concept';
import { TextbookAddTopic, type NewTopicFields } from './textbook-add-topic';
import { CoverageCounts } from './textbook-coverage';
import { TextbookIntelligenceCoverage } from './textbook-intelligence-coverage';
import { TextbookReviewTopic } from './textbook-review-topic';
import type { ReviewFocus } from './textbook-quality-panel';

export function TextbookReviewChapter({
  chapter,
  focus = null,
  options,
  editing,
  requireMapping = false,
  chapterDirty = false,
  busy = false,
  onToggleEdit,
  onApproveChapterValidated,
  onApproveChapter,
  onReviewProposedChanges,
  onMapStored,
  badNames,
  errors,
  onChapter,
  onMoveTopicOrder,
  onMoveSubtopicOrder,
  onMoveConceptOrder,
  onTopic,
  onSubtopic,
  onConcept,
  onAddConcept,
  onAddTopic,
  addDisabledReason = null,
}: {
  chapter: DraftChapter;
  /** Set by the automatic-checks panel: open this chapter when it is the target. */
  focus?: ReviewFocus | null;
  options: TextbookReview['chapter_options'];
  /** Whether this chapter's fields are currently unlocked for editing. */
  editing: boolean;
  /** A one-chapter PDF must be assigned to its Course Master destination before storage. */
  requireMapping?: boolean;
  /** Whether this chapter has unsaved local edits in the dialog. */
  chapterDirty?: boolean;
  /** True while a save or store is running, so the chapter button cannot start a second one. */
  busy?: boolean;
  onToggleEdit: (edit: boolean) => void;
  /** Marks validated items in this chapter approved in the draft. */
  onApproveChapterValidated: () => void;
  /** Saves edits and previews/stores this chapter (approveAllValidated = true only if user has no manual approvals yet). */
  onApproveChapter: (approveAllValidated: boolean) => void;
  /** Saves edits and opens the proposed changes preview for this chapter without auto-approving items. */
  onReviewProposedChanges: () => void;
  /** Maps a chapter that was stored before it had a curriculum chapter. */
  onMapStored?: (curriculumChapterId: number) => void;
  badNames: Set<string>;
  /** Messages the server returned for this chapter's key. */
  errors: string[];
  onChapter: (patch: Partial<DraftChapter>) => void;
  onMoveTopicOrder: (topicKey: string, dir: -1 | 1) => void;
  onMoveSubtopicOrder: (topicKey: string, subKey: string, dir: -1 | 1) => void;
  onMoveConceptOrder: (ownerKey: string, conceptKey: string, dir: -1 | 1) => void;
  onTopic: (topicKey: string, patch: Partial<DraftTopic>) => void;
  onSubtopic: (topicKey: string, subKey: string, patch: Partial<DraftSubtopic>) => void;
  onConcept: (conceptKey: string, patch: Partial<DraftConcept>) => void;
  onAddConcept?: (topicKey: string, fields: NewConceptFields) => Promise<boolean>;
  onAddTopic?: (fields: NewTopicFields) => Promise<boolean>;
  addDisabledReason?: string | null;
}) {
  const m = chapter.mapping;
  const needsMapping = m.status === 'unmatched' && m.chapter_id === null && !chapter.skip;
  const unmappedStored = chapter.own_chapter_id !== null && m.chapter_id === null && !chapter.skip;
  const suggestion = m.status === 'suggested' && m.chapter_id === null ? m.candidates[0] ?? null : null;
  const [open, setOpen] = useState(requireMapping || needsMapping || unmappedStored || suggestion !== null);
  const Chevron = open ? ChevronDown : ChevronRight;
  // Opening on request is derived while rendering (once per request), not in an effect.
  const [seenFocus, setSeenFocus] = useState<number | null>(null);
  if (focus && focus.chapter === chapter.key && focus.nonce !== seenFocus) {
    setSeenFocus(focus.nonce);
    setOpen(true);
  }
  const [pick, setPick] = useState('');
  const idBase = `chapter-${chapter.key}`;

  const storageStatus = chapter.skip
    ? 'skipped'
    : (chapter.coverage.storage_status ?? (chapter.coverage.stored && chapter.coverage.stored > 0 ? 'stored' : 'not_stored'));
  const liveCounts = countChapterItems(chapter);
  const storedTopics = chapter.coverage.stored_topics ?? 0;
  const storedConcepts = chapter.coverage.stored_concepts ?? 0;
  const pendingUpdates = chapter.coverage.pending_updates ?? 0;
  const mappingRequiredButMissing = requireMapping && m.chapter_id === null && !chapter.skip && storageStatus !== 'stored';
  const hasAnyApprovedInDraft = liveCounts.approvedTopics > 0 || liveCounts.approvedConcepts > 0;
  const canApproveReady = (chapter.coverage.ready_concepts ?? 0) > 0 || chapter.topics.some((t) => t.included && !t.needs_review && !t.approved);
  const autoApproveConceptsOnStore = liveCounts.approvedConcepts === 0 && (chapter.coverage.ready_concepts ?? 0) > 0;
  const readOnly = !editing;

  function choose(value: string) {
    const id = value === '' ? null : Number(value);
    const opt = options.find((o) => o.id === id);
    onChapter({
      mapping: { ...m, chapter_id: id, chapter_name: opt?.name ?? null, status: id === null ? 'unmatched' : 'manual' },
    });
  }

  return (
    <section className={`rounded-lg border ${needsMapping ? 'border-amber-400' : 'border-slate-200'} bg-white`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full flex-wrap items-center gap-2 rounded-lg px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <Chevron className="size-4 text-slate-500" aria-hidden="true" />
        <span className="font-semibold text-slate-900">
          {chapter.printed_number ? `${chapter.printed_number}. ` : ''}
          {chapter.name}
        </span>
        <span className="text-[11px] text-slate-500">
          pages {chapter.pages.from}–{chapter.pages.to}
        </span>
        <span className="text-[11px] text-slate-500">
          · {storedTopics}/{liveCounts.totalTopics} topics, {storedConcepts}/{liveCounts.totalConcepts} concepts stored
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {(pendingUpdates > 0 || chapterDirty) && (
            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-800">
              {chapterDirty ? 'Unsaved edits' : `${pendingUpdates} pending update${pendingUpdates === 1 ? '' : 's'}`}
            </span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${CHAPTER_STORAGE_BADGE[storageStatus]}`}>
            {CHAPTER_STORAGE_LABEL[storageStatus]}
          </span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${needsMapping ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
            {chapter.skip ? MAPPING_LABEL.skipped : unmappedStored ? 'Stored, not mapped to curriculum' : m.chapter_id === null && m.status === 'suggested' ? 'Not mapped, match suggested' : MAPPING_LABEL[m.status]}
          </span>
        </span>
      </button>

      {errors.length > 0 && (
        <ul className="space-y-0.5 px-3 pb-2 text-[11px] text-red-700" role="alert">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}

      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          {!chapter.skip && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-indigo-100 bg-indigo-50/50 px-2.5 py-2 text-xs text-slate-700">
              <span>
                {storageStatus === 'stored'
                  ? (editing
                      ? 'Editing stored chapter. Review proposed changes or save and update when ready.'
                      : 'This chapter is stored. Click Edit chapter to modify names, definitions, ordering, mapping or Concept Intelligence.')
                  : storageStatus === 'partially_stored'
                    ? `${storedTopics} topics and ${storedConcepts} concepts stored · ${liveCounts.approvedTopics} topics, ${liveCounts.approvedConcepts} concepts approved · ${chapter.coverage.pending_concepts ?? 0} pending review.`
                    : `${liveCounts.approvedTopics} of ${liveCounts.totalTopics} topics and ${liveCounts.approvedConcepts} of ${liveCounts.totalConcepts} concepts approved · ${chapter.coverage.ready_concepts ?? 0} concepts ready.`}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {storageStatus === 'not_stored' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(false)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${!editing ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Eye className="size-3" /> Review chapter
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(true)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${editing ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Pencil className="size-3" /> Edit chapter
                    </button>
                    <button
                      type="button"
                      disabled={busy || !canApproveReady}
                      onClick={() => {
                        onToggleEdit(true);
                        onApproveChapterValidated();
                      }}
                      className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCheck className="size-3" /> Approve validated items
                    </button>
                    <button
                      type="button"
                      disabled={busy || mappingRequiredButMissing || (!hasAnyApprovedInDraft && !canApproveReady)}
                      onClick={() => onApproveChapter(!hasAnyApprovedInDraft || autoApproveConceptsOnStore)}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Approve and store chapter
                    </button>
                  </>
                )}

                {storageStatus === 'partially_stored' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(true)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="size-3" /> Continue review
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(!editing)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${editing ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Pencil className="size-3" /> {editing ? 'Viewing edit fields' : 'Edit existing items'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !canApproveReady}
                      onClick={() => {
                        onToggleEdit(true);
                        onApproveChapterValidated();
                      }}
                      className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCheck className="size-3" /> Approve validated items
                    </button>
                    <button
                      type="button"
                      disabled={busy || (!hasAnyApprovedInDraft && !canApproveReady)}
                      onClick={() => onApproveChapter(autoApproveConceptsOnStore)}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {autoApproveConceptsOnStore ? 'Approve & store remaining items' : 'Store remaining approved items'}
                    </button>
                  </>
                )}

                {storageStatus === 'stored' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(false)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${!editing ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Eye className="size-3" /> View stored details
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEdit(true)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${editing ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Pencil className="size-3" /> Edit chapter
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onReviewProposedChanges}
                      className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Review proposed changes
                    </button>
                    {/* Hidden once everything approved is stored; it returns when new approved changes (for example confirmed intelligence) exist. */}
                    {(editing || chapterDirty || pendingUpdates > 0) && (
                      <button
                        type="button"
                        disabled={busy || (!editing && !chapterDirty && pendingUpdates === 0)}
                        onClick={() => onApproveChapter(false)}
                        className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshCw className="size-3" /> {chapterDirty || pendingUpdates > 0 ? 'Save and Update Chapter' : 'Update stored chapter'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {m.chapter_id === null && !chapter.skip && (
            <label htmlFor={`${idBase}-name`} className="mb-3 block text-xs font-medium text-slate-700">
              Chapter title detected from the PDF
              <input
                id={`${idBase}-name`}
                type="text"
                maxLength={245}
                disabled={readOnly}
                value={chapter.name}
                onChange={(e) => onChapter({ name: e.target.value })}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Correct the title if needed. The chapter is created only when you approve and store it, and an existing chapter with the same title is reused.
              </span>
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto]">
            <label htmlFor={`${idBase}-map`} className="block text-xs font-medium text-slate-700">
              {options.length > 0 ? 'Course Master destination chapter' : 'Curriculum chapter'}
              <select
                id={`${idBase}-map`}
                disabled={readOnly || chapter.skip}
                value={m.chapter_id ?? ''}
                onChange={(e) => choose(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50"
              >
                <option value="">
                  {options.length > 0 ? 'Choose the chapter to store this PDF into' : 'No chapter selected'}
                </option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.has_topics ? ' (already has topics)' : ''}
                  </option>
                ))}
              </select>
              {options.length > 0 && (
                <span className="mt-1 block text-[11px] font-normal text-slate-500">
                  {m.chapter_id !== null
                    ? 'Extracted topics, concepts and Concept Intelligence will be stored in this chapter.'
                    : 'Select the Course Master chapter where the extracted topics, concepts and Concept Intelligence belong.'}
                </span>
              )}
            </label>
            <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-slate-700">
              <input type="checkbox" disabled={readOnly} checked={chapter.skip} onChange={(e) => onChapter({ skip: e.target.checked })} />
              Skip this chapter
            </label>
          </div>
          {m.status === 'suggested' && !chapter.skip && (
            <div className="space-y-1.5">
              <p className="flex items-start gap-1 text-[11px] text-amber-800">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                {m.reason ?? `This match is only suggested${m.score !== null ? ` (score ${m.score})` : ''}.`} It is not used until you confirm it.
              </p>
              {suggestion && !readOnly && (
                <button
                  type="button"
                  onClick={() => choose(String(suggestion.id))}
                  className="rounded border border-amber-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  Use {`"${suggestion.name}"`} for this chapter
                </button>
              )}
            </div>
          )}
          {unmappedStored && (
            <div className="space-y-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
              <p>This chapter is stored under its own textbook chapter. Its topics and concepts move to the curriculum chapter you choose; nothing is merged or overwritten.</p>
              {onMapStored && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Curriculum chapter to map to"
                    value={pick}
                    onChange={(e) => setPick(e.target.value)}
                    disabled={busy}
                    className="min-w-56 rounded border border-slate-300 bg-white px-2 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    <option value="">Choose a curriculum chapter</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || pick === ''}
                    onClick={() => onMapStored(Number(pick))}
                    className="rounded border border-indigo-300 bg-white px-2.5 py-1 font-medium text-indigo-800 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    Map chapter
                  </button>
                </div>
              )}
            </div>
          )}
          {needsMapping && (
            <p className="flex items-start gap-1 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              {requireMapping
                ? (options.length > 0
                  ? 'No chapter was matched automatically. Select the correct Course Master chapter above, or store it under its own chapter and map it later.'
                  : 'The curriculum has no chapters yet. This PDF will be stored under its own chapter, created from the detected title, and can be mapped later.')
                : `${m.reason ?? 'No curriculum chapter matches this one.'} Choose a chapter, or store it as it is and map it later.`}
              {m.candidates.length > 0 ? ` Closest: ${m.candidates.map((c) => `${c.name} (title ${Math.round(c.score * 100)}%${c.content ? `, wording ${Math.round(c.content * 100)}%` : ''})`).join('; ')}.` : ''}
            </p>
          )}
          {mappingRequiredButMissing && !needsMapping && (
            <p className="flex items-start gap-1 text-[11px] text-amber-800" role="status">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              {options.length > 0
                ? 'You can select a Course Master chapter above, or store this PDF under its own chapter and map it later.'
                : 'The curriculum has no chapters yet. This PDF will be stored under its own chapter and can be mapped later.'}
            </p>
          )}

          <CoverageCounts coverage={chapter.coverage} database={chapter.database} />
          {!chapter.skip && <TextbookIntelligenceCoverage coverage={chapter.intelligence_coverage} />}

          {chapter.flagged.length > 0 && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
              <p className="font-semibold">Content that could not be placed ({chapter.flagged.length})</p>
              <ul className="mt-1 space-y-0.5">
                {chapter.flagged.map((f, i) => (
                  <li key={`${f.page}-${i}`}>
                    <span className="font-medium">p.{f.page}</span> {sanitizeExtractedText(f.text)} <span className="text-amber-700">({f.reason})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!chapter.skip && (
            <div className="space-y-2">
              {chapter.topics.length === 0 && <p className="text-xs italic text-slate-500">No topics were extracted for this chapter.</p>}
              {chapter.topics.map((t, idx) => (
                <TextbookReviewTopic
                  key={t.key}
                  topic={t}
                  focus={focus && focus.chapter === chapter.key ? focus : null}
                  chapter={chapter}
                  readOnly={readOnly}
                  badNames={badNames}
                  canMoveUp={idx > 0}
                  canMoveDown={idx < chapter.topics.length - 1}
                  onMoveTopicOrder={(dir) => onMoveTopicOrder(t.key, dir)}
                  onMoveSubtopicOrder={(subKey, dir) => onMoveSubtopicOrder(t.key, subKey, dir)}
                  onMoveConceptOrder={onMoveConceptOrder}
                  onTopic={(patch) => onTopic(t.key, patch)}
                  onSubtopic={(subKey, patch) => onSubtopic(t.key, subKey, patch)}
                  onConcept={onConcept}
                  onAddConcept={onAddConcept}
                  addDisabledReason={addDisabledReason}
                />
              ))}
              {onAddTopic && !readOnly && (
                <TextbookAddTopic chapterName={chapter.name} disabledReason={addDisabledReason} onAdd={onAddTopic} />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
