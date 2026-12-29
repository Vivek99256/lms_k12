'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import { ImagePlus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { ImageLibraryApi } from '@/app/documents/_lib/image-library-api';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { IMAGE_MIME_TYPES, validateImageFile } from '@/lib/image-library/view';
import { MAX_LINE_LENGTH, MAX_LIST_ITEMS, MAX_SCENE_LINES, MAX_SCENE_PICTURES, MAX_SCREEN_LENGTH, sceneLines, type AddedScene, type SampleScript, type SceneChanges, type ScenePicture } from '@/lib/videoGeneration/offline/sample';

type SceneAbout = NonNullable<SampleScript['scenes']>[number];

interface ScriptEditorProps {
  chapterId: string;
  script: SampleScript;
  /** New wording by original sentence. A sentence with no entry is spoken as it is. */
  edits: Record<string, string>;
  onChange: (edits: Record<string, string>) => void;
  /** Pictures, removed scenes and added scenes. */
  scenes: SceneChanges;
  /** A state setter: an upload finishes later, and must not undo what was changed meanwhile. */
  onScenes: Dispatch<SetStateAction<SceneChanges>>;
  disabled: boolean;
}

/** The sentences the video will speak, scene by scene, for a teacher to reword, add to and cut before making it. */
export function ScriptEditor({ chapterId, script, edits, onChange, scenes: changes, onScenes, disabled }: ScriptEditorProps) {
  const changed = Object.keys(edits).length + Object.keys(changes.screen).length + Object.keys(changes.lists).length + Object.keys(changes.voice).length;
  const numbers = [...new Set(script.lines.map((line) => line.scene))];
  const about = new Map((script.scenes ?? []).map((scene) => [scene.scene, scene]));

  const setScreen = (key: string, original: string, value: string) =>
    onScenes((now) => {
      const screen = { ...now.screen, [key]: value };
      if (value === original) delete screen[key];
      return { ...now, screen };
    });

  const undo = () => {
    onChange({});
    onScenes((now) => ({ ...now, screen: {}, lists: {}, voice: {} }));
  };

  // A picture uploaded twice is shown once.
  const together = (had: ScenePicture[], more: ScenePicture[]) => [...new Map([...had, ...more].map((p) => [p.ref, p])).values()].slice(0, MAX_SCENE_PICTURES);

  const addPictures = (scene: number, more: ScenePicture[]) =>
    onScenes((now) => ({ ...now, pictures: { ...now.pictures, [scene]: together(now.pictures[scene] ?? [], more) } }));

  const removePicture = (scene: number, ref: string) =>
    onScenes((now) => ({ ...now, pictures: { ...now.pictures, [scene]: (now.pictures[scene] ?? []).filter((p) => p.ref !== ref) } }));

  const toggle = (scene: number) =>
    onScenes({ ...changes, removed: changes.removed.includes(scene) ? changes.removed.filter((n) => n !== scene) : [...changes.removed, scene] });

  const addAfter = (after: number) =>
    onScenes({ ...changes, added: [...changes.added, { key: Math.max(0, ...changes.added.map((s) => s.key)) + 1, after, title: '', text: '' }] });

  const update = (key: number, patch: Partial<AddedScene>) =>
    onScenes({ ...changes, added: changes.added.map((s) => (s.key === key ? { ...s, ...patch } : s)) });

  // A scene's sentences as they stand: its own list once one was added or removed, else the script with the rewording.
  const sentences = (scene: number) =>
    changes.voice[scene] ?? script.lines.filter((line) => line.scene === scene).map((line) => edits[line.text] ?? line.text);

  const setSentences = (scene: number, next: string[]) => onScenes((now) => ({ ...now, voice: { ...now.voice, [scene]: next } }));

  // A list on the screen as it stands, with any rewording of its lines.
  const items = (scene: number, list: string) =>
    changes.lists[`${scene}|${list}`] ??
    (about.get(scene)?.screen ?? [])
      .filter((field) => listOf(field.path) === list)
      .map((field) => changes.screen[`${scene}|${field.path}`] ?? field.text);

  const setItems = (scene: number, list: string, next: string[]) =>
    onScenes((now) => {
      // The whole list replaces the single rewordings inside it.
      const screen = Object.fromEntries(Object.entries(now.screen).filter(([key]) => !key.startsWith(`${scene}|${list}.`)));
      return { ...now, screen, lists: { ...now.lists, [`${scene}|${list}`]: next } };
    });

  const hide = (scene: number, ref: string) =>
    onScenes((now) => ({ ...now, hidden: { ...now.hidden, [scene]: [...(now.hidden[scene] ?? []), ref] } }));

  const unhide = (scene: number) =>
    onScenes((now) => {
      const hidden = { ...now.hidden };
      delete hidden[scene];
      return { ...now, hidden };
    });

  const addedAfter = (after: number) =>
    changes.added
      .filter((s) => s.after === after)
      .map((s) => (
        <NewScene
          key={s.key}
          chapterId={chapterId}
          scene={s}
          // A picture of a new scene is filed under the concept of the scene beside it.
          about={about.get(after || numbers[0])}
          onChange={(patch) => update(s.key, patch)}
          onAddPictures={(more) => onScenes((now) => ({ ...now, added: now.added.map((o) => (o.key === s.key ? { ...o, pictures: together(o.pictures ?? [], more) } : o)) }))}
          onRemovePicture={(ref) => onScenes((now) => ({ ...now, added: now.added.map((o) => (o.key === s.key ? { ...o, pictures: (o.pictures ?? []).filter((p) => p.ref !== ref) } : o)) }))}
          onDelete={() => onScenes({ ...changes, added: changes.added.filter((other) => other.key !== s.key) })}
          disabled={disabled}
        />
      ));

  const addButton = (after: number) => (
    <Button type="button" variant="ghost" size="sm" onClick={() => addAfter(after)} disabled={disabled}>
      <Plus aria-hidden />
      {after === 0 ? 'Add a scene at the start' : `Add a scene after scene ${after}`}
    </Button>
  );

  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm text-muted-foreground">
        Each scene has the text shown on the screen and the words the voice says. Change either, add pictures, remove scenes or add your own, then select Make video. Lines of a list and sentences can be added or removed; an empty heading or question keeps the original.
      </p>
      <p className="text-sm text-muted-foreground">
        A picture you add is saved to your school&apos;s Images library under this standard, subject, chapter, topic and concept. Add only pictures your school may use.
      </p>
      <ol className="max-h-96 space-y-4 overflow-auto rounded-lg border border-border p-3">
        <li>
          {addButton(0)}
          {addedAfter(0)}
        </li>
        {numbers.map((scene) => (
          <li key={scene} className="space-y-2 border-b border-border pb-4 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-foreground">
                Scene {scene}
                {about.get(scene)?.title ? ` · ${about.get(scene)?.title}` : ''}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => toggle(scene)} disabled={disabled}>
                {changes.removed.includes(scene) ? <RotateCcw aria-hidden /> : <Trash2 aria-hidden />}
                {changes.removed.includes(scene) ? 'Put scene back' : 'Remove scene'}
              </Button>
            </div>
            {about.has(scene) && !changes.removed.includes(scene) ? (
              <ScenePictureField
                chapterId={chapterId}
                about={about.get(scene) as SceneAbout}
                pictures={changes.pictures[scene] ?? []}
                onAdd={(more) => addPictures(scene, more)}
                onRemove={(ref) => removePicture(scene, ref)}
                suggestions={(about.get(scene)?.suggested ?? []).flatMap((ref) => (script.pictures?.[ref] && !changes.hidden[scene]?.includes(ref) ? [{ ref, ...script.pictures[ref] }] : []))}
                  onHide={(ref) => hide(scene, ref)}
                  hidden={changes.hidden[scene]?.length ?? 0}
                  onUnhide={() => unhide(scene)}
                disabled={disabled}
              />
            ) : null}
            {changes.removed.includes(scene) ? <p className="text-xs text-muted-foreground">This scene will not be in the video.</p> : null}
            {!changes.removed.includes(scene) && about.get(scene)?.screen?.length ? (
              <fieldset className="space-y-2" disabled={disabled}>
                <legend className="text-xs font-medium text-foreground">Text on the screen</legend>
                {about.get(scene)?.screen?.filter((field) => !listOf(field.path)).map((field) => {
                  const key = `${scene}|${field.path}`;
                  return (
                    <label key={key} className="flex flex-col gap-1 text-xs text-muted-foreground">
                      {field.label}
                      {key in changes.screen ? ' · Changed' : ''}
                      <input
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        value={changes.screen[key] ?? field.text}
                        maxLength={MAX_SCREEN_LENGTH}
                        onChange={(event) => setScreen(key, field.text, event.target.value)}
                      />
                    </label>
                  );
                })}
                {[...new Set((about.get(scene)?.screen ?? []).flatMap((field) => listOf(field.path) ?? []))].map((list) => (
                  <LineList
                    key={list}
                    label={listLabel(about.get(scene)?.screen?.find((field) => listOf(field.path) === list)?.label ?? 'Point')}
                    lines={items(scene, list)}
                    onChange={(next) => setItems(scene, list, next)}
                    max={MAX_LIST_ITEMS}
                    length={MAX_SCREEN_LENGTH}
                  />
                ))}
              </fieldset>
            ) : null}
            {!changes.removed.includes(scene) ? (
              <fieldset className="space-y-2 pt-1" disabled={disabled}>
                <legend className="text-xs font-medium text-foreground">What the voice says</legend>
                <LineList
                  label="Sentence"
                  lines={sentences(scene)}
                  onChange={(next) => setSentences(scene, next)}
                  max={30}
                  length={600}
                  long
                />
              </fieldset>
            ) : null}
            {addedAfter(scene)}
            {addButton(scene)}
          </li>
        ))}
      </ol>
      {changed > 0 ? (
        <Button type="button" variant="outline" onClick={undo} disabled={disabled}>
          <RotateCcw aria-hidden />
          Undo all changes ({changed})
        </Button>
      ) : null}
    </div>
  );
}

