'use client';

import { useEffect, useState } from 'react';

import { licenceBadge, type BadgeTone } from '@/lib/image-library/view';
import {
  ImageLibraryApi,
  type CurriculumOptions,
  type ImageCard,
  type ImageStatus,
} from '../_lib/image-library-api';

/**
 * Small pieces shared by the Image Library screens: the licence and status chips, and the standard -> subject -> chapter ->
 * topic picker used by both the filters and the upload form.
 */

const TONE: Record<BadgeTone, string> = {
  ok: 'bg-emerald-50 text-emerald-700',
  info: 'bg-indigo-50 text-indigo-700',
  warn: 'bg-amber-50 text-amber-800',
  muted: 'bg-slate-100 text-slate-600',
};

export function Chip({ tone = 'muted', children, title }: { tone?: BadgeTone; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ${TONE[tone]}`}>
      {children}
    </span>
  );
}

export function LicenceChip({ card }: { card: Pick<ImageCard, 'license_tier' | 'allow_deck' | 'allow_video' | 'rights_note'> }) {
  const badge = licenceBadge(card.license_tier, card.allow_deck, card.allow_video);
  return (
    <Chip tone={badge.tone} title={card.rights_note ?? badge.use}>
      {badge.label}
    </Chip>
  );
}

const STATUS: Record<ImageStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Listed', tone: 'ok' },
  candidate: { label: 'Needs review', tone: 'info' },
  quarantine: { label: 'Held for review', tone: 'warn' },
  rejected: { label: 'Rejected', tone: 'muted' },
  archived: { label: 'Removed', tone: 'muted' },
  takedown: { label: 'Taken down', tone: 'warn' },
};

export function StatusChip({ status }: { status: ImageStatus }) {
  const s = STATUS[status];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

/** "10" -> "Std 10"; names that are not a number ("Enrichment") stay as they are. */
export function standardLabel(name: string): string {
  return /^\d+$/.test(name.trim()) ? `Std ${name.trim()}` : name;
}

export interface CurriculumValue {
  standard_id: number;
  subject_id: number;
  chapter_id: number;
  topic_id: number;
}

export const NO_CURRICULUM: CurriculumValue = { standard_id: 0, subject_id: 0, chapter_id: 0, topic_id: 0 };

const SELECT = 'h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:bg-slate-50 disabled:text-slate-400';

/**
 * Cascading curriculum selects. Choosing a standard narrows the subjects, and so on down; changing one level clears the
 * levels below it. `scope` picks whose curriculum is listed: the platform's (for the shared library) or the caller's own school.
 */
export function CurriculumPicker({
  value,
  onChange,
  scope = 'platform',
  depth = 4,
  disabled = false,
}: {
  value: CurriculumValue;
  onChange: (next: CurriculumValue) => void;
  scope?: 'platform' | 'mine';
  /** How many levels to show: 2 = standard and subject, 4 = down to the topic. */
  depth?: 2 | 3 | 4;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<CurriculumOptions>({ standards: [], subjects: [], chapters: [], topics: [] });

  useEffect(() => {
    let cancelled = false;
    ImageLibraryApi.curriculum({ scope, standard_id: value.standard_id, subject_id: value.subject_id, chapter_id: value.chapter_id })
      .then((next) => {
        if (!cancelled) setOptions(next);
      })
      .catch(() => {
        // The pickers simply stay as they were: a failed lookup must not break filtering or uploading.
      });
    return () => {
      cancelled = true;
    };
  }, [scope, value.standard_id, value.subject_id, value.chapter_id]);

  const pick = (level: keyof CurriculumValue, raw: string) => {
    const id = Number(raw) || 0;
    if (level === 'standard_id') onChange({ standard_id: id, subject_id: 0, chapter_id: 0, topic_id: 0 });
    else if (level === 'subject_id') onChange({ ...value, subject_id: id, chapter_id: 0, topic_id: 0 });
    else if (level === 'chapter_id') onChange({ ...value, chapter_id: id, topic_id: 0 });
    else onChange({ ...value, topic_id: id });
  };

  return (
    <div className="space-y-2">
      <label className="block">
        <span className="sr-only">Standard</span>
        <select className={SELECT} value={value.standard_id} disabled={disabled} onChange={(e) => pick('standard_id', e.target.value)}>
          <option value={0}>All standards</option>
          {options.standards.map((s) => (
            <option key={s.id} value={s.id}>{standardLabel(s.name)}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="sr-only">Subject</span>
        <select className={SELECT} value={value.subject_id} disabled={disabled || value.standard_id === 0} onChange={(e) => pick('subject_id', e.target.value)}>
          <option value={0}>All subjects</option>
          {options.subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      {depth >= 3 && (
        <label className="block">
          <span className="sr-only">Chapter</span>
          <select className={SELECT} value={value.chapter_id} disabled={disabled || value.subject_id === 0} onChange={(e) => pick('chapter_id', e.target.value)}>
            <option value={0}>All chapters</option>
            {options.chapters.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      )}
      {depth >= 4 && (
        <label className="block">
          <span className="sr-only">Topic</span>
          <select className={SELECT} value={value.topic_id} disabled={disabled || value.chapter_id === 0} onChange={(e) => pick('topic_id', e.target.value)}>
            <option value={0}>All topics</option>
            {options.topics.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** A picture whose thumbnail could not be made, or whose URL could not be signed: a quiet placeholder, never a broken image. */
export function NoPicture({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center bg-slate-100 text-xs text-slate-400 ${className}`} role="img" aria-label="No preview available">
      No preview
    </div>
  );
}
