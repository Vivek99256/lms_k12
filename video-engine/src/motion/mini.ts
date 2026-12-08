// Which small teaching picture suits a piece of text (pure, no drawing). Kept apart from MiniDemo.tsx so derive.ts and its tests stay free of React.
export type MiniKind = 'trip' | 'circle' | 'origin' | 'compare' | 'vectors' | 'equation' | 'fall' | 'graph';

/** Which picture suits these words, or null when none does (then no card is drawn rather than a wrong one). */
export function miniKindFor(text: string): MiniKind | null {
  const t = text.toLowerCase();
  if (/\b(circle|circular|circumference|orbit)\b/.test(t)) return 'circle';
  if (/\b(free fall|falling|gravity|dropped)\b/.test(t)) return 'fall';
  if (/\b(shortest path|distance (?:versus|vs\.?|and|or) displacement)\b/.test(t)) return 'compare';
  if (/\b(returns?|returned|back to (?:the )?(?:start|origin)|there and back|round trip|comes? back)\b/.test(t)) return 'trip';
  if (/\b(reference point|origin|position)\b/.test(t)) return 'origin';
  if (/\b(equations?|formula|kinematic)\b/.test(t)) return 'equation';
  if (/\b(velocity|acceleration|vectors?)\b/.test(t)) return 'vectors';
  if (/\b(graph|slope|plot)\b/.test(t)) return 'graph';
  return null;
}
