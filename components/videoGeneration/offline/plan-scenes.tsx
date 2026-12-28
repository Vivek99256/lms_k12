import type { OfflinePlan, OfflinePlanScene } from '@/lib/videoGeneration/offline/types';
import { humanise } from '@/lib/videoGeneration/offline/format';
import { Nothing, Panel } from './parts';

/** Where a sentence comes from: a stored field, or a fixed phrase around stored names. */
function origin(part: OfflinePlanScene['narration_parts'][number]): string {
  if (part.refs.length === 0) return 'Fixed phrase';
  const refs = part.refs
    .map((ref) => `${ref.table} #${ref.id} ${ref.field}${ref.llm_model ? ` (${ref.llm_model})` : ''}`)
    .join(', ');
  return part.origin === 'composed' ? `Fixed phrase with ${refs}` : refs;
}

function Scene({ scene, number }: { scene: OfflinePlanScene; number: number }) {
  return (
    <li className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">
          {number}. {scene.title}
        </h4>
        <span className="text-xs text-muted-foreground">
          {[...new Set([humanise(scene.kind), humanise(scene.visual.template)])].join(' · ')} · about {Math.round(scene.estimated_seconds)} s
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {scene.narration_parts.map((part, index) => (
          <li key={index} className="text-sm text-foreground">
            {part.text}
            <span className="ml-2 font-mono text-[11px] text-muted-foreground">{origin(part)}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function PlanScenes({ plan }: { plan: OfflinePlan }) {
  const numbers = new Map(plan.scenes.map((scene, index) => [scene.id, index + 1]));
  const groups = plan.parts.length > 0
    ? plan.parts.map((part) => ({
        key: `part-${part.number}`,
        title: `Part ${part.number} of ${plan.parts.length}`,
        scenes: plan.scenes.filter((scene) => part.scene_ids.includes(scene.id)),
      }))
    : [{ key: 'all', title: 'Scenes', scenes: plan.scenes }];

  return (
    <>
      {plan.scenes.length === 0 ? <Nothing>No scene could be made from what is stored.</Nothing> : null}
      {plan.scenes.length > 0
        ? groups.map((group) => (
            <Panel key={group.key} title={group.title}>
              <ol className="space-y-3">
                {group.scenes.map((scene) => <Scene key={scene.id} scene={scene} number={numbers.get(scene.id) ?? 0} />)}
              </ol>
            </Panel>
          ))
        : null}
      {plan.omitted.length > 0 ? (
        <Panel title="Left out" description="Nothing is filled in for what is missing.">
          <ul className="max-h-72 space-y-1 overflow-auto" tabIndex={0} aria-label="What was left out">
            {plan.omitted.map((item, index) => (
              <li key={index} className="text-sm text-foreground">
                {humanise(item.what)}
                {item.concept ? `: ${item.concept}` : ''}
                {item.count > 1 ? ` (${item.count})` : ''}
                <span className="ml-2 text-xs text-muted-foreground">{item.message}</span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}
