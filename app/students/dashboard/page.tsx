'use client';

import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { ModuleBriefing } from '@/app/modules/_components/module-briefing';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import { KpiGrid, MixPanel, RankedBarsPanel, Stretch, TablePanel, TrendPanel, type KpiItem } from '@/app/modules/_components/insight-panels';
import { useDashboardData } from '@/app/modules/_lib/use-dashboard-data';
import {
  DropReasonsPanel,
  GenderBreakdownPanel,
  RecentEnrollmentsPanel,
  StudentsByClassPanel,
  StudentsDashboard,
} from '@/app/students/_components/students-dashboard';
import { type FeesSession } from '@/app/fees/_lib/fees-api';
import { formatCount, formatPercent } from '@/app/fees/_lib/fees-format';
import {
  fetchStudentsDashboardSummary,
  fetchStudentsInsights,
  type StudentsDashboardPayload,
  type StudentsInsights,
} from '@/app/students/_lib/students-dashboard-api';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const STUDENTS_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.active_students', label: 'Active students', group: 'kpi' },
  { id: 'kpi.classes', label: 'Classes', group: 'kpi' },
  { id: 'kpi.average_class', label: 'Average class size', group: 'kpi' },
  { id: 'kpi.left_this_year', label: 'Left this year', group: 'kpi' },
  { id: 'kpi.retention', label: 'Retention', group: 'kpi' },
  { id: 'chart.students_by_class', label: 'Students by class', group: 'chart' },
  { id: 'chart.gender_breakdown', label: 'Gender breakdown', group: 'chart' },
  { id: 'chart.enrolment_trend', label: 'New enrolments, last 6 months', group: 'chart' },
  { id: 'panel.recently_enrolled', label: 'Recently enrolled', group: 'panel' },
  { id: 'chart.left_by_reason', label: 'Students who left, by reason', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

// Declared here, not in the component, so the loading hook sees stable functions.
const fetchSummary = (session: FeesSession, signal?: AbortSignal) =>
  fetchStudentsDashboardSummary(session, { sub_institute_id: session.subInstituteId, syear: session.academicYearId, user_id: session.userId }, signal);

/**
 * Students dashboard — what stands out first, then where the students are and how they move.
 *
 *   POST {API_BASE_URL}/api/students-dashboard/insights  → StudentsDashboardApiController::insights
 *   POST {API_BASE_URL}/api/students-dashboard/summary   → StudentsDashboardApiController::summary (the old figures, as a fallback)
 *
 * If the briefing can't be read (an older backend) the page falls back to the layout it always had, rather than going blank.
 */
export default function StudentsDashboardPage() {
  const { session, summary: payload, insights, loading, error, reload } = useDashboardData<StudentsDashboardPayload, StudentsInsights>({
    fetchSummary,
    fetchInsights: fetchStudentsInsights,
    noun: 'the students dashboard',
  });
  const prefs = useDashboardPreferences('module.students', STUDENTS_WIDGETS);
  const show = prefs.isVisible;

  const live = insights?.available && insights.kpis ? insights : null;
  const k = live?.kpis;
  const people = (live?.audience ?? payload?.audience)?.people !== false;
  const showRecent = show('panel.recently_enrolled') && people;

  const retention = k && k.students + k.left > 0 ? (k.students / (k.students + k.left)) * 100 : null;

  const kpiItems: KpiItem[] = k
    ? ([
        show('kpi.active_students') && { key: 'stu', label: 'Active students', value: formatCount(k.students), hint: `${formatCount(k.girls)} girls` },
        show('kpi.classes') && { key: 'cls', label: 'Classes', value: formatCount(k.classes), hint: 'with students this year' },
        show('kpi.average_class') && { key: 'avg', label: 'Average class size', value: k.average_class === null ? '—' : String(k.average_class), hint: 'students per class' },
        show('kpi.left_this_year') && { key: 'left', label: 'Left this year', value: formatCount(k.left), hint: k.left === 0 ? 'nobody has left' : 'enrolments ended', tone: k.left > 0 ? 'warning' : 'good' },
        show('kpi.retention') && { key: 'ret', label: 'Retention', value: formatPercent(retention), hint: 'still enrolled' },
      ].filter(Boolean) as KpiItem[])
    : [];

  const classRows = (live?.classes ?? []).map((c) => ({ key: String(c.standard_id), label: `Class ${c.label}`, value: c.total }));

  return (
    <PageFrame>
      <PageHeader
        title="Students dashboard"
        description="What stands out first, and where the students are and how they move, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={STUDENTS_WIDGETS} {...prefs.customizeProps} /> : null}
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
          Loading students…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      {live && k && prefs.ready ? (
        <>
          <AudienceStrip audience={live.audience} />

          {show('insight.attention') ? (
            <SectionPanel title="Needs your attention" description="Worked out from the enrolment register, in order of importance.">
              <AttentionCards items={live.attention ?? []} emptyText="Nothing stands out: no one has left, and no class is far above or below the average." />
            </SectionPanel>
          ) : null}

          <IntelligencePanel intelligence={live.intelligence} />

          <KpiGrid items={kpiItems} />

          {show('chart.students_by_class') || show('chart.gender_breakdown') || show('chart.left_by_reason') ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {show('chart.students_by_class') ? (
                <Stretch className={show('chart.gender_breakdown') ? 'xl:col-span-2' : 'xl:col-span-3'}>
                  <RankedBarsPanel
                    title="Students by class"
                    description="Active students in each class."
                    rows={classRows}
                    emptyText="No class has any student."
                    wide
                  />
                </Stretch>
              ) : null}
              {show('chart.gender_breakdown') || show('chart.left_by_reason') ? (
                // Two short panels stacked fill the height of the class list beside them.
                <div className={`flex flex-col gap-4 ${show('chart.students_by_class') ? '' : 'xl:col-span-3'}`}>
                  {show('chart.gender_breakdown') ? (
                    <MixPanel
                      title="Gender"
                      description="Active students by gender."
                      rows={(live.gender ?? []).map((g) => ({ key: g.label, label: g.label, total: g.total }))}
                      emptyText="No gender is recorded."
                    />
                  ) : null}
                  {show('chart.left_by_reason') ? (
                    <RankedBarsPanel
                      title="Why students left"
                      description="By the reason recorded."
                      rows={(live.reasons ?? []).map((r) => ({ key: r.label, label: r.label, value: r.total }))}
                      emptyText="No student has left this year."
                      colour="bg-amber-500"
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {show('chart.enrolment_trend') || showRecent ? (
            <div className={`grid grid-cols-1 gap-4 ${show('chart.enrolment_trend') && showRecent ? 'xl:grid-cols-2' : ''}`}>
              {showRecent ? (
                <Stretch>
                  <TablePanel
                    title="Recently enrolled"
                    description="The latest enrolments."
                    columns={[
                      { key: 'name', label: 'Student' },
                      { key: 'class', label: 'Class' },
                      { key: 'on', label: 'Enrolled', align: 'right' },
                    ]}
                    rows={(live.recent ?? []).map((r) => ({
                      key: String(r.student_id),
                      cells: [<span key="n" className="font-medium text-slate-800">{r.name}</span>, r.class || '—', <span key="o" className="tabular-nums">{r.enrolled_on}</span>],
                    }))}
                    emptyText="No one has enrolled yet."
                  />
                </Stretch>
              ) : null}

              {show('chart.enrolment_trend') ? (
                <Stretch>
                  <TrendPanel
                    title="New enrolments, last 6 months"
                    description="Students enrolled each month."
                    points={(live.series ?? []).map((m) => ({ key: m.month, label: m.label, value: m.enrolments }))}
                    stats={[
                      { key: 'n', label: 'Enrolled, last 6 months', value: formatCount(k.new_6m) },
                      { key: 'l', label: 'Left this year', value: formatCount(k.left) },
                    ]}
                    emptyText="No one enrolled in the last six months."
                    colour="bg-emerald-500"
                  />
                </Stretch>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {/* The briefing could not be read: the page as it always was. */}
      {!live && prefs.ready ? (
        <>
          <ModuleBriefing session={session} audience={payload?.audience} />

          {payload?.summary ? (
            <StudentsDashboard
              totalStudents={payload.summary.total_students}
              inactiveThisYear={payload.summary.inactive_this_year}
              totalClasses={payload.summary.total_classes}
            />
          ) : null}

          {payload ? (
            <>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <StudentsByClassPanel rows={payload.students_by_class ?? []} />
                <GenderBreakdownPanel rows={payload.gender_breakdown ?? []} />
              </div>
              <div className={`grid grid-cols-1 gap-4 ${people ? 'xl:grid-cols-2' : ''}`}>
                {people ? <RecentEnrollmentsPanel rows={payload.recent_enrollments ?? []} /> : null}
                <DropReasonsPanel rows={payload.drop_reasons ?? []} />
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </PageFrame>
  );
}
