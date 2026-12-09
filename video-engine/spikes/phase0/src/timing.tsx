import React, {createContext, useContext} from 'react';
import {useCurrentFrame} from 'remotion';

// One timing model for every scene, shaped like the manifest: `beats` are authored visual actions, `sentences`/`words` are the real voice timing.
export type Beat = {frame: number; action: string};
export type Sentence = {id: string; text: string; startFrame: number; endFrame: number};
/** A spoken word. `marker` is an id the script author put on the word ("answer", "think_end"); the visual hooks onto it instead of a fixed frame. */
export type Word = {text: string; startFrame: number; endFrame: number; marker?: string};
export type Timing = {beats: Beat[]; sentences: Sentence[]; words: Word[]};

const Ctx = createContext<Timing>({beats: [], sentences: [], words: []});
export const TimingProvider: React.FC<{timing: Timing; children: React.ReactNode}> = ({timing, children}) => <Ctx.Provider value={timing}>{children}</Ctx.Provider>;

/** Start frame of the first beat with this action (Infinity when the plan has none: the element never appears). */
export function useBeat(action: string): number {
  const {beats} = useContext(Ctx);
  return beats.find((b) => b.action === action)?.frame ?? Infinity;
}
/**
 * The frame at which the word carrying `markerId` is spoken, or null when no voice timing exists (silent/preview render).
 * Use as `useCue('answer') ?? useBeat('reveal')`: audio timing wins, the authored beat is the fallback.
 */
export function useCue(markerId: string): number | null {
  const {words} = useContext(Ctx);
  const w = words.find((x) => x.marker === markerId);
  return w ? w.startFrame : null;
}
/** The sentence being spoken at this frame (for captions), or null between sentences. */
export function useActiveSentence(): Sentence | null {
  const frame = useCurrentFrame();
  const {sentences} = useContext(Ctx);
  return sentences.find((s) => frame >= s.startFrame && frame < s.endFrame) ?? null;
}
/** Beat frame, overridden by a marker word when the audio has one. */
export function useBeatOrCue(action: string, markerId?: string): number {
  const b = useBeat(action);
  const c = useCue(markerId ?? action);
  return c ?? b;
}
