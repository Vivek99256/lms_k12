'use client';

import { useEffect, useState } from 'react';
import { History, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Toaster, toast } from '@/components/result/toast';
import { canApprovePlan, protectionLabel, type Protection, type RevisionListItem } from '@/lib/course-master/lesson-plan-revision';
import { getCurriculumSession } from '../../data/curriculum';
import { approveLessonPlan, fetchRevisionList, RevisionApiError } from '../../data/lessonPlanRevisions';
import { RevisionCompareDialog } from './revision-compare-dialog';
import { RevisionList } from './revision-history';

interface Props {
  chapterId: string;
  protection: Protection | null;
  pendingRevisions: number;
  /** Read the plan and its status again (after a decision or an approval). */
  onChanged: () => void;
}

/** Protection chip, "Approve this plan", the suggestion banner and the past suggestions, for a completed lesson plan. */
export function RevisionBanner({ chapterId, protection, pendingRevisions, onChanged }: Props) {
  const [revisions, setRevisions] = useState<RevisionListItem[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [approving, setApproving] = useState(false);

  const [tick, setTick] = useState(0);

  useEffect(() => {
    const session = getCurriculumSession();
    if (!session || !chapterId) return;
    let cancelled = false;
    fetchRevisionList(session, chapterId)
      .then((list) => {
        if (cancelled) return;
        setRevisions(list);
        setUnavailable(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // 503 means the feature's database update is not applied yet: a calm note, not an error.
        setUnavailable(error instanceof RevisionApiError && error.kind === 'unavailable');
        setRevisions(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterId, pendingRevisions, tick]);

  async function onApprove() {
    const session = getCurriculumSession();
    if (!session) return;
    setApproving(true);
    try {
      await approveLessonPlan(session, chapterId);
      toast.success('This lesson plan is approved. Newer data will be suggested to you, not applied silently.');
      onChanged();
    } catch (error: unknown) {
      toast.error(error instanceof RevisionApiError ? error.message : 'Could not approve this plan. Please try again.');
    } finally {
      setApproving(false);
    }
  }

  const pending = revisions?.find((item) => item.status === 'pending') ?? null;
  const past = revisions?.filter((item) => item.status !== 'pending') ?? [];

  return (
    <section aria-label="Suggested revisions" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <Toaster />
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={protection === 'approved' ? 'success' : 'outline'}>{protectionLabel(protection)}</Badge>
        {canApprovePlan(protection) ? (
          <Button type="button" variant="outline" size="sm" onClick={onApprove} disabled={approving}>
            {approving ? <Loader2 className="animate-spin" /> : null}
            Approve this plan
          </Button>
        ) : null}
        {past.length > 0 ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowHistory((value) => !value)} aria-expanded={showHistory}>
            <History />
            {showHistory ? 'Hide earlier suggestions' : 'Show earlier suggestions'}
          </Button>
        ) : null}
      </div>

      {loading && !revisions ? <Skeleton className="h-12 w-full" /> : null}
      {unavailable ? <p className="text-sm text-muted-foreground">Suggested revisions are not available yet.</p> : null}

      {pendingRevisions > 0 ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">A better lesson plan is available</p>
            <p className="text-sm text-muted-foreground">{pending?.reason || 'Newer curriculum or textbook data could improve this plan. Your plan is unchanged until you accept.'}</p>
          </div>
          <Button type="button" size="sm" onClick={() => pending && setOpenId(pending.id)} disabled={!pending}>
            Review suggestion
          </Button>
        </div>
      ) : null}

      {showHistory ? <RevisionList revisions={past} onOpen={setOpenId} /> : null}

      {openId !== null ? (
        <RevisionCompareDialog
          key={openId}
          revisionId={openId}
          onClose={() => setOpenId(null)}
          onDecided={() => {
            setTick((value) => value + 1);
            onChanged();
          }}
        />
      ) : null}
    </section>
  );
}
