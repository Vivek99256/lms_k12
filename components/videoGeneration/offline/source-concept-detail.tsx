import { TriangleAlert } from 'lucide-react';
import { StatusBadge } from '@/components/ui/status-badge';
import { linkBasis, viewItem } from '@/lib/videoGeneration/offline/format';
import type { OfflineConcept, OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel, SourceRef } from './parts';

function Filler() {
  return (
    <dd className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-destructive">
      <TriangleAlert size={14} aria-hidden />
      Template text, not real content. It is not used in videos.
    </dd>
  );
}

/** One concept: its definition, the outcomes it is linked to, and each of the intelligence sections. */
export function SourceConceptDetail({ concept, data }: { concept: OfflineConcept; data: OfflineSourceData }) {
  const outcomes = [...data.curriculum.learning_outcomes, ...data.curriculum.competencies, ...data.curriculum.goals];
  const present = data.section_catalogue.filter((s) => concept.intelligence.sections[s.key]);
  const absent = data.section_catalogue.filter((s) => !concept.intelligence.sections[s.key]);
  const flagged = concept.review_status === 'flagged' || concept.review_status === 'low_confidence';

  return (
    <div className="min-w-0 space-y-4">
      <Panel title={concept.name} actions={flagged ? <StatusBadge variant="pending" label="Marked for review" /> : undefined}>
        <dl className="space-y-2 text-sm">
          {concept.definition ? (
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">Definition</dt>
              <dd className="whitespace-pre-line text-foreground">{concept.definition}</dd>
              {concept.definition_is_placeholder ? <Filler /> : null}
            </div>
          ) : null}
          {concept.description ? (
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">Description</dt>
              <dd className="whitespace-pre-line text-foreground">{concept.description}</dd>
              {concept.description_is_placeholder ? <Filler /> : null}
            </div>
          ) : null}
        </dl>
        {!concept.definition && !concept.description ? <Nothing>No definition or description is stored.</Nothing> : null}
        <p className="mt-2">
          <SourceRef source={concept.source} />
        </p>
      </Panel>

      <Panel title={`Linked outcomes (${concept.linked_outcomes.length})`}>
        {concept.linked_outcomes.length === 0 ? (
          <Nothing>No outcome is linked to this concept.</Nothing>
        ) : (
          <ul className="max-h-60 space-y-1.5 overflow-auto text-sm">
            {concept.linked_outcomes.map((link) => (
              <li key={link.outcome_id}>
                <span className="font-mono text-xs font-semibold">{link.code}</span>{' '}
                <span className="text-foreground">{outcomes.find((o) => o.id === link.outcome_id)?.description}</span>
                <span className="block text-xs text-muted-foreground">{linkBasis(link.match_source)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Concept intelligence" description={`${present.length} of ${data.section_catalogue.length} sections are stored for this concept.`}>
        {present.map((section) => {
          const stored = concept.intelligence.sections[section.key];
          return (
            <details key={section.key} className="border-b border-border py-2 last:border-0">
              <summary className="cursor-pointer rounded text-sm font-medium text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                {section.label} <span className="font-normal text-muted-foreground">({stored.items.length})</span>
              </summary>
              <ul className="mt-2 space-y-2 pl-4">
                {stored.items.map((item, index) => {
                  const view = viewItem(item, concept.name);
                  return (
                    <li key={index} className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                      {view.headline ? <p className="whitespace-pre-line text-foreground">{view.headline}</p> : null}
                      {view.fields.length > 0 ? (
                        <dl className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {view.fields.map((field) => (
                            <div key={field.label}>
                              <dt className="inline font-semibold">{field.label}: </dt>
                              <dd className="inline">{field.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1 pl-4">
                <SourceRef source={{ table: 'semantic_intelligence', id: stored.source.id }} extra={stored.source.llm_model ? `written by ${stored.source.llm_model}` : undefined} />
              </p>
            </details>
          );
        })}
        {present.length === 0 ? <Nothing>No concept intelligence is stored for this concept.</Nothing> : null}
        {absent.length > 0 ? <p className="mt-3 text-xs text-muted-foreground">Not stored: {absent.map((s) => s.label).join(', ')}.</p> : null}
      </Panel>
    </div>
  );
}
