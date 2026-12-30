'use client';

import { useMemo, useState } from 'react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { SourceBadge } from '@/app/documents/_components/curriculum-source-badge';
import { DecisionButtons, PageLink, RecordPill, type ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { SelectAllCheckbox, SelectionBar, type Selection } from '@/app/documents/_components/curriculum-selection';
import {
  hoursText,
  minutesText,
  periodsText,
  recalculate,
  type CurriculumReviewView,
} from '@/lib/documents/curriculum-data';

/**
 * Tab 3: instructional hours per source theme. A theme's hours are counted once, however many learning outcomes it has.
 * The period length comes from the school's period settings, or the reviewer's choice; it is never assumed, and
 * with none the periods read "Not configured". Changing it recalculates here at once and is saved as review state.
 */
export function CurriculumHoursTab({ view, actions, selection, onPeriod, onPractical, onEstimate, estimating, estimateNotice }: {
  view: CurriculumReviewView;
  actions: ReviewActions;
  selection: Selection;
  onPeriod: (minutes: number | null) => void;
  onPractical?: (minutes: number | null) => void;
  /** Ask the AI to estimate periods for the units that print none. Never overwrites a printed or typed value. */
  onEstimate?: (force: boolean) => void;
  estimating?: boolean;
  estimateNotice?: { tone: 'success' | 'info' | 'error'; text: string } | null;
}) {
  const { data, planning } = view;
  const [draft, setDraft] = useState<string>(planning.minutes ? String(planning.minutes) : '');
  const [hoursDraft, setHoursDraft] = useState<Record<string, string>>({});
  const [practicalDraft, setPracticalDraft] = useState<string>(planning.practical_source === 'manual' && planning.practical_minutes ? String(planning.practical_minutes) : '');
  const [periodDraft, setPeriodDraft] = useState<Record<string, string>>({});
  const practicalMinutes = practicalDraft.trim() !== '' && Number(practicalDraft) >= 10 && Number(practicalDraft) <= 240 ? Math.round(Number(practicalDraft)) : null;
  const hasPractical = data.themes.some((x) => x.kind === 'practical');
  const minutes = draft.trim() !== '' && Number(draft) >= 10 && Number(draft) <= 180 ? Math.round(Number(draft)) : null;
  const calc = useMemo(() => recalculate(data.themes, minutes), [data.themes, minutes]);
  const themeKeys = useMemo(() => calc.themes.map((th) => th.key), [calc.themes]);
  const pendingKeys = useMemo(() => calc.themes.filter((th) => th.decision === null).map((th) => th.key), [calc.themes]);
  const goalsByTheme = useMemo(() => new Map(data.themes.map((t) => [t.key, t.goal_refs])), [data.themes]);
  const t = view.totals;
  const source = planning.source === 'school_period_settings' ? 'from the school\u2019s period settings' : planning.source === 'manual' ? 'chosen by a reviewer' : 'no period length is set up';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-3">
        <label className="text-xs font-medium text-slate-700">
          Period length (minutes)
          <input
            type="number" min={10} max={180} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)}
            className="mt-1 block w-28 rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
            aria-describedby="period-source"
          />
        </label>
        <Button size="sm" variant="outline" disabled={actions.busy || actions.readOnly || minutes === planning.minutes} onClick={() => onPeriod(minutes)}>
          Save and recalculate
        </Button>
        <p id="period-source" className="text-xs text-slate-600">
          {minutes ? `Required periods use ${minutes} minutes, ${source}.` : `Required periods: Not configured (${source}). Enter the length of one period to see them.`}
        </p>
      </div>
      {hasPractical && (
        <div className="flex flex-wrap items-end gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-3">
          <label className="text-xs font-medium text-slate-700">
            Practical period length (minutes, optional)
            <input type="number" min={10} max={240} inputMode="numeric" value={practicalDraft} onChange={(e) => setPracticalDraft(e.target.value)}
              className="mt-1 block w-28 rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums" aria-describedby="practical-source" />
          </label>
          <Button size="sm" variant="outline" disabled={actions.busy || actions.readOnly || !onPractical || practicalMinutes === (planning.practical_source === 'manual' ? planning.practical_minutes ?? null : null)} onClick={() => onPractical?.(practicalMinutes)}>
            Save practical length
          </Button>
          <p id="practical-source" className="text-xs text-slate-600">
            {practicalMinutes ? `Practical periods use ${practicalMinutes} minutes.` : 'Practical periods use the same length as theory unless you set one here.'} Practical periods are not split across experiments.
          </p>
        </div>
      )}
      {(t.discrepancies?.length ?? 0) > 0 && (
        <InlineMessage type="error" text={`${t.discrepancies?.length} unit(s) print hours and periods that do not agree. Both are kept; check the PDF. ${(t.discrepancies ?? []).map((d) => d.name).join(', ')}`} />
      )}
      {t.partial && <InlineMessage type="error" text={`${t.without_duration} of ${t.themes} themes print no usable instructional hours, so the totals below are partial.`} />}
      {(() => {
        const theory = data.themes.filter((x) => x.kind !== 'practical');
        const estimated = theory.filter((x) => x.duration_source === 'ai_estimated').length;
        const missing = theory.filter((x) => x.duration_source !== 'ai_estimated' && !x.instructional_hours && !x.source_period_count).length;
        if (estimated === 0 && missing === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-3 rounded border border-fuchsia-200 bg-fuchsia-50 px-3 py-2 text-xs text-slate-800">
            <p className="min-w-0 flex-1">
              {estimated > 0 ? `${estimated} unit(s) have periods estimated by AI because the PDF prints none. They are estimates: check each one.` : `${missing} unit(s) print no periods or hours. The AI can estimate periods for them; you can still type your own.`}
            </p>
            {!actions.readOnly && onEstimate && (
              <Button size="sm" variant="outline" disabled={actions.busy || estimating} onClick={() => onEstimate(estimated > 0)}>
                {estimated > 0 ? 'Estimate again' : 'Estimate periods with AI'}
              </Button>
            )}
            {estimateNotice && <InlineMessage type={estimateNotice.tone} text={estimateNotice.text} />}
          </div>
        );
      })()}

      <SelectionBar own={themeKeys} shown={themeKeys} selection={selection} noun="source themes" />
      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
            <tr>
              <th className="w-8 px-3 py-2"><SelectAllCheckbox keys={pendingKeys} selection={selection} label="Select all source themes" /></th>
              <th className="px-3 py-2">Source theme</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Std</th>
              <th className="px-3 py-2">Goals</th>
              <th className="px-3 py-2 text-right">Learning outcomes</th>
              <th className="px-3 py-2 text-right">Instructional hours</th>
              <th className="px-3 py-2 text-right">Teaching minutes</th>
              <th className="px-3 py-2 text-right">Periods (printed)</th>
              <th className="px-3 py-2 text-right">Required periods</th>
              <th className="px-3 py-2">How worked out</th>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {calc.themes.map((th) => (
              <tr key={th.key} className="align-top">
                <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${th.name}`} checked={selection.selected.has(th.key)} onChange={() => selection.toggle(th.key)} /></td>
                <td className="max-w-[260px] px-3 py-2">
                  <p className="font-medium text-slate-900">{th.number !== null ? `${th.number}. ` : ''}{th.name}</p>
                  <p className="text-[11px] text-slate-500">printed: {th.original_duration_text ?? 'no duration'}{th.duration_corrected ? ' · corrected by a reviewer' : ''}</p>
                  {th.original_duration_unit === 'periods' && <p className="text-[11px] text-amber-700">Given in periods ({th.source_period_count ?? '–'}); kept as the source\u2019s count.</p>}
                  {th.warnings.map((w) => <p key={w} className="text-[11px] text-amber-700">{w}</p>)}
                </td>
                <td className="px-3 py-2 text-slate-700">{th.kind === 'practical' ? 'Practical' : 'Theory'} {th.source_type && <SourceBadge type={th.source_type} />}</td>
                <td className="px-3 py-2 tabular-nums text-slate-700">{th.standard_number ?? '–'}</td>
                <td className="px-3 py-2 text-xs text-slate-700">{(goalsByTheme.get(th.key) ?? []).join(', ') || '–'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{th.outcome_count}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {actions.readOnly ? hoursText(th.instructional_hours) : (
                    <span className="inline-flex items-center justify-end gap-1">
                      <input
                        type="number" step="0.5" min="0.5" aria-label={`Instructional hours for ${th.name}`}
                        className="w-16 rounded border border-slate-300 px-1 py-1 text-right text-sm tabular-nums"
                        value={hoursDraft[th.key] ?? (th.instructional_hours ?? '')}
                        onChange={(e) => setHoursDraft((d) => ({ ...d, [th.key]: e.target.value }))}
                        onBlur={() => {
                          const v = hoursDraft[th.key];
                          if (v !== undefined && v !== '' && Number(v) > 0 && Number(v) !== th.instructional_hours) actions.edit(th.key, { instructional_hours: Number(v) });
                          setHoursDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== th.key)));
                        }}
                      />
                      <span className="text-xs text-slate-500">h</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{minutesText(th.teaching_minutes)}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {actions.readOnly ? (th.source_period_count ?? 'Not available') : (
                    <input type="number" min={1} aria-label={`Periods for ${th.name}`} placeholder="–"
                      className="w-16 rounded border border-slate-300 px-1 py-1 text-right text-sm tabular-nums"
                      value={periodDraft[th.key] ?? (th.source_period_count ?? '')}
                      onChange={(e) => setPeriodDraft((d) => ({ ...d, [th.key]: e.target.value }))}
                      onBlur={() => {
                        const v = periodDraft[th.key];
                        if (v !== undefined && v !== '' && Number(v) > 0 && Number(v) !== th.source_period_count) actions.edit(th.key, { source_period_count: Number(v) });
                        setPeriodDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== th.key)));
                      }} />
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {th.resolved?.periods ?? periodsText(th.required_periods, minutes)}
                  {th.duration_source === 'ai_estimated' && <p className="text-[11px] text-fuchsia-700">AI estimate</p>}
                </td>
                <td className="max-w-[220px] px-3 py-2 text-[11px] text-slate-600">
                  {th.resolved?.note ?? th.calculation_note ?? (th.resolved ? 'Not enough information to calculate.' : '–')}
                  {th.resolved?.discrepancy?.message && <span className="block text-amber-700">{th.resolved.discrepancy.message}</span>}
                  {th.detail?.sections?.map((s) => (
                    <span key={s.name ?? ''} className="block text-slate-500">{s.name}: {(s.experiments?.length ?? 0)} experiments, {(s.activities?.length ?? 0)} activities</span>
                  ))}
                </td>
                <td className="px-3 py-2"><PageLink page={th.page} actions={actions} /></td>
                <td className="px-3 py-2"><RecordPill r={th} /></td>
                <td className="px-3 py-2">
                  <DecisionButtons keys={[th.key]} decision={th.decision} actions={actions} flagged={th.review_status === 'needs_review'} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-300 bg-slate-50 text-sm font-semibold">
            <tr>
              <td className="px-3 py-2" colSpan={6}>Total ({t.with_duration} of {t.themes} themes{t.partial ? ', partial' : ''})</td>
              <td className="px-3 py-2 text-right tabular-nums">{hoursText(t.hours)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{minutesText(t.minutes)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{periodsText(calc.total, minutes, t.partial)}</td>
              <td colSpan={5} />
            </tr>
            {t.theory && t.practical && (
              <tr className="text-xs font-normal text-slate-700">
                <td className="px-3 py-2" colSpan={6}>Theory {t.theory.units} unit(s), practical {t.practical.units} unit(s): each is counted once; document totals are not added on top.</td>
                <td className="px-3 py-2 text-right tabular-nums" colSpan={2}>Theory {t.theory.periods ?? 'n/a'} + practical {t.practical.periods ?? 'n/a'} periods</td>
                <td colSpan={5} />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Hours belong to the source theme, not to each learning outcome. Required periods = teaching minutes ÷ period length, rounded up per theme; the teaching minutes are never replaced by the rounded capacity.
      </p>
    </div>
  );
}
