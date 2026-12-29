import { z } from 'zod';
import { offlineBlob, offlinePostBlob, request } from './api';

/** The short video of one topic or concept: made on the school's server, with no AI. */

const sampleSchema = z.object({
  state: z.enum(['none', 'queued', 'running', 'done', 'failed']),
  percent: z.number(),
  stage: z.string().nullable(),
  message: z.string().nullable(),
  scenes: z.number().nullable(),
  seconds: z.number().nullable(),
  /** The course library row the video was saved to. */
  content_id: z.number().nullable().optional(),
  /** Whether students see the saved video. */
  visible: z.boolean().nullable().optional(),
});

export type SampleStatus = z.infer<typeof sampleSchema>;

const item = z.object({ id: z.number(), name: z.string() });
const choicesSchema = z.object({ topics: z.array(item), concepts: z.array(item.extend({ topic_id: z.number().nullable() })), saved: z.array(z.string()).optional(), drafts: z.array(z.string()).optional() });

export type SampleChoices = z.infer<typeof choicesSchema>;

const scriptSchema = z.object({
  lines: z.array(z.object({ scene: z.number(), text: z.string(), on_screen: z.boolean() })),
  /** What a picture added to a scene is filed under in the Image Library. */
  scenes: z.array(z.object({ scene: z.number(), title: z.string(), name: z.string(), concept_id: z.number().nullable(), topic_id: z.number().nullable(), suggested: z.array(z.string()).optional(), screen: z.array(z.object({ path: z.string(), label: z.string(), text: z.string() })).optional() })).optional(),
  /** Pictures the school already has, by reference, with a small preview of each. */
  pictures: z.record(z.string(), z.object({ title: z.string(), from: z.string(), preview: z.string() })).optional(),
  fingerprint: z.string().optional(),
  /** The changes saved earlier for this script, as this screen wrote them. */
  saved: z.string().nullable().optional(),
});

/** A picture a teacher put on one scene: "library:12", "upload:…" or "figure:…". */
export interface ScenePicture {
  ref: string;
  preview: string;
}

/** A scene a teacher wrote. */
export interface AddedScene {
  key: number;
  /** The script scene it follows; 0 puts it first. */
  after: number;
  title: string;
  /** Shown on the screen, one point on each line. */
  text: string;
  /** What the voice says; when empty it reads the screen text. */
  say?: string;
  pictures?: ScenePicture[];
}

/** What a teacher changed about the scenes, apart from the wording. Numbers are those of the script. */
export interface SceneChanges {
  pictures: Record<number, ScenePicture[]>;
  removed: number[];
  added: AddedScene[];
  /** New screen text by "scene|where it sits". */
  screen: Record<string, string>;
  /** The whole of a screen list that was made longer or shorter, by "scene|where it sits". */
  lists: Record<string, string[]>;
  /** All the sentences of a scene that had one added or removed, by scene. */
  voice: Record<number, string[]>;
  /** Suggested pictures the teacher does not want to see again, by scene. */
  hidden: Record<number, string[]>;
}
export const NO_SCENE_CHANGES: SceneChanges = { pictures: {}, removed: [], added: [], screen: {}, hidden: {}, lists: {}, voice: {} };
/** The most lines one list on the screen can hold. */
export const MAX_LIST_ITEMS = 6;
export const MAX_SCREEN_LENGTH = 200;
export const MAX_SCENE_PICTURES = 3;
export const MAX_SCENE_LINES = 5;
export const MAX_LINE_LENGTH = 160;

export const sceneLines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export type SampleScript = z.infer<typeof scriptSchema>;
export interface SampleChoice {
  type: 'chapter' | 'topic' | 'concept';
  id: number;
}

/** What to do when this topic or concept already has a saved video. */
export type SaveMode = 'update' | 'new';

export type PreviewLanguage = 'en' | 'hi' | 'gu';
export interface VoiceChoice {
  /** Look of the video; empty lets the subject decide. */
  theme: '' | 'light' | 'dark' | 'blackboard' | 'classroom';
  gender: 'female' | 'male';
  model: 'flash' | 'edge';
  speed: number;
}
export const DEFAULT_VOICE: VoiceChoice = { gender: 'female', model: 'flash', speed: 1, theme: '' };

