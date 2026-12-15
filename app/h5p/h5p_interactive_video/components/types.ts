import type { H5pVideoInteraction } from '../../data/h5p';

/** The slice of a stored interaction the player needs (also built from unsaved authoring rows). */
export type PlayerInteraction = Pick<
  H5pVideoInteraction,
  'time' | 'interaction_type' | 'question' | 'options' | 'correct_answer'
> & { id?: number | null };

export interface InteractiveVideoPlayerHandle {
  getCurrentTime: () => number;
  getDuration: () => number;
  seek: (seconds: number) => void;
  pause: () => void;
  /** Jump to an interaction and open it (assessment mode may refuse). */
  goToInteraction: (index: number) => void;
}

export interface AuthoringHooks {
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  /** Called while a marker is dragged along the timeline. */
  onMove: (index: number, seconds: number) => void;
  /** Called once when a drag finishes (not for a plain click). */
  onMoveEnd?: () => void;
}
