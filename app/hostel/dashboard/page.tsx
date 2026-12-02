'use client';

import { Loader2, RefreshCw } from 'lucide-react';

import { InlineMessage, PageFrame, PageHeader, SectionPanel } from '@/app/fees/_components/fees-shared';
import { ModuleBriefing } from '@/app/modules/_components/module-briefing';
import { AttentionCards, AudienceStrip } from '@/app/modules/_components/attention-cards';
import { KpiGrid, MixPanel, RankedBarsPanel, RowsPanel, Stretch, type KpiItem } from '@/app/modules/_components/insight-panels';
import { fetchModuleDashboard, type ModuleDashboard } from '@/app/modules/_lib/module-dashboard-api';
import { useDashboardData } from '@/app/modules/_lib/use-dashboard-data';
import { AllocationsByCategoryPanel, AllocationsByHostelPanel, HostelDashboard } from '@/app/hostel/_components/hostel-dashboard';
import { type FeesSession } from '@/app/fees/_lib/fees-api';
import { formatPercent } from '@/app/fees/_lib/fees-format';
import { fetchHostelDashboardSummary, type HostelDashboardPayload } from '@/app/hostel/_lib/hostel-dashboard-api';
import { Button } from '@/components/ui/button';
import { AllWidgetsHiddenNotice, CustomizeDashboard } from '@/app/dashboard/_components/CustomizeDashboard';
import { useDashboardPreferences } from '@/app/dashboard/_lib/useDashboardPreferences';
import type { DashboardWidget } from '@/app/dashboard/_lib/dashboard-preferences';
import { IntelligencePanel } from '@/app/modules/_components/intelligence-panel';

/** Everything on this dashboard a user can hide for themselves. Ids are stored per user — don't rename them. */
const HOSTEL_WIDGETS = [
  { id: 'insight.attention', label: 'Needs your attention', group: 'panel' },
  { id: 'kpi.hostels', label: 'Hostels', group: 'kpi' },
  { id: 'kpi.rooms', label: 'Rooms in use', group: 'kpi' },
  { id: 'kpi.allocations', label: 'Residents allocated', group: 'kpi' },
  { id: 'kpi.free_rooms', label: 'Rooms with no one', group: 'kpi' },
  { id: 'chart.allocations_by_hostel', label: 'Residents by hostel', group: 'chart' },
  { id: 'panel.hostels', label: 'Hostels', group: 'panel' },
  { id: 'chart.allocations_by_category', label: 'Residents by admission category', group: 'chart' },
] as const satisfies readonly DashboardWidget[];

// Declared here, not in the component, so the loading hook sees stable functions.
const fetchSummary = (session: FeesSession, signal?: AbortSignal) =>
  fetchHostelDashboardSummary(session, { sub_institute_id: session.subInstituteId, syear: session.academicYearId, user_id: session.userId }, signal);
const fetchBriefing = (session: FeesSession, signal?: AbortSignal) => fetchModuleDashboard(session, 'hostel', signal);

/** The module dashboard's figure by its label, or null when the server could not read it. */
function kpiOf(data: ModuleDashboard, label: string) {
  return data.kpis.find((k) => k.label === label) ?? null;
}

/**
 * Hostel dashboard — what needs the warden first, then rooms, residents and where they are.
 *
 *   POST {API_BASE_URL}/api/module-dashboard/summary (module "hostel")  → attention, the figures and the hostels, from the same
 *        read tools the assistant uses, so this page and the chat agree.
 *   POST {API_BASE_URL}/api/hostel-dashboard/summary                   → residents by hostel and by admission category.
 *
 * If the briefing can't be read (an older backend) the page falls back to the layout it always had, rather than going blank.
 */
