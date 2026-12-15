'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { ModuleBriefing } from '@/app/modules/_components/module-briefing';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import {
  ItemsByMaterialTypePanel,
  LibraryDashboard,
  RecentIssuesPanel,
} from '@/app/library/_components/library-dashboard';
import {
  CatalogMixPanel,
  CirculationPanel,
  LibraryKpiRow,
  OverdueAgeingPanel,
  OverdueBooksPanel,
  TopTitlesPanel,
} from '@/app/library/_components/library-insights';
import { getFeesSession, type FeesSession } from '@/app/fees/_lib/fees-api';
import {
  fetchLibraryDashboardSummary,
  fetchLibraryInsights,
  type LibraryDashboardPayload,
  type LibraryInsights,
} from '@/app/library/_lib/library-dashboard-api';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const LIBRARY_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.titles', label: 'Titles', group: 'kpi' },
  { id: 'kpi.copies_in_catalog', label: 'Copies in catalog', group: 'kpi' },
  { id: 'kpi.currently_issued', label: 'On loan now', group: 'kpi' },
  { id: 'kpi.overdue', label: 'Overdue', group: 'kpi' },
  { id: 'kpi.due_week', label: 'Due in 7 days', group: 'kpi' },
  { id: 'chart.circulation', label: 'Circulation, last 6 months', group: 'chart' },
  { id: 'chart.overdue_ageing', label: 'How late are they?', group: 'chart' },
  { id: 'panel.overdue_books', label: 'Overdue books', group: 'panel' },
  { id: 'panel.top_titles', label: 'Most borrowed', group: 'panel' },
  { id: 'chart.catalog_by_material_type', label: 'What the collection is made of', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

/**
 * Library dashboard — what needs the librarian first, then how borrowing is going.
 *
 *   POST {API_BASE_URL}/api/library-dashboard/insights  → LibraryDashboardApiController::insights
 *        attention cards, the figures, six months of circulation, how late the overdue books are, who is late and the most
 *        borrowed titles. The same register the assistant reads, so this page and the chat agree.
 *   POST {API_BASE_URL}/api/library-dashboard/summary   → LibraryDashboardApiController::summary
 *        the catalog by material type (and, on an older backend, the four figures).
 *
 * If the briefing can't be read (an older backend) the page falls back to the layout it always had, rather than going blank.
 */
export default function LibraryDashboardPage() {
  const [session, setSession] = useState<FeesSession | null>(null);
  const [payload, setPayload] = useState<LibraryDashboardPayload | null>(null);
  const [insights, setInsights] = useState<LibraryInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const prefs = useDashboardPreferences('module.library', LIBRARY_WIDGETS);
  const show = prefs.isVisible;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(getFeesSession());
  }, []);

  const load = useCallback(async (activeSession: FeesSession, signal?: AbortSignal) => {
    if (!activeSession.subInstituteId || !activeSession.academicYearId) {
      setLoading(false);
      setError('No active session found. Sign in and pick an academic year to load the library dashboard.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Both at once. Either can fail without taking the other's panels down; only both failing is an error.
      const [summaryResult, insightsResult] = await Promise.allSettled([
        fetchLibraryDashboardSummary(
          activeSession,
          { sub_institute_id: activeSession.subInstituteId, syear: activeSession.academicYearId, user_id: activeSession.userId },
          signal
        ),
        fetchLibraryInsights(activeSession, signal),
      ]);

      if (signal?.aborted) return;

      setPayload(summaryResult.status === 'fulfilled' ? summaryResult.value : null);
      setInsights(insightsResult.status === 'fulfilled' ? insightsResult.value : null);

      if (summaryResult.status === 'rejected' && insightsResult.status === 'rejected') {
        const reason = summaryResult.reason;
        setError(reason instanceof Error ? reason.message : "Couldn't load the library dashboard. Try again.");
      }
    } catch (caught) {
      if (signal?.aborted) return;
      setError(caught instanceof Error ? caught.message : "Couldn't load the library dashboard. Try again.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(session, controller.signal);

    return () => controller.abort();
  }, [session, load]);

  const summary = payload?.summary;
  const live = insights?.available && insights.kpis ? insights : null;
  const people = (live?.audience ?? payload?.audience)?.people !== false;

  // The list of who is late names students: the server sends none when names are not for this reader.
  const showOverdueList = show('panel.overdue_books') && people;
  const showCirculation = show('chart.circulation');
  const showAgeing = show('chart.overdue_ageing');
  const showTop = show('panel.top_titles');
  const showMix = show('chart.catalog_by_material_type') && (payload?.items_by_material_type?.length ?? 0) > 0;

  return (
    <PageFrame>
      <PageHeader
        title="Library dashboard"
        description="What needs the librarian first, and how borrowing is going, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={LIBRARY_WIDGETS} {...prefs.customizeProps} /> : null}
            <Button type="button" variant="outline" disabled={loading || !session} onClick={() => session && void load(session)}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
          </div>
        }
      />

      {error ? <InlineMessage type="error" text={error} /> : null}

      {/* Wait for the user's layout too, so hidden widgets never flash in. */}
      {(loading && !summary && !insights) || (!prefs.ready && !error) ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the library…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      {live && prefs.ready ? (
        <>
          <AudienceStrip audience={live.audience} />

          {show('insight.attention') ? (
            <SectionPanel title="Needs your attention" description="Worked out from the same circulation register the assistant reads, in order of importance.">
              <AttentionCards items={live.attention ?? []} emptyText="No book is overdue and nothing falls due this week. Borrowing is steady." />
            </SectionPanel>
          ) : null}

          <IntelligencePanel intelligence={live.intelligence} />

          {prefs.hasVisible('kpi') ? <LibraryKpiRow kpis={live.kpis!} isVisible={show} /> : null}

          {/* Panels in a row stretch to the row's height (the wrapper hands its height to the panel), so a row ends level. */}
          {showCirculation || showAgeing ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {showCirculation ? (
                <div className={`h-full [&>section]:h-full ${showAgeing ? 'xl:col-span-2' : 'xl:col-span-3'}`}>
                  <CirculationPanel series={live.series ?? []} kpis={live.kpis!} />
                </div>
              ) : null}
              {showAgeing ? (
                <div className={`h-full [&>section]:h-full ${showCirculation ? '' : 'xl:col-span-3'}`}>
                  <OverdueAgeingPanel ageing={live.ageing ?? []} overdue={live.kpis!.overdue} onLoan={live.kpis!.on_loan} />
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Who is late beside the most borrowed titles. The board is not shown who is late, so its titles take the row,
              laid out in two columns instead of leaving the other half empty. */}
          {showOverdueList ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <div className={`h-full [&>section]:h-full ${showTop ? 'xl:col-span-2' : 'xl:col-span-3'}`}>
                <OverdueBooksPanel rows={live.overdue_books ?? []} total={live.kpis!.overdue} />
              </div>
              {showTop ? (
                <div className="h-full [&>section]:h-full">
                  <TopTitlesPanel rows={live.top_titles ?? []} />
                </div>
              ) : null}
            </div>
          ) : showTop ? (
            <TopTitlesPanel rows={live.top_titles ?? []} wide />
          ) : null}

          {showMix ? <CatalogMixPanel rows={payload?.items_by_material_type ?? []} /> : null}
        </>
      ) : null}

      {/* The briefing could not be read: the page as it always was. */}
      {!live && prefs.ready ? (
        <>
          <ModuleBriefing session={session} module="library" audience={payload?.audience} />

          {summary && prefs.hasVisible('kpi') ? (
            <LibraryDashboard
              totalTitles={summary.total_titles}
              totalItems={summary.total_items}
              currentlyIssued={summary.currently_issued}
              overdue={summary.overdue}
              isVisible={show}
            />
          ) : null}

          {payload ? (
            <div className={`grid grid-cols-1 gap-4 ${people ? 'xl:grid-cols-2' : ''}`}>
              {show('chart.catalog_by_material_type') ? <ItemsByMaterialTypePanel rows={payload.items_by_material_type ?? []} /> : null}
              {people ? <RecentIssuesPanel rows={payload.recent_issues ?? []} /> : null}
            </div>
          ) : null}
        </>
      ) : null}
    </PageFrame>
  );
}
