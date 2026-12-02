'use client';

import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';

/**
 * The "needs your attention" cards, shared by the Fees dashboard and every module dashboard.
 *
 * Each card leads with its own number, then says what it is, why it matters and what to do about it. The grid has two columns
 * and an odd last card takes the whole row, so it never ends in a gap. Everything shown comes from the server; nothing is
 * worded or worked out here.
 */
export type AttentionItem = {
  title: string;
  detail: string;
  do: string;
  tone: 'danger' | 'warning' | 'neutral';
  figure?: string;
  figure_label?: string;
  /** The screen this card is about, for a reader who acts on it. */
  link?: { label: string; href: string };
};

const TONE: Record<AttentionItem['tone'], { bar: string; figure: string; chip: string; label: string }> = {
  danger: { bar: 'border-t-rose-500', figure: 'text-rose-600', chip: 'bg-rose-50 text-rose-700 ring-rose-200', label: 'Urgent' },
  warning: { bar: 'border-t-amber-500', figure: 'text-amber-600', chip: 'bg-amber-50 text-amber-700 ring-amber-200', label: 'Needs a look' },
  neutral: { bar: 'border-t-slate-400', figure: 'text-slate-700', chip: 'bg-slate-50 text-slate-600 ring-slate-200', label: 'Keep an eye on' },
};

/** Who this dashboard is shaped for, so a reader knows why they see what they see (and what they do not). */
export type Audience = { role: string; view: string; label: string; note: string; people: boolean };

export function AudienceStrip({ audience }: { audience?: Audience | null }) {
  if (!audience) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-slate-600">
      <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200 ring-inset">{audience.label}</span>
      <span>{audience.note}</span>
    </div>
  );
}

export function AttentionCards({ items, emptyText }: { items: AttentionItem[]; emptyText: string }) {
  if (items.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{emptyText}</p>
      </div>
    );
  }

  return (
    <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {items.map((item, index) => {
        const tone = TONE[item.tone] ?? TONE.neutral;

        return (
          <li
            key={item.title}
            className={`flex flex-col rounded-lg border border-t-4 border-slate-200 bg-white p-4 md:[&:last-child:nth-child(odd)]:col-span-2 ${tone.bar}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {item.figure ? (
                  <>
                    <p className={`text-2xl font-semibold leading-none tabular-nums ${tone.figure}`}>{item.figure}</p>
                    {item.figure_label ? <p className="mt-1 text-xs text-slate-500">{item.figure_label}</p> : null}
                  </>
                ) : null}
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tone.chip}`}
              >
                {item.tone === 'danger' ? <AlertTriangle className="size-3" aria-hidden /> : null}
                {index + 1} · {tone.label}
              </span>
            </div>

            <h3 className="mt-3 text-sm font-semibold text-slate-900">{item.title}</h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">{item.detail}</p>

            <p className="mt-auto border-t border-slate-100 pt-3 text-sm text-indigo-700">
              <span className="font-semibold">What to do: </span>
              {item.do}
            </p>
            {item.link ? (
              <Link href={item.link.href} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-800 hover:underline">
                {item.link.label}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
