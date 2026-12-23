'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Upload } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import type { CurriculumRow } from '@/app/documents/_lib/curriculum-helpers';
import type { TextbookLimits } from '@/app/documents/_lib/textbook-schemas';
import { isTextbookBusy, type TextbookRow } from '@/app/documents/_lib/textbook-helpers';
import { TextbookReviewDialog } from './textbook-review-dialog';
import { TextbookRowItem } from './textbook-row-item';
import { TextbookUploadDialog } from './textbook-upload-dialog';
import { ExtractionWorkerBanner } from './extraction-worker-banner';

/**
 * Textbooks of one stored curriculum. The curriculum status and each textbook status are shown apart, because
 * a stored curriculum says nothing about whether its textbooks have been read or stored.
 */
export function TextbookSection({
  curriculum,
  onViewExtraction,
}: {
  curriculum: CurriculumRow;
  onViewExtraction: (documentId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<TextbookRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [limits, setLimits] = useState<TextbookLimits | null>(null);
  const [chapters, setChapters] = useState<Array<{ id: number; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await IdmsApi.listTextbooks(curriculum.id);
      if (!alive.current) return;
      setRows(res.data);
      setMigrationPending(res.migrationPending);
      setLimits(res.limits);
      setChapters(res.chapters);
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'The textbooks could not be loaded.');
    }
  }, [curriculum.id]);

  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch for the count shown on the header
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  // Fast while a textbook is being worked on, slow while the section is open, none when it is closed and idle.
  const busy = (rows ?? []).some((r) => isTextbookBusy(r.stage));
  useEffect(() => {
    if (!busy && !open) return;
    const timer = setInterval(() => void load(), busy ? 4000 : 20000);
    return () => clearInterval(timer);
  }, [busy, open, load]);

  const Chevron = open ? ChevronDown : ChevronRight;
  const reviewRow = rows?.find((r) => r.id === reviewId);

  return (
    <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 rounded text-sm font-medium text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <Chevron className="size-4" aria-hidden="true" />
          <BookOpen className="size-4 text-slate-500" aria-hidden="true" />
          Textbooks for {curriculum.title}
          <span className="rounded bg-white px-1.5 py-0.5 text-xs font-normal text-slate-600">{rows === null ? '–' : rows.length}</span>
        </button>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-600">Curriculum: Stored</span>
          {!migrationPending && (
            <Button size="sm" onClick={() => setUploading(true)}>
              <Upload className="size-3.5" /> Upload textbook
            </Button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-3">
          {migrationPending && (
            <InlineMessage type="info" text="Textbook extraction is not enabled on the server yet. Uploading is unavailable until it is." />
          )}
          {busy && <ExtractionWorkerBanner hasQueued={busy} onStarted={() => void load()} />}
          {error && <InlineMessage type="error" text={error} />}
          {rows === null && !error && <Skeleton className="h-16 w-full" />}
          {rows !== null && rows.length === 0 && (
            <p className="text-xs text-slate-600">No textbooks yet. Upload the textbook PDF for this curriculum; it is read in the background.</p>
          )}
          {rows !== null && rows.length > 0 && (
            <ul className="space-y-2" aria-label="Textbooks">
              {rows.map((r) => (
                <TextbookRowItem key={r.id} row={r} onViewExtraction={onViewExtraction} onReview={setReviewId} onChanged={() => void load()} />
              ))}
            </ul>
          )}
        </div>
      )}

      {uploading && <TextbookUploadDialog curriculum={curriculum} limits={limits} chapters={chapters} onClose={() => setUploading(false)} onUploaded={() => {
          setOpen(true);
          void load();
        }} />}
      {reviewId !== null && (
        <TextbookReviewDialog textbookId={reviewId} title={reviewRow?.title} onClose={() => setReviewId(null)} onChanged={() => void load()} />
      )}
    </div>
  );
}

/**
 * Textbooks uploaded directly (single-chapter or full books) without a curriculum PDF first.
 * Reuses the exact same review, Concept Intelligence, approval, and Course Master storage flow.
 */
export function StandaloneTextbookSection({
  onViewExtraction,
  reloadToken = 0,
}: {
  onViewExtraction: (documentId: number) => void;
  reloadToken?: number;
}) {
  const [rows, setRows] = useState<TextbookRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [limits, setLimits] = useState<TextbookLimits | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await IdmsApi.listStandaloneTextbooks();
      if (!alive.current) return;
      setRows(res.data);
      setMigrationPending(res.migrationPending);
      setLimits(res.limits);
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'The textbooks could not be loaded.');
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reload standalone textbooks on mount and after upload
    void load();
    return () => {
      alive.current = false;
    };
  }, [load, reloadToken]);

  const busy = (rows ?? []).some((r) => isTextbookBusy(r.stage));
  useEffect(() => {
    const timer = setInterval(() => void load(), busy ? 4000 : 20000);
    return () => clearInterval(timer);
  }, [busy, load]);

  const reviewRow = rows?.find((r) => r.id === reviewId);

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-950">
            <BookOpen className="size-4 text-slate-500" aria-hidden="true" />
            Direct textbooks &amp; single-chapter PDFs
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-600">
              {rows === null ? '–' : rows.length}
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Upload a full textbook or a single chapter PDF even without a stored curriculum document. Topics, concepts and 18-section Concept Intelligence are extracted offline for review and Course Master storage.
          </p>
        </div>
        {!migrationPending && (
          <Button size="sm" onClick={() => setUploading(true)}>
            <Upload className="size-3.5" /> Upload textbook
          </Button>
        )}
      </div>

      <div className="p-4 space-y-3">
        <ExtractionWorkerBanner hasQueued={busy} onStarted={() => void load()} />
        {error && <InlineMessage type="error" text={error} />}
        {rows === null && !error && <Skeleton className="h-16 w-full" />}
        {rows !== null && rows.length === 0 && (
          <p className="text-xs text-slate-500">
            No direct textbooks yet. Upload a textbook PDF (1 chapter or full book) from here or via Upload documents (type: Textbook).
          </p>
        )}
        {rows !== null && rows.length > 0 && (
          <ul className="space-y-2" aria-label="Direct textbooks">
            {rows.map((r) => (
              <TextbookRowItem key={r.id} row={r} onViewExtraction={onViewExtraction} onReview={setReviewId} onChanged={() => void load()} />
            ))}
          </ul>
        )}
      </div>

      {uploading && (
        <TextbookUploadDialog
          limits={limits}
          chapters={[]}
          onClose={() => setUploading(false)}
          onUploaded={() => void load()}
        />
      )}
      {reviewId !== null && (
        <TextbookReviewDialog textbookId={reviewId} title={reviewRow?.title} onClose={() => setReviewId(null)} onChanged={() => void load()} />
      )}
    </section>
  );
}
