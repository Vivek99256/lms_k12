'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCheck, Save } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/result/toast';
import { ApiError, IdmsApi } from '@/app/documents/_lib/idms-api';
import type { TextbookApprovalPlan } from '@/app/documents/_lib/textbook-schemas';
import {
  approveValidated,
  countApproved,
  emptyNameKeys,
  patchChapter,
  patchConcept,
  patchSubtopic,
  patchTopic,
  reorderConcept,
  reorderSubtopic,
  reorderTopic,
} from '@/app/documents/_lib/textbook-draft';
import {
  TEXTBOOK_STAGE_BADGE,
  TEXTBOOK_STAGE_LABEL,
  buildReviewEdits,
  hasEdits,
  unmappedChapters,
  type DraftChapter,
  type TextbookReview,
  type TextbookStage,
} from '@/app/documents/_lib/textbook-helpers';
import { SummaryCounts } from './textbook-coverage';
import { TextbookReviewChapter } from './textbook-review-chapter';

function effectiveStage(review: TextbookReview, dirty: boolean): TextbookStage {
  if (review.stage) {
    if (dirty && (review.stage === 'fully_stored' || review.stage === 'completed' || review.stage === 'partially_stored')) {
      return 'changes_pending';
    }
    return review.stage;
  }
  if (review.textbook_status === 'stored') return dirty ? 'changes_pending' : 'fully_stored';
  if (review.textbook_status === 'partially_stored') return dirty ? 'changes_pending' : 'partially_stored';
  if (review.textbook_status === 'changes_pending') return 'changes_pending';
  return 'ready_for_review';
}

function approvalPlanApprovedCount(plan: TextbookApprovalPlan): number {
  return plan.chapters.reduce((count, chapter) => count + chapter.topics.filter((item) => item.action !== 'hide').length + chapter.concepts.filter((item) => item.action !== 'hide').length, 0);
}

/**
 * Review of the chapters, topics and concepts read from a textbook, and chapter-level or bulk approval.
 * Saving sends only what the reviewer changed; the server validates again and answers with the review as it now stands.
 */
