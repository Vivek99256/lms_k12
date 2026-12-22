'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { TextbookRegeneration } from '../_lib/idms-api';
import { flagLabel } from '../_lib/textbook-helpers';

type Accept = { concept_key: string; section?: string; ref?: string };

/**
 * The before-and-after comparison of a regeneration. Nothing shown here has been applied: accepted items are marked "needs review"
 * and are stored only after they are approved, and every item that already exists is kept.
 */
export function TextbookRegenerationPanel({
  proposal,
  busy,
  disabledReason,
  onAccept,
  onDiscard,
}: {
  proposal: TextbookRegeneration;
  busy: boolean;
  disabledReason: string | null;
  onAccept: (accept: Accept[]) => void;
  onDiscard: (conceptKeys?: string[]) => void;
}) {
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const disabled = busy || disabledReason !== null;
  const id = (c: string, s: string, i: number) => `${c}|${s}|${i}`;
  const toggle = (k: string) => setPicked((p) => ({ ...p, [k]: !p[k] }));

  function acceptSelected(conceptKey: string) {
    const out: Accept[] = [];
    const c = proposal.concepts.find((x) => x.concept_key === conceptKey);
    if (!c) return;
    for (const [section, s] of Object.entries(c.sections)) {
      s.added.forEach((item, i) => {
        if (picked[id(conceptKey, section, i)]) out.push({ concept_key: conceptKey, section, ref: item.ref });
      });
    }
    if (out.length > 0) onAccept(out);
  }

  return (
    <section className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3" aria-label="Regenerated Concept Intelligence">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-slate-950">Regenerated Concept Intelligence to review</h3>
        <span className="text-xs tabular-nums text-slate-700">
          {proposal.added_items} new item{proposal.added_items === 1 ? '' : 's'} in {proposal.concepts.length} concept{proposal.concepts.length === 1 ? '' : 's'}
        </span>
        <Button variant="outline" size="sm" className="ml-auto" disabled={disabled} onClick={() => onAccept(proposal.concepts.map((c) => ({ concept_key: c.concept_key })))}>
          Accept all new items
        </Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onDiscard()}>
          Discard comparison
        </Button>
      </div>
      <p className="text-[11px] text-slate-600">
        Nothing here is applied yet. Every existing item, approved or entered by hand, is kept. Accepted items are marked Needs review and are stored only after you approve and store them.
      </p>
      {disabledReason && <p className="text-[11px] text-slate-500">{disabledReason}</p>}
      <ul className="space-y-2">
        {proposal.concepts.map((c) => {
          const sections = Object.entries(c.sections).filter(([, s]) => s.added.length > 0 || s.kept.length > 0);
          return (
            <li key={c.concept_key} className="rounded border border-slate-200 bg-white">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-2 py-1.5 text-xs">
                  <span className="font-medium text-slate-900">{c.name}</span>
                  <span className="text-slate-500">{c.chapter} · {c.topic}</span>
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-900">{c.added} new</span>
                  {c.stored && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">Compared with stored</span>}
                </summary>
                <div className="space-y-2 border-t border-slate-100 p-2">
                  {sections.map(([section, s]) => (
                    <div key={section} className="rounded border border-slate-100 p-2">
                      <p className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-slate-900">{flagLabel(section)}</span>
                        <span className="tabular-nums text-slate-600">Before {s.before} → after {s.after}</span>
                        {s.unchanged > 0 && <span className="text-slate-500">{s.unchanged} unchanged</span>}
                      </p>
                      {s.added.length > 0 && (
                        <ul className="mt-1 space-y-1">
                          {s.added.map((item, i) => (
                            <li key={`${item.ref}-${i}`}>
                              <label className="flex items-start gap-2 rounded bg-emerald-50 px-2 py-1 text-[11px] text-slate-900">
                                <input type="checkbox" className="mt-0.5" disabled={disabled} checked={Boolean(picked[id(c.concept_key, section, i)])} onChange={() => toggle(id(c.concept_key, section, i))} />
                                <span><span className="font-medium text-emerald-900">New: </span>{item.text}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                      {s.kept.length > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[11px] text-slate-600">Kept as it is ({s.kept.length})</summary>
                          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-700">
                            {s.kept.map((k, i) => (
                              <li key={i}>{k.text} <span className="text-slate-500">({k.origin})</span></li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  ))}
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="outline" size="sm" disabled={disabled} aria-label={`Accept selected items for ${c.name}`} onClick={() => acceptSelected(c.concept_key)}>
                      Accept selected
                    </Button>
                    <Button variant="outline" size="sm" disabled={disabled} aria-label={`Accept all new items for ${c.name}`} onClick={() => onAccept([{ concept_key: c.concept_key }])}>
                      Accept all new
                    </Button>
                    <Button variant="ghost" size="sm" disabled={disabled} aria-label={`Discard the comparison for ${c.name}`} onClick={() => onDiscard([c.concept_key])}>
                      Discard
                    </Button>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
