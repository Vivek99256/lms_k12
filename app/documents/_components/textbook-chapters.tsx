'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Skeleton } from '@/components/ui/skeleton';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import { CHAPTER_STORAGE_BADGE, CHAPTER_STORAGE_LABEL, MAPPING_LABEL, treeTotals, type ReviewChapter, type StoredTree, type TextbookReview, type TextbookRow } from '../_lib/textbook-helpers';
import { storedChapterFor, treeFromReviewChapter, treeFromStoredChapter } from '../_lib/textbook-tree';
import { CoverageCounts, SummaryCounts } from './textbook-coverage';
import { TopicTree } from './textbook-tree-nodes';

/** Links to the curriculum's learning outcomes and competencies. Suggestions were not stored; a person decides. */
function OutcomeLinks({ chapter }: { chapter: StoredTree['chapters'][number] }) {
  if (chapter.outcomes.length === 0 && chapter.outcome_suggestions.length === 0) {
    return <p className="text-[11px] text-slate-500">No concept was linked to a curriculum outcome or competency.</p>;
  }
  return (
    <div className="space-y-2 text-[11px]">
      {chapter.outcomes.length > 0 && (
        <div>
          <p className="font-medium text-slate-700">Linked to the curriculum ({chapter.outcomes.length})</p>
          <ul className="mt-1 space-y-0.5 text-slate-600">
            {chapter.outcomes.map((o) => (
              <li key={`${o.concept_id}-${o.code}`}>
                {o.concept} <span aria-hidden="true">→</span> <span className="font-mono">{o.code}</span> ({o.type === 'competency' ? 'competency' : 'learning outcome'}
                {o.score !== null ? `, match ${o.score.toFixed(2)}` : ''})
              </li>
            ))}
          </ul>
        </div>
      )}
      {chapter.outcome_suggestions.length > 0 && (
        <div>
          <p className="font-medium text-slate-700">Possible links for review, not stored ({chapter.outcome_suggestions.length})</p>
          <ul className="mt-1 space-y-0.5 text-slate-500">
            {chapter.outcome_suggestions.slice(0, 12).map((o) => (
              <li key={`${o.concept_id}-${o.outcome_code}`}>
                {o.concept} <span aria-hidden="true">→</span> <span className="font-mono">{o.outcome_code}</span> (match {o.score.toFixed(2)})
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ChapterNode({ chapter, stored }: { chapter: ReviewChapter; stored: StoredTree['chapters'][number] | null }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  const storageStatus = chapter.skip
    ? 'skipped'
    : (chapter.coverage.storage_status ?? (stored !== null ? 'stored' : 'not_stored'));
  const isStored = stored !== null || storageStatus === 'stored' || storageStatus === 'partially_stored';
  const isPartiallyStored = storageStatus === 'partially_stored';
  // While a review has pending changes or partially stored chapters still hold unstored extracted concepts/topics,
  // show the extraction hierarchy (including descriptions and 18-section Concept Intelligence) alongside the stored snapshot.
  const hasPendingChanges = (chapter.coverage.pending_updates ?? 0) > 0;
  const topics = !stored || hasPendingChanges || isPartiallyStored ? treeFromReviewChapter(chapter) : treeFromStoredChapter(stored);
  return (
    <li className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <Chevron className="size-4 text-slate-500" aria-hidden="true" />
        <span className="text-sm font-medium text-slate-900">
          {chapter.printed_number ? `${chapter.printed_number}. ` : ''}
          {chapter.name}
        </span>
        <span className="ml-auto flex gap-1.5 text-[10px] font-medium">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">Extraction: {chapter.skip ? MAPPING_LABEL.skipped : MAPPING_LABEL[chapter.mapping.status]}</span>
          <span className={`rounded px-1.5 py-0.5 ${CHAPTER_STORAGE_BADGE[storageStatus]}`}>
            Storage: {CHAPTER_STORAGE_LABEL[storageStatus]}
          </span>
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          <CoverageCounts coverage={chapter.coverage} database={chapter.database} />
          <p className="text-[11px] font-medium text-slate-500">
            {isPartiallyStored
              ? 'Partially stored — showing extracted topics and concepts waiting to be stored'
              : (isStored ? 'Stored in the database' : 'Extracted from the textbook, not stored yet')}
            {stored
              ? ` · ${stored.topics + stored.subtopics} topics, ${stored.concepts} concepts in the chapter (this textbook stored ${stored.textbook_topics} topics, ${stored.textbook_concepts} concepts)`
              : ''}
          </p>
          <TopicTree topics={topics} />
          {stored && <OutcomeLinks chapter={stored} />}
        </div>
      )}
    </li>
  );
}

/** Textbook > chapter > topic > concept (older stored books may still show a sub level). Loaded when opened; every number comes from the API. */
export function TextbookChapters({ textbook }: { textbook: TextbookRow }) {
  const [review, setReview] = useState<TextbookReview | null>(null);
  const [tree, setTree] = useState<StoredTree | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ready =
    textbook.stage === 'ready_for_review' ||
    textbook.stage === 'partially_stored' ||
    textbook.stage === 'changes_pending' ||
    textbook.stage === 'fully_stored' ||
    textbook.stage === 'completed';
  const hasStored =
    textbook.stage === 'partially_stored' ||
    textbook.stage === 'changes_pending' ||
    textbook.stage === 'fully_stored' ||
    textbook.stage === 'completed';
  const refreshKey = `${textbook.id}:${textbook.stage}:${textbook.summary?.stored_topics ?? ''}:${textbook.summary?.stored_concepts ?? ''}:${textbook.summary?.approved_topics ?? ''}:${textbook.summary?.approved_concepts ?? ''}:${textbook.summary?.pending_updates ?? ''}:${textbook.extraction?.updated_at ?? ''}`;

  // A slow server can take longer than the list's refresh interval. A response is applied even if a newer request has started
  // meanwhile (the newest one to finish wins), so the skeleton never stays up because every request was superseded.
  const latestApplied = useRef(0);
  const issued = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const seq = ++issued.current;
    Promise.all([IdmsApi.getTextbookReview(textbook.id), hasStored ? IdmsApi.getTextbookTree(textbook.id) : Promise.resolve(null)])
      .then(([r, t]) => {
        if (seq < latestApplied.current) return;
        latestApplied.current = seq;
        setReview(r.data);
        setTree(t ? t.data : null);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        if (seq < latestApplied.current) return;
        setError(e instanceof Error ? e.message : 'The chapters could not be loaded.');
        setLoading(false);
      });
  }, [textbook.id, ready, hasStored, refreshKey]);

  if (!ready) {
    return <p className="text-xs text-slate-600">Chapters appear here once the textbook has been read and is ready for review.</p>;
  }
  if (loading) return <Skeleton className="h-16 w-full" />;
  if (error) return <InlineMessage type="error" text={error} />;
  if (!review) return null;

  const totals = tree ? treeTotals(tree) : null;
  return (
    <div className="space-y-3">
      <SummaryCounts summary={review.totals} />
      {totals && (
        <p className="text-[11px] text-slate-600">
          In the database now: {totals.chapters} chapters, {totals.topics} topics, {totals.concepts} concepts.
        </p>
      )}
      <ul className="space-y-1.5" aria-label="Textbook chapters">
        {review.chapters.map((ch) => (
          <ChapterNode key={ch.key} chapter={ch} stored={tree ? storedChapterFor(ch, tree.chapters) : null} />
        ))}
      </ul>
    </div>
  );
}
