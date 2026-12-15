'use client';

import { useCallback, useEffect, useState } from 'react';

import { getFeesSession, type FeesSession } from '@/app/fees/_lib/fees-api';

/**
 * The loading shared by the module dashboards that pair a summary with an "insights" briefing (Library, Hostel, Transport,
 * Admissions, Students): read the session after mount, fetch both at once, and keep whichever came back.
 *
 * Either can fail without taking the other's panels down; only both failing is an error. A page whose briefing could not be read
 * (an older backend) falls back to the layout it always had, so the two results are kept apart rather than merged.
 *
 * `fetchSummary` and `fetchInsights` must be stable (declare them outside the component), or the data would reload on every render.
 */
export function useDashboardData<S, I>({
  fetchSummary,
  fetchInsights,
  noun,
}: {
  fetchSummary: (session: FeesSession, signal?: AbortSignal) => Promise<S>;
  fetchInsights: (session: FeesSession, signal?: AbortSignal) => Promise<I>;
  /** "the hostel dashboard", for the error messages. */
  noun: string;
}) {
  const [session, setSession] = useState<FeesSession | null>(null);
  const [summary, setSummary] = useState<S | null>(null);
  const [insights, setInsights] = useState<I | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Session lives in browser storage, so it can only be read after mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(getFeesSession());
  }, []);

  const load = useCallback(
    async (active: FeesSession, signal?: AbortSignal) => {
      if (!active.subInstituteId || !active.academicYearId) {
        setLoading(false);
        setError(`No active session found. Sign in and pick an academic year to load ${noun}.`);
        return;
      }

      setLoading(true);
      setError('');

      try {
        const [summaryResult, insightsResult] = await Promise.allSettled([fetchSummary(active, signal), fetchInsights(active, signal)]);

        if (signal?.aborted) return;

        setSummary(summaryResult.status === 'fulfilled' ? summaryResult.value : null);
        setInsights(insightsResult.status === 'fulfilled' ? insightsResult.value : null);

        if (summaryResult.status === 'rejected' && insightsResult.status === 'rejected') {
          const reason = summaryResult.reason;
          setError(reason instanceof Error ? reason.message : `Couldn't load ${noun}. Try again.`);
        }
      } catch (caught) {
        if (signal?.aborted) return;
        setError(caught instanceof Error ? caught.message : `Couldn't load ${noun}. Try again.`);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [fetchSummary, fetchInsights, noun]
  );

  useEffect(() => {
    if (!session) return;

    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(session, controller.signal);

    return () => controller.abort();
  }, [session, load]);

  return { session, summary, insights, loading, error, reload: () => (session ? load(session) : Promise.resolve()) };
}
