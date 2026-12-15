'use client';

import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Loader2, Search } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import type { ImageSearchParams } from '@/lib/image-library/view';
import { ImageLibraryApi, type ImageCard, type ImageFacets } from '../_lib/image-library-api';
import { ImageDetailDrawer } from './image-detail-drawer';
import { EMPTY_FILTER_STATE, hasActiveFilters, ImageFilters, type FilterState } from './image-filters';
import { ImageGridCard } from './image-grid-card';
import { ImageUploadDialog } from './image-upload-dialog';
import { TopicBriefsPanel } from './topic-briefs-panel';

/**
 * The Images tab of the Document Library.
 *
 * It lives on that screen but shares nothing with documents: its own API (/api/v1/image-library), its own tables, its own
 * search. Three views: Browse (what every school can use), Review queue (pictures waiting for a decision, owned by the
 * caller's school), and Topic keywords (the reviewed list of what a good picture of each topic looks like).
 */

type View = 'browse' | 'queue' | 'topics';
type QueueStatus = 'candidate' | 'quarantine' | 'rejected' | 'archived';

const QUEUE: ReadonlyArray<{ key: QueueStatus; label: string }> = [
  { key: 'candidate', label: 'Needs review' },
  { key: 'quarantine', label: 'Held for review' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'archived', label: 'Removed' },
];

const PAGE_SIZE = 24;

interface Loaded {
  key: string;
  cards: ImageCard[];
  total: number;
  lastPage: number;
  error: string | null;
}

