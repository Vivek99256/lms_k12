'use client';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Animation, DraftScene } from '@/lib/videoGeneration/offline/studio/types';
import { Field, humanKind, selectClass } from './fields';

interface VisualFieldsProps {
  scene: DraftScene;
  animations: Animation[];
  readOnly: boolean;
  onChange: (visual: DraftScene['visual']) => void;
}

type Pair = { label: string; note: string };
type Side = { heading: string; items: string[] };

const lines = (value: unknown): string[] => (Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item : '')) : []);
const pairs = (value: unknown): Pair[] => (Array.isArray(value) ? (value as Partial<Pair>[]).map((pair) => ({ label: pair?.label ?? '', note: pair?.note ?? '' })) : []);
const side = (value: unknown): Side => {
  const given = (value ?? {}) as Partial<Side>;
  return { heading: given.heading ?? '', items: lines(given.items) };
};

/** The drawing of a scene and its settings. Lists are typed one entry to a line. */
export function VisualFields({ scene, animations, readOnly, onChange }: VisualFieldsProps) {
  const spec = animations.find((animation) => animation.key === scene.visual.template);
  const groups = [...new Set(animations.map((animation) => animation.group))];
  const set = (name: string, value: unknown) => onChange({ template: scene.visual.template, params: { ...scene.visual.params, [name]: value } });
  const area = (id: string, label: string, value: string, onValue: (next: string) => void, hint?: string) => (
    <Field key={id} id={id} label={label} hint={hint}>
      <Textarea id={id} rows={3} value={value} disabled={readOnly} onChange={(event) => onValue(event.target.value)} />
    </Field>
  );

  return (
    <div className="space-y-3">
      <Field
        id="scene-template"
        label="Drawing"
        hint={spec ? (spec.support === 'partial' ? `Partly built. ${spec.note ?? ''}` : 'The video engine has this drawing. Offline drafts cannot be rendered yet.') : 'This drawing is not available.'}
      >
        <select id="scene-template" className={selectClass} disabled={readOnly} value={scene.visual.template} onChange={(event) => onChange({ template: event.target.value, params: {} })}>
          {spec ? null : <option value={scene.visual.template}>{scene.visual.template}</option>}
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {animations.filter((animation) => animation.group === group).map((animation) => (
                <option key={animation.key} value={animation.key} disabled={animation.support === 'none'}>
                  {animation.label}
                  {animation.support === 'none' ? ' (not built)' : animation.support === 'partial' ? ' (partly built)' : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      {Object.entries(spec?.params ?? {}).map(([name, type]) => {
        const id = `visual-${name}`;
        const value = scene.visual.params[name];
        if (type === 'list') return area(id, humanKind(name), lines(value).join('\n'), (next) => set(name, next.split('\n')), 'One entry on each line.');
        if (type === 'pairs') {
          const text = pairs(value).map((pair) => (pair.note ? `${pair.label} | ${pair.note}` : pair.label)).join('\n');
          return area(id, humanKind(name), text, (next) => set(name, next.split('\n').map((line) => {
            const [label, ...rest] = line.split('|');
            return { label: rest.length ? label.trimEnd() : label, note: rest.join('|').trimStart() };
          })), 'One on each line: label | note.');
        }
        if (type === 'side') {
          const given = side(value);
          return area(id, `${humanKind(name)} side`, [given.heading, ...given.items].join('\n'), (next) => {
            const [heading = '', ...items] = next.split('\n');
            set(name, { heading, items });
          }, 'First line is the heading.');
        }
        return (
          <Field key={id} id={id} label={type === 'int' ? 'Correct option number' : humanKind(name)}>
            {type === 'int' ? (
              <Input id={id} type="number" min={1} disabled={readOnly} value={Number(value ?? 0) + 1} onChange={(event) => set(name, Math.max(0, Number(event.target.value) - 1))} />
            ) : (
              <Input id={id} disabled={readOnly} value={typeof value === 'string' ? value : ''} onChange={(event) => set(name, event.target.value)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}
