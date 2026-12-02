'use client';

import { ArrowDown, ArrowUp, CheckCircle2, Clock, Sparkles } from 'lucide-react';

import { SectionPanel } from '@/app/fees/_components/fees-shared';

/**
 * What the Brain's nightly run found about this module: what is new since yesterday, what was resolved, and how each open finding
 * has moved since it was first raised. Shared by every dashboard.
 *
 * Everything comes from the server (`IntelligenceFeed`). The server sends nothing when the module has no intelligence rules or the
 * reader is not meant to see it, and this then draws nothing: no panel is better than an empty "all clear". A run that is more than
 * two days old says so in plain words, because yesterday's "new" is then not yesterday's.
 */
export type IntelligenceItem = {
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | string;
  is_new?: boolean;
  affected?: number;
  total?: number;
  unit?: string;
  /** More affected now than when first seen (positive) or fewer (negative). Absent when it has not moved. */
  change_since_first_seen?: number;
  first_seen?: string;
  /** Present only for readers who act on the finding. */
  what?: string;
  action?: string;
  owner?: string;
};

export type IntelligenceFindings = {
  as_of: string;
  age_days: number;
  stale: boolean;
  open: number;
  new_since_yesterday: number;
  resolved_since_yesterday: number;
  worse: number;
  better: number;
  items: IntelligenceItem[];
  more: number;
};

/** One dashboard figure compared with the latest earlier day on file. */
export type FigureChange = {
  label: string;
  now: string;
  before: string;
  /** Signed ("+3", "−2.5 pts", "+₹50,000") or "No change". */
  change: string;
  direction: 'up' | 'down' | 'flat';
  /** Whether the move is good or bad news, where the figure says which way is better. */
  tone: 'good' | 'bad' | 'neutral';
  since: string;
  trend: number[];
};

export type IntelligenceChanges = {
  /** The day the comparison is against; null when nothing earlier is on file yet. */
  since: string | null;
  /** The first day figures were recorded, when there is nothing earlier to compare with. */
  started: string | null;
  items: FigureChange[];
};

export type Intelligence = {
  findings: IntelligenceFindings | null;
  changes: IntelligenceChanges | null;
};

const SEVERITY: Record<string, string> = {
  critical: 'bg-rose-50 text-rose-700 ring-rose-200',
  high: 'bg-rose-50 text-rose-700 ring-rose-200',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  low: 'bg-slate-50 text-slate-600 ring-slate-200',
};

