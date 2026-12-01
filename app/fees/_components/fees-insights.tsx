'use client';

import { Info } from 'lucide-react';

import { SectionPanel } from '@/app/fees/_components/fees-shared';
import { AttentionCards } from '@/app/modules/_components/attention-cards';
import type {
  FeesClassPending,
  FeesInsights,
  FeesTrend,
} from '@/app/fees/_lib/fees-dashboard-api';
import { formatCount, formatPercent, formatRupees, formatRupeesShort, formatShortDate } from '@/app/fees/_lib/fees-format';

/**
 * The Fees dashboard's briefing: what to do first, which classes carry the pending money, how fast money is coming in and who
 * owes the most.
 *
 * Presentational only. Every figure and every sentence comes from the server (FeesDashboardInsights), which reads the same
 * ledger the assistant reads, so this page and the chat agree. Nothing here is worked out or worded on the client.
 *
 * Laid out to leave no dead space: the attention items are cards in a grid that each lead with their number, and the panels
 * beside each other are built to a similar height.
 */

/** What to do first, in order. Empty is a good answer, and says so. */
export function FeesAttentionPanel({ insights }: { insights: FeesInsights }) {
  const items = insights.attention ?? [];

  if (!insights.available) {
    return (
      <SectionPanel title="Needs your attention">
        <div className="flex items-start gap-2 text-sm text-slate-600">
          <Info className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
          <p>{insights.reason || 'The fee figures are not available right now.'}</p>
        </div>
      </SectionPanel>
    );
  }

  return (
    <SectionPanel
      title="Needs your attention"
      description="Worked out from the same fee ledger the assistant reads, in order of importance."
    >
      <AttentionCards items={items} emptyText="Nothing on fees needs you urgently right now. Dues are being paid at the usual pace." />
    </SectionPanel>
  );
}

