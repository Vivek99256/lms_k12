'use client';

import { useCallback, useEffect, useState } from 'react';
import { getCurriculumSession } from '@/app/course-master/data/curriculum';
import { fetchMyWork } from '@/app/course-master/data/lessonSchedule';
import { homeworkStateLabel, type MyWork } from '@/lib/course-master/lesson-schedule';
import { friendlyError } from '@/lib/user-messages';
import { DashboardError, EmptyState, SectionPanel } from './DashboardPrimitives';

/** The student's own homework set from their lessons, and their own lesson check results (never anyone else's). */
export function StudentWorkPanel() {
  const [data, setData] = useState<MyWork | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    const session = getCurriculumSession();
    if (!session) return;
    setLoading(true);
    fetchMyWork(session)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(friendlyError(e, "We couldn't load your homework. Please try again.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (error) return <DashboardError message={error} onRetry={load} />;
  const empty = !data || data.homework.length + data.results.length === 0;
  return (
    <SectionPanel title="My homework and results" description="Set from your lessons" className="mb-6">
      {loading ? <p className="text-sm text-slate-500">Loading your homework…</p> : null}
      {!loading && empty ? <EmptyState message="No homework or lesson check results yet." /> : null}
      {data && data.homework.length > 0 ? (
        <div className="mb-3" data-testid="student-homework">
          <h3 className="text-xs font-semibold text-slate-700">Homework</h3>
          <ul className="divide-y divide-slate-100">
            {data.homework.map((h) => (
              <li key={h.id} className="py-3 text-sm">
                <p className="font-medium text-slate-900">{h.title}</p>
                <p className="text-xs text-slate-500">{homeworkStateLabel(h.state)}{h.due_date ? ` · due ${h.due_date}` : ''}</p>
                {h.description ? <p className="mt-1 text-xs text-slate-600">{h.description}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data && data.results.length > 0 ? (
        <div data-testid="student-results">
          <h3 className="text-xs font-semibold text-slate-700">Lesson checks</h3>
          <ul className="divide-y divide-slate-100">
            {data.results.map((r, i) => (
              <li key={i} className="py-3 text-sm">
                <p className="font-medium text-slate-900">{r.concept ?? r.title ?? 'Lesson check'}</p>
                <p className="text-xs text-slate-500">{Math.round(r.percent)}%{r.needs_reinforcement ? ' · needs more practice' : ''}{r.needs_reinforcement && r.remedial.length > 0 ? ` · revise with: ${r.remedial.map((x) => x.title).join(', ')}` : ''}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </SectionPanel>
  );
}
