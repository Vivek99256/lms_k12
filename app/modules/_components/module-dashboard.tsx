'use client';

import { useCallback, useEffect, useState } from 'react';
import { Info, Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { getFeesSession, type FeesSession } from '@/app/fees/_lib/fees-api';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';
import { fetchModuleDashboard, type ModuleDashboard, type ModuleKpi } from '@/app/modules/_lib/module-dashboard-api';
import { Button } from '@/components/ui/button';

/**
 * The dashboard a module opens on from the main menu: what needs attention first, then the figures and the list behind it.
 *
 * One component for every module. What differs is only what the server returns (`ModuleDashboardApiController`), built from the
 * module's own read tools. A figure the server could not read arrives as null and is drawn as "Could not be read", never as a
 * zero, so a quiet dashboard cannot be mistaken for a healthy one.
 */

const VALUE_TONE: Record<NonNullable<ModuleKpi['tone']>, string> = {
  good: 'text-emerald-600',
  warning: 'text-amber-600',
  danger: 'text-rose-600',
};

function KpiCard({ kpi }: { kpi: ModuleKpi }) {
  const unreadable = kpi.value === null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">{kpi.label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${unreadable ? 'text-slate-300' : kpi.tone ? VALUE_TONE[kpi.tone] : 'text-slate-900'}`}>
        {unreadable ? '—' : kpi.value}
      </div>
      <div className="mt-0.5 min-h-4 text-xs text-slate-500">{unreadable ? 'Could not be read just now' : kpi.hint}</div>
    </div>
  );
}

export function ModuleDashboardView({ moduleKey }: { moduleKey: string }) {
  const [session, setSession] = useState<FeesSession | null>(null);
  const [data, setData] = useState<ModuleDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Session lives in browser storage, so it can only be read after mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(getFeesSession());
  }, []);

  const load = useCallback(
    async (active: FeesSession, signal?: AbortSignal) => {
      if (!active.token) {
        setLoading(false);
        setError('No active session found. Sign in to see this dashboard.');
        return;
      }

      setLoading(true);
      setError('');

      try {
        const result = await fetchModuleDashboard(active, moduleKey, signal);
        if (signal?.aborted) return;
        setData(result);
      } catch (caught) {
        if (signal?.aborted) return;
        setData(null);
        setError(caught instanceof Error ? caught.message : "Couldn't load this dashboard. Try again.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [moduleKey]
  );

  useEffect(() => {
    if (!session) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(session, controller.signal);

    return () => controller.abort();
  }, [session, load]);

  return (
    <PageFrame>
      <PageHeader
        title={data ? `${data.module.label} dashboard` : 'Dashboard'}
        description={data?.module.description ?? 'What needs attention first, and the figures behind it.'}
        action={
          <Button type="button" variant="outline" disabled={loading || !session} onClick={() => session && void load(session)}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        }
      />

      {error ? <InlineMessage type="error" text={error} /> : null}

      <AudienceStrip audience={data?.audience} />

      {loading && !data ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the dashboard…
        </div>
      ) : null}

      {data?.restricted ? (
        <SectionPanel title="Not for your role">
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
            <p>{data.audience.note} Use the tabs above for the screens your role can open.</p>
          </div>
        </SectionPanel>
      ) : null}

      {data?.no_classes ? (
        <SectionPanel title="No classes to show">
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
            <p>You are not the class teacher of, or on the timetable for, any class this year, so there is nothing to show here yet.</p>
          </div>
        </SectionPanel>
      ) : null}

      {data && !data.restricted && !data.no_classes ? (
        <>
          {data.unreadable > 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                {data.unreadable === 1 ? 'One source' : `${data.unreadable} sources`} could not be read just now, so some figures below are blank. Blank
                does not mean zero.
              </p>
            </div>
          ) : null}

          <SectionPanel title="Needs your attention" description="Worked out from this module's own figures, in order of importance.">
            <AttentionCards
              items={data.attention}
              emptyText={
                data.unreadable > 0
                  ? 'Nothing was flagged from the figures that could be read.'
                  : 'Nothing in this module needs you urgently right now.'
              }
            />
          </SectionPanel>

          <IntelligencePanel intelligence={data.intelligence} />

          {data.kpis.length > 0 ? (
            <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${data.kpis.length >= 4 ? 'xl:grid-cols-4' : data.kpis.length === 3 ? 'xl:grid-cols-3' : ''}`}>
              {data.kpis.map((kpi) => (
                <KpiCard key={kpi.label} kpi={kpi} />
              ))}
            </div>
          ) : null}

          {data.lists.length > 0 ? (
            <div className={`grid grid-cols-1 gap-4 ${data.lists.length > 1 ? 'xl:grid-cols-2' : ''}`}>
              {data.lists.map((list) => (
                <SectionPanel key={list.title} title={list.title} description={list.description ?? undefined}>
                  <ul className="divide-y divide-slate-100">
                    {list.rows.map((row, index) => (
                      <li key={`${row.title}-${index}`} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">{row.title}</p>
                          {row.detail ? <p className="truncate text-xs text-slate-500">{row.detail}</p> : null}
                        </div>
                        {row.value ? <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">{row.value}</span> : null}
                      </li>
                    ))}
                  </ul>
                </SectionPanel>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </PageFrame>
  );
}
