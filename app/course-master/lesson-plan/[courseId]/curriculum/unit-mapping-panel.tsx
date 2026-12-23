'use client';

import { useState } from 'react';
import type {
  ChapterMappingSnapshot,
  ChapterMappingSuggestion,
  UnitChapter,
  UnitData,
} from '../../../data/curriculum';

export type MappingDecision = {
  themeRecordKey: string;
  academicYear?: string;
  chapterId: number;
  decision: 'approved' | 'rejected' | 'unlinked';
  evidenceType?: 'content_match' | 'manual';
  /** Share of the unit's hours the chapter carries, 0-100. Blank means the server decides (whole unit, or the remainder). */
  sharePercent?: number;
};

const CONFIDENCE_LABEL: Record<ChapterMappingSuggestion['confidence'], string> = {
  high: 'Strong match',
  medium: 'Possible match',
  low: 'Weak match',
};

/** Where a chapter row came from, in words a teacher can read at a glance. */
export function ChapterSourceBadge({ source }: { source: UnitChapter['source'] }) {
  if (!source) return null;
  const label =
    source === 'curriculum'
      ? 'Named in curriculum'
      : source === 'textbook'
        ? 'Textbook chapter'
        : 'Curriculum + textbook';
  const tone =
    source === 'curriculum'
      ? 'bg-[#FEF3C7] text-[#92400E]'
      : source === 'textbook'
        ? 'bg-[#E0F2FE] text-[#075985]'
        : 'bg-[#ECFDF3] text-[#15803D]';
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}>{label}</span>;
}

