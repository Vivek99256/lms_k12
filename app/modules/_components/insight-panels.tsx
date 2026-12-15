'use client';

import type { ReactNode } from 'react';

import { SectionPanel } from '@/app/fees/_components/fees-shared';
import { formatCount, formatPercent } from '@/app/fees/_lib/fees-format';

/**
 * The panels the redesigned module dashboards are built from: figures, ranked bars, a month-by-month chart, a one-bar mix, a
 * table and a plain list.
 *
 * Presentational only. Every figure and every sentence is the server's; nothing here works anything out beyond drawing a bar's
 * length. Built so that panels beside each other can end level (see `Stretch`) and so nothing sits in empty space.
 */

/** Hands a row's height to the panel inside it, so two panels in a row end at the same line. */
export function Stretch({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`h-full [&>section]:h-full ${className}`}>{children}</div>;
}

const TONE_VALUE = { good: 'text-emerald-600', warning: 'text-amber-600', danger: 'text-rose-600' } as const;

export type KpiItem = { key: string; label: string; value: string; hint?: string | null; tone?: keyof typeof TONE_VALUE };

/** The figures a reader looks at first: one card each, up to five across. */
export function KpiGrid({ items }: { items: KpiItem[] }) {
  if (items.length === 0) return null;

  const columns = items.length >= 5 ? 'xl:grid-cols-5' : items.length === 4 ? 'xl:grid-cols-4' : items.length === 3 ? 'xl:grid-cols-3' : '';

  return (
    <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${columns}`}>
      {items.map((item) => (
        <div key={item.key} className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">{item.label}</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${item.tone ? TONE_VALUE[item.tone] : 'text-slate-900'}`}>{item.value}</div>
          <div className="mt-0.5 min-h-4 text-xs text-slate-500">{item.hint}</div>
        </div>
      ))}
    </div>
  );
}

export type BarRow = { key: string; label: string; value: number; display?: string; hint?: string | null };

