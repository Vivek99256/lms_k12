'use client';

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { CurriculumHierarchy } from '@/app/documents/_components/curriculum-hierarchy';
import { CurriculumChapterLinks } from '@/app/documents/_components/curriculum-chapter-links';
import { DecisionButtons, PageLink, StatusPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { SelectAllCheckbox, SelectionBar, type Selection } from '@/app/documents/_components/curriculum-selection';
import { linkStatusOf, mappingLabel, mappingsByOutcome, themeLabel, type CurriculumData, type GoalMapping } from '@/lib/documents/curriculum-data';

/**
 * Tab 5: goal -> competency -> learning outcome (the tree above), then the goal-level outcome mappings. Only links the document supports are shown as mapped. A theme that cites
 * several goals keeps them at theme level (its outcomes show here as unmapped) until a reviewer maps them by hand.
 */
export function CurriculumMappingTab({ documentId, data, actions, selection, onAdd, onRemove, onLinkCompetency, onUnlinkCompetency }: {
  documentId: number;
  data: CurriculumData;
  actions: ReviewActions;
  selection: Selection;
  onAdd: (goalCode: string, loKey: string, competency: string | null) => void;
  onRemove: (mappingKey: string) => void;
  onLinkCompetency: (competencyCode: string, loKey: string) => void;
  onUnlinkCompetency: (linkKey: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ goal: '', lo: '', comp: '' });
  const outcomes = useMemo(() => new Map(data.outcomes.map((o) => [o.key, o])), [data.outcomes]);
  const themes = useMemo(() => new Map(data.themes.map((t) => [t.key, t])), [data.themes]);
  const byOutcome = useMemo(() => mappingsByOutcome(data.mappings), [data.mappings]);
  const live = data.mappings.filter((m) => m.decision !== 'rejected');
  const mapKeys = useMemo(() => live.map((m) => m.key), [live]);
  const pendingMapKeys = useMemo(() => live.filter((m) => m.decision === null).map((m) => m.key), [live]);
  const linkKeys = useMemo(() => data.competency_links.filter((l) => l.decision !== 'rejected').map((l) => l.key), [data.competency_links]);
  const allKeys = useMemo(() => [...mapKeys, ...linkKeys], [mapKeys, linkKeys]);
  const unmapped = data.outcomes.filter((o) => !byOutcome.has(o.key) && o.decision !== 'rejected');

  /** Competency group inside a goal; "No competency named" when the document cites only the goal. */
  const groups = (goalCode: string): Array<[string, GoalMapping[]]> => {
    const g = new Map<string, GoMap>();
    for (const m of live.filter((x) => x.goal_code === goalCode)) g.set(m.competency_reference ?? '', [...(g.get(m.competency_reference ?? '') ?? []), m]);
    return [...g.entries()];
  };

  return (
    <div className="space-y-4">
      <SelectionBar own={allKeys} shown={allKeys} selection={selection} noun="links and mappings" />
      <CurriculumHierarchy data={data} actions={actions} selection={selection} onLink={onLinkCompetency} onUnlink={onUnlinkCompetency} />
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <SelectAllCheckbox keys={pendingMapKeys} selection={selection} label="Select all goal to outcome mappings" />
        Goal to outcome mappings ({mapKeys.length})
      </h3>
      <div className="space-y-2">
        {data.goals.map((g) => {
          const list = groups(g.code);
          const count = list.reduce((n, [, m]) => n + m.length, 0);
          const expanded = open === g.key;
          return (
            <div key={g.key} className="rounded border border-slate-200">
              <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                <span className="font-mono font-medium">{g.code}</span>
                <span className="min-w-0 flex-1 truncate text-slate-600">{g.description}</span>
                <span className="tabular-nums text-xs text-slate-500">{count} outcomes</span>
              </button>
              {expanded && (
                <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                  {list.length === 0 && <p className="text-xs text-slate-500">No learning outcome is mapped to this goal.</p>}
                  {list.map(([comp, maps]) => (
                    <Fragment key={comp || 'none'}>
                      <p className="text-xs font-medium text-slate-700">{comp ? `Competency ${comp}` : 'No competency named'}</p>
                      <ul className="space-y-1">
                        {maps.map((m) => {
                          const lo = outcomes.get(m.lo_key);
                          return (
                            <li key={m.key} className="flex flex-wrap items-start gap-2 rounded bg-slate-50 px-2 py-1.5 text-xs">
                              <input type="checkbox" aria-label={`Select mapping ${m.goal_code} to ${lo?.code ?? 'outcome'}`} checked={selection.selected.has(m.key)} onChange={() => selection.toggle(m.key)} />
                              <span className="min-w-0 flex-1 text-slate-800">{lo?.description}</span>
                              <span title={m.evidence}><StatusPill status={linkStatusOf(m)} /></span>
                              <PageLink page={lo?.page ?? null} actions={actions} />
                              <DecisionButtons keys={[m.key]} decision={m.decision} actions={actions} flagged={m.mapping_status === 'derived_needs_review'} />
                              {!actions.readOnly && (
                                <Button size="sm" variant="outline" aria-label="Remove this mapping" disabled={actions.busy} onClick={() => onRemove(m.key)}><Trash2 className="size-3.5" /></Button>
                              )}
                              <span className="sr-only">{mappingLabel(m)}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Unmapped learning outcomes ({unmapped.length})</h3>
        <p className="mt-1 text-xs text-slate-600">The document does not say which goal these belong to (their theme cites several goals, or none). Map them by hand, or leave them unmapped.</p>
        {!actions.readOnly && (
          <div className="mt-2 flex flex-wrap items-end gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
            <label className="font-medium text-slate-700">Goal
              <select className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })}>
                <option value="">Choose a goal</option>
                {data.goals.map((g) => <option key={g.key} value={g.code}>{g.code}</option>)}
              </select>
            </label>
            <label className="min-w-[240px] flex-1 font-medium text-slate-700">Learning outcome
              <select className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={form.lo} onChange={(e) => setForm({ ...form, lo: e.target.value })}>
                <option value="">Choose an outcome</option>
                {unmapped.map((o) => <option key={o.key} value={o.key}>{o.description.slice(0, 90)}</option>)}
              </select>
            </label>
            <label className="font-medium text-slate-700">Competency (optional)
              <input className="mt-1 block w-24 rounded border border-slate-300 px-2 py-1.5 text-sm" placeholder="C4.2" value={form.comp} onChange={(e) => setForm({ ...form, comp: e.target.value })} />
            </label>
            <Button size="sm" disabled={actions.busy || !form.goal || !form.lo} onClick={() => { onAdd(form.goal, form.lo, form.comp.trim() || null); setForm({ goal: '', lo: '', comp: '' }); }}>
              <Link2 className="size-3.5" /> Add mapping
            </Button>
          </div>
        )}
        <ul className="mt-2 space-y-1">
          {unmapped.slice(0, 200).map((o) => (
            <li key={o.key} className="flex flex-wrap items-start gap-2 rounded bg-slate-50 px-2 py-1.5 text-xs">
              <span className="min-w-0 flex-1 text-slate-800">{o.description}</span>
              <span className="text-slate-500">{themes.get(o.theme_key) ? themeLabel(themes.get(o.theme_key)!) : ''}</span>
              <span className="text-slate-500">{themes.get(o.theme_key)?.goal_refs.join(', ') ? `theme cites ${themes.get(o.theme_key)?.goal_refs.join(', ')}` : 'theme cites no goal'}</span>
              <PageLink page={o.page} actions={actions} />
            </li>
          ))}
          {unmapped.length === 0 && <li className="text-xs text-slate-500">Every learning outcome is mapped.</li>}
        </ul>
      </section>
      <CurriculumChapterLinks documentId={documentId} readOnly={actions.readOnly} />
    </div>
  );
}

type GoMap = GoalMapping[];
