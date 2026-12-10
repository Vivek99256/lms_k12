// Line breaking that never cuts a grapheme cluster. Greedy fill by words; a word wider than the line is cut only at cluster boundaries as a last resort.
// Pure: the ruler is injected (see measure.ts).
import {splitGraphemes} from './graphemes.ts';

export type WidthFn = (text: string) => number;

/** Break one paragraph into lines no wider than `maxWidth` (when physically possible). Spaces at line ends are dropped. */
export function breakParagraph(text: string, maxWidth: number, width: WidthFn): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (!words.length) return [''];
  const lines: string[] = [];
  let cur = '';
  const pushForced = (word: string) => {
    // a single word wider than the line: fill clusters until the next would overflow
    let piece = '';
    for (const g of splitGraphemes(word)) {
      if (piece && width(piece + g) > maxWidth) { lines.push(piece); piece = g; } else piece += g;
    }
    cur = piece;
  };
  for (const w of words) {
    if (!cur) { if (width(w) > maxWidth) pushForced(w); else cur = w; continue; }
    if (width(cur + ' ' + w) <= maxWidth) cur += ' ' + w;
    else { lines.push(cur); cur = ''; if (width(w) > maxWidth) pushForced(w); else cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Break text with explicit newlines into lines. */
export function breakLines(text: string, maxWidth: number, width: WidthFn): string[] {
  return text.split('\n').flatMap((p) => (p.trim() === '' ? [''] : breakParagraph(p, maxWidth, width)));
}