const voiceFields = (voice: VoiceChoice) => ({ voice_gender: voice.gender, voice_model: voice.model, voice_speed: voice.speed, ...(voice.theme ? { theme: voice.theme } : {}) });

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error('The server sent an answer this screen cannot read. Refresh the page.');
  return parsed.data;
}

const path = (chapterId: string) => {
  if (!/^\d+$/.test(chapterId)) throw new Error('Select a saved chapter first.');
  return `chapters/${chapterId}/sample-video`;
};

export const fetchSampleStatus = async (chapterId: string, signal?: AbortSignal) =>
  read(sampleSchema, await request(path(chapterId), "Couldn't check the video", undefined, signal));

export const fetchSampleChoices = async (chapterId: string, signal?: AbortSignal) =>
  read(choicesSchema, await request(`${path(chapterId)}/choices`, "Couldn't load the topics and concepts", undefined, signal));

export const startSample = async (chapterId: string, choice: SampleChoice, confirmed: number[], voice: VoiceChoice = DEFAULT_VOICE, edits: Record<string, string> = {}, save: SaveMode = 'update', scenes: SceneChanges = NO_SCENE_CHANGES) => {
  // An emptied line keeps its original wording.
  const changed = Object.entries(edits).filter(([, to]) => to.trim() !== '').map(([from, to]) => ({ from, to: to.trim() }));
  const pictures = Object.entries(scenes.pictures)
    .filter(([scene]) => !scenes.removed.includes(Number(scene)))
    .flatMap(([scene, chosen]) => chosen.map((picture) => ({ scene: Number(scene), ref: picture.ref })));
  // A scene with nothing written in it is left out.
  const added = scenes.added
    .map((scene) => ({ after: scene.after, title: scene.title.trim(), lines: sceneLines(scene.text), say: (scene.say ?? '').trim(), ...(scene.pictures?.length && { refs: scene.pictures.map((picture) => picture.ref) }) }))
    .filter((scene) => scene.lines.length > 0);
  if (added.some((scene) => scene.lines.length > MAX_SCENE_LINES || scene.lines.some((line) => line.length > MAX_LINE_LENGTH))) {
    throw new Error(`A new scene can have ${MAX_SCENE_LINES} lines of up to ${MAX_LINE_LENGTH} characters each.`);
  }
  // An emptied field keeps its original wording.
  const screen = Object.entries(scenes.screen)
    .filter(([, to]) => to.trim() !== '')
    .map(([key, to]) => {
      const [scene, where] = key.split('|');
      return { scene: Number(scene), path: where, to: to.trim() };
    });
  // Lines left empty are not sent.
  const filled = (values: string[]) => values.map((value) => value.trim()).filter(Boolean);
  const lists = Object.entries(scenes.lists)
    .map(([key, items]) => {
      const [scene, where] = key.split('|');
      return { scene: Number(scene), path: where, items: filled(items) };
    })
    .filter((list) => list.items.length > 0);
  const spoken = Object.entries(scenes.voice)
    .map(([scene, sentences]) => ({ scene: Number(scene), sentences: filled(sentences) }))
    .filter((one) => one.sentences.length > 0);
  return read(sampleSchema, await request(path(chapterId), "Couldn't start the video", { choice_type: choice.type, choice_id: choice.id, confirmed, edits: changed, save, pictures, removed: scenes.removed, added, screen, lists, voice: spoken, ...voiceFields(voice) }));
};

export const fetchSampleScript = async (chapterId: string, choice: SampleChoice, confirmed: number[]) =>
  read(scriptSchema, await request(`${path(chapterId)}/script`, "Couldn't load the script", { choice_type: choice.type, choice_id: choice.id, confirmed }));

const draftSchema = z.object({
  fingerprint: z.string(),
  edits: z.record(z.string(), z.string()),
  pictures: z.record(z.string(), z.array(z.string())),
  removed: z.array(z.number()),
  added: z.array(z.object({ key: z.number(), after: z.number(), title: z.string(), text: z.string(), say: z.string().optional(), pictures: z.array(z.string()).optional() })),
  screen: z.record(z.string(), z.string()),
  hidden: z.record(z.string(), z.array(z.string())).optional(),
  lists: z.record(z.string(), z.array(z.string())).optional(),
  voice: z.record(z.string(), z.array(z.string())).optional(),
});

