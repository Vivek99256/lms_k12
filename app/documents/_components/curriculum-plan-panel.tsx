'use client';

import { CATEGORY_LABEL, type PlanCategory, type StoragePlan } from '@/lib/documents/curriculum-data';

const KINDS: Array<['goal' | 'theme' | 'outcome' | 'mapping', string]> = [
  ['goal', 'Curricular goals'],
  ['theme', 'Source themes'],
  ['outcome', 'Learning outcomes'],
  ['mapping', 'Mappings'],
];
const ORDER: PlanCategory[] = ['new', 'updated', 'unchanged', 'conflict', 'duplicate', 'pending_needs_review', 'pending', 'skipped_unstored', 'rejected', 'rejected_stored'];

/**
 * What applying the approved records would do, from the server's own preview (the same code the apply step runs).
 * Updates and conflicts show old and new wording so a changed curriculum is reviewed before it overwrites anything.
 */
export function CurriculumPlanPanel({ plan, names, allowOverwrite, onAllowOverwrite }: {
  plan: StoragePlan;
  names: Record<string, string>;
  allowOverwrite: boolean;
  onAllowOverwrite: (v: boolean) => void;
}) {
  const changed = KINDS.flatMap(([kind]) =>
    Object.entries(plan.items[kind] ?? {})
      .filter(([, v]) => v.category === 'updated' || v.category === 'conflict')
      .map(([key, v]) => ({ key, kind, ...v })),
  );
  const conflicts = changed.filter((c) => c.category === 'conflict').length;
  return (
    <section className="space-y-3 rounded border border-slate-200 bg-white p-3" aria-label="Proposed changes">
      <h3 className="text-sm font-semibold text-slate-900">Proposed changes</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 pr-3 font-medium">Records</th>
              {ORDER.map((c) => <th key={c} className="px-2 py-1 text-right font-medium">{CATEGORY_LABEL[c]}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {KINDS.map(([kind, label]) => (
              <tr key={kind}>
                <td className="py-1 pr-3 font-medium text-slate-800">{label}</td>
                {ORDER.map((c) => <td key={c} className="px-2 py-1 text-right tabular-nums">{plan.counts[kind]?.[c] ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-600">
        {plan.unmapped_outcomes} learning outcomes have no goal mapping. Nothing is deleted: records missing from a new extraction stay as they are.
        {!plan.can_apply && ' There are no approved changes to apply yet.'}
      </p>
      {changed.length > 0 && (
        <div className="space-y-2">
          {conflicts > 0 && (
            <label className="flex items-center gap-2 text-xs text-amber-900">
              <input type="checkbox" checked={allowOverwrite} onChange={(e) => onAllowOverwrite(e.target.checked)} />
              {conflicts} records were edited by hand and differ from this extraction. Overwrite them with the extracted wording
            </label>
          )}
          <ul className="max-h-56 space-y-2 overflow-y-auto text-xs">
            {changed.slice(0, 40).map((c) => (
              <li key={c.key} className="rounded border border-slate-200 p-2">
                <p className="font-medium text-slate-800">{names[c.key] ?? c.key} <span className={c.category === 'conflict' ? 'text-amber-700' : 'text-indigo-700'}>· {CATEGORY_LABEL[c.category]}</span></p>
                {Object.entries(c.diff ?? {}).map(([field, [before, after]]) => (
                  <p key={field} className="mt-1 text-slate-600"><span className="font-mono">{field}</span>: <del className="text-red-700">{String(before ?? '–')}</del> → <ins className="text-emerald-700 no-underline">{String(after ?? '–')}</ins></p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