function shortDate(ymd: string): string {
  const date = new Date(`${ymd}T00:00:00`);
  return Number.isNaN(date.getTime()) ? ymd : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Stat({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
      <div className={`text-xl font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

const CHANGE_TONE: Record<FigureChange['tone'], string> = {
  good: 'text-emerald-600',
  bad: 'text-rose-600',
  neutral: 'text-slate-500',
};

const SPARK_STROKE: Record<FigureChange['tone'], string> = {
  good: '#059669',
  bad: '#e11d48',
  neutral: '#64748b',
};

/** The last few days of one figure as a small line. Drawn only from two or more recorded days; flat when they are all equal. */
function Sparkline({ values, tone }: { values: number[]; tone: FigureChange['tone'] }) {
  if (values.length < 2) return null;

  const width = 64;
  const height = 20;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * (width - 2) + 1;
      const y = span === 0 ? height / 2 : height - 2 - ((value - min) / span) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0" role="img" aria-label={`Last ${values.length} days`}>
      <polyline points={points} fill="none" stroke={SPARK_STROKE[tone]} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function dayLabel(ymd: string): string {
  const date = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(date.getTime())) return ymd;

  const yesterday = new Date();
  yesterday.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);

  return date.getTime() === yesterday.getTime() ? 'yesterday' : shortDate(ymd);
}

function ChangesSection({ changes }: { changes: IntelligenceChanges }) {
  if (changes.items.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-600">
        <Clock className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
        <p>
          These figures are being recorded from {changes.started ? shortDate(changes.started) : 'today'}. The comparison with the day before appears from
          tomorrow.
        </p>
      </div>
    );
  }

  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {changes.items.map((item) => (
        <li key={item.label} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          <div className="text-xs font-medium text-slate-500">{item.label}</div>
          <div className="mt-1 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold tabular-nums text-slate-900">{item.now}</div>
              <div className={`flex items-center gap-0.5 text-xs font-medium ${CHANGE_TONE[item.tone]}`}>
                {item.direction === 'up' ? <ArrowUp className="size-3" aria-hidden /> : item.direction === 'down' ? <ArrowDown className="size-3" aria-hidden /> : null}
                {item.change}
              </div>
            </div>
            <Sparkline values={item.trend} tone={item.tone} />
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            was {item.before} {dayLabel(item.since)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function FindingsSection({ findings }: { findings: IntelligenceFindings }) {
  const { stale, age_days: ageDays } = findings;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">What the intelligence run found</h3>
        <p className="text-xs text-slate-500">
          Refreshed {shortDate(findings.as_of)}
          {stale ? ` — ${ageDays} days ago` : ''}. New means first raised since yesterday.
        </p>
      </div>

      {stale ? (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>The last run was {ageDays} days ago, so these findings may be out of date and “new” does not mean new since yesterday.</p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={findings.open} label="Open findings" tone="text-slate-900" />
        <Stat value={findings.new_since_yesterday} label="New since yesterday" tone={findings.new_since_yesterday > 0 ? 'text-amber-600' : 'text-slate-900'} />
        <Stat value={findings.resolved_since_yesterday} label="Resolved since yesterday" tone={findings.resolved_since_yesterday > 0 ? 'text-emerald-600' : 'text-slate-900'} />
        <Stat value={findings.worse} label="Worse than when first seen" tone={findings.worse > 0 ? 'text-rose-600' : 'text-slate-900'} />
      </div>

      {findings.items.length === 0 ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>No finding is open for this module.</p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {findings.items.map((item) => {
            const change = item.change_since_first_seen;

            return (
              <li key={item.title} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${SEVERITY[item.severity] ?? SEVERITY.low}`}>
                    {item.severity}
                  </span>
                  {item.is_new ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200 ring-inset">
                      <Sparkles className="size-3" aria-hidden /> New
                    </span>
                  ) : null}
                  {change !== undefined ? (
                    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${change > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {change > 0 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
                      {Math.abs(change)} {change > 0 ? 'more' : 'fewer'} than when first seen
                    </span>
                  ) : null}
                  {item.first_seen ? <span className="ml-auto text-xs text-slate-400">First seen {shortDate(item.first_seen)}</span> : null}
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-900">{item.title}</p>
                {item.what ? <p className="mt-0.5 text-sm leading-6 text-slate-600">{item.what}</p> : null}
                {item.action ? (
                  <p className="mt-1 text-sm text-indigo-700">
                    <span className="font-semibold">What to do: </span>
                    {item.action}
                    {item.owner ? <span className="text-slate-500"> ({item.owner})</span> : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {findings.more > 0 ? <p className="mt-3 text-xs text-slate-500">And {findings.more} more open finding{findings.more === 1 ? '' : 's'}.</p> : null}
    </div>
  );
}

export function IntelligencePanel({ intelligence }: { intelligence?: Intelligence | null }) {
  if (!intelligence || (!intelligence.findings && !intelligence.changes)) return null;

  const { findings, changes } = intelligence;
  const since = changes?.since ? dayLabel(changes.since) : null;

  return (
    <SectionPanel
      title="What changed"
      description={
        changes && changes.items.length > 0
          ? `Each figure against ${since}, with its last few days. Green is the better direction, red the worse.`
          : 'How this module has moved, from the figures and the nightly intelligence run.'
      }
    >
      <div className="space-y-5">
        {changes ? <ChangesSection changes={changes} /> : null}
        {findings ? <FindingsSection findings={findings} /> : null}
      </div>
    </SectionPanel>
  );
}