/** The changes as one text to keep; empty when nothing was changed. Pictures are kept by reference only. */
export function writeDraft(fingerprint: string, edits: Record<string, string>, scenes: SceneChanges): string {
  const pictures = Object.fromEntries(Object.entries(scenes.pictures).filter(([, list]) => list.length > 0).map(([scene, list]) => [scene, list.map((p) => p.ref)]));
  const added = scenes.added.map((scene) => ({ ...scene, pictures: scene.pictures?.map((p) => p.ref) }));
  const nothing = Object.keys(edits).length + Object.keys(pictures).length + scenes.removed.length + added.length + Object.keys(scenes.screen).length + Object.keys(scenes.hidden).length + Object.keys(scenes.lists).length + Object.keys(scenes.voice).length === 0;
  return nothing ? '' : JSON.stringify({ fingerprint, edits, pictures, removed: scenes.removed, added, screen: scenes.screen, hidden: scenes.hidden, lists: scenes.lists, voice: scenes.voice });
}

/** Saved changes put back on a script. When the script has changed since, only the rewording of its sentences still applies. */
export function readDraft(script: SampleScript): { edits: Record<string, string>; scenes: SceneChanges; outdated: boolean } | null {
  if (!script.saved) return null;
  let parsed;
  try {
    parsed = draftSchema.safeParse(JSON.parse(script.saved));
  } catch {
    return null;
  }
  if (!parsed.success) return null;
  const draft = parsed.data;
  if (draft.fingerprint !== script.fingerprint) return { edits: draft.edits, scenes: NO_SCENE_CHANGES, outdated: true };
  const shown = (refs: string[]) => refs.map((ref) => ({ ref, preview: script.pictures?.[ref]?.preview ?? '' }));
  return {
    edits: draft.edits,
    outdated: false,
    scenes: {
      pictures: Object.fromEntries(Object.entries(draft.pictures).map(([scene, refs]) => [Number(scene), shown(refs)])),
      removed: draft.removed,
      added: draft.added.map((scene) => ({ ...scene, pictures: shown(scene.pictures ?? []) })),
      screen: draft.screen,
      hidden: draft.hidden ?? {},
      lists: draft.lists ?? {},
      voice: draft.voice ?? {},
    },
  };
}

export const saveSampleDraft = async (chapterId: string, choice: SampleChoice, draft: string) => {
  await request(`${path(chapterId)}/script`, "Couldn't save the script", { choice_type: choice.type, choice_id: choice.id, draft });
};

export const cancelSample = async (chapterId: string) =>
  read(sampleSchema, await request(`${path(chapterId)}/cancel`, "Couldn't cancel the video", {}));

export const fetchVoicePreview = (chapterId: string, language: PreviewLanguage, voice: VoiceChoice) => {
  path(chapterId);
  return offlinePostBlob(`chapters/${chapterId}/voice-preview`, "Couldn't make the preview", { language, ...voiceFields(voice) });
};

export const setSampleVisible = async (chapterId: string, visible: boolean) =>
  read(sampleSchema, await request(`${path(chapterId)}/visibility`, "Couldn't change who sees the video", { visible }));

export const fetchSampleFile = (chapterId: string, signal?: AbortSignal) => offlineBlob(`${path(chapterId)}/file`, "Couldn't load the video", signal);

const draftPath = (draftId: number) => `drafts/${draftId}/video`;

export const fetchDraftVideoStatus = async (draftId: number, signal?: AbortSignal) =>
  read(sampleSchema, await request(draftPath(draftId), "Couldn't check the video", undefined, signal));

export const startDraftVideo = async (draftId: number, voice: VoiceChoice) =>
  read(sampleSchema, await request(draftPath(draftId), "Couldn't start the video", voiceFields(voice)));

export const cancelDraftVideo = async (draftId: number) =>
  read(sampleSchema, await request(`${draftPath(draftId)}/cancel`, "Couldn't cancel the video", {}));

export const fetchDraftVideoFile = (draftId: number, signal?: AbortSignal) => offlineBlob(`${draftPath(draftId)}/file`, "Couldn't load the video", signal);