const LIST_PATH = /^(params\.(?:points|steps|around|left\.items|right\.items))\.\d+$/;
/** The list a screen field is one line of, when a line can be added to it or removed. */
const listOf = (path: string) => LIST_PATH.exec(path)?.[1] ?? null;
/** "Left Point 2" names the list "Left Point". */
const listLabel = (label: string) => label.replace(/ \d+$/, '');

interface LineListProps {
  label: string;
  lines: string[];
  onChange: (lines: string[]) => void;
  max: number;
  length: number;
  long?: boolean;
}

/** Lines that can be rewritten, added and removed. One line always stays. */
function LineList({ label, lines, onChange, max, length, long }: LineListProps) {
  const field = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
  const set = (index: number, value: string) => onChange(lines.map((line, i) => (i === index ? value : line)));

  return (
    <div className="space-y-2">
      {lines.map((line, index) => (
        <div key={index} className="flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted-foreground">
            {label} {index + 1}
            {long ? (
              <textarea className={`${field} min-h-16`} value={line} maxLength={length} onChange={(event) => set(index, event.target.value)} />
            ) : (
              <input className={field} value={line} maxLength={length} onChange={(event) => set(index, event.target.value)} />
            )}
          </label>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(lines.filter((_, i) => i !== index))} disabled={lines.length <= 1} aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {lines.length < max ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...lines, ''])}>
          <Plus aria-hidden />
          Add {label.toLowerCase()}
        </Button>
      ) : null}
    </div>
  );
}

