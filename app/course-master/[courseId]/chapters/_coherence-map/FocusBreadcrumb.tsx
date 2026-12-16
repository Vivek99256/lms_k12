'use client';

/**
 * The strip across the top of the map: Prerequisite (left) -> Current Focus
 * (centre) -> Postrequisite (right) - the same left-to-right convention the
 * canvas itself draws (prerequisites fan left of the root, dependents right).
 *
 * Each box is the same shape - a name plus its Grade / Subject / Chapter / Topic -
 * so the three read as one continuous story instead of the centre concept getting
 * a detailed card and its neighbours a vague label. The centre is always the root;
 * the side boxes are whichever prerequisite/dependent card was last clicked on the
 * canvas (see CoherenceMapView's `prereqId`/`postreqId`), and sit empty with a
 * placeholder until something is.
 *
 * The Topic chip is OMITTED when a concept has none rather than shown empty. Concepts
 * without a topic are the normal case on several courses — the backend reports
 * `topic_level_available` precisely because of it — and a chip reading "Topic —" is a
 * control that looks broken instead of a level that is genuinely absent.
 */

import type { CoherenceMap } from '@/app/course-master/data/coherenceMap';

import type { FocusNode } from './focusLayout';

export type Crumb = { label: string; value: string; onClick?: () => void };

const CRUMB_DOT: Record<string, string> = {
  Grade: '#475569',
  Subject: '#4F46E5',
  Chapter: '#0284C7',
  Topic: '#9333EA',
};

/**
 * Build the trail for one concept: Grade / Subject / Chapter / Topic.
 *
 * Grade and Subject come from the CONCEPT's own scope, not the screen's, so that after
 * walking into another grade the trail says where you actually are. That is the only
 * signal a teacher gets that they have left the course they opened, which is why it
 * reads the off-map names in preference to the page's.
 */
export function crumbsFor(
  map: CoherenceMap,
  node: FocusNode | null,
  onClearToDeck: () => void
): Crumb[] {
  if (!node) return [];

  const meta = node.meta as Record<string, unknown>;
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

  const grade = text(meta.standard_name) ?? text(map.meta.standard_name);
  const subject = text(meta.subject_name) ?? text(map.meta.subject_name);

  const chapter =
    node.ancestry.find((a) => a.type === 'chapter')?.label ?? text(meta.chapter_name);
  const topic = node.ancestry.find((a) => a.type === 'topic')?.label ?? null;

  const crumbs: Crumb[] = [];

  if (grade) crumbs.push({ label: 'Grade', value: grade });
  if (subject) crumbs.push({ label: 'Subject', value: subject });
  if (chapter) crumbs.push({ label: 'Chapter', value: chapter, onClick: onClearToDeck });
  if (topic) crumbs.push({ label: 'Topic', value: topic, onClick: onClearToDeck });

  return crumbs;
}

function CrumbPills({ crumbs }: { crumbs: Crumb[] }) {
  if (crumbs.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-0.5">
      {crumbs.map((crumb) => {
        const dot = CRUMB_DOT[crumb.label] ?? '#64748B';

        const body = (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/80 px-1.5 py-px text-[9px] text-slate-700 shadow-2xs">
            <span aria-hidden className="h-1 w-1 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
            <span className="font-semibold text-slate-500">{crumb.label}</span>
            <span className="max-w-[5.5rem] truncate font-medium">{crumb.value}</span>
          </span>
        );

        return crumb.onClick ? (
          <button
            key={crumb.label}
            type="button"
            onClick={crumb.onClick}
            className="rounded-full transition-transform duration-150 hover:scale-[1.03] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]"
            title={`Jump to ${crumb.label}: ${crumb.value}`}
          >
            {body}
          </button>
        ) : (
          <div key={crumb.label}>{body}</div>
        );
      })}
    </div>
  );
}

export type InfoCardKind = 'focus' | 'prerequisite' | 'postrequisite';

const CARD_THEME: Record<InfoCardKind, { label: string; chip: string; ring: string; dash: string }> = {
  focus: {
    label: 'Current Focus',
    chip: 'bg-emerald-600 text-white',
    ring: 'border-emerald-200/80 bg-emerald-50/50',
    dash: 'border-emerald-200/80',
  },
  prerequisite: {
    label: 'Prerequisite',
    chip: 'bg-sky-600 text-white',
    ring: 'border-sky-200/80 bg-sky-50/40',
    dash: 'border-sky-200/80',
  },
  postrequisite: {
    label: 'Postrequisite',
    chip: 'bg-teal-600 text-white',
    ring: 'border-teal-200/80 bg-teal-50/40',
    dash: 'border-teal-200/80',
  },
};

/** One box of the strip: a concept's name and its Grade/Subject/Chapter/Topic. */
export function ConceptInfoCard({
  kind,
  node,
  map,
  onClearToDeck,
  placeholder,
}: {
  kind: InfoCardKind;
  node: FocusNode | null;
  map: CoherenceMap | null;
  onClearToDeck: () => void;
  placeholder: string;
}) {
  const theme = CARD_THEME[kind];
  const width = kind === 'focus' ? 'w-60' : 'w-48';

  // Narrower while empty - a placeholder is one short line, not a name plus four
  // crumb pills, so it doesn't need the populated card's full width.
  if (!node || !map) {
    return (
      <div
        className={`flex w-32 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed ${theme.dash} bg-white/50 px-2 py-1.5 text-center`}
      >
        <span className={`rounded-full px-1.5 py-px text-[8.5px] font-bold uppercase tracking-wide opacity-60 ${theme.chip}`}>
          {theme.label}
        </span>
        <span className="text-[9px] leading-snug text-slate-400">{placeholder}</span>
      </div>
    );
  }

  const crumbs = crumbsFor(map, node, onClearToDeck);

  return (
    <div className={`flex ${width} shrink-0 flex-col items-center gap-1 rounded-2xl border ${theme.ring} px-3 py-2`}>
      <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${theme.chip}`}>
        {theme.label}
      </span>
      <span className="max-w-[12rem] truncate text-[12px] font-bold text-slate-900" title={node.label}>
        {node.label}
      </span>
      <CrumbPills crumbs={crumbs} />
    </div>
  );
}
