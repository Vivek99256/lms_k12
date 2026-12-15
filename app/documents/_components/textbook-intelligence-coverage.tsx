'use client';

import type { ReviewChapter } from '../_lib/textbook-schemas';

/** Chapter-wise report: for each of the 18 sections, how many of the chapter's concepts have it filled. */
export function TextbookIntelligenceCoverage({ coverage }: { coverage: ReviewChapter['intelligence_coverage'] }) {
  if (!coverage || coverage.concepts === 0) return null;
  const rows = Object.entries(coverage.sections);
  return (
    <details className="rounded border border-slate-200 bg-white p-2">
      <summary className="cursor-pointer text-[11px] font-semibold text-slate-800">
        Concept Intelligence coverage · {coverage.concepts} {coverage.concepts === 1 ? 'concept' : 'concepts'} × {rows.length} sections
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <caption className="sr-only">Concept Intelligence sections filled per chapter</caption>
          <thead className="text-slate-500">
            <tr>
              <th scope="col" className="py-1 pr-2 font-medium">Section</th>
              <th scope="col" className="px-2 py-1 font-medium">Filled</th>
              <th scope="col" className="px-2 py-1 font-medium">To confirm</th>
              <th scope="col" className="px-2 py-1 font-medium">Pending</th>
              <th scope="col" className="px-2 py-1 font-medium">Items</th>
              <th scope="col" className="py-1 pl-2 font-medium">Main reason pending</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(([key, s]) => (
              <tr key={key}>
                <th scope="row" className="py-1 pr-2 font-medium text-slate-800">{s.label}</th>
                <td className="px-2 py-1 tabular-nums text-emerald-800">{s.populated}</td>
                <td className="px-2 py-1 tabular-nums text-amber-800">{s.needs_review}</td>
                <td className="px-2 py-1 tabular-nums text-slate-700">{s.pending}</td>
                <td className="px-2 py-1 tabular-nums text-slate-700">{s.items}</td>
                <td className="py-1 pl-2 text-slate-600">{s.reasons[0] ? `${s.reasons[0].reason} (${s.reasons[0].concepts})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
