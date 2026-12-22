'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Link2, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { SelectAllCheckbox, type Selection } from '@/app/documents/_components/curriculum-selection';
import { DecisionButtons, PageLink, StatusPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { buildHierarchy, isApprovedLink, linkStatusOf, type CurriculumData } from '@/lib/documents/curriculum-data';

/**
 * Expandable curricular goal -> competency -> learning outcome tree. Counts are unique outcomes, so an outcome linked to
 * two competencies is counted once per goal. Every link here comes from the document or from a reviewer's own action.
 */
export function CurriculumHierarchy({ data, actions, selection, onLink, onUnlink }: {
  data: CurriculumData;
  actions: ReviewActions;
  selection: Selection;
  onLink: (competencyCode: string, loKey: string) => void;
  onUnlink: (linkKey: string) => void;
}) {
  const tree = useMemo(() => buildHierarchy(data), [data]);
  const [openGoals, setOpenGoals] = useState<Set<string>>(new Set());
  const [openComps, setOpenComps] = useState<Set<string>>(new Set());
  const [form, setForm] = useState({ comp: '', lo: '' });
  const flip = (set: Set<string>, key: string) => {
    const n = new Set(set);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  };
  const allLinks = data.competency_links.filter((l) => l.decision !== 'rejected');
  const linkKeys = useMemo(() => allLinks.map((l) => l.key), [allLinks]);
  const approved = allLinks.filter(isApprovedLink).length;
  const pendingCount = allLinks.length - approved;

  if (data.competencies.length === 0) {
    return <p className="rounded border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-600">This document lists no competencies, so there is no goal to competency to outcome hierarchy. Outcomes keep their goal mapping below, and you can map them by hand.</p>;
  }
  return (
    <section className="space-y-3" aria-label="Goal, competency and outcome hierarchy">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <label className="inline-flex items-center gap-1.5"><SelectAllCheckbox keys={linkKeys} selection={selection} label="Select all competency to outcome links" /> Select all links</label>
        <span><b className="tabular-nums text-slate-900">{allLinks.length}</b> competency to outcome links</span>
        <span><b className="tabular-nums text-emerald-700">{approved}</b> approved</span>
        <span><b className="tabular-nums text-amber-700">{pendingCount}</b> pending</span>
        <span><b className="tabular-nums text-slate-900">{tree.unmappedCompetencies.length}</b> competencies without outcomes</span>
        <span><b className="tabular-nums text-slate-900">{tree.outcomesWithoutCompetency.length}</b> outcomes without a competency</span>
      </div>

      <div className="space-y-2">
        {tree.goals.map(({ goal, competencies, uniqueOutcomes, approvedLinks, pendingLinks }) => {
          const goalOpen = openGoals.has(goal.key);
          return (
            <div key={goal.key} className="rounded border border-slate-200">
              <button type="button" aria-expanded={goalOpen} onClick={() => setOpenGoals(flip(openGoals, goal.key))} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                {goalOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                <span className="font-mono font-medium">{goal.code}</span>
                <span className="min-w-0 flex-1 truncate text-slate-600">{goal.description}</span>
                <span className="tabular-nums text-xs text-slate-500">{competencies.length} competencies · {uniqueOutcomes} outcomes · {approvedLinks} approved · {pendingLinks} pending</span>
              </button>
              {goalOpen && (
                <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                  {competencies.length === 0 && <p className="text-xs text-slate-500">No competency is listed under this goal.</p>}
                  {competencies.map(({ competency: c, outcomes, links }) => {
                    const compOpen = openComps.has(c.key);
                    return (
                      <div key={c.key} className="rounded border border-slate-100 bg-white">
                        <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 text-xs">
                          <button type="button" aria-expanded={compOpen} aria-label={`${compOpen ? 'Collapse' : 'Expand'} competency ${c.code}`} onClick={() => setOpenComps(flip(openComps, c.key))} className="rounded p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                            {compOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                          </button>
                          <span className="font-mono font-medium text-slate-900">{c.code}</span>
                          <span className="min-w-0 flex-1 text-slate-700">{c.description || <i className="text-slate-500">Not described in the document</i>}</span>
                          <span className="tabular-nums text-slate-500">{outcomes.length} outcomes</span>
                          <StatusPill status={c.decision ?? c.review_status} />
                          <PageLink page={c.page} actions={actions} />
                        </div>
                        {compOpen && (
                          <ul className="space-y-1 border-t border-slate-100 px-2 py-2">
                            {links.length === 0 && <li className="text-xs text-slate-500">No outcome is linked to this competency yet.</li>}
                            {links.map((l) => {
                              const lo = data.outcomes.find((o) => o.key === l.lo_key);
                              return (
                                <li key={l.key} className="flex flex-wrap items-start gap-2 rounded bg-slate-50 px-2 py-1.5 text-xs">
                                  <input type="checkbox" aria-label={`Select link ${c.code} to ${lo?.code ?? 'outcome'}`} checked={selection.selected.has(l.key)} onChange={() => selection.toggle(l.key)} />
                                  <span className="min-w-0 flex-1 text-slate-800">{lo?.description}{lo?.evidence && <span className="block text-[11px] text-slate-500" title={lo.evidence_context}>Source text: “{lo.evidence}”</span>}</span>
                                  <span title={l.evidence}><StatusPill status={linkStatusOf(l)} /></span>
                                  <PageLink page={lo?.page ?? null} actions={actions} />
                                  <DecisionButtons keys={[l.key]} decision={l.decision} actions={actions} />
                                  {!actions.readOnly && <Button size="sm" variant="outline" aria-label={`Remove link between ${c.code} and this outcome`} disabled={actions.busy} onClick={() => onUnlink(l.key)}><Trash2 className="size-3.5" /></Button>}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {tree.orphanCompetencies.length > 0 && (
          <p className="text-xs text-amber-700">{tree.orphanCompetencies.length} competencies name a goal that is not listed. Choose a parent goal for them in the competencies tab: {tree.orphanCompetencies.map((c) => c.code).join(', ')}.</p>
        )}
      </div>

      {!actions.readOnly && (
        <div className="flex flex-wrap items-end gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
          <label className="font-medium text-slate-700">Competency
            <select className="mt-1 block rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={form.comp} onChange={(e) => setForm({ ...form, comp: e.target.value })}>
              <option value="">Choose a competency</option>
              {data.competencies.filter((c) => c.decision !== 'rejected').map((c) => <option key={c.key} value={c.code}>{c.code}</option>)}
            </select>
          </label>
          <label className="min-w-[240px] flex-1 font-medium text-slate-700">Learning outcome
            <select className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={form.lo} onChange={(e) => setForm({ ...form, lo: e.target.value })}>
              <option value="">Choose an outcome</option>
              {data.outcomes.filter((o) => o.decision !== 'rejected').map((o) => <option key={o.key} value={o.key}>{o.description.slice(0, 90)}</option>)}
            </select>
          </label>
          <Button size="sm" disabled={actions.busy || !form.comp || !form.lo} onClick={() => { onLink(form.comp, form.lo); setForm({ comp: '', lo: '' }); }}>
            <Link2 className="size-3.5" /> Link outcome to competency
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Competencies without outcomes ({tree.unmappedCompetencies.length})</h3>
          <ul className="mt-1 space-y-1 text-xs text-slate-700">
            {tree.unmappedCompetencies.map((c) => <li key={c.key} className="rounded bg-slate-50 px-2 py-1"><span className="font-mono">{c.code}</span> {c.description.slice(0, 80)}</li>)}
            {tree.unmappedCompetencies.length === 0 && <li className="text-slate-500">Every competency has at least one outcome.</li>}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Outcomes without a competency ({tree.outcomesWithoutCompetency.length})</h3>
          <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto text-xs text-slate-700">
            {tree.outcomesWithoutCompetency.slice(0, 200).map((o) => <li key={o.key} className="rounded bg-slate-50 px-2 py-1">{o.description}</li>)}
            {tree.outcomesWithoutCompetency.length === 0 && <li className="text-slate-500">Every outcome is linked to a competency.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}
