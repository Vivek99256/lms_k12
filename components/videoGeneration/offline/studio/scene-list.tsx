'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DraftScene } from '@/lib/videoGeneration/offline/studio/types';
import { cn } from '@/lib/utils';
import { humanKind } from './fields';

export interface SceneListProps {
  scenes: DraftScene[];
  selected: string | null;
  flagged: Set<string>;
  readOnly: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, to: number) => void;
  onToggle: (id: string) => void;
}

/** Scenes in order. They can be dragged, or moved with the arrow buttons from the keyboard. */
export function SceneList({ scenes, selected, flagged, readOnly, onSelect, onAdd, onDuplicate, onDelete, onMove, onToggle }: SceneListProps) {
  const [dragged, setDragged] = useState<string | null>(null);

  return (
    <nav aria-label="Scenes" className="space-y-2">
      <Button type="button" variant="outline" size="sm" className="w-full" disabled={readOnly} onClick={onAdd}>
        <Plus aria-hidden />
        Add scene
      </Button>
      <ol className="max-h-[32rem] space-y-1 overflow-y-auto">
        {scenes.map((scene, index) => (
          <li
            key={scene.id}
            draggable={!readOnly}
            onDragStart={() => setDragged(scene.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged && !readOnly) onMove(dragged, index);
              setDragged(null);
            }}
            className={cn('rounded-lg border p-2', scene.id === selected ? 'border-primary bg-muted' : 'border-border')}
          >
            <button type="button" className="w-full text-left focus-visible:ring-3 focus-visible:ring-ring/50" aria-current={scene.id === selected} onClick={() => onSelect(scene.id)}>
              <span className={cn('block text-sm font-medium text-foreground', !scene.enabled && 'line-through opacity-60')}>
                {index + 1}. {scene.title || 'Untitled scene'}
              </span>
              <span className="block text-xs text-muted-foreground">
                {humanKind(scene.kind)}
                {scene.enabled ? '' : ' · switched off'}
                {flagged.has(scene.id) ? ' · needs attention' : ''}
              </span>
            </button>
            {scene.id === selected && !readOnly ? (
              <div className="mt-1 flex flex-wrap gap-1">
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Move scene up" disabled={index === 0} onClick={() => onMove(scene.id, index - 1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Move scene down" disabled={index === scenes.length - 1} onClick={() => onMove(scene.id, index + 1)}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Duplicate scene" onClick={() => onDuplicate(scene.id)}>
                  <Copy aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label={scene.enabled ? 'Switch scene off' : 'Switch scene on'} onClick={() => onToggle(scene.id)}>
                  {scene.enabled ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Delete scene" onClick={() => onDelete(scene.id)}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {scenes.length === 0 ? <p className="text-center text-sm text-muted-foreground">No scenes yet.</p> : null}
    </nav>
  );
}
