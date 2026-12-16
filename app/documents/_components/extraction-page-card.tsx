import { Table2 } from 'lucide-react';

import type { PdfExtractionPreviewPage } from '../_lib/idms-api';
import { sanitizeExtractedText } from '../_lib/extraction-helpers';

/** The extraction method, language and review-required indicators shown on every page row. */
export function PageIndicators({ page }: { page: PdfExtractionPreviewPage }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {page.extraction_method && (
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">{page.extraction_method}</span>
      )}
      {page.languages.map((lang) => (
        <span key={lang} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
          {lang}
        </span>
      ))}
      {page.review_required && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Review required</span>
      )}
    </span>
  );
}

/** Extracted text, tables and review regions of one page. Only mounted while the page is expanded. */
export function ExtractionPageCard({ page }: { page: PdfExtractionPreviewPage }) {
  if (page.status !== 'ok') {
    return (
      <p className="text-[11px] italic text-slate-500">
        Page {page.page_number} status: {page.status}
        {page.reason ? ` (${page.reason})` : ''}
      </p>
    );
  }

  return (
    <div>
      {page.selected_text ? (
        <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-slate-800">
          {sanitizeExtractedText(page.selected_text)}
        </pre>
      ) : (
        <p className="text-[11px] italic text-slate-500">No text extracted on this page.</p>
      )}

      {page.tables.length > 0 && (
        <div className="mt-2.5 space-y-2">
          {page.tables.map((t, ti) => (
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

      {page.review_regions.length > 0 && (
        <div className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
          <p className="font-semibold">Review-required regions ({page.review_regions.length})</p>
          {page.review_regions.map((r, ri) => (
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
    </div>
  );
}