export default function HostelDashboardPage() {
  const { session, summary: payload, insights, loading, error, reload } = useDashboardData<HostelDashboardPayload, ModuleDashboard>({
    fetchSummary,
    fetchInsights: fetchBriefing,
    noun: 'the hostel dashboard',
  });
  const prefs = useDashboardPreferences('module.hostel', HOSTEL_WIDGETS);
  const show = prefs.isVisible;

  const live = insights && !insights.restricted && insights.kpis.length > 0 ? insights : null;

  const rooms = live ? kpiOf(live, 'Rooms in use') : null;
  const roomsMatch = rooms?.value?.match(/^(\d+) of (\d+)$/);
  const roomsShare = roomsMatch && Number(roomsMatch[2]) > 0 ? (Number(roomsMatch[1]) / Number(roomsMatch[2])) * 100 : null;

  const pick = (label: string, id: string, key: string, hint?: string | null): KpiItem | null => {
    const k = live ? kpiOf(live, label) : null;
    return live && show(id as never) ? { key, label, value: k?.value ?? '—', hint: k?.value === null ? 'Could not be read just now' : (hint ?? k?.hint) } : null;
  };

  const kpiItems = [
    pick('Hostels', 'kpi.hostels', 'h'),
    pick('Rooms in use', 'kpi.rooms', 'r', roomsShare === null ? null : `${formatPercent(roomsShare)} of rooms`),
    pick('Residents allocated', 'kpi.allocations', 'a'),
    pick('Rooms with no one', 'kpi.free_rooms', 'f', 'free to allocate'),
  ].filter(Boolean) as KpiItem[];

  const hostelList = live?.lists.find((l) => l.title === 'Hostels');

  return (
    <PageFrame>
      <PageHeader
        title="Hostel dashboard"
        description="What needs the warden first, then rooms, residents and where they are, for the current academic year."
        action={
          <div className="flex gap-2">
            {prefs.ready ? <CustomizeDashboard widgets={HOSTEL_WIDGETS} {...prefs.customizeProps} /> : null}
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
          Loading the hostels…
        </div>
      ) : null}

      {(payload || insights) && prefs.ready && !prefs.hasVisible() ? <AllWidgetsHiddenNotice /> : null}

      {live && prefs.ready ? (
        <>
          <AudienceStrip audience={live.audience} />

          {show('insight.attention') ? (
            <SectionPanel title="Needs your attention" description="Worked out from the hostel figures, in order of importance.">
              <AttentionCards items={live.attention} emptyText="Nothing needs you: every hostel has residents and a free room." />
            </SectionPanel>
          ) : null}

          <IntelligencePanel intelligence={live.intelligence} />

          <KpiGrid items={kpiItems} />

          {show('chart.allocations_by_hostel') || (show('panel.hostels') && hostelList) ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {show('chart.allocations_by_hostel') ? (
                <Stretch>
                  <RankedBarsPanel
                    title="Residents by hostel"
                    description="Allocations in each hostel."
                    rows={(payload?.allocations_by_hostel ?? []).map((h) => ({ key: String(h.hostel_id), label: h.hostel_name, value: h.total }))}
                    emptyText="No resident is allocated to any hostel."
                  />
                </Stretch>
              ) : null}
              {show('panel.hostels') && hostelList ? (
                <Stretch>
                  <RowsPanel
                    title="Hostels"
                    description="Rooms in use, and residents."
                    rows={hostelList.rows.map((r, i) => ({ key: `${r.title}-${i}`, title: r.title, detail: r.detail, value: r.value }))}
                    emptyText="No hostel is set up."
                  />
                </Stretch>
              ) : null}
            </div>
          ) : null}

          {show('chart.allocations_by_category') ? (
            <MixPanel
              title="Residents by admission category"
              description="Allocations by the category the student was admitted under."
              rows={(payload?.allocations_by_category ?? []).map((c) => ({ key: c.category, label: c.category, total: c.total }))}
              emptyText="No resident is allocated yet."
            />
          ) : null}
        </>
      ) : null}

      {/* The briefing could not be read: the page as it always was. */}
      {!live && prefs.ready ? (
        <>
          <ModuleBriefing session={session} audience={payload?.audience} />

          {payload?.summary ? (
            <HostelDashboard
              totalHostels={payload.summary.total_hostels}
              totalRooms={payload.summary.total_rooms}
              totalAllocations={payload.summary.total_allocations}
              occupancyRate={payload.summary.occupancy_rate}
            />
          ) : null}

          {payload ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <AllocationsByHostelPanel rows={payload.allocations_by_hostel ?? []} />
              <AllocationsByCategoryPanel rows={payload.allocations_by_category ?? []} />
            </div>
          ) : null}
        </>
      ) : null}
    </PageFrame>
  );
}
