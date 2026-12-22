'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Languages, Loader2, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IdmsApi, type PdfExtractionPreview } from '../_lib/idms-api';
import { EXTRACTION_STATUS_BADGE, EXTRACTION_STATUS_LABEL, sanitizeExtractedText } from '../_lib/extraction-helpers';
import { toggleExpanded } from '../_lib/extraction-pages';
import { ExtractionPageList } from './extraction-page-list';
import { ExtractionPageView } from './extraction-page-view';

interface RawExtractionPreviewProps {
  documentId: number;
  versionNumber?: number;
  onOpenOriginal?: () => void;
  /** Jump to this page (set when a record's source page is clicked elsewhere). */
  focusPage?: number | null;
}

type View = 'pages' | 'markdown' | 'text';

const VIEWS: ReadonlyArray<readonly [View, string]> = [
  ['pages', 'Pages & tables'],
  ['markdown', 'Markdown'],
  ['text', 'Selected text'],
];

/**
 * The extracted-content viewer, shared by curriculum and textbook documents. The selected page lives here,
 * above the view switch, so it is the same page in all three views. Whole-document markdown and selected
 * text are deliberately never rendered.
 */
export function RawExtractionPreview({ documentId, versionNumber, onOpenOriginal, focusPage }: RawExtractionPreviewProps) {
  const [data, setData] = useState<PdfExtractionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('pages');
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [expandedPage, setExpandedPage] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    IdmsApi.getExtractionPreview(documentId, versionNumber)
      .then((res) => {
        if (!active) return;
        setData(res.data);
        setSelectedPage(null);
        setExpandedPage(null);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load raw extraction preview.');
        setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId, versionNumber]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the page picked in a parent screen
    if (focusPage) setSelectedPage(focusPage);
  }, [focusPage]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8 text-xs text-slate-500">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Loading raw extraction content…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
        {error || 'No extracted content is available yet.'}
      </div>
    );
  }

  const extStatus = data.extraction.status as keyof typeof EXTRACTION_STATUS_LABEL;
  const badgeClass = EXTRACTION_STATUS_BADGE[extStatus] ?? 'bg-slate-100 text-slate-700';
  const badgeLabel = EXTRACTION_STATUS_LABEL[extStatus] ?? data.extraction.status;
  const langs = Array.from(
    new Set([
      ...((data.quality?.languageGuess as string[] | undefined) ?? []),
      ...((data.ocr?.languages as string[] | undefined) ?? []),
    ]),
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Explicit boundary banner: raw extraction is not verified or approved curriculum */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            {data.integrity.fully_verified ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-700" />
            )}
            <div>
              <p className="font-semibold">
                Raw extracted content · Integrity: {data.integrity.level.replace(/_/g, ' ')}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                {data.integrity.note ||
                  'This is raw machine-extracted output (not approved curriculum content). Compare against the original PDF before approving.'}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>{badgeLabel}</span>
        </div>

        {onOpenOriginal && (
          <div className="mt-2 flex justify-end">
            <Button size="sm" variant="outline" className="h-7 bg-white text-[11px]" onClick={onOpenOriginal}>
              <Eye className="mr-1 size-3" />
              View original PDF
            </Button>
          </div>
        )}
      </div>

      {/* Metadata & language summary */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Pages</span>
          <p className="font-medium text-slate-800">
            {String((data.stats?.processedPages as number | undefined) ?? data.pages.length)} /{' '}
            {String((data.stats?.totalPages as number | undefined) ?? data.pages.length)}
            {data.integrity.not_processed.length > 0 && ` (${data.integrity.not_processed.length} unprocessed)`}
          </p>
        </div>
        <div>
          <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Languages className="size-3" /> Detected languages
          </span>
          <p className="font-medium text-slate-800">{langs.length > 0 ? langs.join(', ') : 'Auto / undetermined'}</p>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Tables and links</span>
          <p className="font-medium text-slate-800">
            {String((data.stats?.tables as number | undefined) ?? 0)} tables · {data.logical_tables.length} logical ·{' '}
            {data.paragraph_links.length} paragraph links
          </p>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Review regions</span>
          <p className="font-medium text-slate-800">
            {data.integrity.review_regions.length} regions · {data.integrity.unresolved.length} unresolved
          </p>
        </div>
      </div>

      {data.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-white p-2.5">
          <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800">
            <AlertTriangle className="size-3.5" /> Extraction warnings ({data.warnings.length})
          </p>
          <ul className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-slate-700">
            {data.warnings.slice(0, 12).map((w, idx) => (
              <li key={idx}>
                {w.page ? <span className="font-semibold">[p.{w.page}] </span> : null}
                {sanitizeExtractedText(w.message || w.code || '')}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Extraction view">
        {VIEWS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={view === k}
            onClick={() => setView(k)}
            className={`flex-1 rounded px-2 py-1 text-[11px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${
              view === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'pages' ? (
        <ExtractionPageList
          pages={data.pages}
          selectedPage={selectedPage}
          expandedPage={expandedPage}
          onToggle={(n) => {
            setSelectedPage(n);
            setExpandedPage((cur) => toggleExpanded(cur, n));
          }}
        />
      ) : (
        <ExtractionPageView
          pages={data.pages}
          selectedPage={selectedPage}
          kind={view === 'markdown' ? 'markdown' : 'text'}
          onSelectPage={setSelectedPage}
        />
      )}
    </div>
  );
}
