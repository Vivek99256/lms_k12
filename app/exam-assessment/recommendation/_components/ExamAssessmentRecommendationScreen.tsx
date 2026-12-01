'use client';

import { useState, type CSSProperties } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';

import { useBrainResource } from '@/app/enterprise-brain/_components/useBrainResource';
import { Section, Surface } from '@/components/intelligence/module/primitives';
import {
  approveExamAssessmentRecommendation,
  deferExamAssessmentRecommendation,
  fetchExamAssessmentRecommendationIntelligence,
  rejectExamAssessmentRecommendation,
  toDisplayCard,
  type ExamAssessmentAgentState,
  type ExamAssessmentRecommendationIntelligencePayload,
} from '@/app/exam-assessment/recommendation/_lib/exam-assessment-recommendation-api';
import {
  ExamAssessmentAgenticCard,
  ExamAssessmentRecommendationCardView,
} from '@/app/exam-assessment/recommendation/_components/exam-assessment-recommendation-card';
import { GenericNextBestActionCard } from '@/app/_components/recommendation-intelligence/intelligence-sections';

/** Exam & Assessment's own accent for this panel, distinct from Teach/Learn's teal and Fees' violet. */
const EXAM_ASSESSMENT_ACCENT = '#C2410C';

/**
 * Exam & Assessment → Recommendation.
 *
 * Mirrors `PalRecommendationScreen`'s composition. Every card here is read
 * straight from Neo4j (Assessment/Question/Chapter/Concept coverage, real
 * ATTEMPTED edges) or SQL (`ai_signals`/`ai_recommendations`/`ai_cases`) by
 * the backend — no card is ever synthesized client-side, and an unreachable
 * hop reports the real reason rather than a guess.
 */
export function ExamAssessmentRecommendationScreen() {
  const { data, error, loading, refreshing, refresh, setData } = useBrainResource<ExamAssessmentRecommendationIntelligencePayload>(
    async () => fetchExamAssessmentRecommendationIntelligence(),
    [],
  );

  const [actionError, setActionError] = useState<string | null>(null);

  const style = { '--intel-accent': EXAM_ASSESSMENT_ACCENT, '--intel-accent-glow': `${EXAM_ASSESSMENT_ACCENT}1A` } as CSSProperties;

  const handleDecision = async (id: number, action: 'approve' | 'reject' | 'defer') => {
    setActionError(null);
    try {
      if (action === 'approve') await approveExamAssessmentRecommendation(id);
      else if (action === 'reject') await rejectExamAssessmentRecommendation(id);
      else await deferExamAssessmentRecommendation(id);
      refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'The decision failed.');
    }
  };

  const handleAgentStateChange = (next: ExamAssessmentAgentState) => {
    setData((current) =>
      current
        ? {
            ...current,
            capabilities: {
              ...current.capabilities,
              agentic: { ...current.capabilities.agentic, agent_state: next },
            },
          }
        : current,
    );
  };

  if (loading) {
    return (
      <div style={style} className="flex items-center gap-2 px-1 py-16 text-[13px] text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Reading the Exam &amp; Assessment knowledge graph…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={style} className="px-1 py-6">
        <Surface className="flex items-start gap-3 px-4 py-4">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="text-[13px] font-semibold text-slate-800">Exam &amp; Assessment recommendations couldn’t be loaded</p>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">{error || 'The request returned nothing.'}</p>
            <div className="mt-3">
              <button
                type="button"
                onClick={refresh}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
            </div>
          </div>
        </Surface>
      </div>
    );
  }

  return (
    <div style={style} className="space-y-6 px-1 pb-12">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="mt-1 text-[24px] font-bold leading-tight tracking-tight text-slate-950">
            Exam &amp; Assessment — recommendation intelligence
          </h1>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-5 text-slate-500">
            Cross-Module, Graph Reasoning and Predictive cards are real graph/signal findings or an honest reason why
            one isn’t available yet — never a guess.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </button>
      </header>

      <Section
        eyebrow="Capability 1"
        title="Cross-Module Intelligence"
        description="Students with a low online-exam score correlated against attendance and homework completion — a second data source, not just exam results."
      >
        {data.capabilities.cross_module.available ? (
          <ul className="space-y-3">
            {data.capabilities.cross_module.cards.map((card) => (
              <li key={card.id}>
                <ExamAssessmentRecommendationCardView card={toDisplayCard(card)} />
              </li>
            ))}
          </ul>
        ) : (
          <Surface className="px-4 py-4">
            <p className="text-[13px] text-slate-600">{data.capabilities.cross_module.reason}</p>
          </Surface>
        )}
      </Section>

      <Section
        eyebrow="Capability 2"
        title="Graph Reasoning Intelligence"
        description="Multi-hop traversal over Assessment → Question → Chapter → Concept and Student → Attempt → Question — real Neo4j counts at every hop, reported honestly when a hop is unreachable."
      >
        {data.capabilities.graph_reasoning.available ? (
          <ul className="space-y-3">
            {data.capabilities.graph_reasoning.cards.map((card) => (
              <li key={card.id}>
                <ExamAssessmentRecommendationCardView card={toDisplayCard(card)} />
              </li>
            ))}
          </ul>
        ) : (
          <Surface className="px-4 py-4">
            <p className="text-[13px] text-slate-600">{data.capabilities.graph_reasoning.reason}</p>
          </Surface>
        )}
      </Section>

      <Section
        eyebrow="Capability 3"
        title="Predictive Intelligence"
        description="The governed exam_assessment_low_score signal, with its recorded attempt evidence and any recommendation already drafted from it."
      >
        {data.capabilities.predictive.cards.length > 0 ? (
          <ul className="space-y-3">
            {data.capabilities.predictive.cards.map((card) => (
              <li key={card.id}>
                <ExamAssessmentRecommendationCardView card={toDisplayCard(card)} />
              </li>
            ))}
          </ul>
        ) : (
          <Surface className="px-4 py-4">
            <p className="text-[13px] text-slate-600">{data.capabilities.predictive.reason}</p>
          </Surface>
        )}
      </Section>

      <Section
        eyebrow="Capability 4"
        title="Recommendation Intelligence"
        description="The single most relevant next action — ranked over already-governed recommendations and open cases for one student, or across the whole school when none is named."
      >
        <GenericNextBestActionCard
          available={data.capabilities.recommendation.available}
          reason={data.capabilities.recommendation.reason}
          topPick={data.capabilities.recommendation.top_pick}
        />
      </Section>

      <Section
        eyebrow="Capability 5"
        title="Agentic Intelligence"
        description="The k12_exam_assessment agent's operational state and the human approval queue behind it — every recommendation it drafts still waits for a person to decide."
      >
        <div className="space-y-3">
          {actionError ? (
            <Surface className="px-4 py-3">
              <p className="text-[12.5px] text-red-700">{actionError}</p>
            </Surface>
          ) : null}
          <ExamAssessmentAgenticCard
            agentState={data.capabilities.agentic.agent_state}
            pendingRecommendations={data.capabilities.agentic.pending_recommendations}
            executionNote={data.capabilities.agentic.execution_note}
            onStateChange={handleAgentStateChange}
            onApprove={(id) => void handleDecision(id, 'approve')}
            onReject={(id) => void handleDecision(id, 'reject')}
            onDefer={(id) => void handleDecision(id, 'defer')}
          />
        </div>
      </Section>

      <footer className="border-t border-slate-100 pt-3 text-[11.5px] leading-5 text-slate-400">
        Generated {data.generated_at}
      </footer>
    </div>
  );
}
