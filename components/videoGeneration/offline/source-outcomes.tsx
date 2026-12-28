import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel, SourceRef } from './parts';

type Outcome = OfflineSourceData['curriculum']['goals'][number];

function OutcomeList({ items }: { items: Outcome[] }) {
  return (
    <ul className="space-y-2 text-sm">
      {items.map((item) => (
        <li key={`${item.source.table}-${item.id}`}>
          <span className="font-mono text-xs font-semibold">{item.code}</span> <span className="text-foreground">{item.description}</span>
          <span className="block">
            <SourceRef source={item.source} extra={item.source_page ? `page ${item.source_page}` : undefined} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const KINDS = [
  ['learning_outcomes', 'Learning outcomes'],
  ['competencies', 'Competencies'],
  ['goals', 'Curricular goals'],
] as const;

/** The chapter's outcomes from the school's curriculum, and from curriculum themes a person linked to the chapter. */
export function SourceOutcomes({ curriculum }: { curriculum: OfflineSourceData['curriculum'] }) {
  return (
    <div className="space-y-4">
      {KINDS.map(([key, title]) => (
        <Panel key={key} title={`${title} (${curriculum[key].length})`}>
          {curriculum[key].length === 0 ? <Nothing>None are stored for this chapter.</Nothing> : <OutcomeList items={curriculum[key]} />}
        </Panel>
      ))}
      {curriculum.framework_links.map((link, index) => (
        <Panel key={index} title={`Curriculum theme: ${link.theme.name ?? 'Unnamed'}`} description="Linked to this chapter and approved. Items may repeat the lists above.">
          <div className="space-y-3">
            {KINDS.map(([key, title]) =>
              link[key].length > 0 ? (
                <div key={key}>
                  <p className="mb-1 text-xs font-semibold text-muted-foreground">{title}</p>
                  <OutcomeList items={link[key]} />
                </div>
              ) : null,
            )}
          </div>
        </Panel>
      ))}
    </div>
  );
}
