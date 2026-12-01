'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Pencil, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { parseList } from '@/lib/image-library/view';
import { ImageLibraryApi, type ImageFacets, type TopicBrief } from '../_lib/image-library-api';
import { Chip, CurriculumPicker, NO_CURRICULUM, type CurriculumValue } from './image-library-parts';

const SELECT = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
const TEXTAREA = 'min-h-20 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

const PRIORITY_TEXT: Record<number, string> = { 1: 'Core picture', 2: 'Useful', 3: 'No picture needed' };

const STATUS_TEXT: Record<TopicBrief['review_status'], { label: string; tone: 'ok' | 'info' | 'warn' }> = {
  approved: { label: 'Approved', tone: 'ok' },
  draft: { label: 'Draft', tone: 'info' },
  needs_change: { label: 'Needs changes', tone: 'warn' },
};

interface Loaded {
  key: string;
  rows: TopicBrief[];
  total: number;
  lastPage: number;
  error: string | null;
}

function lines(list: string[]): string {
  return list.join('\n');
}

/** One entry per non-blank line. Phrases may contain commas, so unlike parseList this never splits on them. */
function splitLines(text: string): string[] {
  return text.split('\n').map((t) => t.trim()).filter((t) => t.length > 0);
}

function EditDialog({
  brief,
  facets,
  onClose,
  onSaved,
}: {
  brief: TopicBrief;
  facets: ImageFacets | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [terms, setTerms] = useState(lines(brief.visual_terms));
  const [avoid, setAvoid] = useState(lines(brief.avoid));
  const [hi, setHi] = useState(brief.hi_terms.join(', '));
  const [gu, setGu] = useState(brief.gu_terms.join(', '));
  const [types, setTypes] = useState<string[]>(brief.image_types);
  const [styles, setStyles] = useState<string[]>(brief.styles);
  const [priority, setPriority] = useState<1 | 2 | 3>(brief.priority);
  const [status, setStatus] = useState<TopicBrief['review_status']>(brief.review_status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flip = (list: string[], set: (next: string[]) => void, key: string) => set(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await ImageLibraryApi.updateTopic(brief.topic_id, {
        visual_terms: splitLines(terms),
        avoid: splitLines(avoid),
        hi_terms: parseList(hi),
        gu_terms: parseList(gu),
        image_types: types,
        styles,
        priority,
        review_status: status,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The changes could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="topic-edit-title">
      <form onSubmit={save} className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div>
          <h2 id="topic-edit-title" className="text-lg font-bold text-slate-900">{brief.topic_name}</h2>
          {brief.concept_names && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{brief.concept_names}</p>}
        </div>
        {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Picture search phrases</span>
          <textarea className={TEXTAREA} value={terms} onChange={(e) => setTerms(e.target.value)} />
          <span className="block text-xs text-slate-500">One per line. What you would type to find a good teaching picture of this topic.</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="text-xs font-semibold text-slate-700">Best kinds of picture</legend>
            <div className="mt-1 space-y-1">
              {(facets?.image_types ?? []).map((t) => (
                <label key={t.key} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={types.includes(t.key)} onChange={() => flip(types, setTypes, t.key)} className="size-3.5" />
                  {t.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs font-semibold text-slate-700">Best styles</legend>
            <div className="mt-1 space-y-1">
              {(facets?.styles ?? []).map((s) => (
                <label key={s.key} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={styles.includes(s.key)} onChange={() => flip(styles, setStyles, s.key)} className="size-3.5" />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Avoid</span>
          <textarea className={TEXTAREA} value={avoid} onChange={(e) => setAvoid(e.target.value)} />
          <span className="block text-xs text-slate-500">One per line. Things a reviewer should reject for this topic.</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Hindi search words</span>
            <input className={`${SELECT} w-full`} value={hi} onChange={(e) => setHi(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Gujarati search words</span>
            <input className={`${SELECT} w-full`} value={gu} onChange={(e) => setGu(e.target.value)} />
          </label>
        </div>
        <p className="-mt-2 text-xs text-slate-500">These were drafted by AI. A native speaker should check them before approving.</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">How much does this topic need a picture?</span>
            <select className={`${SELECT} w-full`} value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}>
              {[1, 2, 3].map((p) => <option key={p} value={p}>{PRIORITY_TEXT[p]}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Review</span>
            <select className={`${SELECT} w-full`} value={status} onChange={(e) => setStatus(e.target.value as TopicBrief['review_status'])}>
              <option value="draft">Draft</option>
              <option value="approved">Approved</option>
              <option value="needs_change">Needs changes</option>
            </select>
          </label>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy} className="bg-indigo-600 text-white hover:bg-indigo-700">
            {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
            Save
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * The reviewed list of what a good picture of each topic looks like.
 *
 * It is the filter vocabulary and the source of the harvest search phrases, so a wrong phrase here means wrong pictures later.
 * The first draft was written by AI from the topic and concept names; teachers approve or correct it here. Only the platform
 * school edits it.
 */
export function TopicBriefsPanel({ canEdit, facets }: { canEdit: boolean; facets: ImageFacets | null }) {
  const [curriculum, setCurriculum] = useState<CurriculumValue>(NO_CURRICULUM);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState(0);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<TopicBrief | null>(null);
  const [approving, setApproving] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ key: '', rows: [], total: 0, lastPage: 1, error: null });

  const key = JSON.stringify([curriculum.standard_id, curriculum.subject_id, status, priority, q, page, tick]);

  useEffect(() => {
    let cancelled = false;
    ImageLibraryApi.topics({
      standard_id: curriculum.standard_id,
      subject_id: curriculum.subject_id,
      review_status: status || undefined,
      priority: priority || undefined,
      q: q || undefined,
      page,
      per_page: 25,
    })
      .then((res) => {
        if (!cancelled) setLoaded({ key, rows: res.data, total: res.pagination.total, lastPage: res.pagination.last_page, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoaded({ key, rows: [], total: 0, lastPage: 1, error: err instanceof Error ? err.message : 'The topic list could not be loaded.' });
      });
    return () => {
      cancelled = true;
    };
    // `key` already encodes every value read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const loading = loaded.key !== key;
  const reset = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const approve = async (brief: TopicBrief) => {
    setApproving(brief.topic_id);
    try {
      await ImageLibraryApi.updateTopic(brief.topic_id, { review_status: 'approved' });
      setTick((t) => t + 1);
    } catch (err) {
      setLoaded((cur) => ({ ...cur, error: err instanceof Error ? err.message : 'Could not approve it.' }));
    } finally {
      setApproving(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-label="Topic filters">
        <h2 className="text-sm font-bold text-slate-950">Filters</h2>
        <CurriculumPicker value={curriculum} depth={2} onChange={(next) => reset(() => setCurriculum(next))} />
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Review</span>
          <select className={`${SELECT} w-full`} value={status} onChange={(e) => reset(() => setStatus(e.target.value))}>
            <option value="">Any</option>
            <option value="draft">Draft</option>
            <option value="approved">Approved</option>
            <option value="needs_change">Needs changes</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">Need for a picture</span>
          <select className={`${SELECT} w-full`} value={priority} onChange={(e) => reset(() => setPriority(Number(e.target.value)))}>
            <option value={0}>Any</option>
            {[1, 2, 3].map((p) => <option key={p} value={p}>{PRIORITY_TEXT[p]}</option>)}
          </select>
        </label>
      </aside>

      <section className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            reset(() => setQ(typed.trim()));
          }}
        >
          <label className="relative flex-1">
            <span className="sr-only">Search topics</span>
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-slate-400" aria-hidden="true" />
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search a topic or a search phrase" className={`${SELECT} w-full pl-8`} />
          </label>
          <Button type="submit" variant="outline">Search</Button>
        </form>

        {loaded.error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loaded.error}</div>}

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">Topics and the pictures they need</caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Topic</th>
                <th scope="col" className="px-3 py-2 font-semibold">Picture search phrases</th>
                <th scope="col" className="px-3 py-2 font-semibold">Need</th>
                <th scope="col" className="px-3 py-2 font-semibold">Review</th>
                {canEdit && <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={canEdit ? 5 : 4} className="px-3 py-10 text-center"><Loader2 className="mx-auto size-5 animate-spin text-indigo-600" aria-label="Loading" /></td></tr>
              ) : loaded.rows.length === 0 ? (
                <tr><td colSpan={canEdit ? 5 : 4} className="px-3 py-10 text-center text-slate-500">No topics match.</td></tr>
              ) : (
                loaded.rows.map((b) => (
                  <tr key={b.topic_id} className="align-top">
                    <td className="max-w-[220px] px-3 py-2.5">
                      <p className="font-medium text-slate-900">{b.topic_name}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      {b.visual_terms.length === 0 ? (
                        <span className="text-slate-400">None needed</span>
                      ) : (
                        <ul className="space-y-0.5 text-xs text-slate-700">
                          {b.visual_terms.slice(0, 3).map((t) => <li key={t}>{t}</li>)}
                          {b.visual_terms.length > 3 && <li className="text-slate-400">+{b.visual_terms.length - 3} more</li>}
                        </ul>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">{PRIORITY_TEXT[b.priority]}</td>
                    <td className="px-3 py-2.5"><Chip tone={STATUS_TEXT[b.review_status].tone}>{STATUS_TEXT[b.review_status].label}</Chip></td>
                    {canEdit && (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {b.review_status !== 'approved' && (
                          <Button size="xs" variant="outline" disabled={approving === b.topic_id} onClick={() => void approve(b)} aria-label={`Approve ${b.topic_name}`}>
                            {approving === b.topic_id ? <Loader2 className="mr-1 size-3 animate-spin" /> : <CheckCircle2 className="mr-1 size-3" />}
                            Approve
                          </Button>
                        )}
                        <Button size="xs" variant="ghost" className="ml-1" onClick={() => setEditing(b)} aria-label={`Edit ${b.topic_name}`}>
                          <Pencil className="size-3" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>{loaded.total} {loaded.total === 1 ? 'topic' : 'topics'}</span>
          {loaded.lastPage > 1 && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span>Page {page} of {loaded.lastPage}</span>
              <Button size="sm" variant="outline" disabled={page >= loaded.lastPage} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </div>
        {!canEdit && <p className="text-xs text-slate-500">Only the platform school can change this list.</p>}
      </section>

      {editing && <EditDialog key={editing.topic_id} brief={editing} facets={facets} onClose={() => setEditing(null)} onSaved={() => setTick((t) => t + 1)} />}
    </div>
  );
}