/** Ranked bars, longest first as given. `wide` lays the rows in two columns for a panel that has a whole row to itself. */
export function RankedBarsPanel({
  title,
  description,
  rows,
  emptyText,
  wide = false,
  colour = 'bg-indigo-500',
  footer,
}: {
  title: string;
  description?: string;
  rows: BarRow[];
  emptyText: string;
  wide?: boolean;
  colour?: string;
  /** A line under the bars (a total, a note). */
  footer?: ReactNode;
}) {
  const max = Math.max(...rows.map((r) => r.value), 0);

  return (
    <SectionPanel title={title} description={description}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <ul className={wide ? 'grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-2' : 'space-y-3'}>
          {rows.map((row) => (
            <li key={row.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate font-medium text-slate-700">{row.label}</span>
                <span className="shrink-0 text-slate-500">
                  <span className="font-semibold text-slate-900 tabular-nums">{row.display ?? formatCount(row.value)}</span>
                  {row.hint ? <span className="tabular-nums"> · {row.hint}</span> : null}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${colour}`} style={{ width: `${max > 0 && row.value > 0 ? Math.max((row.value / max) * 100, 2) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {footer && rows.length > 0 ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{footer}</p> : null}
    </SectionPanel>
  );
}

/** One value per month (or any period), as columns. Quiet periods stay in place as empty columns so the shape is honest. */
export function TrendPanel({
  title,
  description,
  points,
  stats,
  emptyText,
  unit = '',
  colour = 'bg-indigo-500',
}: {
  title: string;
  description?: string;
  points: Array<{ key: string; label: string; value: number }>;
  /** Small figures shown above the chart. */
  stats?: Array<{ key: string; label: string; value: string }>;
  emptyText: string;
  unit?: string;
  colour?: string;
}) {
  const max = Math.max(...points.map((p) => p.value), 0);
  const total = points.reduce((sum, p) => sum + p.value, 0);

  return (
    <SectionPanel title={title} description={description}>
      {stats && stats.length > 0 ? (
        <dl className={`grid gap-3 text-sm ${stats.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {stats.map((s) => (
            <div key={s.key} className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-xs text-slate-500">{s.label}</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {total === 0 ? (
        <p className="mt-5 text-sm text-slate-500">{emptyText}</p>
      ) : (
        <div className="mt-5 flex h-40 items-end gap-3" role="img" aria-label={title}>
          {points.map((p) => (
            <div key={p.key} className="flex h-full flex-1 flex-col justify-end">
              <div className="flex flex-1 flex-col items-center justify-end">
                <span className="mb-0.5 text-[10px] font-medium text-slate-500 tabular-nums">{p.value > 0 ? p.value : ''}</span>
                <div
                  title={`${p.label}: ${p.value}${unit}`}
                  className={`w-full max-w-14 rounded-t ${colour}`}
                  style={{ height: `${max > 0 ? Math.max((p.value / max) * 100, p.value > 0 ? 3 : 0) : 0}%`, maxHeight: '88%' }}
                />
              </div>
              <span className="mt-1.5 text-center text-[11px] text-slate-500">{p.label.split(' ')[0]}</span>
            </div>
          ))}
        </div>
      )}
    </SectionPanel>
  );
}

const MIX_COLOURS = ['bg-indigo-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-violet-500', 'bg-teal-500', 'bg-slate-400'];

/** What a whole is made of: one bar, with a legend that does not depend on the colour alone. */
export function MixPanel({ title, description, rows, emptyText }: { title: string; description?: string; rows: Array<{ key: string; label: string; total: number }>; emptyText: string }) {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const total = sorted.reduce((sum, r) => sum + r.total, 0);

  return (
    <SectionPanel title={title} description={description}>
      {total === 0 ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={title}>
            {sorted.map((row, index) => (
              <div key={row.key} className={MIX_COLOURS[index % MIX_COLOURS.length]} style={{ width: `${(row.total / total) * 100}%` }} title={`${row.label}: ${row.total}`} />
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-8 gap-y-2 text-sm">
            {sorted.map((row, index) => (
              <li key={row.key} className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2 text-slate-700">
                  <span className={`size-2.5 shrink-0 rounded-sm ${MIX_COLOURS[index % MIX_COLOURS.length]}`} aria-hidden />
                  <span className="truncate">{row.label}</span>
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

export type TableColumn = { key: string; label: string; align?: 'left' | 'right' };

/** A table of people or records. Cells are nodes, so a status can be a chip. */
export function TablePanel({
  title,
  description,
  columns,
  rows,
  emptyText,
}: {
  title: string;
  description?: string;
  columns: TableColumn[];
  rows: Array<{ key: string; cells: ReactNode[] }>;
  emptyText: string;
}) {
  return (
    <SectionPanel title={title} description={description}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                {columns.map((c) => (
                  <th key={c.key} className={`py-2 pr-3 font-medium last:pr-0 ${c.align === 'right' ? 'text-right' : ''}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-b border-slate-100 last:border-0">
                  {row.cells.map((cell, i) => (
                    <td key={columns[i]?.key ?? i} className={`py-2 pr-3 last:pr-0 ${columns[i]?.align === 'right' ? 'text-right' : 'text-slate-700'}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionPanel>
  );
}

/** A plain list of rows: a title, a line under it, and a value at the end. */
export function RowsPanel({
  title,
  description,
  rows,
  emptyText,
}: {
  title: string;
  description?: string | null;
  rows: Array<{ key: string; title: string; detail?: string; value?: string }>;
  emptyText: string;
}) {
  return (
    <SectionPanel title={title} description={description ?? undefined}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((row) => (
            <li key={row.key} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{row.title}</p>
                {row.detail ? <p className="truncate text-xs text-slate-500">{row.detail}</p> : null}
              </div>
              {row.value ? <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">{row.value}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}

const CHIP_TONE = {
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  neutral: 'bg-slate-50 text-slate-600 ring-slate-200',
} as const;

/** A small status pill: "173 days", "Urgent". */
export function Chip({ tone = 'neutral', children }: { tone?: keyof typeof CHIP_TONE; children: ReactNode }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset tabular-nums ${CHIP_TONE[tone]}`}>{children}</span>;
}
