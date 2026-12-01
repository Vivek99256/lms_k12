'use client';

import { useEffect, useState } from 'react';

import { SectionPanel } from '@/app/fees/_components/fees-shared';
import type { FeesSession } from '@/app/fees/_lib/fees-api';
import { AttentionCards, AudienceStrip, type Audience } from '@/app/modules/_components/attention-cards';
import { fetchModuleDashboard, type ModuleDashboard } from '@/app/modules/_lib/module-dashboard-api';

/**
 * The two things the older module dashboards (Library, Hostel, Transport, Admissions, Students) gain from the shared
 * dashboards: a line saying who the page is shaped for, and, where the module has one, the "needs your attention" cards.
 *
 * The audience comes from the page's own payload (the server already dropped the lists that name people when names are not for
 * the reader). The cards come from the same endpoint the other module dashboards use. If that cannot be read, nothing is drawn
 * rather than a wrong or empty panel, and the page is exactly what it was.
 */
export function ModuleBriefing({
  session,
  module,
  audience,
}: {
  session: FeesSession | null;
  /** The module's slug when it has attention cards; omit for a page that only needs the audience line. */
  module?: string;
  audience?: Audience | null;
}) {
  const [data, setData] = useState<ModuleDashboard | null>(null);

  useEffect(() => {
    if (!session?.token || !module) return;

    const controller = new AbortController();

    fetchModuleDashboard(session, module, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      });

    return () => controller.abort();
  }, [session, module]);

  const shown = audience ?? data?.audience ?? null;

  return (
    <>
      <AudienceStrip audience={shown} />

      {data && !data.restricted && !data.no_classes && data.attention.length > 0 ? (
        <SectionPanel title="Needs your attention" description="Worked out from this module's own figures, in order of importance.">
          <AttentionCards items={data.attention} emptyText="" />
        </SectionPanel>
      ) : null}
    </>
  );
}