/** The value after it has stopped changing for `ms`: typing in the search box should not fire a request per keystroke. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function ImageLibraryPanel() {
  const [view, setView] = useState<View>('browse');
  const [queueStatus, setQueueStatus] = useState<QueueStatus>('candidate');
  const [typed, setTyped] = useState('');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTER_STATE);
  const [sort, setSort] = useState<'relevance' | 'newest' | 'popular'>('relevance');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [facets, setFacets] = useState<ImageFacets | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'info'; text: string } | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ key: '', cards: [], total: 0, lastPage: 1, error: null });

  const q = useDebounced(typed.trim(), 300);

  const params = useMemo<ImageSearchParams>(
    () => ({
      q,
      image_type: filters.image_type,
      style: filters.style,
      use: filters.use,
      min_width: filters.min_width,
      verified_only: filters.verified_only,
      standard_id: filters.curriculum.standard_id,
      subject_id: filters.curriculum.subject_id,
      chapter_id: filters.curriculum.chapter_id,
      topic_id: filters.curriculum.topic_id,
      status: view === 'queue' ? queueStatus : 'active',
      sort: q ? sort : sort === 'relevance' ? 'newest' : sort,
      page,
      per_page: PAGE_SIZE,
    }),
    [q, filters, view, queueStatus, sort, page],
  );
  const key = JSON.stringify([params, tick]);

  // Facets carry the vocabulary, the counts and what this user may do, so they are read once and again after a change.
  useEffect(() => {
    let cancelled = false;
    ImageLibraryApi.facets()
      .then((next) => {
        if (!cancelled) setFacets(next);
      })
      .catch(() => {
        // The panel still works without counts; the search below reports its own errors.
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => {
    if (view === 'topics') return;
    let cancelled = false;
    ImageLibraryApi.search(params)
      .then((res) => {
        if (!cancelled) setLoaded({ key, cards: res.data, total: res.pagination.total, lastPage: res.pagination.last_page, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoaded({ key, cards: [], total: 0, lastPage: 1, error: err instanceof Error ? err.message : 'The pictures could not be loaded.' });
      });
    return () => {
      cancelled = true;
    };
    // `key` encodes `params` and `tick`; `view` is read to skip the topics view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, view]);

  // A result that arrives from the upload dialog stays visible for a moment, then fades on its own.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const typeLabels = useMemo(() => Object.fromEntries((facets?.image_types ?? []).map((t) => [t.key, t.label])), [facets]);
  const loading = loaded.key !== key;
  const filtered = hasActiveFilters(filters) || q !== '';
  const queueCount = (facets?.queue.candidate ?? 0) + (facets?.queue.quarantine ?? 0);

  const changeFilters = (next: FilterState) => {
    setFilters(next);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Image library views" className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ['browse', 'Browse'],
              ['queue', queueCount > 0 ? `Review queue (${queueCount})` : 'Review queue'],
              ['topics', 'Topic keywords'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={view === value}
              onClick={() => {
                setView(value);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                view === value ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button onClick={() => setUploadOpen(true)} className="bg-indigo-600 text-white hover:bg-indigo-700">
          <ImagePlus className="mr-2 size-4" />
          Add picture
        </Button>
      </div>

      {notice && <InlineMessage type={notice.type} text={notice.text} />}

      {view === 'topics' ? (
        <TopicBriefsPanel canEdit={facets?.can_publish_to_platform ?? false} facets={facets} />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <ImageFilters facets={facets} value={filters} onChange={changeFilters} />

          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[220px] flex-1">
                <span className="sr-only">Search pictures</span>
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" aria-hidden="true" />
                <input
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by what it shows, e.g. human heart diagram"
                  className="h-9 w-full rounded-md border border-slate-300 bg-white pl-8 pr-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </label>
              <label>
                <span className="sr-only">Sort pictures</span>
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as typeof sort);
                    setPage(1);
                  }}
                  className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {q && <option value="relevance">Best match</option>}
                  <option value="newest">Newest</option>
                  <option value="popular">Most used</option>
                </select>
              </label>
            </div>

            {view === 'queue' && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Queue">
                {QUEUE.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={queueStatus === s.key}
                    onClick={() => {
                      setQueueStatus(s.key);
                      setPage(1);
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      queueStatus === s.key ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {s.label}
                    {facets && (s.key === 'candidate' || s.key === 'quarantine') ? ` (${facets.queue[s.key]})` : ''}
                  </button>
                ))}
              </div>
            )}

            {loaded.error && <InlineMessage type="error" text={loaded.error} />}

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="size-6 animate-spin text-indigo-600" aria-label="Loading pictures" />
              </div>
            ) : loaded.cards.length === 0 && !loaded.error ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <p className="text-sm font-medium text-slate-800">
                  {view === 'queue' ? 'Nothing is waiting here.' : filtered ? 'No pictures match.' : 'The library has no pictures yet.'}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {view === 'queue'
                    ? 'Pictures that need a decision, or a closer look at their licence, appear here.'
                    : filtered
                      ? 'Try fewer filters, or different words.'
                      : 'Add one yourself. Pictures collected from licensed sources will appear here once they have been reviewed.'}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {loaded.cards.map((card) => (
                  <ImageGridCard key={card.id} card={card} typeLabels={typeLabels} onOpen={() => setSelectedId(card.id)} />
                ))}
              </ul>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{loading ? '' : `${loaded.total} ${loaded.total === 1 ? 'picture' : 'pictures'}`}</span>
              {loaded.lastPage > 1 && (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <span>Page {page} of {loaded.lastPage}</span>
                  <Button size="sm" variant="outline" disabled={page >= loaded.lastPage} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <ImageUploadDialog
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        facets={facets}
        onUploaded={(picture, message) => {
          setNotice({ type: picture.status === 'quarantine' ? 'info' : 'success', text: message });
          setTick((t) => t + 1);
        }}
      />

      {selectedId !== null && (
        <ImageDetailDrawer
          key={selectedId}
          id={selectedId}
          facets={facets}
          typeLabels={typeLabels}
          onClose={() => setSelectedId(null)}
          onChanged={() => setTick((t) => t + 1)}
        />
      )}
    </div>
  );
}

export default ImageLibraryPanel;
