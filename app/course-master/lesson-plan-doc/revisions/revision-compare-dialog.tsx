'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/result/toast';
import {
  buildEditPayload,
  indexDays,
  protectionLabel,
  type DayField,
  type DayRecord,
  type RevisionDetail,
} from '@/lib/course-master/lesson-plan-revision';
import { getCurriculumSession } from '../../data/curriculum';
import { acceptRevision, fetchRevisionDetail, rejectRevision, RevisionApiError, saveRevisionEdits } from '../../data/lessonPlanRevisions';
import { RevisionDayDiff } from './revision-day-diff';
import { RevisionDayEditor } from './revision-day-editor';
import { RevisionEvents, RevisionStatusBadge } from './revision-history';
import { RevisionOverview } from './revision-overview';

type Busy = 'save' | 'accept' | 'reject' | null;

interface Props {
  revisionId: number;
  onClose: () => void;
  /** Called after a decision so the plan and its status are read again. */
  onDecided: () => void;
}

function startingDrafts(detail: RevisionDetail): Record<number, DayRecord> {
  const side = detail.edited ?? detail.proposed;
  return Object.fromEntries(Object.entries(indexDays(side.days)).map(([day, record]) => [day, { ...record }]));
}

export function RevisionCompareDialog({ revisionId, onClose, onDecided }: Props) {
  const [detail, setDetail] = useState<RevisionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, DayRecord>>({});
  const [confirming, setConfirming] = useState(false);

  const [tick, setTick] = useState(0);

  useEffect(() => {
    const session = getCurriculumSession();
    if (!session) {
      Promise.reject(new RevisionApiError('failed', 'Your session is missing or expired. Please sign in again.')).catch((error: RevisionApiError) => {
        setLoadError(error.message);
        setLoading(false);
      });
      return;
    }
    let cancelled = false;
    fetchRevisionDetail(session, revisionId)
      .then((next) => {
        if (cancelled) return;
        setDetail(next);
        setDrafts(startingDrafts(next));
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof RevisionApiError ? error.message : 'Could not open this suggestion.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revisionId, tick]);

  const base = useMemo(() => (detail ? indexDays(startingDraftsList(detail)) : {}), [detail]);
  const original = useMemo(() => (detail ? indexDays(detail.previous.days) : {}), [detail]);
  const editPayload = useMemo(() => buildEditPayload(base, drafts), [base, drafts]);
  const dirty = Object.keys(editPayload).length > 0;
  const pending = detail?.status === 'pending';

  async function run(kind: Exclude<Busy, null>, action: (id: number) => Promise<void>, success: string, finish: boolean) {
    const session = getCurriculumSession();
    if (!session || !detail) return;
    setBusy(kind);
    try {
      await action(detail.id);
      toast.success(success);
      if (finish) {
        onDecided();
        onClose();
      } else {
        setEditing(false);
        setTick((value) => value + 1);
      }
    } catch (error: unknown) {
      const message = error instanceof RevisionApiError ? error.message : 'Something went wrong. Please try again.';
      toast.error(message);
      // A conflict or an already-decided suggestion changed the plan's state: read it again.
      if (error instanceof RevisionApiError && (error.kind === 'conflict' || error.kind === 'not_pending')) {
        onDecided();
        onClose();
      }
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  function withSession<T>(fn: (session: NonNullable<ReturnType<typeof getCurriculumSession>>) => Promise<T>): Promise<T> {
    const session = getCurriculumSession();
    if (!session) return Promise.reject(new RevisionApiError('failed', 'Your session is missing or expired. Please sign in again.'));
    return fn(session);
  }

  const onSave = () => run('save', (id) => withSession((s) => saveRevisionEdits(s, id, editPayload)), 'Your edits are saved in this suggestion.', false);
  const onAccept = () => run('accept', (id) => withSession((s) => acceptRevision(s, id)), 'The suggestion is applied to the lesson plan.', true);
  const onReject = () => run('reject', (id) => withSession((s) => rejectRevision(s, id)), 'The suggestion is rejected. Your plan is unchanged.', true);

  function onDraftChange(day: number, field: DayField, value: string) {
    setDrafts((current) => ({ ...current, [day]: { ...current[day], [field]: value } }));
  }

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {detail ? `Suggested revision ${detail.revision_no}` : 'Suggested revision'}
            {detail ? <RevisionStatusBadge status={detail.status} /> : null}
          </DialogTitle>
          <DialogDescription>
            {detail ? `${detail.reason || 'The plan can be improved from newer data.'} Plan status: ${protectionLabel(detail.protection)}.` : 'Compare the original plan with the suggestion.'}
          </DialogDescription>
        </DialogHeader>

        {loading && !detail ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : loadError ? (
          <p role="alert" className="text-sm text-muted-foreground">{loadError}</p>
        ) : detail ? (
          <div className="space-y-5">
            {detail.plan_changed_since && pending ? (
              <p role="status" className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground">
                The plan was changed after this suggestion was made. Accepting it will not be possible; a new suggestion will be prepared.
              </p>
            ) : null}
            <RevisionOverview detail={detail} />
            {editing ? (
              <RevisionDayEditor original={original} drafts={drafts} disabled={busy !== null} onChange={onDraftChange} />
            ) : (
              <RevisionDayDiff days={detail.days} />
            )}
            <RevisionEvents events={detail.history} />
          </div>
        ) : null}

        {detail && pending ? (
          <DialogFooter className="flex-wrap items-center">
            {confirming ? (
              <>
                <p className="mr-auto text-sm text-foreground">
                  Your current plan will be replaced. The old version stays in the revision history.
                </p>
                <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={busy !== null}>
                  Keep reviewing
                </Button>
                <Button type="button" onClick={onAccept} disabled={busy !== null}>
                  {busy === 'accept' ? <Loader2 className="animate-spin" /> : null}
                  Replace the plan
                </Button>
              </>
            ) : editing ? (
              <>
                <Button type="button" variant="outline" onClick={() => { setEditing(false); setDrafts(startingDrafts(detail)); }} disabled={busy !== null}>
                  Discard edits
                </Button>
                <Button type="button" onClick={onSave} disabled={busy !== null || !dirty}>
                  {busy === 'save' ? <Loader2 className="animate-spin" /> : null}
                  Save edits
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="destructive" onClick={onReject} disabled={busy !== null}>
                  {busy === 'reject' ? <Loader2 className="animate-spin" /> : null}
                  Reject suggestion
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditing(true)} disabled={busy !== null}>
                  Edit before accepting
                </Button>
                <Button type="button" onClick={() => setConfirming(true)} disabled={busy !== null || detail.plan_changed_since}>
                  Accept suggestion
                </Button>
              </>
            )}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function startingDraftsList(detail: RevisionDetail): DayRecord[] {
  return (detail.edited ?? detail.proposed).days;
}
