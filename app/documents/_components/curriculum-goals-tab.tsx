'use client';

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { DecisionButtons, EditableText, PageLink, RecordPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { SelectAllCheckbox, SelectionBar, type Selection } from '@/app/documents/_components/curriculum-selection';
import { outcomesByGoal, type CurriculumData } from '@/lib/documents/curriculum-data';

/** Tab 1: the curricular goals listed in the document, with the learning outcomes that belong to each. */
export function CurriculumGoalsTab({ data, actions, selection }: {
  data: CurriculumData;
  actions: ReviewActions;
  selection: Selection;
}) {
  const keys = useMemo(() => data.goals.map((g) => g.key), [data.goals]);
  const pending = useMemo(() => data.goals.filter((g) => g.decision === null).map((g) => g.key), [data.goals]);
  const [open, setOpen] = useState<string | null>(null);
  const byGoal = useMemo(() => outcomesByGoal(data.mappings), [data.mappings]);
  const outcomes = useMemo(() => new Map(data.outcomes.map((o) => [o.key, o])), [data.outcomes]);

  if (data.goals.length === 0) return <p className="py-6 text-center text-sm text-slate-500">No curricular goals were found in this document.</p>;
  return (
    <div className="space-y-2">
    <SelectionBar own={keys} shown={keys} selection={selection} noun="goals" />
    <div className="overflow-x-auto rounded border border-slate-200">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
          <tr>
            <th className="w-8 px-3 py-2"><SelectAllCheckbox keys={pending} selection={selection} label="Select all goals" /></th>
            <th className="px-3 py-2">Goal</th>
            <th className="px-3 py-2">Description</th>
            <th className="px-3 py-2 text-right">Learning outcomes</th>
            <th className="px-3 py-2">Page</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.goals.map((g) => {
            const related = byGoal.get(g.code) ?? [];
            const expanded = open === g.key;
            return (
              <Fragment key={g.key}>
                <tr className="align-top" data-record-key={g.key}>
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${g.code}`} checked={selection.selected.has(g.key)} onChange={() => selection.toggle(g.key)} /></td>
                  <td className="px-3 py-2">
                    <p className="font-mono font-medium text-slate-900">{g.code}</p>
                    {g.original_code !== g.code && <p className="text-[11px] text-slate-500">printed as {g.original_code}</p>}
                  </td>
                  <td className="max-w-[420px] px-3 py-2 text-slate-800">
                    <EditableText value={g.description} field="description" recordKey={g.key} actions={actions} />
                    {g.warnings.map((w) => <p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" className="inline-flex items-center gap-1 tabular-nums text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)}>
                      {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                      {related.length}
                    </button>
                  </td>
                  <td className="px-3 py-2"><PageLink page={g.page} actions={actions} /></td>
                  <td className="px-3 py-2"><RecordPill r={g} /></td>
                  <td className="px-3 py-2"><DecisionButtons keys={[g.key]} decision={g.decision} actions={actions} flagged={g.review_status === 'needs_review'} /></td>
                </tr>
                {expanded && (
                  <tr className="bg-slate-50">
                    <td />
                    <td colSpan={6} className="px-3 py-2">
                      {related.length === 0 ? (
                        <p className="text-xs text-slate-500">No learning outcome is tied to this goal by the document. Some outcomes cite several goals at theme level; see the mapping tab.</p>
                      ) : (
                        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                          {related.map((k) => <li key={k}>{outcomes.get(k)?.description}</li>)}
                        </ul>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
    </div>
  );
}
