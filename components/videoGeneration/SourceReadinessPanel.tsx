'use client';

import {
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  FolderOpen,
  GitBranch,
  GraduationCap,
  RefreshCw,
  Target,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type {
  ChapterSourceReadiness,
  SourceReadinessItem,
  SourceReadinessStatus,
} from '@/lib/videoGeneration/types';

interface SourceReadinessPanelProps {
  readiness: ChapterSourceReadiness | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const ITEM_ICON: Record<SourceReadinessItem['key'], typeof BookOpen> = {
  curriculum: GraduationCap,
  textbook: BookOpen,
  conceptIntelligence: Brain,
  learningOutcomes: Target,
  prerequisites: GitBranch,
  classroomResources: FolderOpen,
};

const STATUS_BADGE: Record<SourceReadinessStatus, { label: string; badgeClass: string; Icon: typeof CheckCircle2 }> = {
  ready: {
    label: 'Ready',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    Icon: CheckCircle2,
  },
  partial: {
    label: 'Partial',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
    Icon: AlertTriangle,
  },
  missing: {
    label: 'Missing',
    badgeClass: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
    Icon: XCircle,
  },
  unavailable: {
    label: 'Unavailable',
    badgeClass: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
    Icon: AlertTriangle,
  },
};

const OVERALL_BANNER: Record<ChapterSourceReadiness['overallStatus'], string> = {
  ready: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  partial: 'border-amber-200 bg-amber-50/70 text-amber-900',
  insufficient: 'border-rose-200 bg-rose-50/70 text-rose-900',
};

/**
 * Displays verified readiness of all LMS content sources for the active chapter.
 */
export function SourceReadinessPanel({
  readiness,
  loading,
  error,
  onRefresh,
}: SourceReadinessPanelProps) {
  return (
    <section
      aria-labelledby="video-source-readiness-heading"
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="video-source-readiness-heading" className="text-base font-semibold text-slate-900">
            Chapter source readiness
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Grounded curriculum, textbook, Concept Intelligence, outcome, prerequisite, and classroom asset checks for this chapter.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-xl border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw size={14} className={loading ? 'mr-1.5 animate-spin' : 'mr-1.5'} />
          Refresh sources
        </Button>
      </div>

      {error ? (
        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      {loading && !readiness ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((slot) => (
            <div key={slot} className="h-24 animate-pulse rounded-xl border border-slate-100 bg-slate-50" />
          ))}
        </div>
      ) : readiness ? (
        <>
          <div className={`mt-4 rounded-xl border px-4 py-3 text-sm ${OVERALL_BANNER[readiness.overallStatus]}`}>
            <p className="font-medium">{readiness.summaryText}</p>
            <p className="mt-1 text-xs opacity-90">
              {readiness.topicCount} topic{readiness.topicCount === 1 ? '' : 's'} · {readiness.conceptCount} concept
              {readiness.conceptCount === 1 ? '' : 's'} · {readiness.complexityDurationLabel}
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {readiness.items.map((item) => {
              const ItemIcon = ITEM_ICON[item.key];
              const badge = STATUS_BADGE[item.status];
              const BadgeIcon = badge.Icon;

              return (
                <article
                  key={item.key}
                  className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <ItemIcon size={15} className="shrink-0 text-indigo-600" />
                      <span>{item.label}</span>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.badgeClass}`}
                    >
                      <BadgeIcon size={11} />
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-600">{item.detail}</p>
                </article>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}

