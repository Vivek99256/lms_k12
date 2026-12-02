'use client';

import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { ModuleBriefing } from '@/app/modules/_components/module-briefing';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import { Chip, KpiGrid, MixPanel, RankedBarsPanel, Stretch, TablePanel, TrendPanel, type KpiItem } from '@/app/modules/_components/insight-panels';
import { useDashboardData } from '@/app/modules/_lib/use-dashboard-data';
import {
  AdmissionsDashboard,
  AdmissionsFunnelPanel,
  EnquiriesByStandardPanel,
  RecentEnquiriesPanel,
} from '@/app/admissions/_components/admissions-dashboard';
import { type FeesSession } from '@/app/fees/_lib/fees-api';
import { formatCount, formatPercent } from '@/app/fees/_lib/fees-format';
import {
  fetchAdmissionsDashboardSummary,
  fetchAdmissionsInsights,
  type AdmissionsDashboardPayload,
  type AdmissionsInsights,
} from '@/app/admissions/_lib/admissions-dashboard-api';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const ADMISSIONS_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.enquiries', label: 'Enquiries', group: 'kpi' },
  { id: 'kpi.applications', label: 'Applications', group: 'kpi' },
  { id: 'kpi.registrations', label: 'Registrations', group: 'kpi' },
  { id: 'kpi.conversion_rate', label: 'Conversion rate', group: 'kpi' },
  { id: 'kpi.followups_overdue', label: 'Follow-ups overdue', group: 'kpi' },
  { id: 'chart.enquiries_trend', label: 'Enquiries, last 6 months', group: 'chart' },
  { id: 'chart.funnel', label: 'From enquiry to registration', group: 'chart' },
  { id: 'panel.overdue_followups', label: 'Families to call', group: 'panel' },
  { id: 'chart.enquiries_by_source', label: 'Where enquiries come from', group: 'chart' },
  { id: 'chart.enquiries_by_grade', label: 'Enquiries by grade', group: 'chart' },
  { id: 'chart.registrations_by_status', label: 'Registrations by status', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

// Declared here, not in the component, so the loading hook sees stable functions.
const fetchSummary = (session: FeesSession, signal?: AbortSignal) =>
  fetchAdmissionsDashboardSummary(session, { sub_institute_id: session.subInstituteId, syear: session.academicYearId, user_id: session.userId }, signal);

function severity(days: number): 'danger' | 'warning' | 'neutral' {
  return days >= 30 ? 'danger' : days >= 7 ? 'warning' : 'neutral';
}

/**
 * Admissions dashboard — which families are waiting for a call first, then how enquiries become registrations.
 *
 *   POST {API_BASE_URL}/api/admissions-dashboard/insights  → AdmissionsDashboardApiController::insights
 *   POST {API_BASE_URL}/api/admissions-dashboard/summary   → AdmissionsDashboardApiController::summary (status mix; the old figures)
 *
 * If the briefing can't be read (an older backend) the page falls back to the layout it always had, rather than going blank.
 */
export default function AdmissionsDashboardPage() {
  const { session, summary: payload, insights, loading, error, reload } = useDashboardData<AdmissionsDashboardPayload, AdmissionsInsights>({
    fetchSummary,
    fetchInsights: fetchAdmissionsInsights,
    noun: 'the admissions dashboard',
  });
  const prefs = useDashboardPreferences('module.admissions', ADMISSIONS_WIDGETS);
  const show = prefs.isVisible;

  const live = insights?.available && insights.kpis ? insights : null;
  const k = live?.kpis;
  const people = (live?.audience ?? payload?.audience)?.people !== false;
  const showFollowups = show('panel.overdue_followups') && people;

  const kpiItems: KpiItem[] = k
    ? ([
        show('kpi.enquiries') && { key: 'enq', label: 'Enquiries', value: formatCount(k.enquiries), hint: `${formatCount(k.new_30)} new in the last 30 days` },
        show('kpi.applications') && k.applications > 0 && { key: 'app', label: 'Applications', value: formatCount(k.applications), hint: 'forms filled' },
        show('kpi.registrations') && { key: 'reg', label: 'Registrations', value: formatCount(k.registrations), hint: 'families registered' },
        show('kpi.conversion_rate') && { key: 'conv', label: 'Conversion rate', value: formatPercent(k.conversion), hint: 'of enquiries registered' },
        show('kpi.followups_overdue') && {
          key: 'due',
          label: 'Follow-ups overdue',
          value: formatCount(k.overdue_followups),
          hint: k.oldest_overdue === null ? 'nobody is waiting' : `oldest ${formatCount(k.oldest_overdue)} days`,
          tone: k.overdue_followups > 0 ? 'danger' : 'good',
        },
      ].filter(Boolean) as KpiItem[])
    : [];

  const statusMix = (payload?.registrations_by_status ?? []).map((r) => ({ key: r.status, label: r.status, total: r.total }));

  return (
    <PageFrame>
      <PageHeader
        title="Admissions dashboard"
        description="Which families are waiting for a call first, and how enquiries become registrations, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={ADMISSIONS_WIDGETS} {...prefs.customizeProps} /> : null}
            <Button type="button" variant="outline" disabled={loading || !session} onClick={() => void reload()}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Refresh
            </Button>
          </div>
        }
      />

      {error ? <InlineMessage type="error" text={error} /> : null}

      {/* Wait for the user's layout too, so hidden widgets never flash in. */}
      {(loading && !payload && !insights) || (!prefs.ready && !error) ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading admissions…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      {live && k && prefs.ready ? (
        <>
          <AudienceStrip audience={live.audience} />

          {show('insight.attention') ? (
            <SectionPanel title="Needs your attention" description="Worked out from the enquiry register, in order of importance.">
              <AttentionCards items={live.attention ?? []} emptyText="No family is past its follow-up date, and enquiries are coming in steadily." />
            </SectionPanel>
          ) : null}

          <IntelligencePanel intelligence={live.intelligence} />

          <KpiGrid items={kpiItems} />

          {show('chart.enquiries_trend') || show('chart.funnel') ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {show('chart.enquiries_trend') ? (
                <Stretch className={show('chart.funnel') ? 'xl:col-span-2' : 'xl:col-span-3'}>
                  <TrendPanel
                    title="Enquiries, last 6 months"
                    description="New enquiries each month."
                    points={(live.series ?? []).map((m) => ({ key: m.month, label: m.label, value: m.enquiries }))}
                    stats={[
                      { key: 'n30', label: 'New, last 30 days', value: formatCount(k.new_30) },
                      { key: 'p30', label: 'The 30 days before', value: formatCount(k.new_prev_30) },
                      { key: 'nofu', label: 'No follow-up date', value: formatCount(k.no_followup) },
                    ]}
                    emptyText="No enquiry came in during the last six months."
                  />
                </Stretch>
              ) : null}
              {show('chart.funnel') || show('chart.registrations_by_status') ? (
                // The funnel is two bars and the status mix one: stacked, they fill the height of the chart beside them.
                <div className={`flex flex-col gap-4 ${show('chart.enquiries_trend') ? '' : 'xl:col-span-3'}`}>
                  {show('chart.funnel') ? (
                    <RankedBarsPanel
                      title="From enquiry to registration"
                      description="How many of the step before each step keeps."
                      rows={(live.funnel ?? []).map((s) => ({ key: s.label, label: s.label, value: s.count, hint: s.kept === null ? null : `${formatPercent(s.kept)} kept` }))}
                      emptyText="There are no enquiries yet."
                      colour="bg-emerald-500"
                    />
                  ) : null}
                  {show('chart.registrations_by_status') ? (
                    <MixPanel title="Registrations by status" description="Where the registered families stand." rows={statusMix} emptyText="No family has registered yet." />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {showFollowups || show('chart.enquiries_by_source') ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {showFollowups ? (
                <Stretch className={show('chart.enquiries_by_source') ? 'xl:col-span-2' : 'xl:col-span-3'}>
                  <TablePanel
                    title="Families to call"
                    description={k.overdue_followups > (live.overdue_followups ?? []).length ? `The ${(live.overdue_followups ?? []).length} longest overdue, of ${formatCount(k.overdue_followups)}. None has registered.` : 'Past their follow-up date, longest first. None has registered.'}
                    columns={[
                      { key: 'student', label: 'Student' },
                      { key: 'grade', label: 'Class' },
                      { key: 'source', label: 'Source' },
                      { key: 'due', label: 'Follow-up was due' },
                      { key: 'late', label: 'Overdue by', align: 'right' },
                    ]}
                    rows={(live.overdue_followups ?? []).map((r) => ({
                      key: String(r.id),
                      cells: [
                        <span key="s" className="font-medium text-slate-800">{r.student || `Enquiry ${r.enquiry_no}`}</span>,
                        r.standard ? `Class ${r.standard}` : '—',
                        r.source,
                        <span key="d" className="tabular-nums">{r.followup_on}</span>,
                        <Chip key="l" tone={severity(r.days_overdue)}>{formatCount(r.days_overdue)} days</Chip>,
                      ],
                    }))}
                    emptyText="No family is past its follow-up date."
                  />
                </Stretch>
              ) : null}
              {show('chart.enquiries_by_source') ? (
                <Stretch className={showFollowups ? '' : 'xl:col-span-3'}>
                  <RankedBarsPanel
                    title="Where enquiries come from"
                    description="Enquiries by how the family found the school."
                    rows={(live.by_source ?? []).map((s) => ({ key: s.label, label: s.label, value: s.total }))}
                    emptyText="No source is recorded."
                    wide={!showFollowups}
                  />
                </Stretch>
              ) : null}
            </div>
          ) : null}

          {show('chart.enquiries_by_grade') ? (
            <RankedBarsPanel
              title="Enquiries by class"
              description="The class each family is asking about."
              rows={(live.by_standard ?? []).map((s) => ({ key: s.label, label: `Class ${s.label}`, value: s.total }))}
              emptyText="No class is recorded on the enquiries."
              wide
              colour="bg-sky-500"
            />
          ) : null}
        </>
      ) : null}

      {/* The briefing could not be read: the page as it always was. */}
      {!live && prefs.ready ? (
        <>
          <ModuleBriefing session={session} audience={payload?.audience} />

          {payload?.summary ? (
            <AdmissionsDashboard
              totalEnquiries={payload.summary.total_enquiries}
              totalApplications={payload.summary.total_applications}
              totalRegistrations={payload.summary.total_registrations}
              conversionRate={payload.summary.conversion_rate}
            />
          ) : null}

          {payload ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <EnquiriesByStandardPanel rows={payload.enquiries_by_standard ?? []} />
              <AdmissionsFunnelPanel rows={payload.registrations_by_status ?? []} />
            </div>
          ) : null}

          {payload && people ? <RecentEnquiriesPanel rows={payload.recent_enquiries ?? []} /> : null}
        </>
      ) : null}
    </PageFrame>
  );
}
