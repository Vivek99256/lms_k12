'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { Skeleton } from '@/components/ui/skeleton';
import {
  divisionSummary,
  formatLessonDate,
  resourceStatusLabel,
  statusLabel,
  statusTone,
  type DivisionSchedule,
  type PlanSchedule,
} from '@/lib/course-master/lesson-schedule';
import { getCurriculumSession } from '../../data/curriculum';
import { fetchPlanSchedule, removeLessonSchedule, reviewResource, scheduleLessonPlan } from '../../data/lessonSchedule';

const TONE_VARIANT = { neutral: 'outline', progress: 'secondary', success: 'success', warning: 'warning' } as const;

function Division({ d }: { d: DivisionSchedule }) {
  const [open, setOpen] = useState(false);
  const percent = d.periods_required > 0 ? Math.round((d.periods_completed / d.periods_required) * 100) : 0;
  return (
    <li className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Division {d.division}</p>
          <p className="text-xs text-muted-foreground">{d.teachers.length ? d.teachers.map((t) => t.name).join(', ') : 'No teacher assigned yet'}</p>
        </div>
        <Badge variant={TONE_VARIANT[statusTone(d.status)]}>{statusLabel(d.status)}</Badge>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{divisionSummary(d)}</p>
      {d.periods_required > 0 && d.periods_scheduled > 0 ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Division ${d.division} progress`}>
          <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
      ) : null}
      {d.blocker && d.status !== 'awaiting_timetable' && d.status !== 'awaiting_teacher' ? <p className="mt-2 text-xs text-warning">{d.blocker}</p> : null}
      {d.periods.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="mt-2 rounded text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
          >
            {open ? 'Hide periods' : `Show ${d.periods.length} periods`}
          </button>
          {open ? (
            <ol className="mt-2 space-y-1 text-xs">
              {d.periods.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border px-2 py-1">
                  <span className="text-foreground">
                    {formatLessonDate(p.date)} · {p.concept ?? `Day ${p.day}`}
                    {p.continuation ? ' (continued)' : ''}
                  </span>
                  <span className="text-muted-foreground">
                    {statusLabel(p.status)}
                    {p.moved_from ? ` · moved from ${formatLessonDate(p.moved_from)}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

/** Where a chapter lesson plan sits on each division's real timetable, who teaches it, how far it has got, and which resources are linked. Read only. */
export function SchedulePanel({ lessonPlanId }: { lessonPlanId: number }) {
  const [data, setData] = useState<PlanSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);

  const [confirming, setConfirming] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  async function putOnTimetable() {
    const session = getCurriculumSession();
    if (!session) return;
    setScheduling(true);
    try {
      toast.success(await scheduleLessonPlan(session, lessonPlanId));
      setTick((t) => t + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not put this plan on the timetable. Try again.');
    } finally {
      setScheduling(false);
      setConfirming(false);
    }
  }

  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const removable = data?.divisions.some((d) => d.periods_scheduled > d.periods_completed) ?? false;

  async function removeLessons() {
    const session = getCurriculumSession();
    if (!session) return;
    setScheduling(true);
    try {
      toast.success(await removeLessonSchedule(session, lessonPlanId));
      setTick((t) => t + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not remove these lessons. Try again.');
    } finally {
      setScheduling(false);
      setConfirmingRemove(false);
    }
  }

  async function changeResource(contentId: number, publish: boolean) {
    const session = getCurriculumSession();
    if (!session) return;
    setBusy(contentId);
    try {
      toast.success(await reviewResource(session, lessonPlanId, contentId, publish));
      // the link status is rewritten by the server a moment later, so read it again after a short wait
      setTimeout(() => setTick((t) => t + 1), 2500);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change this resource. Try again.');
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    const session = getCurriculumSession();
    if (!session) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    fetchPlanSchedule(session, lessonPlanId, controller.signal)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [lessonPlanId, tick]);

  const missing = data?.resources.filter((r) => r.status === 'missing') ?? [];
  const review = data?.resources.filter((r) => r.status === 'requires_review') ?? [];
  const linked = data?.resources.filter((r) => r.status === 'linked') ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="lesson-schedule-title">
      <div className="mb-3 flex items-center gap-2">
        <CalendarCheck className="h-4 w-4 text-muted-foreground" aria-hidden />
        <h2 id="lesson-schedule-title" className="text-[16px] font-semibold text-foreground">Timetable and teaching progress</h2>
      </div>
      {loading ? <Skeleton className="h-20 w-full" /> : null}
      {!loading && error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && data && !data.available ? <p className="text-sm text-muted-foreground">Scheduling is not set up for this school yet.</p> : null}
      {!loading && !error && data?.available && data.divisions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {data.enabled
            ? 'This plan is not on a timetable yet.'
            : 'Automatic scheduling is switched off for this school.'}
        </p>
      ) : null}
      {!loading && !error && data?.available && data.divisions.length > 0 ? (
        <>
          <ul className="space-y-2">
            {data.divisions.map((d) => (
              <Division key={d.division_id} d={d} />
            ))}
          </ul>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-border px-3 py-2"><p className="text-muted-foreground">Linked resources</p><p className="text-sm font-semibold text-foreground">{linked.length}</p></div>
            <div className="rounded-lg border border-border px-3 py-2"><p className="text-muted-foreground">Waiting for review</p><p className="text-sm font-semibold text-foreground">{review.length}</p></div>
            <div className="rounded-lg border border-border px-3 py-2"><p className="text-muted-foreground">Not available yet</p><p className="text-sm font-semibold text-foreground">{missing.length}</p></div>
          </div>
          {missing.length + review.length + linked.length > 0 ? (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground" data-testid="plan-resources">
              {[...review, ...linked, ...missing].map((r) => (
                <li key={`${r.resource_type}-${r.resource_id}-${r.day_no ?? 'c'}`} className="flex items-center justify-between gap-2">
                  <span>{r.title} · {resourceStatusLabel(r.status)}{r.audience === 'teacher' ? ' · teacher only' : ''}</span>
                  {r.resource_type === 'content' && r.status === 'requires_review' ? <Button size="sm" variant="outline" disabled={busy === r.resource_id} onClick={() => void changeResource(r.resource_id, true)}>Publish</Button> : null}
                  {r.resource_type === 'content' && r.status === 'linked' ? <Button size="sm" variant="ghost" disabled={busy === r.resource_id} onClick={() => void changeResource(r.resource_id, false)}>Withdraw</Button> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {!loading && !error && data?.available && data.unmapped_divisions?.length ? (
        <div className="mt-3 rounded-lg border border-border p-3" role="status">
          <p className="text-sm text-warning">
            No teacher is mapped to this subject for division {data.unmapped_divisions.join(', ')}.
          </p>
          {data.can_schedule ? (
            <p className="mt-1 text-sm text-muted-foreground">
              <Link href="/front_desk/create-timetable" className="rounded font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Map a teacher in the timetable
              </Link>
              , then come back to this page.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Ask your school administrator to map a teacher in the timetable.</p>
          )}
        </div>
      ) : null}
      {!loading && !error && data?.available && data.enabled && data.can_schedule ? (
        <div className="mt-3">
          {confirming ? (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm text-foreground">Lessons will be added to the school timetable. Teachers and students of this class will see them.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={scheduling} onClick={() => void putOnTimetable()}>{scheduling ? 'Adding lessons…' : 'Add lessons'}</Button>
                <Button size="sm" variant="outline" disabled={scheduling} onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" onClick={() => setConfirming(true)}>{data.divisions.length === 0 ? 'Put on timetable' : 'Update timetable'}</Button>
          )}
        </div>
      ) : null}
      {!loading && !error && data?.available && data.can_schedule && removable ? (
        <div className="mt-2">
          {confirmingRemove ? (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm text-foreground">Lessons not yet taught will be removed from the timetable. Taught lessons stay.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="destructive" disabled={scheduling} onClick={() => void removeLessons()}>{scheduling ? 'Removing lessons…' : 'Remove lessons'}</Button>
                <Button size="sm" variant="outline" disabled={scheduling} onClick={() => setConfirmingRemove(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmingRemove(true)}>Remove from timetable</Button>
          )}
        </div>
      ) : null}
    </section>
  );
}
