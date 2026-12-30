'use client';

import { useMemo, useState } from 'react';

import { DecisionButtons, EditableText, PageLink, RecordPill, StatusPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { SelectAllCheckbox, SelectionBar, type Selection } from '@/app/documents/_components/curriculum-selection';
import {
  filterOutcomes,
  linkStatusOf,
  mappingLabel,
  mappingsByOutcome,
  themeLabel,
  type CurriculumData,
  type OutcomeFilter,
} from '@/lib/documents/curriculum-data';

const SELECT = 'mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm';

/** Tab 2: learning outcomes with their goals, competencies and source theme, filterable. */
export function CurriculumOutcomesTab({ data, actions, selection }: {
  data: CurriculumData;
  actions: ReviewActions;
  selection: Selection;
}) {
  const [filter, setFilter] = useState<OutcomeFilter>({});
  const rows = useMemo(() => filterOutcomes(data, filter), [data, filter]);
  const keys = useMemo(() => rows.map((o) => o.key), [rows]);
  const pending = useMemo(() => rows.filter((o) => o.decision === null).map((o) => o.key), [rows]);
  const ownKeys = useMemo(() => data.outcomes.map((o) => o.key), [data.outcomes]);
  const byOutcome = useMemo(() => mappingsByOutcome(data.mappings), [data.mappings]);
  const themes = useMemo(() => new Map(data.themes.map((t) => [t.key, t])), [data.themes]);
  const parts = useMemo(() => [...new Set(data.themes.map((t) => t.part).filter((p): p is string => Boolean(p)))], [data.themes]);
  const set = (patch: OutcomeFilter) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 text-xs font-medium text-slate-700 sm:grid-cols-3 lg:grid-cols-6">
        <label>Curricular goal
          <select className={SELECT} value={filter.goal ?? ''} onChange={(e) => set({ goal: e.target.value || undefined })}>
            <option value="">All goals</option>
            {data.goals.map((g) => <option key={g.key} value={g.code}>{g.code}</option>)}
          </select>
        </label>
        <label>Curriculum part
          <select className={SELECT} value={filter.part ?? ''} onChange={(e) => set({ part: e.target.value || undefined })}>
            <option value="">All parts</option>
            {parts.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">Source theme
          <select className={SELECT} value={filter.themeKey ?? ''} onChange={(e) => set({ themeKey: e.target.value || undefined })}>
            <option value="">All themes</option>
            {data.themes.map((t) => <option key={t.key} value={t.key}>{themeLabel(t)}</option>)}
          </select>
        </label>
        <label>Mapping status
          <select className={SELECT} value={filter.mapping ?? ''} onChange={(e) => set({ mapping: (e.target.value || '') as OutcomeFilter['mapping'] })}>
            <option value="">All</option>
            <option value="mapped">Mapped</option>
            <option value="unmapped">Unmapped</option>
            <option value="needs_review">Derived, needs review</option>
          </select>
        </label>
        <label>Review status
          <select className={SELECT} value={filter.review ?? ''} onChange={(e) => set({ review: (e.target.value || '') as OutcomeFilter['review'] })}>
            <option value="">All</option>
            <option value="undecided">Not decided</option>
            <option value="needs_review">Needs review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500">{rows.length} of {data.outcomes.length} learning outcomes shown. Select all applies to these only.</p>
      <SelectionBar own={ownKeys} shown={keys} selection={selection} noun="learning outcomes" />

      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <tr>
              <th className="w-8 px-3 py-2"><SelectAllCheckbox keys={pending} selection={selection} label="Select all learning outcomes shown" /></th>
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Learning outcome</th>
              <th className="px-3 py-2">Goals</th>
              <th className="px-3 py-2">Competencies</th>
              <th className="px-3 py-2">Source theme</th>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Mapping</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((o) => {
              const maps = byOutcome.get(o.key) ?? [];
              const theme = themes.get(o.theme_key);
              return (
                <tr key={o.key} className="align-top" data-record-key={o.key}>
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${o.code}`} checked={selection.selected.has(o.key)} onChange={() => selection.toggle(o.key)} /></td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-700" title={o.code_source === 'system' ? 'Code generated by the system; the document printed none' : 'Code printed in the document'}>
                    {o.code}
                    {o.code_source === 'system' && <span className="block font-sans text-[11px] text-slate-400">system code</span>}
                  </td>
                  <td className="max-w-[360px] px-3 py-2 text-slate-800">
                    <EditableText value={o.description} field="description" recordKey={o.key} actions={actions} />
                    {o.evidence && o.source_type !== 'manual' && (
                      <p className="mt-1 text-xs text-slate-500" title={o.evidence_context ?? undefined}>Source text: “{o.evidence}”</p>
                    )}
                    {o.goal_support && o.goal_support !== 'strong' && (
                      <p className="mt-1 text-xs text-amber-700">{o.goal_support === 'inherited' ? 'Goal follows its competency; the wording alone does not point to one goal.' : o.goal_support === 'weak' ? 'Goal is only weakly supported by the wording. Check it.' : 'No goal is supported by the wording.'}</p>
                    )}
                    {o.warnings.map((w) => <p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-700">{maps.map((m) => m.goal_code).join(', ') || (theme && theme.goal_refs.length > 0 ? `${theme.goal_refs.join(', ')} (theme)` : '–')}</td>
                  <td className="px-3 py-2 text-xs text-slate-700">{o.competency_refs.join(', ') || '–'}</td>
                  <td className="max-w-[200px] px-3 py-2 text-xs text-slate-700">{theme ? themeLabel(theme) : '–'}</td>
                  <td className="px-3 py-2"><PageLink page={o.page} actions={actions} /></td>
                  <td className="px-3 py-2">{maps.length > 0 ? <StatusPill status={linkStatusOf(maps[0])} /> : <StatusPill status="unmapped" />}
                    <span className="sr-only">{mappingLabel(maps[0] ?? null)}</span></td>
                  <td className="px-3 py-2"><RecordPill r={o} /></td>
                  <td className="px-3 py-2"><DecisionButtons keys={[o.key]} decision={o.decision} actions={actions} flagged={o.review_status === 'needs_review'} /></td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="px-3 py-6 text-center text-sm text-slate-500">No learning outcomes match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
