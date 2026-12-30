'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { Spinner } from '@/components/ui/spinner';
import { IdmsApi, type ChapterSuggestions } from '@/app/documents/_lib/idms-api';

const CONFIDENCE_LABEL: Record<string, string> = {
  approved: 'Approved link',
  high: 'Strong match',
  medium: 'Possible match',
  low: 'Weak match',
  none: 'No match',
};

/**
 * Theme -> textbook chapter links. The suggestions are a starting point only: every link is saved by a person as review
 * state and never changes a chapter, topic or concept.
 */
export function CurriculumChapterLinks({ documentId, readOnly }: { documentId: number; readOnly: boolean }) {
  const [data, setData] = useState<ChapterSuggestions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await IdmsApi.getChapterSuggestions(documentId);
      setData(res.data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The textbook chapters could not be loaded.');
    }
  }, [documentId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load when the tab opens
    void load();
  }, [load]);

  const decide = async (themeKey: string, chapterId: string | number | null, decision: 'approved' | 'rejected' | 'cleared', evidenceType: 'content_match' | 'manual' = 'content_match') => {
    setBusy(true);
    try {
      await IdmsApi.saveChapterLink(documentId, { theme_key: themeKey, chapter_id: chapterId, decision, ...(decision === 'approved' ? { evidence_type: evidenceType } : {}) });
      await load();
      toast.success('Saved', decision === 'approved' ? 'Chapter linked to the theme.' : decision === 'rejected' ? 'That chapter will not be suggested for this theme.' : 'Link cleared.');
    } catch (e) {
      toast.error('Not saved', e instanceof Error ? e.message : 'The link could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-xs text-red-700" role="alert">{error}</p>;
  if (!data) return <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner size="sm" /> Loading textbook chapters</p>;


  return (
    <section aria-labelledby="chapter-links-heading" className="space-y-2">
      <h3 id="chapter-links-heading" className="text-sm font-semibold text-slate-900">Textbook chapters</h3>
      <p className="text-xs text-slate-600">Each theme is compared with the chapters of this standard and subject. Nothing is linked until you approve it, and linking never changes a chapter, topic or concept.</p>
      <ul className="space-y-2">
        {data.suggestions.map((s) => {
          const link = data.links[s.theme_key];
          const showSuggestion = s.chapter_id !== null && (s.confidence === 'approved' || s.confidence === 'high' || s.confidence === 'medium');
          return (
            <li key={s.theme_key} className="rounded border border-slate-200 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 font-medium text-slate-900">{s.theme_name}</span>
                <span className={s.confidence === 'approved' ? 'text-emerald-700' : 'text-slate-600'}>{CONFIDENCE_LABEL[s.confidence] ?? s.confidence}</span>
              </div>
              {showSuggestion && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-slate-700">{s.chapter_name}</span>
                  {s.shared_chapter && <span className="text-amber-800">Another theme points at this chapter too</span>}
                  {!readOnly && s.confidence !== 'approved' && (
                    <>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(s.theme_key, s.chapter_id, 'approved')}><Check className="size-3.5" /> Approve link</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void decide(s.theme_key, s.chapter_id, 'rejected')}><X className="size-3.5" /> Reject match</Button>
                    </>
                  )}
                  {!readOnly && link?.decision === 'approved' && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void decide(s.theme_key, null, 'cleared')}>Clear link</Button>
                  )}
                </div>
              )}
              {!showSuggestion && !readOnly && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor={`link-${s.theme_key}`}>Chapter for {s.theme_name}</label>
                  <select id={`link-${s.theme_key}`} className="rounded border border-slate-300 px-2 py-1" value={pick[s.theme_key] ?? ''} onChange={(e) => setPick({ ...pick, [s.theme_key]: e.target.value })}>
                    <option value="">Choose a chapter</option>
                    {data.chapters.map((c) => <option key={String(c.id)} value={String(c.id)}>{c.name}</option>)}
                  </select>
                  <Button size="sm" variant="outline" disabled={busy || !pick[s.theme_key]} onClick={() => void decide(s.theme_key, pick[s.theme_key], 'approved', 'manual')}>Link chapter</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {data.unmatched_chapters.length > 0 && (
        <p className="text-xs text-slate-600">Chapters no theme points at: {data.unmatched_chapters.map((c) => c.name).join(', ')}. A textbook can reorganise a curriculum, so this is not an error.</p>
      )}
    </section>
  );
}
