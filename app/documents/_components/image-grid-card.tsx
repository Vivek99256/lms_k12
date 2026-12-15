'use client';

import { CheckCircle2, Sparkles } from 'lucide-react';

import type { ImageCard } from '../_lib/image-library-api';
import { LicenceChip, NoPicture, StatusChip } from './image-library-parts';

/**
 * One picture in the results grid. The whole card opens the detail drawer; the chips say at a glance whether the picture can be
 * used in a deck or a video, and whether anyone has checked it.
 */
export function ImageGridCard({ card, typeLabels, onOpen }: { card: ImageCard; typeLabels: Record<string, string>; onOpen: () => void }) {
  const size = card.width && card.height ? `${card.width}×${card.height}` : null;
  const kind = card.image_type ? typeLabels[card.image_type] ?? card.image_type : null;

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-sm transition hover:border-indigo-300 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <div className="aspect-[4/3] w-full overflow-hidden bg-slate-50">
          {card.thumbnail_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- the source is the library's own signed or CDN URL, not a static asset.
            <img
              src={card.thumbnail_url}
              alt={card.alt_text || card.title}
              width={320}
              height={240}
              loading="lazy"
              className="h-full w-full object-contain"
            />
          ) : (
            <NoPicture className="h-full w-full" />
          )}
        </div>
        <div className="space-y-1.5 p-2.5">
          <p className="line-clamp-2 text-sm font-medium text-slate-900">{card.title}</p>
          <p className="truncate text-xs text-slate-500">{[kind, size].filter(Boolean).join(' · ') || '—'}</p>
          <div className="flex flex-wrap items-center gap-1">
            <LicenceChip card={card} />
            {card.status !== 'active' && <StatusChip status={card.status} />}
            {card.accuracy_status === 'teacher_verified' && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700" title="A teacher checked this picture">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                Verified
              </span>
            )}
            {card.accuracy_status === 'ai_checked' && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500" title="An AI looked at this picture beside its topic and thought it worth a teacher's time. This is not a review.">
                <Sparkles className="size-3" aria-hidden="true" />
                AI-checked
              </span>
            )}
          </div>
          {card.curriculum[0]?.topic && <p className="truncate text-[11px] text-slate-500">{card.curriculum[0].topic}</p>}
        </div>
      </button>
    </li>
  );
}
