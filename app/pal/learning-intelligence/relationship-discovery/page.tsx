'use client';

/**
 * Relationship Discovery & Analytics (Epic 5).
 *
 * The backend (`PalRelationshipDiscoveryEngine`, `PalGraphCentralityService`)
 * was built and tested months ago with zero frontend caller anywhere in this
 * app — confirmed by an exhaustive grep for its two routes turning up
 * nothing. This page is that caller: a bottleneck-concept ranking, and a
 * discovered-candidate review list a curator can act on directly into the
 * existing Coherence Map review workflow (`createRelation`, the same write
 * the Coherence Map canvas's own manual "draw a prerequisite" action uses —
 * no new write endpoint, matching `PalGraphDiscoveryController`'s own
 * docblock: "candidates for a human curator to review on the existing
 * Coherence Map canvas").
 *
 * Both discover() and centrality() only ever report structural findings —
 * confidence is a heuristic score, never a measured probability, and
 * `relation_type` defaults to `cross_curricular` unless an independent
 * directional signal exists. Nothing here overrides that; a candidate is
 * rendered exactly as the engine classified it.
 */

import { useCallback, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, GitMerge, Loader2, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createRelation } from '@/app/course-master/data/coherenceMap';
import { getCurriculumSession } from '@/app/course-master/data/curriculum';
import CurriculumScopePicker from '../_components/CurriculumScopePicker';
import SectionCard from '../_components/SectionCard';
import IconBadge from '../_components/IconBadge';
import { HEADER_WASH } from '../_components/design-system';
import {
  fetchCentralityRanking,
  fetchDiscoveredRelationships,
  type CentralityResult,
  type DiscoverResult,
  type DiscoveredCandidate,
  type DiscoveryMode,
} from '../data/relationship-discovery';

const MODE_LABEL: Record<DiscoveryMode, string> = {
  missing: 'Common neighbour (triadic closure)',
  indirect: 'Shared chapter/topic bridge',
  domain_rule: 'Chapter-sequence capstone → entry',
};

const MODE_HINT: Record<DiscoveryMode, string> = {
  missing: 'Two concepts that share no direct edge but both connect to the same third concept.',
  indirect: 'Two concepts in the same chapter or topic with no edge drawn between them yet.',
  domain_rule: 'The hardest concept of one chapter paired with the entry concept of the very next chapter.',
};

type CandidateKey = string;

function candidateKey(c: DiscoveredCandidate): CandidateKey {
  return `${c.from_concept_id}:${c.to_concept_id}:${c.discovery_method}`;
}

