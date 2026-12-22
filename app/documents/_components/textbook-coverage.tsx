import { AlertTriangle } from 'lucide-react';

import { CHAPTER_STORAGE_BADGE, CHAPTER_STORAGE_LABEL, COVERAGE_BADGE, COVERAGE_LABEL, numText, type Coverage, type TextbookSummary } from '../_lib/textbook-helpers';
import type { ChapterDatabase } from '../_lib/textbook-schemas';

const SOURCE_LABEL: Record<string, string> = { curriculum: 'From curriculum', textbook: 'From textbooks', ai_content: 'From AI content', other: 'Other sources' };

const INTELLIGENCE_STATE_LABEL = {
  not_stored: 'Not stored',
  partially_stored: 'Partially stored',
  stored_incomplete: 'Stored, intelligence incomplete',
  stored_complete: 'Stored, intelligence complete',
  pending_updates: 'Pending updates',
} as const;

function sourceItems(counts: Record<string, number>): Array<[string, number | null]> {
  return Object.entries(counts).map(([k, v]) => [SOURCE_LABEL[k] ?? SOURCE_LABEL.other, v]);
}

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

/**
 * Extracted, approved and stored counts side by side and labelled, so one is never read as another. "Stored by this
 * textbook" is what the last approval wrote; "In the chapter" is every visible row the database holds for the chapter,
 * which is what Course Master lists.
 */
export function CoverageCounts({ coverage, database = null }: { coverage: Coverage; database?: ChapterDatabase | null }) {
  const storageStatus = coverage.storage_status ?? (coverage.stored && coverage.stored > 0 ? 'stored' : 'not_stored');
  const remainingTotal =
    (coverage.remaining_unstored_topics ?? 0) + (coverage.remaining_unstored_concepts ?? 0);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${CHAPTER_STORAGE_BADGE[storageStatus]}`}>
          Storage: {CHAPTER_STORAGE_LABEL[storageStatus]}
        </span>
        <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${COVERAGE_BADGE[coverage.status]}`}>{COVERAGE_LABEL[coverage.status]}</span>
        {coverage.intelligence && coverage.intelligence.state !== 'not_stored' && (
          <span className="rounded bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-900">
            {INTELLIGENCE_STATE_LABEL[coverage.intelligence.state]}
            {(coverage.intelligence.pending_sections ?? 0) > 0 ? ` · ${coverage.intelligence.pending_sections} sections pending` : ''}
          </span>
        )}
        {(coverage.pending_updates ?? 0) > 0 && (
          <span className="rounded bg-orange-100 px-2 py-0.5 text-[11px] font-medium text-orange-800">
            {coverage.pending_updates} pending update{coverage.pending_updates === 1 ? '' : 's'}
          </span>
        )}
      </div>
      <div className={`grid grid-cols-1 gap-2 ${database ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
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
            ['Pending review', coverage.review_items],
          ]}
        />
        <Group
          title="Approval"
          tone="border-indigo-200 bg-indigo-50"
          items={[
            ['Approved topics', coverage.approved_topics ?? null],
            ['Approved concepts', coverage.approved_concepts ?? null],
            ['Ready for approval', coverage.ready_concepts ?? 0],
            ['Pending (uncertain)', coverage.pending_concepts ?? 0],
            ['Approved total', coverage.approved],
          ]}
        />
        <Group
          title="Stored by this textbook"
          tone="border-emerald-200 bg-emerald-50"
          items={[
            ['Stored topics', coverage.stored_topics ?? null],
            ['Stored concepts', coverage.stored_concepts ?? null],
            ['Stored total', coverage.stored],
            ['Remaining unstored', remainingTotal],
            ['Pending updates', coverage.pending_updates ?? 0],
          ]}
        />
        {database && (
          <Group
            title="In the chapter (Course Master)"
            tone="border-teal-200 bg-teal-50"
            items={[
              ['Topics', database.topics],
              ['Concepts', database.concepts],
              ...sourceItems(database.by_source.topics).map(([l, v]) => [`Topics ${l.toLowerCase()}`, v] as [string, number | null]),
              ...sourceItems(database.by_source.concepts).map(([l, v]) => [`Concepts ${l.toLowerCase()}`, v] as [string, number | null]),
              ...(database.unassigned_concepts > 0 ? [['Concepts without a topic', database.unassigned_concepts] as [string, number]] : []),
            ]}
          />
        )}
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
  const remainingTopics = summary.remaining_unstored_topics ?? null;
  const remainingConcepts = summary.remaining_unstored_concepts ?? null;
  return (
    <div className={`grid grid-cols-1 gap-2 ${summary.db_topics !== null ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
      <Group
        title="Extracted"
        tone="border-slate-200 bg-slate-50"
        items={[
          ['Chapters detected', summary.chapters_detected],
          ['Chapters stored', summary.chapters_stored ?? null],
          ['Chapters partial', summary.chapters_partially_stored ?? null],
          ['Chapters unstored', summary.chapters_unstored ?? null],
          ['Topics', summary.topics],
          ...((summary.subtopics ?? 0) > 0 ? [['Subtopics', summary.subtopics ?? 0] as [string, number]] : []),
          ['Concepts', summary.concepts],
          ['Pending review', summary.review_items],
        ]}
      />
      <Group
        title="Approved"
        tone="border-indigo-200 bg-indigo-50"
        items={[
          ['Topics', summary.approved_topics],
          ['Concepts', summary.approved_concepts],
          ['Pending updates', summary.pending_updates ?? 0],
        ]}
      />
      <Group
        title="Stored by this textbook"
        tone="border-emerald-200 bg-emerald-50"
        items={[
          ['Stored topics', summary.stored_topics],
          ['Stored concepts', summary.stored_concepts],
          ['Unstored topics', remainingTopics],
          ['Unstored concepts', remainingConcepts],
        ]}
      />
      {summary.db_topics !== null && (
        <Group
          title="In the chapters (Course Master)"
          tone="border-teal-200 bg-teal-50"
          items={[
            ['Topics', summary.db_topics],
            ['Concepts', summary.db_concepts],
          ]}
        />
      )}
    </div>
  );
}