interface NewSceneProps {
  chapterId: string;
  scene: AddedScene;
  about: SceneAbout | undefined;
  onChange: (patch: Partial<AddedScene>) => void;
  onDelete: () => void;
  onAddPictures: (pictures: ScenePicture[]) => void;
  onRemovePicture: (ref: string) => void;
  disabled: boolean;
}

/** A scene the teacher writes: a heading, a few lines that are shown and spoken, and a picture if wanted. */
function NewScene({ chapterId, scene, about, onChange, onDelete, onAddPictures, onRemovePicture, disabled }: NewSceneProps) {
  const lines = sceneLines(scene.text);
  const tooMuch = lines.length > MAX_SCENE_LINES || lines.some((line) => line.length > MAX_LINE_LENGTH);
  const field = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

  return (
    <div className="my-2 space-y-2 rounded-lg border border-dashed border-input p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-foreground">New scene</span>
        <Button type="button" variant="outline" size="sm" onClick={onDelete} disabled={disabled}>
          <Trash2 aria-hidden />
          Delete new scene
        </Button>
        {about ? (
          <ScenePictureField chapterId={chapterId} about={{ ...about, title: scene.title.trim() || about.title }} pictures={scene.pictures ?? []} onAdd={onAddPictures} onRemove={onRemovePicture} disabled={disabled} />
        ) : null}
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Heading (optional)
        <input className={field} value={scene.title} maxLength={80} disabled={disabled} onChange={(event) => onChange({ title: event.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Text on the screen: one point on each line, up to {MAX_SCENE_LINES}.
        <textarea className={`${field} min-h-24`} value={scene.text} disabled={disabled} onChange={(event) => onChange({ text: event.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        What the voice says (leave empty to read the screen text)
        <textarea className={`${field} min-h-24`} value={scene.say ?? ''} maxLength={600} disabled={disabled} onChange={(event) => onChange({ say: event.target.value })} />
      </label>
      {tooMuch ? (
        <p role="alert" className="text-xs text-destructive">
          Use at most {MAX_SCENE_LINES} lines of {MAX_LINE_LENGTH} characters each.
        </p>
      ) : null}
    </div>
  );
}

interface ScenePictureFieldProps {
  chapterId: string;
  about: SceneAbout;
  pictures: ScenePicture[];
  onAdd: (pictures: ScenePicture[]) => void;
  onRemove: (ref: string) => void;
  /** Pictures the school already has that seem to suit this scene. */
  suggestions?: Array<{ ref: string; title: string; from: string; preview: string }>;
  onHide?: (ref: string) => void;
  /** How many suggestions the teacher has put away for this scene. */
  hidden?: number;
  onUnhide?: () => void;
  disabled: boolean;
}

/** Uploads pictures to the Image Library, filed under the scene's concept, and puts them on the scene. */
function ScenePictureField({ chapterId, about, pictures, onAdd, onRemove, suggestions = [], onHide, hidden = 0, onUnhide, disabled }: ScenePictureFieldProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const room = MAX_SCENE_PICTURES - pictures.length;

  const offered = suggestions.filter((s) => !pictures.some((p) => p.ref === s.ref));

  const uploadOne = async (file: File): Promise<ScenePicture> => {
    const problem = validateImageFile(file);
    if (problem) throw new Error(problem);
    const title = (about.title && about.title !== about.name ? `${about.name} - ${about.title}` : about.name).slice(0, 255);
    // The server fills in the standard and subject from the chapter.
    const result = await ImageLibraryApi.upload(file, {
      title,
      alt_text: title.slice(0, 250),
      license_code: 'own work',
      visibility: 'tenant_private',
      keywords_en: [about.name],
      alignments: [{ chapter_id: Number(chapterId), ...(about.topic_id && { topic_id: about.topic_id }), ...(about.concept_id && { concept_id: about.concept_id }) }],
    });
    if (result.data.status !== 'active') throw new Error(result.message);
    return { ref: `library:${result.data.id}`, preview: URL.createObjectURL(file) };
  };

  const upload = async (files: File[]) => {
    setBusy(true);
    setNote(null);
    setFailed(false);
    try {
      for (const file of files.slice(0, room)) onAdd([await uploadOne(file)]);
      setNote(files.length > room ? `Only ${MAX_SCENE_PICTURES} pictures fit on one scene; the rest were left out.` : 'Saved to the Images library.');
    } catch (cause) {
      setFailed(true);
      setNote(cause instanceof Error ? cause.message : 'The picture could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pictures.map((picture, index) => (
        <span key={picture.ref} className="inline-flex items-center gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file */}
          <img src={picture.preview || undefined} alt={`Picture ${index + 1} for scene ${about.scene}`} className="h-12 w-16 rounded-md border border-border object-contain" />
          <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(picture.ref)} disabled={disabled} aria-label={`Remove picture ${index + 1} from the scene`}>
            <Trash2 aria-hidden />
          </Button>
        </span>
      ))}
      {room > 0 ? (
        <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-1.5 text-sm text-foreground focus-within:ring-3 focus-within:ring-ring/50">
          {busy ? <Spinner /> : <ImagePlus aria-hidden className="size-4" />}
          {pictures.length > 0 ? 'Add another picture' : 'Add picture'}
          <input
            type="file"
            multiple
            accept={IMAGE_MIME_TYPES.join(',')}
            className="sr-only"
            disabled={disabled || busy}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length > 0) void upload(files);
            }}
          />
        </label>
      ) : null}
      {room > 0 && offered.length > 0 ? (
        <div className="flex w-full flex-wrap items-start gap-2">
          <span className="text-xs text-muted-foreground">Suggestions only, not in the video. Select one to use it:</span>
          {offered.map((suggestion) => (
            <span key={suggestion.ref} className="relative inline-flex">
            <button
              type="button"
              onClick={() => onAdd([{ ref: suggestion.ref, preview: suggestion.preview }])}
              disabled={disabled || busy}
              title={suggestion.title}
              aria-label={`Use the picture: ${suggestion.title}`}
              className="flex w-28 flex-col items-center gap-1 rounded-lg border border-border p-1 text-xs text-muted-foreground outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a small preview sent with the script */}
              <img src={suggestion.preview} alt="" className="h-16 w-full object-contain" />
              <span className="w-full truncate">{suggestion.from}</span>
            </button>
            {onHide ? (
              <button
                type="button"
                onClick={() => onHide(suggestion.ref)}
                disabled={disabled}
                aria-label={`Remove this suggestion: ${suggestion.title}`}
                title="Remove this suggestion"
                className="absolute -right-2 -top-2 rounded-full border border-border bg-background p-1 text-muted-foreground outline-none hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <X aria-hidden className="size-3" />
              </button>
            ) : null}
            </span>
          ))}
        </div>
      ) : null}
      {hidden > 0 && onUnhide ? (
        <Button type="button" variant="ghost" size="sm" onClick={onUnhide} disabled={disabled}>
          <RotateCcw aria-hidden />
          Show removed suggestions ({hidden})
        </Button>
      ) : null}
      {note ? <span role={failed ? 'alert' : 'status'} className={failed ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{note}</span> : null}
    </div>
  );
}
