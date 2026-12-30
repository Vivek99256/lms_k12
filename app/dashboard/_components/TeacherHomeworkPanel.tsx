'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { getCurriculumSession } from '@/app/course-master/data/curriculum';
import { assignHomework, fetchHomework } from '@/app/course-master/data/lessonSchedule';
import { formatLessonDate, type LessonHomework } from '@/lib/course-master/lesson-schedule';
import { friendlyError } from '@/lib/user-messages';
import { DashboardError, EmptyState, SectionPanel } from './DashboardPrimitives';

/** Homework proposed from the lesson plan waits here for the teacher; nothing reaches students until it is set. */
export function TeacherHomeworkPanel() {
  const [items, setItems] = useState<LessonHomework[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    const session = getCurriculumSession();
    if (!session) return;
    setLoading(true);
    fetchHomework(session)
      .then((d) => {
        setItems(d);
        setError(null);
      })
      .catch((e: Error) => setError(friendlyError(e, "We couldn't load the homework. Please try again.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function set(id: number) {
    const session = getCurriculumSession();
    if (!session) return;
    setBusy(id);
    try {
      toast.success(await assignHomework(session, id));
      load();
    } catch (e) {
      toast.error(friendlyError(e, 'Could not set this homework. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  if (error) return <DashboardError message={error} onRetry={load} />;
  return (
    <SectionPanel title="Lesson homework" description="Proposed from your lesson plans; set it to share it with the class" className="mb-6">
      {loading ? <p className="text-sm text-slate-500">Loading homework…</p> : null}
      {!loading && items.length === 0 ? <EmptyState message="No lesson homework yet." /> : null}
      <ul className="divide-y divide-slate-100" data-testid="teacher-homework">
        {items.map((h) => (
          <li key={h.id} className="flex items-start justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-medium text-slate-900">{h.title}</p>
              <p className="text-xs text-slate-500">{h.lesson_date ? formatLessonDate(h.lesson_date) : 'Not scheduled'}{h.due_date ? ` · due ${h.due_date}` : ''}</p>
              {h.description ? <p className="mt-1 text-xs text-slate-600">{h.description}</p> : null}
              {h.status === 'assigned' && h.tracking ? <p className="mt-1 text-xs text-slate-600">Submitted {h.tracking.submitted ?? 0}, pending {h.tracking.pending ?? 0}</p> : null}
            </div>
            {h.status === 'assigned' ? <span className="text-xs font-medium text-emerald-700">Set</span> : <Button size="sm" disabled={busy === h.id} onClick={() => void set(h.id)}>Set homework</Button>}
          </li>
        ))}
      </ul>
    </SectionPanel>
  );
}
