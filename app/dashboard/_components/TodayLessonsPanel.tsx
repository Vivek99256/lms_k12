'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toaster, toast } from '@/components/result/toast';
import { getCurriculumSession } from '@/app/course-master/data/curriculum';
import { fetchTeacherDay, recordLesson } from '@/app/course-master/data/lessonSchedule';
import {
  LESSON_OUTCOMES,
  canRecord,
  formatLessonDate,
  outcomeLabel,
  statusLabel,
  type LessonOutcome,
  type LessonRow,
  type TeacherDay,
} from '@/lib/course-master/lesson-schedule';
import { LessonSlideLinks, LessonTitle } from '@/app/course-master/lesson-plan-doc/schedule/lesson-slide-links';
import { LessonContentPanel } from '@/app/course-master/lesson-plan-doc/schedule/lesson-content-panel';
import { SectionPanel, EmptyState, DashboardError } from './DashboardPrimitives';
import { friendlyError } from '@/lib/user-messages';

function RecordDialog({ lesson, onClose, onSaved }: { lesson: LessonRow | null; onClose: () => void; onSaved: () => void }) {
  const [outcome, setOutcome] = useState<LessonOutcome>('completed');
  const [minutes, setMinutes] = useState('');
  const [percent, setPercent] = useState('50');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [extra, setExtra] = useState('0');
  const [saving, setSaving] = useState(false);

  async function save() {
    const session = getCurriculumSession();
    if (!session || !lesson?.id) return;
    setSaving(true);
    try {
      const message = await recordLesson(session, {
        periodId: lesson.id,
        outcome,
        minutes: minutes ? Number(minutes) : undefined,
        percent: outcome === 'partial' ? Number(percent) : undefined,
        notes,
        reason,
        extraPeriods: Number(extra) || 0,
      });
      toast.success(message);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(friendlyError(e, 'Could not save this lesson. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={lesson !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record this lesson</DialogTitle>
          <DialogDescription>{lesson ? `${lesson.concept ?? lesson.chapter ?? 'Lesson'} · ${formatLessonDate(lesson.date)}` : ''}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">What happened</legend>
            {LESSON_OUTCOMES.map((o) => (
              <label key={o} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring ${outcome === o ? 'border-primary bg-primary/5 font-medium' : 'border-border'}`}>
                <input type="radio" name="outcome" value={o} checked={outcome === o} onChange={() => setOutcome(o)} className="sr-only" />
                {outcomeLabel(o)}
              </label>
            ))}
          </fieldset>
          {outcome === 'partial' ? (
            <div><Label htmlFor="lesson-percent">How much was covered (%)</Label><Input id="lesson-percent" type="number" min={1} max={99} value={percent} onChange={(e) => setPercent(e.target.value)} /></div>
          ) : null}
          {outcome === 'completed' || outcome === 'partial' ? (
            <div><Label htmlFor="lesson-minutes">Minutes taught</Label><Input id="lesson-minutes" type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
          ) : (
            <div><Label htmlFor="lesson-reason">Reason</Label><Input id="lesson-reason" maxLength={250} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          )}
          <div><Label htmlFor="lesson-extra">Extra periods this topic needs</Label><Input id="lesson-extra" type="number" min={0} max={5} value={extra} onChange={(e) => setExtra(e.target.value)} /></div>
          <div><Label htmlFor="lesson-notes">Notes</Label><Textarea id="lesson-notes" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>Close</Button>
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : null}Save lesson</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Lesson({ row, onRecord, today = false }: { row: LessonRow; onRecord: (r: LessonRow) => void; today?: boolean }) {
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-slate-900"><LessonTitle title={row.concept ?? row.chapter ?? 'Lesson'} study={row.study} today={today} /></p>
          <p className="text-xs text-slate-500">
            {formatLessonDate(row.date)} · period {row.slot ?? row.period_id}
            {row.chapter ? ` · ${row.chapter}` : ''}
            {row.moved_from ? ` · moved from ${formatLessonDate(row.moved_from)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={row.status === 'completed' ? 'success' : row.status === 'rescheduled' ? 'warning' : 'secondary'}>{statusLabel(row.status)}</Badge>
          {canRecord(row.status) ? <Button size="sm" variant="outline" onClick={() => onRecord(row)}>Record lesson</Button> : null}
        </div>
      </div>
      {row.objectives ? <p className="mt-1 text-xs text-slate-600">{row.objectives}</p> : null}
      <LessonSlideLinks study={row.study} today={today} />
      <LessonContentPanel materials={row.materials} />
    </li>
  );
}

/** The signed-in teacher's own scheduled lessons: today, anything overdue, and what is coming up. Reading never starts generation. */
export function TodayLessonsPanel() {
  const [data, setData] = useState<TeacherDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [recording, setRecording] = useState<LessonRow | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(() => {
    const session = getCurriculumSession();
    if (!session) return;
    setLoading(true);
    fetchTeacherDay(session)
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
  const todays = data?.today ?? [];
  const overdue = data?.overdue ?? [];
  const later = data?.upcoming ?? [];
  const upcoming = showAll ? later : later.slice(0, 6);
  return (
    <SectionPanel title="Today's lessons" description={data ? `${data.pending} lessons still to teach${data.rescheduled ? `, ${data.rescheduled} rescheduled` : ''}` : 'Scheduled from the timetable'} className="mb-6">
      {loading ? <p className="text-sm text-slate-500">Loading your lessons…</p> : null}
      {!loading && todays.length + overdue.length + upcoming.length === 0 ? <EmptyState message="No lessons are scheduled for you yet. They appear here once a chapter plan is placed on the timetable." /> : null}
      {overdue.length > 0 ? (
        <div className="mb-3"><h3 className="text-xs font-semibold text-slate-700">Not yet recorded</h3><ul className="divide-y divide-slate-100">{overdue.map((r) => <Lesson key={r.id} row={r} onRecord={setRecording} />)}</ul></div>
      ) : null}
      {todays.length > 0 ? (
        <div className="mb-3"><h3 className="text-xs font-semibold text-slate-700">Today</h3><ul className="divide-y divide-slate-100">{todays.map((r) => <Lesson key={r.id} row={r} onRecord={setRecording} today />)}</ul></div>
      ) : null}
      {upcoming.length > 0 ? (
        <div><h3 className="text-xs font-semibold text-slate-700">Coming up</h3><ul className="divide-y divide-slate-100">{upcoming.map((r) => <Lesson key={r.id} row={r} onRecord={setRecording} />)}</ul></div>
      ) : null}
      {later.length > 6 ? (
        <Button size="sm" variant="outline" className="mt-2" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer lessons' : `Show all ${later.length} coming lessons`}
        </Button>
      ) : null}
      <RecordDialog lesson={recording} onClose={() => setRecording(null)} onSaved={load} />
      <Toaster />
    </SectionPanel>
  );
}
