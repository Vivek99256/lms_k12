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
import { approveValidated, countApproved, emptyNameKeys, patchChapter, patchConcept, patchSubtopic, patchTopic } from '@/app/documents/_lib/textbook-draft';
import { buildReviewEdits, hasEdits, unmappedChapters, type DraftChapter, type TextbookReview } from '@/app/documents/_lib/textbook-helpers';
import { SummaryCounts } from './textbook-coverage';
import { TextbookReviewChapter } from './textbook-review-chapter';

/**
 * Review of the chapters, topics and concepts read from a textbook, and approval. Saving sends only what the
 * reviewer changed; the server validates again and answers with the review as it now stands.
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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'approve' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chapterErrors, setChapterErrors] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await IdmsApi.getTextbookReview(textbookId);
      setReview(res.data);
      setDraft(res.data.chapters);
      setError(null);
      setChapterErrors({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The review could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [textbookId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open
    void load();
  }, [load]);

  const readOnly = review?.read_only ?? true;
  const edits = useMemo(() => (review ? buildReviewEdits(review.chapters, draft) : { chapters: [] }), [review, draft]);
  const unmapped = useMemo(() => unmappedChapters(draft), [draft]);
  const badNames = useMemo(() => emptyNameKeys(draft), [draft]);
  const approval = useMemo(() => countApproved(draft), [draft]);
  const dirty = hasEdits(edits);
  const blocked = badNames.size > 0;

  async function save(): Promise<boolean> {
    if (!review || !dirty) return true;
    setBusy('save');
    try {
      const res = await IdmsApi.saveTextbookReview(textbookId, edits);
      setReview(res.data);
      setDraft(res.data.chapters);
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

  async function approve(allValidated: boolean) {
    if (!(await save())) return;
    setBusy('approve');
    try {
      const res = await IdmsApi.approveTextbook(textbookId, { approve_all_validated: allValidated });
      toast.success('Textbook stored', res.message ?? 'The approved topics and concepts are in the database.');
      onChanged();
      await load();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The textbook could not be stored.';
      setError(message);
      setChapterErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      toast.error('Textbook not stored', message);
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{readOnly && review ? 'Stored textbook' : 'Review textbook'}</DialogTitle>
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
            {readOnly && <InlineMessage type="info" text="This textbook is stored. The review is read-only." />}
            <SummaryCounts summary={review.totals} />
            {!readOnly && unmapped.length > 0 && (
              <InlineMessage
                type="error"
                text={`Approving is off until every chapter is matched or skipped. Not matched: ${unmapped.join(', ')}.`}
              />
            )}
            <div className="space-y-2">
              {draft.map((ch) => (
                <TextbookReviewChapter
                  key={ch.key}
                  chapter={ch}
                  options={review.chapter_options}
                  readOnly={readOnly}
                  badNames={badNames}
                  errors={chapterErrors[ch.key] ?? []}
                  onChapter={(p) => setDraft((d) => patchChapter(d, ch.key, p))}
                  onTopic={(tk, p) => setDraft((d) => patchTopic(d, ch.key, tk, p))}
                  onSubtopic={(tk, sk, p) => setDraft((d) => patchSubtopic(d, ch.key, tk, sk, p))}
                  onConcept={(ck, p) => setDraft((d) => patchConcept(d, ch.key, ck, p))}
                />
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <p className="text-xs text-slate-600" aria-live="polite">
            {!readOnly && review ? `${approval.approved} of ${approval.total} included concepts approved${dirty ? ' · unsaved edits' : ''}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={onClose}>
              {readOnly ? 'Close' : 'Cancel'}
            </Button>
            {!readOnly && review && (
              <>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  title="Sets Approved on every included item that does not need review, so you can check before storing"
                  onClick={() => setDraft((d) => approveValidated(d))}
                >
                  <CheckCheck className="size-4" /> Mark validated items approved
                </Button>
                <Button variant="outline" disabled={!dirty || blocked || busy !== null} onClick={() => void save()}>
                  {busy === 'save' ? <Spinner size="sm" /> : <Save className="size-4" />} Save edits
                </Button>
                <Button
                  variant="outline"
                  disabled={blocked || unmapped.length > 0 || busy !== null}
                  title={unmapped.length > 0 ? 'Match or skip every chapter first' : 'Saves your edits, approves every included item that does not need review, and stores them'}
                  onClick={() => void approve(true)}
                >
                  Approve all validated items
                </Button>
                <Button disabled={blocked || unmapped.length > 0 || busy !== null} onClick={() => void approve(false)}>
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
