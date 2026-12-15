'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader } from '@/app/fees/_components/fees-shared';
import { FeesDashboard } from '@/app/fees/_components/fees-dashboard';
import { FeesCharts } from '@/app/fees/_components/fees-charts';
import {
  FeesAgingPanel,
  FeesAttentionPanel,
  FeesClassPendingPanel,
  FeesTopAccountsPanel,
  FeesTrendPanel,
} from '@/app/fees/_components/fees-insights';
import { AudienceStrip } from '@/app/modules/_components/attention-cards';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';
import { getFeesSession, type FeesSession } from '@/app/fees/_lib/fees-api';
import {
  fetchFeesDashboardSummary,
  fetchFeesInsights,
  type FeesDashboardPayload,
  type FeesInsights,
} from '@/app/fees/_lib/fees-dashboard-api';
import { formatCount, formatPercent, formatRupees } from '@/app/fees/_lib/fees-format';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const FEES_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.collected_this_term', label: 'Collected', group: 'kpi' },
  { id: 'kpi.outstanding', label: 'Pending', group: 'kpi' },
  { id: 'kpi.collection_rate', label: 'Collection rate', group: 'kpi' },
  { id: 'kpi.defaulters', label: 'Students owing', group: 'kpi' },
  { id: 'insight.classes', label: 'Pending by class', group: 'panel' },
  { id: 'insight.trend', label: 'Collection, last 30 days', group: 'panel' },
  { id: 'insight.aging', label: 'How old is the pending money?', group: 'panel' },
  { id: 'insight.accounts', label: 'Who owes the most', group: 'panel' },
  { id: 'chart.collection_vs_target', label: 'Collection vs target', group: 'chart' },
  { id: 'chart.headwise', label: 'Head-wise collected vs pending', group: 'chart' },
  { id: 'chart.payment_mode_mix', label: 'Payment mode mix', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

/**
 * Fees dashboard — what needs attention first, then the figures behind it.
 *
 *   POST {API_BASE_URL}/api/fees-dashboard/insights   → FeesDashboardApiController::insights
 *        the fee position, the classes that carry it, the pace of collection and a ranked "what to do first". It reads
 *        the same ledger the assistant reads, so this page and the chat agree.
 *   POST {API_BASE_URL}/api/fees-dashboard/summary    → FeesDashboardApiController::summary
 *        the month, fee-head and payment-mode breakdowns under "Collection breakdown".
 *
 * If the briefing can't be read (an older backend, or a role without fee access) the page falls back to the four summary
 * figures it always showed, rather than going blank.
 */
export default function FeesDashboardPage() {
  const [session, setSession] = useState<FeesSession | null>(null);
  const [payload, setPayload] = useState<FeesDashboardPayload | null>(null);
  const [insights, setInsights] = useState<FeesInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const prefs = useDashboardPreferences('module.fees', FEES_WIDGETS);

  // Session lives in browser storage, so it can only be read after mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(getFeesSession());
  }, []);

  const load = useCallback(
    async (activeSession: FeesSession, signal?: AbortSignal) => {
      if (!activeSession.subInstituteId || !activeSession.academicYearId) {
        setLoading(false);
        setError('No active session found. Sign in and pick an academic year to load the fees dashboard.');
        return;
      }

      setLoading(true);
      setError('');

      try {
        // Both at once. Either can fail without taking the other's panels down; only both failing is an error.
        const [summaryResult, insightsResult] = await Promise.allSettled([
          fetchFeesDashboardSummary(
            activeSession,
            {
              sub_institute_id: activeSession.subInstituteId,
              syear: activeSession.academicYearId,
              user_id: activeSession.userId,
              // term_id on a receipt IS the month_id (contract §1.3). Sending it
              // scopes the breakdown to that fee-month bucket; when the
              // session has no term, the API falls back to the whole syear.
              month_id: activeSession.termId || null,
            },
            signal
          ),
          fetchFeesInsights(activeSession, signal),
        ]);

        if (signal?.aborted) return;

        setPayload(summaryResult.status === 'fulfilled' ? summaryResult.value : null);
        setInsights(insightsResult.status === 'fulfilled' ? insightsResult.value : null);

        if (summaryResult.status === 'rejected' && insightsResult.status === 'rejected') {
          const reason = summaryResult.reason;
          setError(reason instanceof Error ? reason.message : "Couldn't load the fee dashboard. Try again.");
        }
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : "Couldn't load the fee dashboard. Try again.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!session) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(session, controller.signal);

    return () => controller.abort();
  }, [session, load]);

  const summary = payload?.summary;

  return (
    <PageFrame>
      <PageHeader
        title="Fees dashboard"
        description="What needs attention first, and the fee figures behind it, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={FEES_WIDGETS} {...prefs.customizeProps} /> : null}
            <Button
              type="button"
              variant="outline"
              disabled={loading || !session}
              onClick={() => session && void load(session)}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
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
          Loading fees summary…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      <AudienceStrip audience={insights?.audience} />

      {insights && prefs.ready && prefs.isVisible('insight.attention') ? <FeesAttentionPanel insights={insights} /> : null}
      {insights && prefs.ready ? <IntelligencePanel intelligence={insights.intelligence} /> : null}

      {insights?.available && insights.kpis && prefs.ready && prefs.hasVisible('kpi') ? (
        <FeesDashboard
          collectedThisTerm={formatRupees(insights.kpis.collected)}
          outstanding={formatRupees(insights.kpis.outstanding)}
          collectionRate={formatPercent(insights.kpis.collection_rate)}
          defaulters={formatCount(insights.kpis.students_owing)}
          labels={{ collected: 'Collected this year', outstanding: 'Pending', defaulters: 'Students owing' }}
          hints={{
            collected: `of ${formatRupees(insights.kpis.demand)} demanded`,
            outstanding:
              insights.kpis.overdue > 0 ? `${formatRupees(insights.kpis.overdue)} is overdue` : 'Nothing is overdue',
            collectionRate: `${formatCount(insights.kpis.receipts)} receipts`,
            defaulters: `of ${formatCount(insights.kpis.accounts)} students · ${formatCount(insights.kpis.fully_paid)} fully paid`,
          }}
          isVisible={prefs.isVisible}
        />
      ) : summary && prefs.ready && prefs.hasVisible('kpi') ? (
        // The briefing could not be read: the four figures the page has always shown.
        <FeesDashboard
          collectedThisTerm={formatRupees(summary.collected_amount)}
          outstanding={formatRupees(summary.outstanding_amount)}
          collectionRate={summary.collection_rate_display}
          defaulters={summary.defaulters_count}
          termLabel={payload?.context?.month_label ?? undefined}
          isVisible={prefs.isVisible}
        />
      ) : null}

      {insights?.available && prefs.ready ? (
        <>
          {/* Left: the classes (the tall one). Right: the two shorter panels stacked, so the row ends level. */}
          {prefs.isVisible('insight.classes') || prefs.isVisible('insight.trend') || prefs.isVisible('insight.aging') ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {prefs.isVisible('insight.classes') ? (
                <FeesClassPendingPanel classes={insights.classes ?? []} total={insights.classes_total ?? 0} />
              ) : null}
              {prefs.isVisible('insight.trend') || prefs.isVisible('insight.aging') ? (
                <div className="space-y-4">
                  {prefs.isVisible('insight.trend') && insights.trend ? <FeesTrendPanel trend={insights.trend} /> : null}
                  {prefs.isVisible('insight.aging') ? (
                    <FeesAgingPanel
                      aging={insights.aging ?? []}
                      outstanding={insights.kpis?.outstanding ?? 0}
                      averageOwed={insights.kpis?.average_owed ?? null}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* The board sees totals, not students: the server sends no names and the panel is not drawn. */}
          {prefs.isVisible('insight.accounts') && insights.audience?.people !== false ? (
            <FeesTopAccountsPanel rows={insights.top_accounts ?? []} />
          ) : null}
        </>
      ) : null}

      {payload && prefs.ready && prefs.hasVisible('chart') ? (
        <FeesCharts
          collectionVsTarget={payload.collection_vs_target ?? []}
          headwise={payload.headwise ?? []}
          paymentModeMix={payload.payment_mode_mix ?? []}
          stale={loading}
          isVisible={prefs.isVisible}
        />
      ) : null}
    </PageFrame>
  );
}