export default function RelationshipDiscoveryPage() {
  const [scope, setScope] = useState<{ standardId: string; subjectId: string } | null>(null);
  const [mode, setMode] = useState<DiscoveryMode>('missing');

  const [discovery, setDiscovery] = useState<DiscoverResult | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  const [centrality, setCentrality] = useState<CentralityResult | null>(null);
  const [centralityLoading, setCentralityLoading] = useState(false);
  const [centralityError, setCentralityError] = useState<string | null>(null);

  const [applying, setApplying] = useState<CandidateKey | null>(null);
  const [applied, setApplied] = useState<Record<CandidateKey, string>>({});

  const loadAll = useCallback(async (s: { standardId: string; subjectId: string }, nextMode: DiscoveryMode) => {
    const standardId = Number(s.standardId);
    const subjectId = Number(s.subjectId);

    setDiscoveryLoading(true);
    setDiscoveryError(null);
    setApplied({});
    fetchDiscoveredRelationships(standardId, subjectId, nextMode)
      .then(setDiscovery)
      .catch((err) => {
        setDiscoveryError(err instanceof Error ? err.message : 'Could not load discovered relationships.');
        setDiscovery(null);
      })
      .finally(() => setDiscoveryLoading(false));

    setCentralityLoading(true);
    setCentralityError(null);
    fetchCentralityRanking(standardId, subjectId, 20)
      .then(setCentrality)
      .catch((err) => {
        setCentralityError(err instanceof Error ? err.message : 'Could not load the bottleneck ranking.');
        setCentrality(null);
      })
      .finally(() => setCentralityLoading(false));
  }, []);

  const handleScope = useCallback(
    (s: { standardId: string; subjectId: string }) => {
      setScope(s);
      void loadAll(s, mode);
    },
    [mode, loadAll]
  );

  const handleModeChange = useCallback(
    (nextMode: DiscoveryMode) => {
      setMode(nextMode);
      if (scope) void loadAll(scope, nextMode);
    },
    [scope, loadAll]
  );

  const handleApply = useCallback(async (candidate: DiscoveredCandidate) => {
    const key = candidateKey(candidate);
    setApplying(key);
    try {
      const session = getCurriculumSession();
      if (!session) {
        throw new Error('Your session is missing academic context. Please sign in again.');
      }
      await createRelation(
        session,
        `concept:${candidate.to_concept_id}`,
        `concept:${candidate.from_concept_id}`,
        candidate.relation_type
      );
      setApplied((prev) => ({
        ...prev,
        [key]: candidate.relation_type === 'requires' ? 'Added as a prerequisite.' : 'Added as a cross-curricular link.',
      }));
    } catch (err) {
      setApplied((prev) => ({
        ...prev,
        [key]: err instanceof Error ? `Could not add: ${err.message}` : 'Could not add this relationship.',
      }));
    } finally {
      setApplying(null);
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6">
      <header className={`mx-auto mb-6 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl p-5 ${HEADER_WASH}`}>
        <div className="flex items-center gap-3">
          <IconBadge icon={Network} accent="purple" size="lg" />
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Relationship Discovery &amp; Analytics</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Structural signals from the curriculum graph — concepts nobody connected yet, and the ones that would
              block the most if they stayed unmastered.
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-4">
        {!scope ? (
          <div className="mx-auto max-w-lg">
            <CurriculumScopePicker onSelect={handleScope} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
            <div className="space-y-4">
              <CurriculumScopePicker onSelect={handleScope} />
            </div>

            <div className="space-y-4">
              <CentralityPanel loading={centralityLoading} error={centralityError} result={centrality} />
              <DiscoveryPanel
                mode={mode}
                onModeChange={handleModeChange}
                loading={discoveryLoading}
                error={discoveryError}
                result={discovery}
                applying={applying}
                applied={applied}
                onApply={handleApply}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CentralityPanel({
  loading,
  error,
  result,
}: {
  loading: boolean;
  error: string | null;
  result: CentralityResult | null;
}) {
  return (
    <SectionCard title="Bottleneck concepts" icon={GitMerge} accent="purple">
      {loading ? (
        <InlineState icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Ranking concepts by downstream fan-out…" />
      ) : error ? (
        <InlineState icon={<AlertTriangle className="h-5 w-5 text-rose-500" />} text={error} tone="danger" />
      ) : !result?.available ? (
        <InlineState
          icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
          text={result?.reason ?? 'No coherence map is projected for this class and subject yet.'}
        />
      ) : result.concepts.length === 0 ? (
        <InlineState icon={<AlertTriangle className="h-5 w-5 text-amber-500" />} text="No concepts found in this scope." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Concept</th>
                <th className="px-3 py-2">Chapter</th>
                <th className="px-3 py-2 text-right">Fan-out</th>
                <th className="px-3 py-2 text-right">Depth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.concepts.slice(0, 10).map((c) => (
                <tr key={c.id} className={c.on_cycle ? 'bg-amber-50/50' : undefined}>
                  <td className="px-3 py-2 font-medium text-slate-800">{c.name}</td>
                  <td className="px-3 py-2 text-slate-500">{c.chapter ?? '—'}</td>
                  <td className="px-3 py-2 text-right font-semibold text-purple-700">{c.fan_out}</td>
                  <td className="px-3 py-2 text-right text-slate-500">{c.depth}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Fan-out: how many downstream concepts transitively cannot be reached while this one stays unmastered.
            {typeof result.total_concepts === 'number' ? ` ${result.total_concepts} concepts ranked in this scope.` : ''}
          </p>
        </div>
      )}
    </SectionCard>
  );
}

function DiscoveryPanel({
  mode,
  onModeChange,
  loading,
  error,
  result,
  applying,
  applied,
  onApply,
}: {
  mode: DiscoveryMode;
  onModeChange: (m: DiscoveryMode) => void;
  loading: boolean;
  error: string | null;
  result: DiscoverResult | null;
  applying: CandidateKey | null;
  applied: Record<CandidateKey, string>;
  onApply: (c: DiscoveredCandidate) => void;
}) {
  return (
    <SectionCard
      title="Discovered relationships"
      icon={Network}
      accent="purple"
      action={
        <div className="flex gap-1.5">
          {(Object.keys(MODE_LABEL) as DiscoveryMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === m ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              {m === 'missing' ? 'Common neighbour' : m === 'indirect' ? 'Shared bridge' : 'Chapter sequence'}
            </button>
          ))}
        </div>
      }
    >
      <p className="mb-3 text-xs text-slate-500">{MODE_HINT[mode]}</p>

      {loading ? (
        <InlineState icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Discovering candidate relationships…" />
      ) : error ? (
        <InlineState icon={<AlertTriangle className="h-5 w-5 text-rose-500" />} text={error} tone="danger" />
      ) : !result?.available ? (
        <InlineState
          icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
          text={result?.reason ?? 'No coherence map is projected for this class and subject yet.'}
        />
      ) : result.candidates.length === 0 ? (
        <InlineState icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />} text="No new candidates found — this scope's graph is already well-connected for this signal." />
      ) : (
        <div className="space-y-2">
          {result.candidates.map((c) => {
            const key = candidateKey(c);
            const outcome = applied[key];
            const isPrereq = c.relation_type === 'requires';
            const prerequisite = isPrereq ? c.to_concept_id : null;
            const dependent = isPrereq ? c.from_concept_id : null;
            return (
              <div key={key} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    {isPrereq ? (
                      <span>
                        <span className="font-medium text-slate-800">{idToName(c, dependent!)}</span>
                        <span className="mx-1.5 text-slate-400">requires</span>
                        <span className="font-medium text-slate-800">{idToName(c, prerequisite!)}</span>
                      </span>
                    ) : (
                      <span>
                        <span className="font-medium text-slate-800">{c.concept_a.name}</span>
                        <span className="mx-1.5 text-slate-400">related to</span>
                        <span className="font-medium text-slate-800">{c.concept_b.name}</span>
                      </span>
                    )}
                  </div>
                  <span className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700">
                    {Math.round(c.confidence * 100)}% confidence
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>{c.discovery_method}</span>
                  <span>&middot;</span>
                  <span>direction: {c.direction_signal === 'none' ? 'undirected' : c.direction_signal}</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {outcome ? (
                    <span className={`text-xs ${outcome.startsWith('Could not') ? 'text-rose-600' : 'text-emerald-600'}`}>{outcome}</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={applying === key}
                      onClick={() => onApply(c)}
                    >
                      {applying === key ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      {isPrereq ? 'Add as prerequisite' : 'Add as related concept'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {typeof result.total_found === 'number' && result.total_found > result.candidates.length ? (
            <p className="text-xs text-slate-400">
              Showing {result.candidates.length} of {result.total_found} candidates found in this scope.
            </p>
          ) : null}
          {result.bridge_dimensions_unsupported && result.bridge_dimensions_unsupported.length > 0 ? (
            <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-400">
              Not checked in this mode: {result.bridge_dimensions_unsupported.join(', ')} —{' '}
              {result.bridge_dimensions_unsupported_reason}
            </p>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

function idToName(c: DiscoveredCandidate, id: number): string {
  if (c.concept_a.id === id) return c.concept_a.name;
  if (c.concept_b.id === id) return c.concept_b.name;
  return `#${id}`;
}

function InlineState({
  icon,
  text,
  tone = 'default',
}: {
  icon: ReactNode;
  text: string;
  tone?: 'default' | 'danger';
}) {
  return (
    <div
      className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
        tone === 'danger' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-600'
      }`}
    >
      {icon}
      <span>{text}</span>
    </div>
  );
}
