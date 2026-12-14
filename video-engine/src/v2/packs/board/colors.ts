// Marker colour names shared by the board components. The names are data; the actual colours come from the surface (so dark and paper both work).
import type {Surface} from '../../theme.tsx';

export const COLOR_NAMES = ['ink', 'blue', 'red', 'green', 'teal', 'amber'] as const;
export type ColorName = typeof COLOR_NAMES[number];

export function inkColor(name: string | undefined, s: Surface): string {
  switch (name) {
    case 'blue': return s.markers[1];
    case 'red': return s.markers[2];
    case 'green': return s.markers[3];
    case 'teal': return s.markers[4];
    case 'amber': return s.accents[2].solid;
    default: return s.ink;
  }
}

/** Soft tint of a marker colour, for highlighter fills behind text. */
export function softColor(name: string | undefined, s: Surface): string {
  switch (name) {
    case 'blue': return s.accents[0].soft;
    case 'teal': return s.accents[1].soft;
    case 'amber': return s.accents[2].soft;
    case 'green': return s.accents[3].soft;
    case 'red': return s.accents[4].soft;
    default: return s.faint;
  }
}