/** "28 periods · 21 h" style share line of a linked chapter; the unit's own figures are never repeated per chapter. */
export function linkShareLabel(chapter: UnitChapter): string | null {
  const l = chapter.link;
  if (!l) return null;
  const parts = [
    `${l.share_percent % 1 === 0 ? l.share_percent.toFixed(0) : l.share_percent}% of unit`,
    l.allocated_periods != null ? `${l.allocated_periods} periods` : null,
    l.allocated_hours != null ? `${l.allocated_hours} h` : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

/** A share is a number above 0 and at most 100; blank is allowed only where the server can decide. */
export function shareIsValid(value: string, allowBlank: boolean): boolean {
  if (value.trim() === '') return allowBlank;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 100;
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** One suggested chapter with the share of the unit it covers. The unit's hours are never given in full to a partial chapter. */
function SuggestionRow({
  s,
  canManage,
  busy,
  onDecide,
}: {
  s: ChapterMappingSuggestion;
  canManage: boolean;
  busy: boolean;
  onDecide: (d: MappingDecision) => void;
}) {
  const est = s.share_estimate ?? null;
  const [share, setShare] = useState(est ? String(est.percent) : '');
  const needsShare = est?.needs_review === true;
  const typed = Number(share);
  const unitHours = est?.unit_hours ?? null;
  const unitPeriods = est?.unit_periods ?? null;
  const liveHours = unitHours != null && shareIsValid(share, false) ? (unitHours * typed) / 100 : null;
  const livePeriods = unitPeriods != null && shareIsValid(share, false) ? (unitPeriods * typed) / 100 : null;
  const id = `share-${s.theme_record_key}-${s.chapter_id}`;

  return (
    <div className="mt-2 text-[13px] text-[#0F172A]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{s.chapter_name}</span>
        <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#4F46E5]">{CONFIDENCE_LABEL[s.confidence]}</span>
        {s.shared_terms.length > 0 ? <span className="text-[12px] text-[#64748B]">Shared terms: {s.shared_terms.slice(0, 5).join(', ')}</span> : null}
      </div>

      {est ? (
        <div className="mt-1 text-[12px] text-[#475569]">
          <p>
            Covers {est.covered.length} of {est.total} learning outcomes
            {est.partial.length > 0 ? `, ${est.partial.length} in part` : ''}
            {est.uncovered.length > 0 ? `, ${est.uncovered.length} not at all` : ''}. The unit&apos;s {unitHours != null ? `${formatNumber(unitHours)} h` : 'hours'}
            {unitPeriods != null ? ` (${formatNumber(unitPeriods)} periods)` : ''} belong to the whole unit, not to this chapter alone.
          </p>
          {est.uncovered.length > 0 ? <p>Not covered by this chapter: {est.uncovered.join(', ')}</p> : null}
        </div>
      ) : null}

      {canManage ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="text-[12px] font-semibold text-[#475569]">
            Share of unit (%)
          </label>
          <input
            id={id}
            type="number"
            min={1}
            max={100}
            step="any"
            value={share}
            onChange={(e) => setShare(e.target.value)}
            className="w-[92px] rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-[13px] text-[#0F172A]"
          />
          {liveHours != null ? (
            <span className="text-[12px] text-[#64748B]">
              {formatNumber(liveHours)} h{livePeriods != null ? ` · about ${formatNumber(livePeriods)} periods` : ''}
            </span>
          ) : null}
          {needsShare ? <span className="text-[12px] text-[#92400E]">Confirm the share; enter 100 only if this chapter is the whole unit.</span> : null}
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              disabled={busy || !shareIsValid(share, !needsShare)}
              onClick={() =>
                onDecide({
                  themeRecordKey: s.theme_record_key,
                  academicYear: s.academic_year,
                  chapterId: s.chapter_id,
                  decision: 'approved',
                  evidenceType: 'content_match',
                  sharePercent: share.trim() === '' ? undefined : typed,
                })
              }
              className="rounded-lg bg-[#4F46E5] px-3 py-1.5 text-[12px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] disabled:opacity-50"
            >
              Approve link
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide({ themeRecordKey: s.theme_record_key, academicYear: s.academic_year, chapterId: s.chapter_id, decision: 'rejected' })}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#475569] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] disabled:opacity-50"
            >
              Not this unit
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Suggestions and manual linking for one curriculum unit. A suggestion is never applied on its own: a person approves it.
 * Without edit rights the panel shows the suggestion read only.
 */
export function UnitMappingPanel({
  unit,
  mapping,
  busy,
  onDecide,
}: {
  unit: UnitData;
  mapping: ChapterMappingSnapshot | null;
  busy: boolean;
  onDecide: (d: MappingDecision) => void;
}) {
  const [pick, setPick] = useState('');
  const [pickShare, setPickShare] = useState('');
  if (!mapping?.available || !unit.theme_record_key || unit.theme_kind === 'practical') return null;

  const keys = new Set(unit.theme_record_keys ?? [unit.theme_record_key]);
  const suggestions = mapping.suggestions.filter((s) => keys.has(s.theme_record_key));
  const linkedIds = new Set((unit.chapters ?? []).map((c) => c.chapter_id).filter((id): id is number => id != null));
  const choices = mapping.chapters.filter((c) => !linkedIds.has(c.id));
  const canManage = mapping.can_manage;

  if (suggestions.length === 0 && (!canManage || choices.length === 0)) return null;

  return (
    <div className="mt-4 rounded-[12px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">Textbook chapters for this unit</p>

      {suggestions.map((s) => (
        <SuggestionRow key={`${s.chapter_id}-${s.theme_record_key}`} s={s} canManage={canManage} busy={busy} onDecide={onDecide} />
      ))}

      {canManage && choices.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`link-chapter-${unit.theme_record_key}`}>
            Choose a chapter to link to {unit.name}
          </label>
          <select
            id={`link-chapter-${unit.theme_record_key}`}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="min-w-[200px] rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-[13px] text-[#0F172A]"
          >
            <option value="">Choose a chapter</option>
            {choices.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
                {c.mapped ? ' (linked to another unit)' : ''}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={100}
            step="any"
            value={pickShare}
            onChange={(e) => setPickShare(e.target.value)}
            aria-label="Share of the unit this chapter carries, in percent"
            placeholder="Share %"
            className="w-[92px] rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-[13px] text-[#0F172A]"
          />
          <button
            type="button"
            disabled={busy || !pick || !shareIsValid(pickShare, true)}
            onClick={() => {
              onDecide({
                themeRecordKey: unit.theme_record_key as string,
                academicYear: unit.academic_year,
                chapterId: Number(pick),
                decision: 'approved',
                evidenceType: 'manual',
                sharePercent: pickShare.trim() === '' ? undefined : Number(pickShare),
              });
              setPick('');
              setPickShare('');
            }}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0F172A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] disabled:opacity-50"
          >
            Link chapter
          </button>
        </div>
      ) : null}
    </div>
  );
}
