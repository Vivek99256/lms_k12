// Neutral description of "things that can be written by hand": positioned text runs and rules. The maths typesetter (maths pack) produces it and the
// whiteboard writer (board pack, text/handwrite.tsx) animates it, so an equation can be typeset or handwritten from the same layout without either
// pack knowing the other. Pure data; erasable TypeScript only.
export type InkFont = 'ui' | 'hand' | 'math';
export type InkItem =
  | {kind: 'text'; text: string; x: number; y: number; size: number; font?: InkFont; weight?: number; italic?: boolean; color?: string; /** display token index this run belongs to (for narration-synced reveal) */ token?: number; /** baseline-left anchor when 'start' (default), centre when 'middle' */ anchor?: 'start' | 'middle'}
  | {kind: 'rule'; x1: number; y1: number; x2: number; y2: number; width: number; color?: string; token?: number};
/** `width`/`height` are the layout's natural box in px at the sizes given; `baseline` is the y of the main text baseline. */
export type InkLayout = {width: number; height: number; baseline: number; items: InkItem[]};
