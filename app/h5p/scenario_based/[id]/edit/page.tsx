'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { friendlyError } from '@/lib/user-messages';
import { fetchScenarioDetail, h5pContextQuery, hasH5pContext, readH5pContext, type H5pScenario } from '../../../data/h5p';
import { H5pPageHeader, InlineBanner, LoadingState, MissingContextNotice } from '../../../components/shared';
import { ScenarioStudio } from '../../components/scenario-studio';

function ScenarioEditContent() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);

  const [scenario, setScenario] = useState<H5pScenario | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!hasH5pContext(ctx) || !id) {
      queueMicrotask(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    // studio=1 inside the detail call is not needed: editing reads the same payload, answer keys included for owners.
    fetchScenarioDetail(id, ctx)
      .then((data) => {
        if (!cancelled) setScenario(data.scenario);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(friendlyError(err, 'We couldn’t load scenario. Please try again.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx, id]);

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <H5pPageHeader
          title="Edit scenario"
          description="Move hotspots, change their content, then preview as a student before saving"
          ctx={ctx}
          backHref={`/h5p/scenario_based/${id}?${h5pContextQuery(ctx)}`}
        />
        {!hasH5pContext(ctx) ? (
          <MissingContextNotice />
        ) : loading ? (
          <LoadingState label="Loading scenario…" />
        ) : error ? (
          <InlineBanner kind="error" message={error} onDismiss={() => setError('')} />
        ) : scenario ? (
          <ScenarioStudio key={scenario.id} ctx={ctx} scenario={scenario} />
        ) : null}
      </div>
    </div>
  );
}

export default function ScenarioEditPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ScenarioEditContent />
    </Suspense>
  );
}
