'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { CurriculumData } from '@/lib/documents/curriculum-data';
import type { CurriculumReviewPatch } from '@/app/documents/_lib/idms-api';
import type { ReviewActions } from '@/app/documents/_components/curriculum-review-parts';

type Kind = 'goal' | 'competency' | 'outcome' | 'theme';
const KINDS: Array<[Kind, string]> = [['theme', 'Unit or theme'], ['goal', 'Curricular goal'], ['competency', 'Competency'], ['outcome', 'Learning outcome']];

/**
 * Add a record by hand. It is marked Manual, never overwritten by a later extraction, and is approved by the reviewer
 * who adds it. A unit may be given periods, hours or both; nothing is defaulted to zero.
 */
export function CurriculumManualEntry({ data, actions, onAdd }: {
  data: CurriculumData;
  actions: ReviewActions;
  onAdd: (rec: NonNullable<CurriculumReviewPatch['added_records']>[number]) => void;
}) {
  const [kind, setKind] = useState<Kind>('theme');
  const [text, setText] = useState('');
  const [goal, setGoal] = useState('');
  const [theme, setTheme] = useState('');
  const [themeKind, setThemeKind] = useState<'theory' | 'practical'>('theory');
  const [periods, setPeriods] = useState('');
  const [hours, setHours] = useState('');
  if (actions.readOnly) return null;
  const needsTheme = kind === 'outcome';
  const ready = text.trim() !== '' && (!needsTheme || theme !== '');
  const submit = () => {
    const rec: NonNullable<CurriculumReviewPatch['added_records']>[number] = { kind, description: text.trim() };
    if (kind === 'competency' && goal) rec.goal_code = goal;
    if (kind === 'outcome') rec.theme_key = theme;
    if (kind === 'theme') {
      rec.theme_kind = themeKind;
      if (periods.trim() !== '') rec.periods = Number(periods);
      if (hours.trim() !== '') rec.hours = Number(hours);
      const std = data.scope?.applied ?? data.document.standard_number;
      if (std) rec.standard_number = std;
    }
    onAdd(rec);
    setText(''); setPeriods(''); setHours('');
  };
  const field = 'mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm';
  return (
    <details className="rounded border border-slate-200 bg-white px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">Add a record manually</summary>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <label className="text-xs font-medium text-slate-700">Record type
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700 sm:col-span-3">{kind === 'theme' ? 'Unit name' : 'Wording'}
          <textarea className={field} rows={2} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {kind === 'competency' && (
          <label className="text-xs font-medium text-slate-700">Parent goal (optional)
            <select className={field} value={goal} onChange={(e) => setGoal(e.target.value)}>
              <option value="">No parent goal</option>
              {data.goals.map((g) => <option key={g.key} value={g.code}>{g.code}</option>)}
            </select>
          </label>
        )}
        {needsTheme && (
          <label className="text-xs font-medium text-slate-700">Unit
            <select className={field} value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="">Choose a unit</option>
              {data.themes.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
            </select>
          </label>
        )}
        {kind === 'theme' && (
          <>
            <label className="text-xs font-medium text-slate-700">Type
              <select className={field} value={themeKind} onChange={(e) => setThemeKind(e.target.value as 'theory' | 'practical')}>
                <option value="theory">Theory</option>
                <option value="practical">Practical</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">Periods
              <input type="number" min={1} className={`${field} tabular-nums`} value={periods} onChange={(e) => setPeriods(e.target.value)} />
            </label>
            <label className="text-xs font-medium text-slate-700">Hours
              <input type="number" min={0.5} step={0.5} className={`${field} tabular-nums`} value={hours} onChange={(e) => setHours(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <div className="mt-3">
        <Button size="sm" disabled={actions.busy || !ready} onClick={submit}><Plus className="size-3.5" /> Add record</Button>
      </div>
    </details>
  );
}