export function TextbookReviewDialog({
  textbookId,
  title,
  onClose,
  onChanged,
}: {
  textbookId: number;
  title?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [review, setReview] = useState<TextbookReview | null>(null);
  const [draft, setDraft] = useState<DraftChapter[]>([]);
  const [editingChapters, setEditingChapters] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'approve' | 'map' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chapterErrors, setChapterErrors] = useState<Record<string, string[]>>({});
  const [approvalPlan, setApprovalPlan] = useState<{
    data: TextbookApprovalPlan;
    allValidated: boolean;
    chapterKeys?: string[];
  } | null>(null);

  const syncEditingDefaults = useCallback((chapters: TextbookReview['chapters'], preserveExisting = false) => {
    setEditingChapters((prev) => {
      const next: Record<string, boolean> = {};
      for (const ch of chapters) {
        if (preserveExisting && ch.key in prev) {
          next[ch.key] = prev[ch.key];
        } else {
          const storageStatus = ch.coverage.storage_status ?? (ch.coverage.stored && ch.coverage.stored > 0 ? 'stored' : 'not_stored');
          next[ch.key] = storageStatus !== 'stored';
        }
      }
      return next;
    });
  }, []);

  const load = useCallback(async (preserveEditMode = false) => {
    setLoading(true);
    try {
      const res = await IdmsApi.getTextbookReview(textbookId);
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, preserveEditMode);
      setError(null);
      setChapterErrors({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The review could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [textbookId, syncEditingDefaults]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open
    void load(false);
  }, [load]);

  const edits = useMemo(() => (review ? buildReviewEdits(review.chapters, draft) : { chapters: [] }), [review, draft]);
  const dirtyChapterKeys = useMemo(() => new Set(edits.chapters.map((c) => c.key)), [edits]);
  const unmapped = useMemo(() => unmappedChapters(draft), [draft]);
  const badNames = useMemo(() => emptyNameKeys(draft), [draft]);
  const approval = useMemo(() => countApproved(draft), [draft]);
  const dirty = hasEdits(edits);
  const targetMissing = Boolean(review?.standalone && (!review.target.standard_id || !review.target.subject_id || !review.target.syear));
  const blocked = badNames.size > 0 || targetMissing;
  const singleChapterNeedsMapping = Boolean(
    review?.chapters.length === 1
      && draft[0]
      && !draft[0].skip
      && draft[0].mapping.chapter_id === null
      && (draft[0].coverage.storage_status ?? (draft[0].coverage.stored && draft[0].coverage.stored > 0 ? 'stored' : 'not_stored')) !== 'stored',
  );
  const stage = review ? effectiveStage(review, dirty) : null;

  async function updateTarget(patchTarget: { standard_id?: number | null; subject_id?: number | null; syear?: number | null }) {
    if (!review) return;
    setBusy('map');
    try {
      const res = await IdmsApi.updateTextbookTarget(textbookId, {
        standard_id: patchTarget.standard_id !== undefined ? patchTarget.standard_id : review.target.standard_id,
        subject_id: patchTarget.subject_id !== undefined ? patchTarget.subject_id : review.target.subject_id,
        syear: patchTarget.syear !== undefined ? patchTarget.syear : review.target.syear,
      });
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      setError(null);
      onChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The target could not be updated.';
      setError(message);
      toast.error('Target not updated', message);
    } finally {
      setBusy(null);
    }
  }

  async function save(): Promise<boolean> {
    if (!review || !dirty) return true;
    setBusy('save');
    try {
      const res = await IdmsApi.saveTextbookReview(textbookId, edits);
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      setError(null);
      setChapterErrors({});
      toast.success('Review saved', res.message);
      onChanged();
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The review could not be saved.';
      setError(message);
      setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      toast.error('Review not saved', message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function mapStored(chapterKey: string, curriculumChapterId: number) {
    setBusy('map');
    try {
      const res = await IdmsApi.mapTextbookChapter(textbookId, chapterKey, curriculumChapterId);
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      setError(null);
      setChapterErrors({});
      toast.success('Chapter mapped', res.message ?? 'The chapter now sits under the curriculum chapter.');
      onChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The chapter could not be mapped.';
      setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      toast.error('Chapter not mapped', message);
    } finally {
      setBusy(null);
    }
  }

  async function approve(allValidated: boolean, chapterKeys?: string[]) {
    if (allValidated && review && dirty) {
      // Persist the exact same approvals the preview endpoint will apply. The backend
      // receives the edited review before it constructs the fingerprinted store plan.
      const approvedDraft = approveValidated(draft, chapterKeys?.length === 1 ? chapterKeys[0] : undefined);
      const approvedEdits = buildReviewEdits(review.chapters, approvedDraft);
      setBusy('save');
      try {
        const res = await IdmsApi.saveTextbookReview(textbookId, approvedEdits);
        setReview(res.data);
        setDraft(res.data.chapters);
        syncEditingDefaults(res.data.chapters, true);
        onChanged();
      } catch (e) {
        const message = e instanceof Error ? e.message : 'The approvals could not be saved.';
        setError(message);
        setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
        toast.error('Approvals not saved', message);
        setBusy(null);
        return;
      }
      await prepareApproval(false, chapterKeys);
      return;
    }
    if (!(await save())) return;
    await prepareApproval(allValidated, chapterKeys);
  }

  async function prepareApproval(allValidated: boolean, chapterKeys?: string[]) {
    setBusy('approve');
    try {
      const body = { approve_all_validated: allValidated, ...(chapterKeys ? { chapter_keys: chapterKeys } : {}) };
      const preview = await IdmsApi.previewTextbookApproval(textbookId, body);
      setApprovalPlan({ data: preview.data, allValidated, chapterKeys });
      setError(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The proposed textbook changes could not be prepared.';
      setError(message);
      setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      toast.error('Changes not previewed', message);
    } finally {
      setBusy(null);
    }
  }

  async function applyApproval() {
    if (!approvalPlan) return;
    if (singleChapterNeedsMapping) {
      setError('Choose the Course Master destination chapter for this single-chapter PDF before storing it.');
      return;
    }
    setBusy('approve');
    try {
      const res = await IdmsApi.approveTextbook(textbookId, {
        approve_all_validated: approvalPlan.allValidated,
        ...(approvalPlan.chapterKeys ? { chapter_keys: approvalPlan.chapterKeys } : {}),
        preview_fingerprint: approvalPlan.data.fingerprint,
      });
      setApprovalPlan(null);
      toast.success('Textbook stored', res.message ?? 'The proposed updates were applied to the database.');
      onChanged();
      await load(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The textbook could not be stored.';
      setError(message);
      setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      toast.error('Textbook not stored', message);
      setApprovalPlan(null);
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle>Review textbook</DialogTitle>
            {stage && (
              <span className={`rounded px-2 py-0.5 text-xs font-medium ${TEXTBOOK_STAGE_BADGE[stage]}`}>
                {TEXTBOOK_STAGE_LABEL[stage]}
              </span>
            )}
          </div>
          <DialogDescription>
            {title ?? review?.textbook.title ?? 'Textbook'} · DOC-{textbookId}
            {review?.target.standard_name ? ` · ${review.target.standard_name}` : ''}
            {review?.target.subject_name ? ` · ${review.target.subject_name}` : ''}
          </DialogDescription>
        </DialogHeader>

        {error && <InlineMessage type="error" text={error} />}
        {loading && !review && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {review && (
          <div className="space-y-3 text-xs">
            <SummaryCounts summary={review.totals} />
            {review.standalone && (
              <div className={`grid gap-3 rounded-lg border p-3 sm:grid-cols-3 ${targetMissing ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
                <label className="block text-xs font-medium text-slate-700">
                  Standard
                  <select
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    disabled={busy !== null}
                    value={review.target.standard_id ?? ''}
                    onChange={(e) => {
                      const nextStd = e.target.value ? Number(e.target.value) : null;
                      void updateTarget({ standard_id: nextStd, subject_id: null });
                    }}
                  >
                    <option value="">Choose standard</option>
                    {review.target.standard_candidates.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Subject
                  <select
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs disabled:bg-slate-100"
                    disabled={busy !== null || !review.target.standard_id}
                    value={review.target.subject_id ?? ''}
                    onChange={(e) => void updateTarget({ subject_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">Choose subject</option>
                    {review.target.subject_candidates.map((sub) => (
                      <option key={sub.id} value={sub.id}>{sub.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Academic year
                  <input
                    type="number"
                    min={2000}
                    max={2100}
                    disabled={busy !== null}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    defaultValue={review.target.syear ?? ''}
                    onBlur={(e) => {
                      const yr = Number(e.target.value);
                      if (yr >= 2000 && yr <= 2100 && yr !== review.target.syear) {
                        void updateTarget({ syear: yr });
                      }
                    }}
                  />
                </label>
                {targetMissing && (
                  <p className="sm:col-span-3 text-xs text-amber-900">
                    Choose the Standard, Subject and Academic year above before storing to Course Master.
                  </p>
                )}
              </div>
            )}
            {review.rebuild && (
              <InlineMessage
                type="info"
                text={`Read again from the saved extraction: ${review.rebuild.concepts_before ?? 0} → ${review.rebuild.concepts_after ?? 0} concepts, ${review.rebuild.added.length} added, ${review.rebuild.removed.length} no longer found. ${review.rebuild.edits_carried ?? 0} of your edits and approvals were kept${(review.rebuild.edits_dropped ?? 0) > 0 ? `, ${review.rebuild.edits_dropped} could not be matched and were dropped` : ''}. The database changes only when you approve.${review.rebuild.added.length > 0 ? ` New: ${review.rebuild.added.slice(0, 8).join('; ')}${review.rebuild.added.length > 8 ? '…' : ''}.` : ''}`}
              />
            )}
            {unmapped.length > 0 && (
              <InlineMessage
                type="info"
                text={singleChapterNeedsMapping
                  ? `Choose the Course Master destination for ${unmapped.join(', ')} before storing this single-chapter PDF.`
                  : `Not mapped to a curriculum chapter yet: ${unmapped.join(', ')}. They can still be stored under their own chapter and mapped later.`}
              />
            )}
            {approvalPlan && (
              <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4" aria-label="Proposed textbook changes">
                <div>
                  <h3 className="font-semibold text-slate-950">Proposed textbook changes</h3>
                  <p className="mt-1 text-slate-700">
                    Only rows owned by this textbook will be added, updated, or hidden. Existing curriculum and AI records without this textbook source will remain unchanged.
                  </p>
                </div>
                <p className="text-slate-700">
                  Topics: {approvalPlan.data.summary.add_topics} to add, {approvalPlan.data.summary.adopt_topics} legacy textbook records to reuse, {approvalPlan.data.summary.update_topics} to update, {approvalPlan.data.summary.hide_topics} to hide, {approvalPlan.data.summary.unchanged_topics} unchanged. Concepts: {approvalPlan.data.summary.add_concepts} to add, {approvalPlan.data.summary.adopt_concepts} legacy textbook records to reuse, {approvalPlan.data.summary.update_concepts} to update, {approvalPlan.data.summary.hide_concepts} to hide, {approvalPlan.data.summary.unchanged_concepts} unchanged.
                </p>
                {approvalPlanApprovedCount(approvalPlan.data) === 0 && (
                  <p className="rounded bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900" role="alert">
                    No approved topics or concepts are included in this proposal. Cancel, approve the extracted items you want, then review the proposal again.
                  </p>
                )}
                <div className="max-h-80 space-y-3 overflow-y-auto rounded-md border border-amber-200 bg-white p-3">
                  {approvalPlan.data.chapters.map((chapter) => {
                    const activeTopics = chapter.topics.filter((topic) => topic.action !== 'hide');
                    const activeConcepts = chapter.concepts.filter((concept) => concept.action !== 'hide');
                    const hidden = [
                      ...chapter.topics.filter((topic) => topic.action === 'hide').map((item) => ({ ...item, kind: 'topic' })),
                      ...chapter.concepts.filter((concept) => concept.action === 'hide').map((item) => ({ ...item, kind: 'concept' })),
                    ];
                    return (
                      <div key={chapter.key} className="space-y-1">
                        <h4 className="font-semibold text-slate-900">{chapter.name}</h4>
                        {activeTopics.filter((topic) => topic.parent_key === null).map((topic) => {
                          const childTopics = activeTopics.filter((child) => child.parent_key === topic.key);
                          const showConcepts = (parentKey: string) => activeConcepts
                            .filter((concept) => concept.parent_key === parentKey)
                            .map((concept) => (
                              <li key={concept.key} className="ml-5 text-slate-700">
                                Concept: {concept.name} <span className="text-slate-500">({concept.action})</span>
                              </li>
                            ));
                          return (
                            <ul key={topic.key} className="list-disc pl-5">
                              <li className="font-medium text-slate-800">
                                {topic.name} <span className="text-slate-500">({topic.action})</span>
                              </li>
                              {showConcepts(topic.key)}
                              {childTopics.map((child) => (
                                <li key={child.key} className="ml-5 list-[circle] text-slate-700">
                                  {child.name} <span className="text-slate-500">({child.action})</span>
                                  <ul>{showConcepts(child.key)}</ul>
                                </li>
                              ))}
                            </ul>
                          );
                        })}
                        {hidden.map((item) => (
                          <p key={`${item.key}:${item.action}`} className="text-slate-600">
                            Hide {item.kind} “{item.name}” (record #{item.id}).
                          </p>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="space-y-2">
              {draft.map((ch) => (
                <TextbookReviewChapter
                  key={ch.key}
                  chapter={ch}
                  options={review.chapter_options}
                  requireMapping={review.chapters.length === 1}
                  editing={editingChapters[ch.key] ?? true}
                  chapterDirty={dirtyChapterKeys.has(ch.key)}
                  busy={busy !== null || blocked}
                  onToggleEdit={(edit) => setEditingChapters((prev) => ({ ...prev, [ch.key]: edit }))}
                  onApproveChapterValidated={() => {
                    setApprovalPlan(null);
                    void approve(true, [ch.key]);
                  }}
                  onApproveChapter={(allValidated) => void approve(allValidated, [ch.key])}
                  onReviewProposedChanges={() => void approve(false, [ch.key])}
                  onMapStored={(curriculumChapterId) => void mapStored(ch.key, curriculumChapterId)}
                  badNames={badNames}
                  errors={chapterErrors[ch.key] ?? []}
                  onChapter={(p) => { setApprovalPlan(null); setDraft((d) => patchChapter(d, ch.key, p)); }}
                  onMoveTopicOrder={(tk, dir) => { setApprovalPlan(null); setDraft((d) => reorderTopic(d, ch.key, tk, dir)); }}
                  onMoveSubtopicOrder={(tk, sk, dir) => { setApprovalPlan(null); setDraft((d) => reorderSubtopic(d, ch.key, tk, sk, dir)); }}
                  onMoveConceptOrder={(ok, ck, dir) => { setApprovalPlan(null); setDraft((d) => reorderConcept(d, ch.key, ok, ck, dir)); }}
                  onTopic={(tk, p) => { setApprovalPlan(null); setDraft((d) => patchTopic(d, ch.key, tk, p)); }}
                  onSubtopic={(tk, sk, p) => { setApprovalPlan(null); setDraft((d) => patchSubtopic(d, ch.key, tk, sk, p)); }}
                  onConcept={(ck, p) => { setApprovalPlan(null); setDraft((d) => patchConcept(d, ch.key, ck, p)); }}
                />
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <p className="text-xs text-slate-600" aria-live="polite">
            {review ? `${approval.approved} of ${approval.total} included concepts approved${dirty ? ' · unsaved edits' : ''}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {approvalPlan && (
              <>
                <Button variant="outline" disabled={busy !== null} onClick={() => setApprovalPlan(null)}>
                  Cancel proposed changes
                </Button>
                <Button disabled={busy !== null || singleChapterNeedsMapping} onClick={() => void applyApproval()}>
                  {busy === 'approve' ? <Spinner size="sm" /> : null} Apply proposed changes
                </Button>
              </>
            )}
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {!approvalPlan && review && (
              <>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  title="Approves every included item with source evidence and prepares the database changes for review"
                  onClick={() => { setApprovalPlan(null); void approve(true); }}
                >
                  <CheckCheck className="size-4" /> Approve extracted items and review changes
                </Button>
                <Button variant="outline" disabled={!dirty || blocked || busy !== null} onClick={() => void save()}>
                  {busy === 'save' ? <Spinner size="sm" /> : <Save className="size-4" />} Save edits
                </Button>
                <Button
                  variant="outline"
                  disabled={blocked || busy !== null}
                  title="Saves your edits, approves included items with source evidence across eligible chapters, and prepares them for storage"
                  onClick={() => void approve(true)}
                >
                  Approve all validated items
                </Button>
                <Button disabled={blocked || busy !== null} onClick={() => void approve(false)}>
                  {busy === 'approve' ? <Spinner size="sm" /> : null} Approve and store
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
