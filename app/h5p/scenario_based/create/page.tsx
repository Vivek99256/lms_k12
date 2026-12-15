'use client';

import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { h5pContextQuery, hasH5pContext, readH5pContext } from '../../data/h5p';
import { H5pPageHeader, LoadingState, MissingContextNotice } from '../../components/shared';
import { ScenarioStudio } from '../components/scenario-studio';

function ScenarioCreateContent() {
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);
  const returnTo = searchParams?.get('return_to') || null;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <H5pPageHeader
          title="Add scenario"
          description="Upload a picture, place numbered hotspots on it, and fill each with content and questions"
          ctx={ctx}
          backHref={returnTo ?? `/h5p/scenario_based?${h5pContextQuery(ctx)}`}
        />
        {hasH5pContext(ctx) ? <ScenarioStudio ctx={ctx} scenario={null} /> : <MissingContextNotice />}
      </div>
    </div>
  );
}

export default function ScenarioCreatePage() {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <ScenarioCreateContent />
    </Suspense>
  );
}
