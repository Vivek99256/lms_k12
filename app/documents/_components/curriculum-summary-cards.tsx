'use client';

import { hoursText, minutesText, periodsText, type CurriculumReviewView } from '@/lib/documents/curriculum-data';

/**
 * Summary cards. A figure the server cannot give is shown as unavailable or partial, never as a misleading 0:
 * hours and minutes are "partial" when some themes print no duration, and periods read "Not configured" with no period length.
 */
export function CurriculumSummaryCards({ view }: { view: CurriculumReviewView }) {
  const t = view.totals;
  const periods = periodsText(t.required_periods, t.period_minutes, t.partial);
  const th = t.theory;
  const pr = t.practical;
  // Before a standard is chosen a multi-standard PDF would add every standard together, so no period total is shown.
  const choose = view.data.scope?.status === 'choose_standard';
  const kindPeriods = (k?: { periods: number | null; partial: boolean }) => (choose ? 'Choose a standard' : k && k.periods !== null ? `${k.periods}${k.partial ? ' (partial)' : ''}` : 'Not available');
  const missing = t.missing?.length ?? 0;
  const cards: Array<[string, string, string?]> = [
    ['Units and themes', String(t.units ?? t.themes)],
    ['Theory periods', kindPeriods(th), th && th.hours !== null ? hoursText(th.hours) : undefined],
    ['Practical periods', pr && pr.units > 0 ? kindPeriods(pr) : 'None in this document', pr && pr.hours !== null ? hoursText(pr.hours) : undefined],
    ['Missing information', String(missing), missing ? 'See the list above' : undefined],
    ['Curricular goals', String(t.goals)],
    ['Competencies', String(t.competencies ?? 0), t.unmapped_competencies ? `${t.unmapped_competencies} without outcomes` : undefined],
    ['Learning outcomes', String(t.outcomes), t.outcomes_without_competency ? `${t.outcomes_without_competency} without a competency` : undefined],
    ['Source themes', String(t.themes)],
    ['Instructional hours', hoursText(t.hours), t.partial ? 'Partial' : undefined],
    ['Teaching duration', minutesText(t.minutes), t.partial ? 'Partial' : undefined],
    ['Required periods', periods, t.period_minutes ? `at ${t.period_minutes} min` : 'Set the period length in the hours tab'],
    ['Mapped outcomes', String(t.mapped_outcomes)],
    ['Unmapped outcomes', String(t.unmapped_outcomes)],
    ['Needs review', String(t.needs_review)],
    ['Approved records', String(t.approved)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
      {cards.map(([label, value, note]) => (
        <div key={label} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          <dt className="text-slate-500">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
          {note && <p className="text-[11px] text-slate-500">{note}</p>}
        </div>
      ))}
    </dl>
  );
}
