'use client';

import { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/app/components/utils/api_url';
import { buildSessionContext } from '@/lib/erp-client';

type WeakClass = { division_id: number; name: string; weak: { name: string; average: number }[] };

/** Ticks the concepts a class is weak in, from class averages. The teacher can still change the ticks. */
export function WeakConceptPicker({ chapterId, onPick }: { chapterId: string | number; onPick: (names: string[]) => void }) {
  const [classes, setClasses] = useState<WeakClass[]>([]);
  const [picked, setPicked] = useState('');

  useEffect(() => {
    const { token } = buildSessionContext();
    if (!token) return;
    let current = true;
    fetch(`${API_BASE_URL}/api/lms/class-weak-concepts?chapter_id=${encodeURIComponent(String(chapterId))}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { data?: { classes?: WeakClass[] } } | null) => {
        if (current) setClasses(body?.data?.classes ?? []);
      })
      // Preselection is a convenience: without it the teacher ticks concepts by hand.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [chapterId]);

  if (classes.length === 0) return null;
  const selected = classes.find((item) => String(item.division_id) === picked);

  return (
    <div className="mt-3 space-y-1">
      <label className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
        Preselect weak concepts for class
        <select
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 focus-visible:outline-2"
          value={picked}
          onChange={(event) => {
            setPicked(event.target.value);
            const next = classes.find((item) => String(item.division_id) === event.target.value);
            onPick(next?.weak.map((concept) => concept.name.trim()) ?? []);
          }}
        >
          <option value="">No class</option>
          {classes.map((item) => (
            <option key={item.division_id} value={item.division_id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <p role="status" className="text-[13px] text-slate-500">
          {selected.weak.length
            ? `Weak: ${selected.weak.map((concept) => `${concept.name} (${concept.average}%)`).join(', ')}.`
            : 'This class has no concept below the mastery level, so every concept stays selected.'}
        </p>
      ) : null}
    </div>
  );
}
