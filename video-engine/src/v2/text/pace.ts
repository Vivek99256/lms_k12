// Natural pace of handwriting: how long a piece of text takes to write when no narration timing is given. Pure.
import {splitGraphemes} from './graphemes.ts';

const written = (t: string) => splitGraphemes(t).filter((g) => !/^\s+$/.test(g)).length;

/** Milliseconds to write the given lines at `cps` characters per second, plus a short pause per word and per line. */
export function naturalWriteMsText(texts: string[], cps = 7): number {
  const chars = texts.reduce((n, t) => n + written(t), 0);
  const words = texts.reduce((n, t) => n + t.split(/\s+/).filter(Boolean).length, 0);
  return Math.round((chars / Math.max(0.5, cps) + words * 0.1 + texts.length * 0.25) * 1000);
}
