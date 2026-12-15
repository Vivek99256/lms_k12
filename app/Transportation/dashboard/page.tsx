'use client';

import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { ModuleBriefing } from '@/app/modules/_components/module-briefing';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import { KpiGrid, RankedBarsPanel, RowsPanel, Stretch, type KpiItem } from '@/app/modules/_components/insight-panels';
import { fetchModuleDashboard, type ModuleDashboard } from '@/app/modules/_lib/module-dashboard-api';
import { useDashboardData } from '@/app/modules/_lib/use-dashboard-data';
import { TransportationDashboard, VanSummaryPanel } from '@/app/Transportation/_components/transportation-dashboard';
import { type FeesSession } from '@/app/fees/_lib/fees-api';
import { formatCount, formatPercent } from '@/app/fees/_lib/fees-format';
import {
  fetchTransportationDashboardSummary,
  type TransportationDashboardPayload,
} from '@/app/Transportation/_lib/transportation-dashboard-api';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const TRANSPORTATION_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.routes', label: 'Routes', group: 'kpi' },
  { id: 'kpi.vehicles', label: 'Vehicles', group: 'kpi' },
  { id: 'kpi.students_mapped', label: 'Students on transport', group: 'kpi' },
  { id: 'kpi.capacity_utilization', label: 'Seat utilisation', group: 'kpi' },
  { id: 'kpi.over_capacity', label: 'Over capacity', group: 'kpi' },
  { id: 'panel.vehicles', label: 'Vehicles, fullest first', group: 'panel' },
  { id: 'chart.vehicle_occupancy_by_shift', label: 'Students by vehicle and shift', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

// Declared here, not in the component, so the loading hook sees stable functions.
const fetchSummary = (session: FeesSession, signal?: AbortSignal) =>
  fetchTransportationDashboardSummary(session, { sub_institute_id: session.subInstituteId, syear: session.academicYearId, user_id: session.userId }, signal);
const fetchBriefing = (session: FeesSession, signal?: AbortSignal) => fetchModuleDashboard(session, 'transport', signal);

function kpiOf(data: ModuleDashboard, label: string) {
  return data.kpis.find((k) => k.label === label) ?? null;
}

/**
 * Transportation dashboard — what needs the transport in-charge first, then vehicles, seats and who is on them.
 *
 *   POST {API_BASE_URL}/api/module-dashboard/summary (module "transport")  → attention, the figures and the vehicles, from the
 *        same read tools the assistant uses, so this page and the chat agree.
 *   POST {API_BASE_URL}/api/transportation-dashboard/summary               → seat utilisation, and students by vehicle and shift.
 *
 * If the briefing can't be read (an older backend) the page falls back to the layout it always had, rather than going blank.
 */
export default function TransportationDashboardPage() {
  const { session, summary: payload, insights, loading, error, reload } = useDashboardData<TransportationDashboardPayload, ModuleDashboard>({
    fetchSummary,
    fetchInsights: fetchBriefing,
    noun: 'the transportation dashboard',
  });
  const prefs = useDashboardPreferences('module.transportation', TRANSPORTATION_WIDGETS);
  const show = prefs.isVisible;

  const live = insights && !insights.restricted && insights.kpis.length > 0 ? insights : null;

  const fromBriefing = (label: string, key: string, id: (typeof TRANSPORTATION_WIDGETS)[number]['id'], hint?: string): KpiItem | null => {
    const k = live ? kpiOf(live, label) : null;
    return live && show(id) ? { key, label, value: k?.value ?? '—', hint: k?.value === null ? 'Could not be read just now' : (hint ?? k?.hint), tone: k?.tone ?? undefined } : null;
  };

  const utilisation = payload?.summary?.capacity_utilization;

  const kpiItems = [
    fromBriefing('Routes', 'kpi.routes', 'kpi.routes', 'in use this year'),
    fromBriefing('Vehicles', 'kpi.vehicles', 'kpi.vehicles', 'on the road'),
    fromBriefing('Students on transport', 'kpi.students_mapped', 'kpi.students_mapped'),
    show('kpi.capacity_utilization') && utilisation !== undefined
      ? ({ key: 'util', label: 'Seat utilisation', value: formatPercent(utilisation), hint: 'students against seats' } as KpiItem)
      : null,
    fromBriefing('Over capacity', 'kpi.over_capacity', 'kpi.over_capacity', 'vehicles with more students than seats'),
  ].filter(Boolean) as KpiItem[];

  const vehicleList = live?.lists.find((l) => l.title === 'Vehicles, fullest first');

  return (
    <PageFrame>
      <PageHeader
        title="Transportation dashboard"
        description="What needs the transport in-charge first, then vehicles, seats and who is on them, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={TRANSPORTATION_WIDGETS} {...prefs.customizeProps} /> : null}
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
          Loading transportation…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      {live && prefs.ready ? (
        <>
          <AudienceStrip audience={live.audience} />

          {show('insight.attention') ? (
            <SectionPanel title="Needs your attention" description="Worked out from the vehicles and who is assigned to them, in order of importance.">
              <AttentionCards items={live.attention} emptyText="Nothing needs you: no vehicle carries more students than seats, and every vehicle is in use." />
            </SectionPanel>
          ) : null}

          <IntelligencePanel intelligence={live.intelligence} />

          <KpiGrid items={kpiItems} />

          {(show('panel.vehicles') && vehicleList) || show('chart.vehicle_occupancy_by_shift') ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {show('panel.vehicles') && vehicleList ? (
                <Stretch>
                  <RowsPanel
                    title="Vehicles, fullest first"
                    description={vehicleList.description}
                    rows={vehicleList.rows.map((r, i) => ({ key: `${r.title}-${i}`, title: r.title, detail: r.detail, value: r.value }))}
                    emptyText="No vehicle is set up."
                  />
                </Stretch>
              ) : null}
              {show('chart.vehicle_occupancy_by_shift') ? (
                <Stretch>
                  <RankedBarsPanel
                    title="Students by vehicle and shift"
                    description="How many students ride each vehicle in each shift."
                    rows={(payload?.van_summary ?? []).map((v) => ({ key: `${v.vehicle_id}-${v.shift_id}`, label: `${v.vehicle_name} · ${v.shift_title}`, value: v.student_count }))}
                    emptyText="No student is assigned to a vehicle."
                    colour="bg-sky-500"
                    footer={
                      <>
                        <span className="font-semibold text-slate-900 tabular-nums">{formatCount(payload?.summary?.total_students_mapped ?? 0)}</span> students ride the school transport, in{' '}
                        <span className="tabular-nums">{formatCount((payload?.van_summary ?? []).length)}</span> vehicle shifts.
                      </>
                    }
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
            <TransportationDashboard
              totalRoutes={payload.summary.total_routes}
              totalVehicles={payload.summary.total_vehicles}
              totalStudentsMapped={payload.summary.total_students_mapped}
              capacityUtilization={payload.summary.capacity_utilization}
            />
          ) : null}

          {payload ? <VanSummaryPanel rows={payload.van_summary ?? []} /> : null}
        </>
      ) : null}
    </PageFrame>
  );
}
