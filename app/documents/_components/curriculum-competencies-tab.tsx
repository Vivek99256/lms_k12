'use client';

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { DecisionButtons, EditableText, PageLink, RecordPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { SelectAllCheckbox, SelectionBar, type Selection } from '@/app/documents/_components/curriculum-selection';
import { buildHierarchy, type CurriculumData } from '@/lib/documents/curriculum-data';

/**
 * Tab 2: competencies read from the document, each under its parent curricular goal. A competency that a theme cites
 * but the document never describes is listed as "Needs review" with no description; nothing is invented for it.
 */
export function CurriculumCompetenciesTab({ data, actions, selection }: {
  data: CurriculumData;
  actions: ReviewActions;
  selection: Selection;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const tree = useMemo(() => buildHierarchy(data), [data]);
  const linked = useMemo(() => new Map(tree.goals.flatMap((g) => g.competencies).map((c) => [c.competency.key, c])), [tree]);
  const rows = data.competencies.filter((c) => !goal || c.goal_code === goal);
  const keys = useMemo(() => rows.map((c) => c.key), [rows]);
  const pending = useMemo(() => rows.filter((c) => c.decision === null).map((c) => c.key), [rows]);
  const ownKeys = useMemo(() => data.competencies.map((c) => c.key), [data.competencies]);

  if (data.competencies.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">This document does not list competencies. Learning outcomes are kept as read, and you can link them to goals by hand in the mapping tab.</p>;
  }
  return (
    <div className="space-y-3">
      <label className="block text-xs font-medium text-slate-700">Filter by goal
        <select className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={goal} onChange={(e) => setGoal(e.target.value)}>
          <option value="">All goals</option>
          {data.goals.map((g) => <option key={g.key} value={g.code}>{g.code}</option>)}
        </select>
      </label>
      <SelectionBar own={ownKeys} shown={keys} selection={selection} noun="competencies" />
      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <tr>
              <th className="w-8 px-3 py-2"><SelectAllCheckbox keys={pending} selection={selection} label="Select all competencies shown" /></th>
              <th className="px-3 py-2">Competency</th>
              <th className="px-3 py-2">Parent goal</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Linked outcomes</th>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => {
              const node = linked.get(c.key);
              const expanded = open === c.key;
              const goalKnown = data.goals.some((g) => g.code === c.goal_code);
              return (
                <Fragment key={c.key}>
                  <tr className="align-top" data-record-key={c.key}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${c.code}`} checked={selection.selected.has(c.key)} onChange={() => selection.toggle(c.key)} /></td>
                    <td className="px-3 py-2">
                      <p className="font-mono font-medium text-slate-900">{c.code}</p>
                      {c.original_code !== c.code && <p className="text-[11px] text-slate-500">printed as {c.original_code}</p>}
                    </td>
                    <td className="px-3 py-2">
                      {actions.readOnly ? <span className="font-mono">{c.goal_code}</span> : (
                        <select aria-label={`Parent goal of ${c.code}`} className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs" value={goalKnown ? c.goal_code : ''} disabled={actions.busy}
                          onChange={(e) => { if (e.target.value && e.target.value !== c.goal_code) actions.edit(c.key, { goal_code: e.target.value }); }}>
                          {!goalKnown && <option value="">Choose a goal</option>}
                          {data.goals.map((g) => <option key={g.key} value={g.code}>{g.code}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="max-w-[380px] px-3 py-2 text-slate-800">
                      {c.description === '' ? <p className="text-xs italic text-slate-500">Not described in the document. Add the description yourself or reject this record.</p> : null}
                      <EditableText value={c.description} field="description" recordKey={c.key} actions={actions} />
                      {c.warnings.map((w) => <p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}
                      {c.cited_by_themes.length > 0 && <p className="mt-1 text-[11px] text-slate-500">Cited by {c.cited_by_themes.length} theme{c.cited_by_themes.length === 1 ? '' : 's'}</p>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" className="inline-flex items-center gap-1 tabular-nums text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : c.key)}>
                        {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                        {node?.outcomes.length ?? 0}
                      </button>
                    </td>
                    <td className="px-3 py-2"><PageLink page={c.page} actions={actions} /></td>
                    <td className="px-3 py-2"><RecordPill r={c} /></td>
                    <td className="px-3 py-2"><DecisionButtons keys={[c.key]} decision={c.decision} actions={actions} flagged={c.review_status === 'needs_review'} /></td>
                  </tr>
                  {expanded && (
                    <tr className="bg-slate-50">
                      <td />
                      <td colSpan={7} className="px-3 py-2">
                        {(node?.outcomes.length ?? 0) === 0 ? (
                          <p className="text-xs text-slate-500">No learning outcome is linked to this competency. The document cites several competencies per theme, so link outcomes in the mapping tab.</p>
                        ) : (
                          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">{node?.outcomes.map((o) => <li key={o.key}>{o.description}</li>)}</ul>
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
