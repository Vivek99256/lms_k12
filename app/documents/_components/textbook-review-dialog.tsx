'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCheck, RefreshCw, Save } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/result/toast';
import { ApiError, IdmsApi, type TextbookIntelligenceRun, type TextbookIntelligenceScope, type TextbookRegeneration } from '@/app/documents/_lib/idms-api';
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
import type { NewConceptFields } from './textbook-add-concept';
import type { NewTopicFields } from './textbook-add-topic';
import { TextbookCompletenessPanel } from './textbook-completeness-panel';
import { TextbookQualityPanel, type ReviewFocus } from './textbook-quality-panel';
import { IntelligenceActionsContext } from './textbook-intelligence-actions';
import { TextbookIntelligenceScopes } from './textbook-intelligence-scopes';
import { TextbookRegenerationPanel } from './textbook-regeneration-panel';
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
  // Where the "Go to item" buttons of the automatic checks point: the chapter and topic open, then the item is scrolled into view.
  const [focus, setFocus] = useState<ReviewFocus | null>(null);
  const [draft, setDraft] = useState<DraftChapter[]>([]);
  const [editingChapters, setEditingChapters] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'approve' | 'map' | 'generate' | null>(null);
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

  const [run, setRun] = useState<TextbookIntelligenceRun | null>(null);
  // The comparison from a regeneration that is waiting for a decision; nothing in it has been applied.
  const [regen, setRegen] = useState<TextbookRegeneration | null>(null);
  useEffect(() => {
    let stop = false;
    IdmsApi.getTextbookRegeneration(textbookId)
      .then((p) => {
        if (!stop) setRegen(p);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [textbookId]);
  const [runFinished, setRunFinished] = useState(0);
  const runActive = run?.status === 'queued' || run?.status === 'running';
  useEffect(() => {
    // The first look tells whether a run (started by extraction or earlier) is already going; then follow it while it is active.
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const next = await IdmsApi.getTextbookIntelligenceRun(textbookId);
        if (stop) return;
        setRun((prev) => {
          if ((prev?.status === 'queued' || prev?.status === 'running') && next.status !== 'queued' && next.status !== 'running') setRunFinished((n) => n + 1);
          return next.status === 'none' ? prev : next;
        });
        if (next.status === 'queued' || next.status === 'running') timer = setTimeout(() => void tick(), 3000);
      } catch {
        if (!stop) timer = setTimeout(() => void tick(), 8000);
      }
    };
    void tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [textbookId, runActive]);

  const edits = useMemo(() => (review ? buildReviewEdits(review.chapters, draft) : { chapters: [] }), [review, draft]);
  const dirtyChapterKeys = useMemo(() => new Set(edits.chapters.map((c) => c.key)), [edits]);
  const unmapped = useMemo(() => unmappedChapters(draft), [draft]);
  const badNames = useMemo(() => emptyNameKeys(draft), [draft]);
  const approval = useMemo(() => countApproved(draft), [draft]);
  const dirty = hasEdits(edits);
  // Unsaved edits are never dropped silently: closing the review asks first, and leaving the page shows the browser's own warning.
  const requestClose = useCallback(() => {
    if (dirty && !window.confirm('You have unsaved edits in this review. Close without saving them?')) return;
    onClose();
  }, [dirty, onClose]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    // A finished run wrote suggestions beside the review; show them unless the reviewer has unsaved edits (those are never overwritten).
    // With unsaved edits the next save or action reloads it; a reload now would discard them.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reload after the background run
    if (runFinished > 0 && !dirty) void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a finished run reloads
  }, [runFinished]);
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

  async function addConcept(chapterKey: string, topicKey: string, fields: NewConceptFields): Promise<boolean> {
    setBusy('generate');
    try {
      const res = await IdmsApi.addTextbookConcept(textbookId, {
        chapter_key: chapterKey,
        topic_key: topicKey,
        name: fields.name,
        description: fields.description || undefined,
        definition: fields.definition || undefined,
        evidence: fields.evidence || undefined,
      });
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      toast.success('Concept added', 'Review its details, add the Concept Intelligence items it needs, then approve it.');
      return true;
    } catch (e) {
      toast.error('Concept not added', e instanceof Error ? e.message : 'The concept could not be added.');
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function addTopic(chapterKey: string, fields: NewTopicFields): Promise<boolean> {
    setBusy('generate');
    try {
      const res = await IdmsApi.addTextbookTopic(textbookId, {
        chapter_key: chapterKey,
        name: fields.name,
        page: fields.page ? Number(fields.page) : undefined,
        evidence: fields.evidence || undefined,
      });
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      toast.success('Topic added', 'Add its concepts, then approve it.');
      return true;
    } catch (e) {
      toast.error('Topic not added', e instanceof Error ? e.message : 'The topic could not be added.');
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function confirmSuggested(scope: TextbookIntelligenceScope) {
    // Pending edits are saved first, so the server confirms against the review the reviewer is looking at.
    if (!(await save())) return;
    setBusy('generate');
    try {
      const res = await IdmsApi.confirmTextbookIntelligence(textbookId, scope);
      setReview(res.data);
      setDraft(res.data.chapters);
      syncEditingDefaults(res.data.chapters, true);
      toast.success('Suggested items confirmed', 'Nothing is stored until you approve and store.');
    } catch (e) {
      toast.error('Not confirmed', e instanceof Error ? e.message : 'The suggested items could not be confirmed.');
    } finally {
      setBusy(null);
    }
  }

  async function regenerate(scope: TextbookIntelligenceScope) {
    if (!(await save())) return;
    setBusy('generate');
    try {
      const res = await IdmsApi.regenerateTextbookIntelligence(textbookId, scope);
      setRegen(res.proposal);
      if (res.with_changes > 0) {
        toast.success('Comparison ready', `${res.added_items} new item(s) in ${res.with_changes} of ${res.checked} concept(s). Nothing was applied.`);
      } else {
        toast.success('Nothing new found', `${res.checked} concept(s) checked. Every existing item was kept.`);
      }
    } catch (e) {
      toast.error('Not regenerated', e instanceof Error ? e.message : 'The comparison could not be prepared. Nothing was changed.');
    } finally {
      setBusy(null);
    }
  }

  async function acceptRegeneration(accept: { concept_key: string; section?: string; ref?: string }[]) {
    setBusy('generate');
    try {
      const res = await IdmsApi.acceptTextbookRegeneration(textbookId, accept);
      setReview(res.review);
      setDraft(res.review.chapters);
      syncEditingDefaults(res.review.chapters, true);
      setRegen(await IdmsApi.getTextbookRegeneration(textbookId));
      onChanged();
      toast.success('Items accepted', `${res.accepted} item(s) need your review before they can be approved and stored.`);
    } catch (e) {
      toast.error('Not accepted', e instanceof Error ? e.message : 'The items could not be accepted. Nothing was changed.');
    } finally {
      setBusy(null);
    }
  }

  async function discardRegeneration(conceptKeys?: string[]) {
    setBusy('generate');
    try {
      setRegen(await IdmsApi.discardTextbookRegeneration(textbookId, conceptKeys));
    } catch (e) {
      toast.error('Not discarded', e instanceof Error ? e.message : 'The comparison could not be discarded.');
    } finally {
      setBusy(null);
    }
  }

  async function cancelRun() {
    try {
      setRun(await IdmsApi.cancelTextbookIntelligenceRun(textbookId));
    } catch (e) {
      toast.error('Not cancelled', e instanceof Error ? e.message : 'The generation could not be cancelled.');
    }
  }

  async function generateMissing(scope: TextbookIntelligenceScope & { retryFailed?: boolean }) {
    if (!review) return;
    if (!(await save())) return;
    try {
      // Queued and batched on the server: the review stays usable while it runs and this screen follows its progress.
      setRun(await IdmsApi.startTextbookIntelligenceRun(textbookId, scope));
    } catch (e) {
      toast.error('Generation not started', e instanceof Error ? e.message : 'The suggestions could not be generated. You can enter the missing items by hand.');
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
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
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

        {error && (
          <div className="flex flex-wrap items-center gap-2">
            <InlineMessage type="error" text={error} />
            {!review && !loading && (
              <Button variant="outline" onClick={() => void load(false)}>
                <RefreshCw className="size-4" /> Retry
              </Button>
            )}
          </div>
        )}
        {loading && !review && (
          <div className="space-y-2" aria-busy="true" aria-live="polite">
            <p className="text-xs text-slate-600">Loading the review. Nothing is re-extracted or regenerated while it opens.</p>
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
                  ? (review.chapter_options.length > 0
                    ? `${unmapped.join(', ')} is not mapped to a Course Master chapter. Choose one, or store it under its own chapter and map it later.`
                    : `The curriculum has no chapters yet, so ${unmapped.join(', ')} will be stored under its own chapter, created from the detected title. You can map it to a Course Master chapter later.`)
                  : `Not mapped to a curriculum chapter yet: ${unmapped.join(', ')}. They can still be stored under their own chapter and mapped later.`}
              />
            )}
            {review.quality && !approvalPlan && (
              <TextbookQualityPanel quality={review.quality} onFocus={(t) => setFocus({ ...t, nonce: Date.now() })} />
            )}
            {review.completeness && !approvalPlan && (
              <TextbookCompletenessPanel
                completeness={review.completeness}
                busy={busy === 'generate' || runActive}
                disabledReason={blocked ? 'Fix the highlighted names first; your edits are saved automatically before this runs.' : busy !== null ? 'Another action is running.' : null}
                unsavedNote={dirty ? 'You have unsaved edits. They are saved first when you use these buttons.' : null}
                onGenerate={(scope) => void generateMissing(scope)}
                onConfirm={(scope) => void confirmSuggested(scope)}
                run={run}
                onRetryFailed={() => void generateMissing({ retryFailed: true })}
              />
            )}
            {review.completeness && !approvalPlan && (
              <TextbookIntelligenceScopes
                chapters={draft}
                busy={busy === 'generate' || runActive}
                disabledReason={blocked ? 'Fix the highlighted names first; your edits are saved automatically before this runs.' : busy !== null ? 'Another action is running.' : null}
                onGenerate={(scope) => void generateMissing(scope)}
                onRegenerate={(scope) => void regenerate(scope)}
              />
            )}
            {regen && regen.concepts.length > 0 && !approvalPlan && (
              <TextbookRegenerationPanel
                proposal={regen}
                busy={busy === 'generate' || runActive}
                disabledReason={dirty ? 'Save your edits first, then accept items.' : busy !== null ? 'Another action is running.' : null}
                onAccept={(accept) => void acceptRegeneration(accept)}
                onDiscard={(keys) => void discardRegeneration(keys)}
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
                {approvalPlan.data.intelligence_pending.length > 0 && (
                  <div className="rounded border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-slate-800">
                    <p className="font-medium">
                      Stored now with {approvalPlan.data.intelligence_pending.length} concept{approvalPlan.data.intelligence_pending.length === 1 ? '' : 's'} still missing some Concept Intelligence sections.
                    </p>
                    <p className="mt-1 text-slate-600">
                      Only confirmed items are stored. The pending sections stay visible and can be generated and confirmed later; nothing here blocks storing.
                    </p>
                    <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs">
                      {approvalPlan.data.intelligence_pending.slice(0, 12).map((row) => (
                        <li key={`${row.chapter}:${row.topic}:${row.concept}`}>
                          {row.concept} ({row.populated}/{row.total}): pending {row.pending.slice(0, 5).map((p) => p.label).join(', ')}{row.pending.length > 5 ? `, and ${row.pending.length - 5} more` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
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
            <IntelligenceActionsContext.Provider
              value={{
                generate: (conceptKey) => void generateMissing({ conceptKeys: [conceptKey] }),
                cancel: () => void cancelRun(),
                run,
                regenerate: (conceptKey) => void regenerate({ conceptKeys: [conceptKey] }),
                busy: busy === 'generate' || runActive,
                disabledReason: blocked ? 'Fix the highlighted names first.' : busy !== null ? 'Another action is running.' : null,
              }}
            >
            <div className="space-y-2">
              {draft.map((ch) => (
                <TextbookReviewChapter
                  key={ch.key}
                  chapter={ch}
                  focus={focus}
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
                  onAddConcept={(topicKey, fields) => addConcept(ch.key, topicKey, fields)}
                  onAddTopic={(fields) => addTopic(ch.key, fields)}
                  addDisabledReason={dirty ? 'Save your edits first.' : busy !== null ? 'Another action is running.' : null}
                  onConcept={(ck, p) => { setApprovalPlan(null); setDraft((d) => patchConcept(d, ch.key, ck, p)); }}
                />
              ))}
            </div>
            </IntelligenceActionsContext.Provider>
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
                <Button disabled={busy !== null} onClick={() => void applyApproval()}>
                  {busy === 'approve' ? <Spinner size="sm" /> : null} Apply proposed changes
                </Button>
              </>
            )}
            <Button variant="outline" onClick={requestClose}>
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
                {/* Nothing left to store: hidden until a new approved change (an edit or confirmed intelligence) exists. */}
                {(review.textbook_status !== 'stored' || dirty) && (
                  <Button disabled={blocked || busy !== null} onClick={() => void approve(false)}>
                    {busy === 'approve' ? <Spinner size="sm" /> : null} Approve and store
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
