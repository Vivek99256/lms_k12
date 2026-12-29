'use client';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { BuilderOptions, DraftScene } from '@/lib/videoGeneration/offline/studio/types';
import { Field, humanKind, selectClass } from './fields';
import { VisualFields } from './visual-fields';

interface SceneFormProps {
  scene: DraftScene;
  options: BuilderOptions;
  readOnly: boolean;
  onChange: (change: Partial<DraftScene>) => void;
}

const sources = (scene: DraftScene) =>
  [...new Set(scene.narration_parts.flatMap((part) => part.refs.map((ref) => `${ref.table} #${ref.id}${ref.field ? ` ${ref.field}` : ''}`)))];

/** Everything about one scene. */
export function SceneForm({ scene, options, readOnly, onChange }: SceneFormProps) {
  const refs = sources(scene);
  const picture = scene.asset ? `${scene.asset.type}:${scene.asset.id}` : '';
  const text = (field: 'title' | 'source_note', label: string) => (
    <Field id={`scene-${field}`} label={label}>
      <Input id={`scene-${field}`} value={scene[field]} disabled={readOnly} onChange={(event) => onChange({ [field]: event.target.value })} />
    </Field>
  );
  const area = (field: 'description' | 'narration' | 'subtitle' | 'teacher_notes', label: string, rows: number, hint?: string) => (
    <Field id={`scene-${field}`} label={label} hint={hint}>
      <Textarea id={`scene-${field}`} rows={rows} value={scene[field]} disabled={readOnly} onChange={(event) => onChange({ [field]: event.target.value })} />
    </Field>
  );

  return (
    <div className="space-y-3">
      {text('title', 'Scene title')}
      {area('description', 'Description', 2, 'For teachers. Not shown to students.')}
      {area('narration', 'Narration', 5)}
      {area('subtitle', 'Subtitle text', 3, 'Shown under the picture. It follows the narration unless you write something different here.')}
      {!readOnly && scene.subtitle !== scene.narration ? (
        <button type="button" className="text-xs text-primary underline-offset-4 hover:underline" onClick={() => onChange({ subtitle: scene.narration })}>
          Copy narration into subtitles
        </button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Field id="scene-kind" label="Scene type">
          <select id="scene-kind" className={selectClass} value={scene.kind} disabled={readOnly} onChange={(event) => onChange({ kind: event.target.value })}>
            {options.kinds.map((kind) => <option key={kind} value={kind}>{humanKind(kind)}</option>)}
          </select>
        </Field>
        <Field id="scene-duration" label="Seconds" hint="Empty: estimated from the words.">
          <Input id="scene-duration" type="number" min={1} max={600} value={scene.duration_seconds ?? ''} disabled={readOnly}
            onChange={(event) => onChange({ duration_seconds: event.target.value === '' ? null : Number(event.target.value) })} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={scene.enabled} disabled={readOnly} onChange={(event) => onChange({ enabled: event.target.checked })} />
        Include this scene
      </label>
      <VisualFields scene={scene} animations={options.animations} readOnly={readOnly} onChange={(visual) => onChange({ visual })} />
      <Field id="scene-picture" label="Picture" hint="Uploaded and licensed library pictures only. Textbook figures cannot be used. Upload in Source data.">
        <select id="scene-picture" className={selectClass} value={picture} disabled={readOnly}
          onChange={(event) => {
            const found = options.pictures.find((item) => `${item.type}:${item.id}` === event.target.value);
            onChange({ asset: found ? { type: found.type, id: found.id } : null });
          }}>
          <option value="">No picture</option>
          {scene.asset && !options.pictures.some((item) => `${item.type}:${item.id}` === picture) ? <option value={picture}>Picture no longer available</option> : null}
          {options.pictures.map((item) => (
            <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`} disabled={!item.usable}>
              {item.title} ({item.licence ?? item.type}){item.usable ? '' : ` – ${item.blocked_reason}`}
            </option>
          ))}
        </select>
      </Field>
      <fieldset id="scene-concepts" className="space-y-1">
        <legend className="text-sm font-medium text-foreground">Concepts this scene covers</legend>
        <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
          {options.concepts.map((concept) => (
            <label key={concept.id} className="flex items-start gap-2 text-sm text-foreground">
              <input type="checkbox" className="mt-1" checked={scene.concept_ids.includes(concept.id)} disabled={readOnly}
                onChange={(event) => onChange({ concept_ids: event.target.checked ? [...scene.concept_ids, concept.id] : scene.concept_ids.filter((id) => id !== concept.id) })} />
              {concept.name}
            </label>
          ))}
          {options.concepts.length === 0 ? <p className="text-xs text-muted-foreground">No concepts are stored for this chapter.</p> : null}
        </div>
      </fieldset>
      {area('teacher_notes', 'Teacher notes', 2, 'Private to teachers.')}
      {text('source_note', 'Your source for this scene')}
      <div>
        <p className="text-sm font-medium text-foreground">Stored sources</p>
        {refs.length > 0 ? (
          <ul className="font-mono text-[11px] text-muted-foreground">
            {refs.map((ref) => <li key={ref}>{ref}</li>)}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">{scene.origin === 'planner' ? 'A fixed phrase with no stored source.' : 'Written by a teacher. Not checked against any source.'}</p>
        )}
      </div>
    </div>
  );
}
