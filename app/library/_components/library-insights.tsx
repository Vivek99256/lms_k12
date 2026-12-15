'use client';

import { SectionPanel } from '@/app/fees/_components/fees-shared';
import type { LibraryInsights, MaterialTypeRow } from '@/app/library/_lib/library-dashboard-api';
import { formatCount, formatPercent } from '@/app/fees/_lib/fees-format';

/**
 * The Library dashboard's briefing panels: the figures, how borrowing is going, how late the overdue books are, who is late and
 * which titles are read most.
 *
 * Presentational only. Every figure and every sentence comes from the server (LibraryDashboardInsights), which reads the same
 * circulation register the assistant reads. Nothing here is worked out or worded on the client.
 *
 * Laid out so that nothing sits in empty space: the panels beside each other are built to a similar height, and a panel the
 * reader may not see (the list of who is late, for the board) simply lets its neighbour take the row.
 */

type Kpis = NonNullable<LibraryInsights['kpis']>;

const TONE_VALUE = { good: 'text-emerald-600', warning: 'text-amber-600', danger: 'text-rose-600' } as const;

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string | null; tone?: keyof typeof TONE_VALUE }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone ? TONE_VALUE[tone] : 'text-slate-900'}`}>{value}</div>
      <div className="mt-0.5 min-h-4 text-xs text-slate-500">{hint}</div>
    </div>
  );
}

/** The five figures a librarian reads first. */
type KpiId = 'kpi.titles' | 'kpi.copies_in_catalog' | 'kpi.currently_issued' | 'kpi.overdue' | 'kpi.due_week';

export function LibraryKpiRow({ kpis, isVisible }: { kpis: Kpis; isVisible: (id: KpiId) => boolean }) {
  const onLoanShare = kpis.copies > 0 ? (kpis.on_loan / kpis.copies) * 100 : null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {isVisible('kpi.titles') ? <Kpi label="Titles" value={formatCount(kpis.titles)} hint="in the catalog" /> : null}
      {isVisible('kpi.copies_in_catalog') ? <Kpi label="Copies in catalog" value={formatCount(kpis.copies)} hint={`${formatCount(kpis.borrowers)} borrowers this year`} /> : null}
      {isVisible('kpi.currently_issued') ? (
        <Kpi label="On loan now" value={formatCount(kpis.on_loan)} hint={onLoanShare === null ? null : `${formatPercent(onLoanShare)} of copies`} />
      ) : null}
      {isVisible('kpi.overdue') ? (
        <Kpi
          label="Overdue"
          value={formatCount(kpis.overdue)}
          hint={kpis.longest_late === null ? 'Nothing is late' : `longest ${formatCount(kpis.longest_late)} days late`}
          tone={kpis.overdue > 0 ? 'danger' : 'good'}
        />
      ) : null}
      {isVisible('kpi.due_week') ? (
        <Kpi label="Due in 7 days" value={formatCount(kpis.due_week)} hint="send a reminder" tone={kpis.due_week > 0 ? 'warning' : undefined} />
      ) : null}
    </div>
  );
}

/** Issues and returns for each of the last six months, side by side. */
export function CirculationPanel({ series, kpis }: { series: NonNullable<LibraryInsights['series']>; kpis: Kpis }) {
  const max = Math.max(...series.flatMap((m) => [m.issued, m.returned]), 0);
  const total = series.reduce((sum, m) => sum + m.issued + m.returned, 0);

  return (
    <SectionPanel title="Circulation, last 6 months" description="Books issued and returned each month.">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Issued, last 30 days</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatCount(kpis.issued_30)}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Returned, last 30 days</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatCount(kpis.returned_30)}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Loans this year</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatCount(kpis.loans)}</dd>
        </div>
      </dl>

      {total === 0 ? (
        <p className="mt-6 text-sm text-slate-500">No book was issued or returned in the last six months.</p>
      ) : (
        <>
          <div className="mt-5 flex h-40 items-end gap-3" role="img" aria-label="Books issued and returned in each of the last six months">
            {series.map((m) => (
              <div key={m.month} className="flex h-full flex-1 flex-col justify-end">
                <div className="flex flex-1 items-end justify-center gap-1">
                  {[
                    { n: m.issued, cls: 'bg-indigo-500', what: 'issued' },
                    { n: m.returned, cls: 'bg-emerald-500', what: 'returned' },
                  ].map((bar) => (
                    <div key={bar.what} className="flex h-full flex-1 flex-col items-center justify-end">
                      <span className="mb-0.5 text-[10px] font-medium text-slate-500 tabular-nums">{bar.n > 0 ? bar.n : ''}</span>
                      <div
                        title={`${m.label}: ${bar.n} ${bar.what}`}
                        className={`w-full rounded-t ${bar.cls}`}
                        style={{ height: `${max > 0 ? Math.max((bar.n / max) * 100, bar.n > 0 ? 3 : 0) : 0}%`, maxHeight: '88%' }}
                      />
                    </div>
                  ))}
                </div>
                <span className="mt-1.5 text-center text-[11px] text-slate-500">{m.label.split(' ')[0]}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-indigo-500" aria-hidden />Issued</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-emerald-500" aria-hidden />Returned</span>
          </div>
        </>
      )}
    </SectionPanel>
  );
}

const AGEING_COLOUR = ['bg-amber-300', 'bg-amber-500', 'bg-orange-500', 'bg-rose-500'];

/** How late the overdue books are, in the bands a librarian chases by. */
export function OverdueAgeingPanel({ ageing, overdue, onLoan }: { ageing: NonNullable<LibraryInsights['ageing']>; overdue: number; onLoan: number }) {
  const max = Math.max(...ageing.map((b) => b.count), 0);

  return (
    <SectionPanel title="How late are they?" description="Overdue books by how long past their due date.">
      {overdue === 0 ? (
        <p className="text-sm text-slate-500">No book is overdue.</p>
      ) : (
        <ul className="space-y-3.5">
          {ageing.map((band, index) => (
            <li key={band.label}>
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-700">{band.label}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{formatCount(band.count)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${AGEING_COLOUR[index] ?? 'bg-rose-500'}`} style={{ width: `${max > 0 && band.count > 0 ? Math.max((band.count / max) * 100, 3) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {onLoan > 0 ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">{formatCount(overdue)}</span> of the {formatCount(onLoan)} books on loan are overdue
          {' '}(<span className="tabular-nums">{formatPercent((overdue / onLoan) * 100)}</span>).
        </p>
      ) : null}
    </SectionPanel>
  );
}

function lateTone(days: number): string {
  if (days >= 60) return 'bg-rose-50 text-rose-700 ring-rose-200';
  if (days >= 30) return 'bg-orange-50 text-orange-700 ring-orange-200';

  return 'bg-amber-50 text-amber-700 ring-amber-200';
}

/** Who is late, longest first, to chase. Names appear only for a reader names are for. */
export function OverdueBooksPanel({ rows, total }: { rows: NonNullable<LibraryInsights['overdue_books']>; total: number }) {
  return (
    <SectionPanel title="Overdue books" description={total > rows.length ? `The ${rows.length} longest overdue, of ${formatCount(total)}.` : 'Longest overdue first.'}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No book is overdue.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-3 font-medium">Book</th>
                <th className="py-2 pr-3 font-medium">Borrower</th>
                <th className="py-2 pr-3 font-medium">Due</th>
                <th className="py-2 text-right font-medium">Late by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3 font-medium text-slate-800">{row.title}</td>
                  <td className="py-2 pr-3 text-slate-600">{row.student || '—'}</td>
                  <td className="py-2 pr-3 text-slate-600 tabular-nums">{row.due_on}</td>
                  <td className="py-2 text-right">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset tabular-nums ${lateTone(row.days_late)}`}>
                      {formatCount(row.days_late)} days
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionPanel>
  );
}

