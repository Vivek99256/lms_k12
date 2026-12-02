'use client';

import { Button } from '@/components/ui/button';
import type { ImageFacets } from '../_lib/image-library-api';
import { CurriculumPicker, NO_CURRICULUM, type CurriculumValue } from './image-library-parts';

export interface FilterState {
  image_type: string[];
  style: string[];
  use: '' | 'deck' | 'video';
  min_width: number;
  verified_only: boolean;
  curriculum: CurriculumValue;
}

export const EMPTY_FILTER_STATE: FilterState = {
  image_type: [],
  style: [],
  use: '',
  min_width: 0,
  verified_only: false,
  curriculum: NO_CURRICULUM,
};

export function hasActiveFilters(f: FilterState): boolean {
  return f.image_type.length > 0 || f.style.length > 0 || f.use !== '' || f.min_width > 0 || f.verified_only || f.curriculum.standard_id > 0;
}

function toggle(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // min-w-0: a fieldset's default minimum width is its widest content, so without this a long label stretches the group past the card.
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
      {children}
    </fieldset>
  );
}

function CheckRow({ label, count, checked, onChange }: { label: string; count?: number; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-0.5 size-3.5 shrink-0 rounded border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500" />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {count !== undefined && <span className="shrink-0 text-xs tabular-nums text-slate-400">{count}</span>}
    </label>
  );
}

/**
 * The filter sidebar. Pictures are described on two axes, so there are two lists: what KIND of picture it is (a labelled
 * diagram, a chart, a map, a photograph...) and how it is DRAWN (realistic, cartoon, line art...). The curriculum picker
 * narrows to the topic a slide is about.
 */
export function ImageFilters({
  facets,
  value,
  onChange,
}: {
  facets: ImageFacets | null;
  value: FilterState;
  onChange: (next: FilterState) => void;
}) {
  return (
    <aside className="min-w-0 space-y-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-label="Filters">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-950">Filters</h2>
        {hasActiveFilters(value) && (
          <Button size="xs" variant="ghost" onClick={() => onChange(EMPTY_FILTER_STATE)}>
            Clear all
          </Button>
        )}
      </div>

      <Group title="Curriculum">
        <CurriculumPicker value={value.curriculum} onChange={(curriculum) => onChange({ ...value, curriculum })} />
      </Group>

      <Group title="Kind of picture">
        {(facets?.image_types ?? []).map((t) => (
          <CheckRow key={t.key} label={t.label} count={t.count} checked={value.image_type.includes(t.key)} onChange={() => onChange({ ...value, image_type: toggle(value.image_type, t.key) })} />
        ))}
      </Group>

      <Group title="Style">
        {(facets?.styles ?? []).map((s) => (
          <CheckRow key={s.key} label={s.label} count={s.count} checked={value.style.includes(s.key)} onChange={() => onChange({ ...value, style: toggle(value.style, s.key) })} />
        ))}
      </Group>

      <Group title="Can be used in">
        {([['', 'Anything'], ['deck', 'Decks'], ['video', 'Videos']] as const).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="image-use" checked={value.use === key} onChange={() => onChange({ ...value, use: key })} className="size-3.5 border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500" />
            {label}
          </label>
        ))}
      </Group>

      <Group title="Size">
        <label className="block">
          <span className="sr-only">Minimum width</span>
          <select
            value={value.min_width}
            onChange={(e) => onChange({ ...value, min_width: Number(e.target.value) })}
            className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <option value={0}>Any size</option>
            <option value={1280}>Sharp on a slide (1280 px+)</option>
            <option value={1920}>Full HD video (1920 px+)</option>
            <option value={3840}>4K video (3840 px+)</option>
          </select>
        </label>
      </Group>

      <Group title="Quality">
        <CheckRow label="Teacher-verified only" checked={value.verified_only} onChange={() => onChange({ ...value, verified_only: !value.verified_only })} />
      </Group>
    </aside>
  );
}
