'use client';

import { friendlyError } from '@/lib/user-messages';

import { sanitizeHtml } from '@/lib/security/sanitize-html';
import { embedYouTubeLinks } from '@/lib/h5p/scenario-hotspots';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Pencil } from 'lucide-react';
import {
  fetchScenarioDetail,
  h5pContextQuery,
  hasH5pContext,
  isStudentProfile,
  readH5pContext,
  type H5pScenario,
} from '../../data/h5p';
import { H5pPageHeader, InlineBanner, LoadingState, MissingContextNotice } from '../../components/shared';
import { ScenarioPlayer } from '../components/scenario-player';

/**
 * Scenario based learning: the student's page (teachers open it too, to see what students get).
 *
 * The picture is the whole experience: numbered hotspots on it, one popup card at a time beside the one pressed.
 * There is no list of hotspots, no description or question underneath, and no full-screen dialog.
 */

function ScenarioShowContent() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);
  const contextQuery = h5pContextQuery(ctx);

  const [scenario, setScenario] = useState<H5pScenario | null>(null);
  const [serverGraded, setServerGraded] = useState(false);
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
    queueMicrotask(() => {
      if (!cancelled) {
        setLoading(true);
        setError('');
      }
    });
    fetchScenarioDetail(id, ctx)
      .then((data) => {
        if (cancelled) return;
        setScenario(data.scenario);
        setServerGraded(data.serverGraded);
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

  const student = isStudentProfile();
  // A teacher on the updated server sees the answer keys, so their run is graded here and recorded nowhere.
  const preview = !student && !serverGraded && scenario?.mode !== undefined;
  const draft = scenario?.status === 'draft';

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto">
        <H5pPageHeader
          title={scenario?.title ?? 'Scenario'}
          description="Select a numbered hotspot on the picture to explore it"
          ctx={ctx}
          backHref={`/h5p/scenario_based?${contextQuery}`}
          actions={
            scenario && !student ? (
              <Link
                href={`/h5p/scenario_based/${id}/edit?${contextQuery}`}
                className="h5p-focusable inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit scenario
              </Link>
            ) : null
          }
        />

        {!hasH5pContext(ctx) ? (
          <MissingContextNotice />
        ) : loading ? (
          <LoadingState label="Loading scenario…" />
        ) : error ? (
          <InlineBanner kind="error" message={error} onDismiss={() => setError('')} />
        ) : scenario ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            {draft ? <InlineBanner kind="info" message="This scenario is a draft. Students can’t see it until you publish it." /> : null}
            {scenario.description ? (
              <div
                className="h5p-sc-prose mb-3 max-w-3xl"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(embedYouTubeLinks(scenario.description)) }}
              />
            ) : null}
            <ScenarioPlayer scenario={scenario} ctx={ctx} serverGraded={serverGraded} preview={preview} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function ScenarioShowPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading scenario…" />}>
      <ScenarioShowContent />
    </Suspense>
  );
}
