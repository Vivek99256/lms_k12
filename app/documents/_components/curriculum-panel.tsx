'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BookOpenCheck, FileSearch, ListChecks, Loader2, RotateCcw } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { CurriculumReviewDialog } from '@/app/documents/_components/curriculum-review-dialog';
import { ExtractionWorkerBanner } from '@/app/documents/_components/extraction-worker-banner';
import { StandaloneTextbookSection, TextbookSection } from '@/app/documents/_components/textbook-section';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import {
  CURRICULUM_STAGE_BADGE,
  CURRICULUM_STAGE_LABEL,
  canReviewCurriculum,
  listCountText,
  formatBytes,
  isCurriculumBusy,
  progressText,
  hasStoredCurriculum,
  retryKind,
  type CurriculumRow,
} from '@/app/documents/_lib/curriculum-helpers';
import { formatShortDateTime } from '@/app/documents/_lib/extraction-helpers';

/**
 * The Curriculum tab. Every number on it comes from the server's extraction and storage results
 * (document_pdf_extractions and what approval actually wrote); where the server has none yet the
 * cell shows a dash, never an invented figure. The list refreshes itself while any document is busy.
 */
export function CurriculumPanel({
  onViewExtraction,
  reloadToken,
}: {
  onViewExtraction: (documentId: number) => void;
  reloadToken: number;
}) {
  const [rows, setRows] = useState<CurriculumRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const alive = useRef(true);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await IdmsApi.listCurriculum();
      if (!alive.current) return;
      setRows(res.data);
      setMigrationPending(Boolean(res.migration_pending));
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'The curriculum list could not be loaded.');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount and after an upload
    void load();
    return () => {
      alive.current = false;
    };
  }, [load, reloadToken]);

  // Quick polling while something is being worked on; a slow one otherwise so a PDF detected as a curriculum
  // after upload still shows up without a manual refresh.
  const busy = rows.some((r) => isCurriculumBusy(r.stage));
  useEffect(() => {
    const timer = setInterval(() => void load(true), busy ? 4000 : 20000);
    return () => clearInterval(timer);
  }, [busy, load]);

  async function retry(row: CurriculumRow) {
    const kind = retryKind(row);
    if (kind === 'storing') {
      setReviewId(row.id);
      return;
    }
    setRetrying(row.id);
    try {
      await IdmsApi.retryExtraction(row.id);
      toast.success('Extraction queued', 'The document will be read again in the background.');
      await load(true);
    } catch (e) {
      toast.error('Retry failed', e instanceof Error ? e.message : 'The extraction could not be retried.');
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-slate-950">Curriculum documents</h2>
          <p className="mt-1 text-xs text-slate-600">
            Curriculum PDFs are read in the background. Review the curricular goals, learning outcomes and instructional hours, then approve to store them. Chapters, topics and concepts come from the textbook, not from this document.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
          Refresh
        </Button>
      </div>

      <div className="border-b border-slate-200 px-4 py-3">
        <ExtractionWorkerBanner alwaysShow hasQueued={rows.some((r) => r.extraction?.status === 'queued' || r.extraction?.status === 'processing')} onStarted={() => void load(true)} />
      </div>

      {migrationPending && (
        <div className="px-4 pt-3">
          <InlineMessage
            type="error"
            text="Extraction tracking is not set up on the server yet (the document_pdf_extractions table is missing), so progress and curriculum counts cannot be shown."
          />
        </div>
      )}
      {error && (
        <div className="px-4 pt-3">
          <InlineMessage type="error" text={error} />
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="flex items-center gap-2 px-4 py-8 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading curriculum documents
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">
          No curriculum documents yet. Upload a curriculum PDF and choose the type Curriculum; it appears here.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-2">Document</th>
                <th className="px-3 py-2">Standard and subject</th>
                <th className="px-3 py-2">Year</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Goals</th>
                <th className="px-3 py-2 text-right">Competencies</th>
                <th className="px-3 py-2 text-right">Outcomes</th>
                <th className="px-3 py-2 text-right">Themes</th>
                <th className="px-3 py-2 text-right">Hours</th>
                <th className="px-3 py-2 text-right">Pending</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => {
                const kind = retryKind(row);
                const progress = progressText(row);
                return (
                  <Fragment key={row.id}>
                  <tr className="align-top">
                    <td className="max-w-[280px] px-4 py-3">
                      <p className="truncate font-medium text-slate-900" title={row.file_name}>
                        {row.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatBytes(row.size)} · uploaded {formatShortDateTime(row.uploaded_at)}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">DOC-{row.id}</p>
                      {row.duplicate_of !== null && (
                        <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">
                          <AlertTriangle className="size-3" /> Same file as DOC-{row.duplicate_of}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      <p>{row.standard !== null && row.standard !== '' ? `Standard ${row.standard}` : '–'}</p>
                      <p className="text-xs text-slate-500">{row.subject ?? '–'}</p>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{row.academic_year ?? '–'}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${CURRICULUM_STAGE_BADGE[row.stage]}`}>
                        {CURRICULUM_STAGE_LABEL[row.stage]}
                      </span>
                      {progress && <p className="mt-1 text-xs text-slate-500">{progress}</p>}
                      {row.stage === 'failed' && row.error && (
                        <p className="mt-1 max-w-[220px] text-xs text-red-700">{row.error}</p>
                      )}
                      {hasStoredCurriculum(row) && row.textbook && row.textbook !== 'available' && (
                        <p className="mt-1 text-xs text-slate-500">
                          Textbook topics and concepts: {row.textbook === 'pending' ? 'pending' : 'partly available'}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.goals)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.competencies ?? null)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.outcomes)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.themes)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.hours)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{listCountText(row.curriculum.pending)}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => onViewExtraction(row.id)}>
                          <FileSearch className="size-3.5" /> View extraction
                        </Button>
                        {row.curriculum.goals !== null && (
                          <Button variant="outline" size="sm" onClick={() => setReviewId(row.id)}>
                            <ListChecks className="size-3.5" /> Review curriculum data
                          </Button>
                        )}
                        {canReviewCurriculum(row) && !hasStoredCurriculum(row) && (
                          <Button size="sm" onClick={() => setReviewId(row.id)}>
                            <BookOpenCheck className="size-3.5" /> Review and approve
                          </Button>
                        )}
                        {kind && (
                          <Button variant="outline" size="sm" disabled={retrying === row.id} onClick={() => void retry(row)}>
                            {retrying === row.id ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                            {kind === 'storing' ? 'Retry storing' : 'Retry extraction'}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {hasStoredCurriculum(row) && (
                    <tr>
                      <td colSpan={10} className="p-0">
                        <TextbookSection curriculum={row} onViewExtraction={onViewExtraction} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {reviewId !== null && rows.some((r) => r.id === reviewId) && (
        <CurriculumReviewDialog
          row={rows.find((r) => r.id === reviewId) as CurriculumRow}
          onClose={() => setReviewId(null)}
          onStored={() => void load(true)}
        />
      )}
      </section>
      <StandaloneTextbookSection onViewExtraction={onViewExtraction} reloadToken={reloadToken} />
    </div>
  );
}
