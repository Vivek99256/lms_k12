import type { BuilderOptions, DraftScene } from './types';

/** Scene list changes, kept free of React so they can be tested. Every function returns a new list. */

export function newSceneId(scenes: DraftScene[], random: () => number = Math.random): string {
  const taken = new Set(scenes.map((scene) => scene.id));
  let id = '';
  do id = `t${Math.floor(random() * 1e9).toString(36)}`;
  while (taken.has(id));
  return id;
}

export function blankScene(scenes: DraftScene[], conceptIds: number[] = [], title = ''): DraftScene {
  return {
    id: newSceneId(scenes), title, description: '', narration: '', subtitle: '', teacher_notes: '', source_note: '', kind: 'explanation', enabled: true,
    duration_seconds: null, visual: { template: 'key_points', params: { heading: title, points: [] } }, concept_ids: conceptIds, asset: null,
    narration_parts: [], origin: 'teacher',
  };
}

/** Adds after the selected scene, or at the end. */
export function insertScene(scenes: DraftScene[], scene: DraftScene, afterId: string | null): DraftScene[] {
  const at = scenes.findIndex((item) => item.id === afterId);
  return at < 0 ? [...scenes, scene] : [...scenes.slice(0, at + 1), scene, ...scenes.slice(at + 1)];
}

export function duplicateScene(scenes: DraftScene[], id: string): { scenes: DraftScene[]; id: string | null } {
  const original = scenes.find((scene) => scene.id === id);
  if (!original) return { scenes, id: null };
  // `copied_from` lets the server keep the sources of an unchanged copy.
  const copy: DraftScene = { ...structuredClone(original), id: newSceneId(scenes), copied_from: original.copied_from ?? original.id };
  return { scenes: insertScene(scenes, copy, id), id: copy.id };
}

export function removeScene(scenes: DraftScene[], id: string): { scenes: DraftScene[]; next: string | null } {
  const at = scenes.findIndex((scene) => scene.id === id);
  if (at < 0) return { scenes, next: id };
  const rest = scenes.filter((scene) => scene.id !== id);
  return { scenes: rest, next: rest[Math.min(at, rest.length - 1)]?.id ?? null };
}

export function moveScene(scenes: DraftScene[], id: string, to: number): DraftScene[] {
  const from = scenes.findIndex((scene) => scene.id === id);
  const target = Math.max(0, Math.min(scenes.length - 1, to));
  if (from < 0 || from === target) return scenes;
  const next = [...scenes];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

export function updateScene(scenes: DraftScene[], id: string, change: Partial<DraftScene>): DraftScene[] {
  return scenes.map((scene) => (scene.id === id ? { ...scene, ...change } : scene));
}

/** The teacher's duration, or an estimate from the number of words, by the script the narration is written in. */
export function sceneSeconds(scene: DraftScene, wordsPerSecond: BuilderOptions['words_per_second']): number {
  if (scene.duration_seconds !== null) return scene.duration_seconds;
  const words = scene.narration.split(/\s+/).filter(Boolean).length;
  const language = /\p{Script=Gujarati}/u.test(scene.narration) ? 'gu' : /\p{Script=Devanagari}/u.test(scene.narration) ? 'hi' : 'en';
  return words / (wordsPerSecond[language] ?? 2.5);
}

export function clock(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function isDirty(title: string, scenes: DraftScene[], savedTitle: string, savedScenes: DraftScene[]): boolean {
  return title !== savedTitle || JSON.stringify(scenes) !== JSON.stringify(savedScenes);
}
