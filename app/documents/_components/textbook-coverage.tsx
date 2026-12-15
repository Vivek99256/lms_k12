import { AlertTriangle } from 'lucide-react';

import { COVERAGE_BADGE, COVERAGE_LABEL, numText, type Coverage, type TextbookSummary } from '../_lib/textbook-helpers';

function Group({ title, tone, items }: { title: string; tone: string; items: Array<[string, number | null]> }) {
  return (
    <div className={`rounded border px-2.5 py-2 ${tone}`}>
      <p className="text-[10px] font-semibold text-slate-600">{title}</p>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] sm:grid-cols-3">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium tabular-nums text-slate-900">{numText(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Extracted, approved and stored counts side by side and labelled, so one is never read as another. */
export function CoverageCounts({ coverage }: { coverage: Coverage }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${COVERAGE_BADGE[coverage.status]}`}>{COVERAGE_LABEL[coverage.status]}</span>
        <span className="text-[11px] text-slate-500">Coverage as reported by the server</span>
      </div>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
        <Group
          title="Extracted"
          tone="border-slate-200 bg-slate-50"
          items={[
            ['Pages', coverage.pages],
            ['Topics', coverage.topics],
            ...((coverage.subtopics ?? 0) > 0 ? [['Subtopics', coverage.subtopics ?? 0] as [string, number]] : []),
            ['Concepts', coverage.concepts],
            ['Matched topics', coverage.matched_topics],
            ['New topics', coverage.new_topics],
            ['Matched concepts', coverage.matched_concepts],
            ['New concepts', coverage.new_concepts],
            ['Need review', coverage.review_items],
          ]}
        />
        <Group title="Approved" tone="border-indigo-200 bg-indigo-50" items={[['Approved items', coverage.approved]]} />
        <Group title="Stored" tone="border-emerald-200 bg-emerald-50" items={[['Stored records', coverage.stored]]} />
      </div>
      {coverage.flags.length > 0 && (
        <ul className="space-y-0.5 text-[11px] text-amber-800">
          {coverage.flags.map((f) => (
            <li key={f} className="flex items-start gap-1">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> {f}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Whole-textbook totals from the summary, same three labelled groups. */
export function SummaryCounts({ summary }: { summary: TextbookSummary }) {
  return (
    <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
      <Group
        title="Extracted"
        tone="border-slate-200 bg-slate-50"
        items={[
          ['Chapters detected', summary.chapters_detected],
          ['Chapters matched', summary.chapters_matched],
          ['Chapters not matched', summary.chapters_unmatched],
          ['Chapters skipped', summary.chapters_skipped],
          ['Topics', summary.topics],
          ...((summary.subtopics ?? 0) > 0 ? [['Subtopics', summary.subtopics ?? 0] as [string, number]] : []),
          ['Concepts', summary.concepts],
          ['Need review', summary.review_items],
        ]}
      />
      <Group
        title="Approved"
        tone="border-indigo-200 bg-indigo-50"
        items={[
          ['Topics', summary.approved_topics],
          ['Concepts', summary.approved_concepts],
        ]}
      />
      <Group
        title="Stored"
        tone="border-emerald-200 bg-emerald-50"
        items={[
          ['Topics', summary.stored_topics],
          ['Concepts', summary.stored_concepts],
        ]}
      />
    </div>
  );
}