/** The titles read most this year. */
export function TopTitlesPanel({ rows, wide = false }: { rows: NonNullable<LibraryInsights['top_titles']>; wide?: boolean }) {
  const max = Math.max(...rows.map((r) => r.issues), 0);

  return (
    <SectionPanel title="Most borrowed" description="Titles issued most this year.">
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No book has been issued this year.</p>
      ) : (
        <ol className={wide ? 'grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-2' : 'space-y-3'}>
          {rows.map((row, index) => (
            <li key={row.book_id}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate font-medium text-slate-700">
                  <span className="mr-1.5 text-slate-400 tabular-nums">{index + 1}</span>
                  {row.title}
                </span>
                <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{formatCount(row.issues)}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${max > 0 ? Math.max((row.issues / max) * 100, 3) : 0}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionPanel>
  );
}

const MIX_COLOURS = ['bg-indigo-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-violet-500', 'bg-teal-500', 'bg-slate-400'];

/** What the collection is made of: one bar, with a legend that does not depend on the colour alone. */
export function CatalogMixPanel({ rows }: { rows: MaterialTypeRow[] }) {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const total = sorted.reduce((sum, r) => sum + r.total, 0);

  return (
    <SectionPanel title="What the collection is made of" description="Active copies in the catalog, by material type.">
      {total === 0 ? (
        <p className="text-sm text-slate-500">The catalog has no copies.</p>
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Catalog by material type">
            {sorted.map((row, index) => (
              <div key={row.material_type} className={MIX_COLOURS[index % MIX_COLOURS.length]} style={{ width: `${(row.total / total) * 100}%` }} title={`${row.material_type}: ${row.total}`} />
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 xl:grid-cols-4">
            {sorted.map((row, index) => (
              <li key={row.material_type} className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2 text-slate-700">
                  <span className={`size-2.5 shrink-0 rounded-sm ${MIX_COLOURS[index % MIX_COLOURS.length]}`} aria-hidden />
                  <span className="truncate">{row.material_type}</span>
                </span>
                <span className="shrink-0 text-slate-500 tabular-nums">
                  <span className="font-semibold text-slate-900">{formatCount(row.total)}</span> · {formatPercent((row.total / total) * 100)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </SectionPanel>
  );
}
