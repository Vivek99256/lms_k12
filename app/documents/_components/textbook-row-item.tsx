'use client';

import { useEffect, useState } from 'react';
import { BookOpenCheck, ChevronDown, ChevronRight, Download, Eye, FileSearch, History, RefreshCcw, RotateCcw, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/result/toast';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import { formatBytes } from '@/app/documents/_lib/curriculum-helpers';
import { formatShortDateTime } from '@/app/documents/_lib/extraction-helpers';
import {
  TEXTBOOK_STAGE_BADGE,
  TEXTBOOK_STAGE_LABEL,
  canCancelTextbook,
  canReviewTextbook,
  isTextbookBusy,
  stalledMinutes,
  textbookProgressText,
  textbookRetryKind,
  type TextbookRow,
} from '@/app/documents/_lib/textbook-helpers';
import { TextbookChapters } from './textbook-chapters';
import { TextbookBatchProgress } from './textbook-batch-progress';
import { TextbookFreshDialog, TextbookVersionsDialog } from './textbook-versions';

type Action = 'retry' | 'rebuild' | 'cancel' | 'download' | 'preview';

/** Current time, refreshed every 30 s while `active`; null until the first tick so the server and client render alike. */
function useClock(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

export function TextbookRowItem({
  row,
  onViewExtraction,
  onReview,
  onChanged,
}: {
  row: TextbookRow;
  onViewExtraction: (documentId: number) => void;
  onReview: (documentId: number) => void;
  onChanged: () => void;
}) {
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [freshOpen, setFreshOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const busy = isTextbookBusy(row.stage);
  const nowMs = useClock(busy);
  const stalled = nowMs === null ? null : stalledMinutes(row, nowMs);
  const progress = textbookProgressText(row);
  const retryKind = textbookRetryKind(row);
  const Chevron = chaptersOpen ? ChevronDown : ChevronRight;

  async function run(action: Action) {
    setPending(action);
    try {
      if (action === 'rebuild') {
        await IdmsApi.rebuildTextbook(row.id);
        toast.success('Textbook queued', 'Topics and concepts will be read again from the saved extraction. Nothing is stored until you approve.');
        onChanged();
      } else if (action === 'retry') {
        await IdmsApi.retryExtraction(row.id);
        toast.success('Textbook queued', 'It will be read again in the background.');
        onChanged();
      } else if (action === 'cancel') {
        await IdmsApi.cancelExtraction(row.id);
        toast.success('Cancelled', 'Reading the textbook was stopped.');
        onChanged();
      } else if (action === 'download') {
        window.open((await IdmsApi.getDownloadUrl(row.id)).download_url, '_blank');
      } else {
        window.open((await IdmsApi.getPreviewUrl(row.id)).preview_url, '_blank');
      }
    } catch (e) {
      toast.error('That did not work', e instanceof Error ? e.message : undefined);
    } finally {
      setPending(null);
    }
  }

  const spin = (a: Action, icon: React.ReactNode) => (pending === a ? <Spinner size="sm" /> : icon);

  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900" title={row.file_name}>{row.title}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatBytes(row.size)} · uploaded {formatShortDateTime(row.uploaded_at)} · <span className="font-mono">DOC-{row.id}</span>
            {row.target?.standard_name ? ` · ${row.target.standard_name}` : ''}
            {row.target?.subject_name ? ` · ${row.target.subject_name}` : ''}
            {row.target?.syear ? ` · ${row.target.syear}` : ''}
          </p>
        </div>
        <div className="text-right">
          <span className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${TEXTBOOK_STAGE_BADGE[row.stage]}`}>
            Textbook: {TEXTBOOK_STAGE_LABEL[row.stage]}
          </span>
          {progress && <p className="mt-1 text-xs text-slate-500">{progress}</p>}
        </div>
      </div>

      {stalled !== null && (
        <p className="mt-2 text-xs text-amber-800" role="status">
          No progress for {stalled} min. If the reading job stopped, cancel it and retry.
        </p>
      )}
      {busy && row.progress_percent !== null && <Progress className="mt-2" value={row.progress_percent} aria-label="Textbook progress" />}
      {row.extraction?.batch && (busy || row.stage === 'failed') && <TextbookBatchProgress batch={row.extraction.batch} failed={row.stage === 'failed'} />}
      {row.stage === 'failed' && row.error && <p className="mt-2 text-xs text-red-700">{row.error}</p>}

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" onClick={() => onViewExtraction(row.id)}>
          <FileSearch className="size-3.5" /> View extraction
        </Button>
        {row.can_download && (
          <>
            <Button variant="outline" size="sm" disabled={pending !== null} onClick={() => void run('download')}>
              {spin('download', <Download className="size-3.5" />)} Download
            </Button>
            <Button variant="outline" size="sm" disabled={pending !== null} onClick={() => void run('preview')}>
              {spin('preview', <Eye className="size-3.5" />)} Preview
            </Button>
          </>
        )}
        {retryKind && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending !== null}
            onClick={() => (retryKind === 'review' ? onReview(row.id) : void run(retryKind === 'rebuild' ? 'rebuild' : 'retry'))}
          >
            {spin(retryKind === 'rebuild' ? 'rebuild' : 'retry', <RotateCcw className="size-3.5" />)}{' '}
            {retryKind === 'review' ? 'Retry storing' : retryKind === 'rebuild' ? 'Read topics again' : 'Retry'}
          </Button>
        )}
        {row.can_rebuild && !retryKind && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending !== null}
            title="Read topics and concepts again from the saved extraction with the current rules. Your edits and approvals are kept, and nothing in the database changes until you approve again."
            onClick={() => void run('rebuild')}
          >
            {spin('rebuild', <RotateCcw className="size-3.5" />)} Read topics again
          </Button>
        )}
        {row.can_fresh && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending !== null}
            title="Read the original PDF again from the start as a new version. The earlier version is kept; nothing is carried over from it."
            onClick={() => setFreshOpen(true)}
          >
            <RefreshCcw className="size-3.5" aria-hidden="true" /> Fresh re-extraction
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => setVersionsOpen(true)} title="Open earlier readings of this textbook, read only">
          <History className="size-3.5" aria-hidden="true" /> Versions
        </Button>
        {canCancelTextbook(row) && (
          <Button variant="outline" size="sm" disabled={pending !== null} onClick={() => void run('cancel')}>
            {spin('cancel', <XCircle className="size-3.5" />)} Cancel
          </Button>
        )}
        {canReviewTextbook(row) && (
          <Button size="sm" onClick={() => onReview(row.id)}>
            <BookOpenCheck className="size-3.5" />{' '}
            {row.stage === 'partially_stored'
              ? 'Continue review'
              : row.stage === 'changes_pending'
                ? 'Review and update'
                : row.stage === 'fully_stored' || row.stage === 'completed'
                  ? 'Review and edit'
                  : 'Review and approve'}
          </Button>
        )}
      </div>

      <TextbookFreshDialog
        textbookId={row.id}
        title={row.title}
        open={freshOpen}
        onClose={() => setFreshOpen(false)}
        onStarted={(message) => {
          toast.success('Fresh re-extraction queued', message);
          onChanged();
        }}
      />
      <TextbookVersionsDialog textbookId={row.id} title={row.title} open={versionsOpen} onClose={() => setVersionsOpen(false)} />

      <button
        type="button"
        aria-expanded={chaptersOpen}
        onClick={() => setChaptersOpen((v) => !v)}
        className="mt-2 flex items-center gap-1 rounded text-xs font-medium text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <Chevron className="size-3.5" aria-hidden="true" /> Chapters
      </button>
      {chaptersOpen && (
        <div className="mt-2">
          <TextbookChapters textbook={row} />
        </div>
      )}
    </li>
  );
}
