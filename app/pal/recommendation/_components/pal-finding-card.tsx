'use client';

import { NoData, Surface } from '@/components/intelligence/module/primitives';
import type { Finding, FindingClassification } from '@/app/pal/recommendation/_lib/pal-findings-api';

/**
 * Classification is a DIFFERENT axis from severity — it answers "how sure is
 * this contract that the claim is true", not "how bad is it". VALIDATED_FACT
 * is observed/confirmed (green), HYPOTHESIS is a system-derived explanation
 * that has not been reviewed by a person (amber — not red: a hypothesis is
 * not a problem, it is an unconfirmed claim), PREDICTION is forward-looking
 * and never asserts causation (blue, matching the 'info' tone elsewhere).
 */
const CLASSIFICATION_STYLES: Record<FindingClassification, string> = {
  VALIDATED_FACT: 'bg-green-50 text-green-800 ring-green-200',
  HYPOTHESIS: 'bg-amber-50 text-amber-900 ring-amber-200',
  PREDICTION: 'bg-blue-50 text-blue-800 ring-blue-200',
};

const CLASSIFICATION_LABELS: Record<FindingClassification, string> = {
  VALIDATED_FACT: 'Validated fact',
  HYPOTHESIS: 'Hypothesis',
  PREDICTION: 'Prediction',
};

function ClassificationBadge({ classification }: { classification: FindingClassification }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ring-1 ring-inset ${CLASSIFICATION_STYLES[classification]}`}
    >
      {CLASSIFICATION_LABELS[classification]}
    </span>
  );
}

/**
 * One Finding — the classified Graph Reasoning Engine contract
 * (VALIDATED_FACT/HYPOTHESIS/PREDICTION), each with its own evidence,
 * confidence basis and disclosed limitations. Read-only: this panel is for
 * seeing what the engine found, not for approving it — a HYPOTHESIS that
 * should become an action already reaches the existing Recommendation/
 * Agentic sections above through the normal `ai_recommendations` pipeline.
 */
export function PalFindingCardView({ finding }: { finding: Finding }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="py-4 pl-5 pr-4">
        <div className="flex flex-wrap items-center gap-2">
          <ClassificationBadge classification={finding.classification} />
          <span className="text-[12px] text-slate-500">{finding.finding_type.replace(/_/g, ' ')}</span>
          {finding.confidence !== null ? (
            <span className="text-[12px] font-semibold text-slate-600">
              {Math.round(finding.confidence * 100)}% confidence
            </span>
          ) : null}
        </div>

        <p className="mt-2 text-[14px] leading-6 font-semibold text-slate-900">{finding.statement}</p>

        <p className="mt-1.5 text-[12.5px] leading-5 text-slate-500">{finding.confidence_basis.explanation}</p>

        {finding.evidence.length > 0 ? (
          <ul className="mt-3 space-y-1 text-[12.5px] leading-5 text-slate-600">
            {finding.evidence.slice(0, 4).map((item, index) => (
              <li key={`${finding.id}-evidence-${index}`}>· {item.summary}</li>
            ))}
          </ul>
        ) : null}

        {finding.graph_paths.length > 0 ? (
          <p className="mt-2 text-[11.5px] text-slate-400">
            Cited over {finding.graph_paths.length} graph path{finding.graph_paths.length === 1 ? '' : 's'}.
          </p>
        ) : null}

        {finding.limitations.length > 0 ? (
          <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
            {finding.limitations.map((limitation, index) => (
              <p key={`${finding.id}-limitation-${index}`} className="text-[11.5px] leading-5 text-slate-500">
                {limitation}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The Findings section body: grouped by classification so VALIDATED_FACT
 * never visually blends with an unreviewed HYPOTHESIS, with the per-source
 * availability report shown underneath — same "available/reason, never
 * fabricate" honesty ladder every other section on this screen already
 * follows.
 */
export function PalFindingsList({
  findings,
  sources,
}: {
  findings: Finding[];
  sources: Array<{ key: string; state: string; reason?: string | null }>;
}) {
  if (findings.length === 0) {
    return (
      <div className="space-y-3">
        <NoData
          bare
          detail="No findings yet for this scope"
          reason={sources.find((s) => s.state !== 'ok')?.reason ?? null}
          hint="Findings appear as soon as a source has enough evidence to clear the sufficiency gate."
        />
        {sources.length > 0 ? <SourceReportList sources={sources} /> : null}
      </div>
    );
  }

  const groups: Record<FindingClassification, Finding[]> = {
    VALIDATED_FACT: [],
    HYPOTHESIS: [],
    PREDICTION: [],
  };
  for (const finding of findings) {
    groups[finding.classification]?.push(finding);
  }

  return (
    <div className="space-y-5">
      {(Object.keys(groups) as FindingClassification[]).map((classification) =>
        groups[classification].length > 0 ? (
          <div key={classification} className="space-y-3">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
              {CLASSIFICATION_LABELS[classification]} ({groups[classification].length})
            </h4>
            <ul className="space-y-3">
              {groups[classification].map((finding) => (
                <li key={finding.id}>
                  <PalFindingCardView finding={finding} />
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <SourceReportList sources={sources} />
    </div>
  );
}

function SourceReportList({ sources }: { sources: Array<{ key: string; state: string; reason?: string | null }> }) {
  const notOk = sources.filter((s) => s.state !== 'ok');
  if (notOk.length === 0) return null;

  return (
    <Surface className="px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Sources with nothing to report</p>
      <ul className="mt-1.5 space-y-0.5">
        {notOk.map((source) => (
          <li key={source.key} className="text-[11.5px] leading-5 text-slate-500">
            {source.key}: {source.reason ?? source.state}
          </li>
        ))}
      </ul>
    </Surface>
  );
}
