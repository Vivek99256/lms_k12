'use client';

import { useCallback, useEffect, useState } from 'react';
import { getCurriculumSession } from '@/app/course-master/data/curriculum';
import { fetchStudentDay } from '@/app/course-master/data/lessonSchedule';
import { formatLessonDate, studentVisibleResources, type LessonRow, type StudentDay } from '@/lib/course-master/lesson-schedule';
import { friendlyError } from '@/lib/user-messages';
import { DashboardError, EmptyState, SectionPanel } from './DashboardPrimitives';

function Lesson({ row }: { row: LessonRow }) {
  // The server already withholds teacher-only material; filtering again keeps a stray row from ever being shown.
  const resources = studentVisibleResources(row.resources);
  return (
    <li className="py-3 text-sm">
      <p className="font-medium text-slate-900">{row.concept ?? row.chapter ?? 'Lesson'}</p>
      <p className="text-xs text-slate-500">{formatLessonDate(row.date)}{row.chapter ? ` · ${row.chapter}` : ''}</p>
      {row.objectives ? <p className="mt-1 text-xs text-slate-600">{row.objectives}</p> : null}
      {row.homework ? <p className="mt-1 text-xs text-slate-600">Homework: {row.homework}</p> : null}
      {resources.length > 0 ? <p className="mt-1 text-xs text-slate-500">Learning material: {resources.map((r) => r.title).filter(Boolean).join(', ')}</p> : null}
    </li>
  );
}

/** The student's own class lessons: today, what is next, and what was covered this past week. */
export function StudentLessonsPanel() {
  const [data, setData] = useState<StudentDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    const session = getCurriculumSession();
    if (!session) return;
    setLoading(true);
    fetchStudentDay(session)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(friendlyError(e, "We couldn't load your lessons. Please try again.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (error) return <DashboardError message={error} onRetry={load} />;
  const empty = !data || data.today.length + data.upcoming.length + data.recent.length === 0;
  return (
    <SectionPanel title="My lessons" description="Scheduled for your class" className="mb-6">
      {loading ? <p className="text-sm text-slate-500">Loading your lessons…</p> : null}
      {!loading && empty ? <EmptyState message="No lessons are scheduled for your class yet." /> : null}
      {data && data.today.length > 0 ? <div className="mb-3"><h3 className="text-xs font-semibold text-slate-700">Today</h3><ul className="divide-y divide-slate-100">{data.today.map((r, i) => <Lesson key={`t${i}`} row={r} />)}</ul></div> : null}
      {data && data.upcoming.length > 0 ? <div className="mb-3"><h3 className="text-xs font-semibold text-slate-700">Coming up</h3><ul className="divide-y divide-slate-100">{data.upcoming.slice(0, 6).map((r, i) => <Lesson key={`u${i}`} row={r} />)}</ul></div> : null}
      {data && data.recent.length > 0 ? <div><h3 className="text-xs font-semibold text-slate-700">This past week</h3><ul className="divide-y divide-slate-100">{data.recent.slice(-5).map((r, i) => <Lesson key={`r${i}`} row={r} />)}</ul></div> : null}
    </SectionPanel>
  );
}
