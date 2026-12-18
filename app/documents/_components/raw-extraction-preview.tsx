'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileText, Languages, Loader2, ShieldAlert, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IdmsApi, type PdfExtractionPreview } from '../_lib/idms-api';
import { EXTRACTION_STATUS_BADGE, EXTRACTION_STATUS_LABEL, sanitizeExtractedText } from '../_lib/extraction-helpers';

interface RawExtractionPreviewProps {
  documentId: number;
  versionNumber?: number;
  onOpenOriginal?: () => void;
}

export function RawExtractionPreview({ documentId, versionNumber, onOpenOriginal }: RawExtractionPreviewProps) {
  const [data, setData] = useState<PdfExtractionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'pages' | 'markdown' | 'text'>('pages');

  useEffect(() => {
    let active = true;
    IdmsApi.getExtractionPreview(documentId, versionNumber)
      .then((res) => {
        if (!active) return;
        setData(res.data);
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
                Raw Extracted Content · Integrity: {data.integrity.level.replace(/_/g, ' ')}
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                {data.integrity.note ||
                  'This is raw machine-extracted output (not approved curriculum content). Compare against the original PDF before approving.'}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>
            {badgeLabel}
          </span>
        </div>

        {onOpenOriginal && (
          <div className="mt-2 flex justify-end">
            <Button size="sm" variant="outline" className="h-7 bg-white text-[11px]" onClick={onOpenOriginal}>
              <Eye className="mr-1 size-3" />
              View Original PDF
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
            <Languages className="size-3" /> Detected Languages
          </span>
          <p className="font-medium text-slate-800">{langs.length > 0 ? langs.join(', ') : 'Auto / Undetermined'}</p>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Tables / Links</span>
          <p className="font-medium text-slate-800">
            {String((data.stats?.tables as number | undefined) ?? 0)} tables · {data.logical_tables.length} logical ·{' '}
            {data.paragraph_links.length} paragraph links
          </p>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Review Regions</span>
          <p className="font-medium text-slate-800">
            {data.integrity.review_regions.length} regions · {data.integrity.unresolved.length} unresolved
          </p>
        </div>
      </div>

      {/* Warnings */}
      {data.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-white p-2.5">
          <p className="mb-1 flex items-center gap-1 font-semibold text-amber-800">
            <AlertTriangle className="size-3.5" /> Extraction Warnings ({data.warnings.length})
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

      {/* View switcher */}
      <div className="flex gap-1 rounded-md bg-slate-100 p-1">
        {(
          [
            ['pages', 'Pages & Tables'],
            ['markdown', 'Markdown'],
            ['text', 'Selected Text'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setView(k)}
            className={`flex-1 rounded px-2 py-1 text-[11px] font-medium ${
              view === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'pages' && (
        <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
          {data.pages.map((p) => (
            <div key={p.page_number} className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                <span className="font-semibold text-slate-900">Page {p.page_number}</span>
                <div className="flex flex-wrap items-center gap-1">
                  {p.extraction_method && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                      {p.extraction_method}
                    </span>
                  )}
                  {p.languages.map((lang) => (
                    <span key={lang} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
                      {lang}
                    </span>
                  ))}
                  {p.review_required && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Review required
                    </span>
                  )}
                </div>
              </div>

              {p.status !== 'ok' ? (
                <p className="mt-2 text-[11px] italic text-slate-500">
                  Page {p.page_number} status: {p.status}
                  {p.reason ? ` (${p.reason})` : ''}
                </p>
              ) : (
                <>
                  {p.selected_text ? (
                    <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-slate-800">
                      {sanitizeExtractedText(p.selected_text)}
                    </pre>
                  ) : (
                    <p className="mt-2 text-[11px] italic text-slate-400">No text extracted on this page.</p>
                  )}

                  {p.tables.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {p.tables.map((t, ti) => (
                        <div key={t.id ?? ti} className="overflow-x-auto rounded border border-slate-200">
                          <div className="flex items-center justify-between bg-slate-50 px-2 py-1 text-[10px] text-slate-600">
                            <span className="flex items-center gap-1 font-semibold">
                              <Table2 className="size-3" /> Table {t.id || ti + 1} ({t.detection || 'detected'})
                            </span>
                            <span>
                              {t.continued_from ? `Continued from ${t.continued_from} ` : ''}
                              {t.continues_on ? `→ Continues on ${t.continues_on}` : ''}
                            </span>
                          </div>
                          <table className="w-full border-collapse text-[11px]">
                            <tbody>
                              {t.rows.map((row, ri) => (
                                <tr key={ri} className={ri < t.header_rows ? 'bg-slate-50 font-semibold' : 'border-t border-slate-100'}>
                                  {row.map((cell, ci) => (
                                    <td key={ci} className="border-r border-slate-100 px-2 py-1 last:border-r-0">
                                      {sanitizeExtractedText(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}

                  {p.review_regions.length > 0 && (
                    <div className="mt-2 rounded border border-amber-200 bg-amber-50/70 p-2 text-[11px] text-amber-900">
                      <p className="font-semibold">Review-required regions ({p.review_regions.length})</p>
                      {p.review_regions.map((r, ri) => (
                        <div key={r.id ?? ri} className="mt-1">
                          <span>
                            {r.id}: {r.status}
                          </span>
                          {r.conflicts.slice(0, 2).map((c, ci) => (
                            <p key={ci} className="pl-2 text-[10px]">
                              Text layer: “{sanitizeExtractedText(c.textLayer)}” vs OCR: “{sanitizeExtractedText(c.ocr)}”
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {view === 'markdown' && (
        <div className="max-h-[45vh] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <FileText className="size-3" /> Sanitized Raw Markdown
          </div>
          <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-800">
            {sanitizeExtractedText(data.markdown) || 'No Markdown output available.'}
          </pre>
        </div>
      )}

      {view === 'text' && (
        <div className="max-h-[45vh] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
          <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-slate-800">
            {sanitizeExtractedText(data.selected_text) || 'No selected text available.'}
          </pre>
        </div>
      )}
    </div>
  );
}
