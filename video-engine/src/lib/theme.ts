// One visual identity for every chapter video: warm paper, deep ink, indigo/teal/amber accents. Flat surfaces, no gradients on UI chrome.
// Palette and layout contract carried over from the chapter-video proof of concept.
export const C = {
  paper: '#F6F1E7',
  paperDeep: '#ECE4D2',
  ink: '#1B1F3B',
  inkSoft: '#4A4F73',
  indigo: '#3B4CCA',
  indigoSoft: '#DDE1F8',
  teal: '#1F9D8F',
  tealSoft: '#D2EFEA',
  amber: '#F2A33A',
  amberSoft: '#FBE7C6',
  red: '#D6453D',
  redSoft: '#F8D9D6',
  green: '#2E9E5B',
  greenSoft: '#D6EFDF',
  grey: '#8D90A8',
  white: '#FFFFFF',
  night: '#101433',
} as const;

export const FONT_SANS = 'Inter, "Segoe UI", Arial, sans-serif';
export const FONT_HAND = 'Caveat, "Comic Sans MS", cursive';

// Art lives inside SAFE; the scene heading is above it and the subtitles below it.
export const W = 1920;
export const H = 1080;
export const SAFE = {x: 96, y: 170, w: 1728, h: 700} as const; // y 170..870
export const CAPTION_Y = 905;

/** A cycle of accent colours, used for the n-th item of any list so neighbouring items are distinguishable. */
export const ACCENTS = [
  {solid: C.indigo, soft: C.indigoSoft},
  {solid: C.teal, soft: C.tealSoft},
  {solid: C.amber, soft: C.amberSoft},
  {solid: C.green, soft: C.greenSoft},
  {solid: C.red, soft: C.redSoft},
] as const;
export const accent = (i: number) => ACCENTS[i % ACCENTS.length];