/** The classes that carry the pending money, biggest first. Bar length is that class's share of the largest. */
export function FeesClassPendingPanel({ classes, total }: { classes: FeesClassPending[]; total: number }) {
  const max = Math.max(...classes.map((c) => c.outstanding), 0);

  return (
    <SectionPanel
      title="Pending by class"
      description={total > classes.length ? `The ${classes.length} classes with the most pending, of ${total}.` : 'Every class, most pending first.'}
    >
      {classes.length === 0 ? (
        <p className="text-sm text-slate-500">No class has any pending fee.</p>
      ) : (
        <ul className="space-y-3.5">
          {classes.map((row) => (
            <li key={row.standard_id}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="font-medium text-slate-700">{row.label}</span>
                <span className="text-slate-500">
                  <span className="font-semibold text-slate-900 tabular-nums">{formatRupeesShort(row.outstanding)}</span>
                  {' · '}
                  <span className="tabular-nums">
                    {formatCount(row.owing)} of {formatCount(row.accounts)} owing
                  </span>
                  {' · '}
                  <span className="tabular-nums">{formatPercent(row.collection_rate)} paid</span>
                </span>
              </div>
              <div
                className="h-2.5 rounded-full bg-slate-100"
                role="img"
                aria-label={`${row.label}: ${formatRupees(row.outstanding)} pending, ${row.owing} of ${row.accounts} students owing, ${formatPercent(row.collection_rate)} collected`}
              >
                <div
                  className="h-full rounded-full bg-indigo-500"
                  style={{ width: `${max > 0 ? Math.max((row.outstanding / max) * 100, 1.5) : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}

/** Money received over the last 30 days, with today, the last week and the usual day beside it. */
export function FeesTrendPanel({ trend }: { trend: FeesTrend }) {
  if (!trend.available) {
    return (
      <SectionPanel title="Collection, last 30 days">
        <p className="text-sm text-slate-500">The daily collection could not be read just now.</p>
      </SectionPanel>
    );
  }

  const max = Math.max(...trend.days.map((d) => d.amount), 0);

  return (
    <SectionPanel title="Collection, last 30 days" description="Fees received each day.">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Today</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatRupees(trend.today?.amount ?? 0)}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Last 7 days</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">{formatRupees(trend.last_7_days?.amount ?? 0)}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <dt className="text-xs text-slate-500">Usual per day</dt>
          <dd className="font-semibold text-slate-900 tabular-nums">
            {trend.average_daily === null ? '—' : formatRupees(trend.average_daily)}
          </dd>
        </div>
      </dl>

      {trend.days.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No fee was received in the last 30 days.</p>
      ) : (
        <div className="mt-4 flex h-28 items-end gap-0.5" role="img" aria-label={`Daily fee collection over the last ${trend.days.length} days with receipts`}>
          {trend.days.map((day) => (
            <div
              key={day.date}
              title={`${formatShortDate(day.date)}: ${formatRupees(day.amount)} in ${day.receipts} receipt${day.receipts === 1 ? '' : 's'}`}
              className="flex-1 rounded-t bg-indigo-500/80 hover:bg-indigo-600"
              style={{ height: `${max > 0 ? Math.max((day.amount / max) * 100, 3) : 0}%` }}
            />
          ))}
        </div>
      )}

      <p className="mt-2 text-xs text-slate-500">
        {trend.last_receipt_date ? `Last receipt: ${formatShortDate(trend.last_receipt_date)}.` : 'No receipt on record in this period.'}
        {' Only days with a receipt are drawn.'}
      </p>
    </SectionPanel>
  );
}

/** How old the pending money is, with what an owing student owes on average. */
export function FeesAgingPanel({
  aging,
  outstanding,
  averageOwed,
}: {
  aging: Array<{ label: string; amount: number }>;
  outstanding: number;
  averageOwed: number | null;
}) {
  return (
    <SectionPanel title="How old is the pending money?" description="By how long each due has been overdue.">
      {aging.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing is overdue.</p>
      ) : (
        <ul className="space-y-3">
          {aging.map((band) => {
            const share = outstanding > 0 ? (band.amount / outstanding) * 100 : 0;

            return (
              <li key={band.label}>
                <div className="mb-1 flex items-baseline justify-between text-xs">
                  <span className="font-medium text-slate-700">{band.label}</span>
                  <span className="text-slate-500">
                    <span className="font-semibold text-slate-900 tabular-nums">{formatRupeesShort(band.amount)}</span>
                    {' · '}
                    <span className="tabular-nums">{formatPercent(share)}</span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(Math.max(share, 1.5), 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {averageOwed !== null ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          A student who owes, owes <span className="font-semibold text-slate-900 tabular-nums">{formatRupees(averageOwed)}</span> on average.
        </p>
      ) : null}
    </SectionPanel>
  );
}

/** Who owes the most, largest first, with each balance drawn against the biggest. */
export function FeesTopAccountsPanel({ rows }: { rows: NonNullable<FeesInsights['top_accounts']> }) {
  const max = Math.max(...rows.map((r) => r.outstanding), 0);

  return (
    <SectionPanel title="Who owes the most" description="The largest balances, to call first.">
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No student has a pending balance.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-3 font-medium">Student</th>
                <th className="py-2 pr-3 font-medium">Class</th>
                <th className="hidden w-1/3 py-2 pr-3 font-medium md:table-cell">Against the largest</th>
                <th className="py-2 text-right font-medium">Pending</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.student_id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3 text-slate-800">{row.name}</td>
                  <td className="py-2 pr-3 text-slate-600">{row.class}</td>
                  <td className="hidden py-2 pr-3 md:table-cell">
                    <div className="h-2 rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-rose-400" style={{ width: `${max > 0 ? Math.max((row.outstanding / max) * 100, 2) : 0}%` }} />
                    </div>
                  </td>
                  <td className="py-2 text-right font-semibold text-slate-900 tabular-nums">{formatRupees(row.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionPanel>
  );
}
