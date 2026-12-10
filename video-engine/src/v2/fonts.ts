// Fonts for the v2 scenes. Faces are served from the bundle's public dir (public/fonts, all SIL OFL: see public/fonts/licences). Science scenes keep
// using lib/fonts.ts untouched; v2 scenes call `useV2Fonts()` (see fonts-react.tsx), which holds each frame until every face below is usable.
export type FontFace = {family: string; file: string; weight: string};
export const V2_FONT_FACES: FontFace[] = [
  {family: 'Inter', file: 'fonts/Inter.ttf', weight: '100 900'},
  {family: 'Caveat', file: 'fonts/Caveat.ttf', weight: '400 700'},
  {family: 'Kalam', file: 'fonts/Kalam-Regular.ttf', weight: '400'},
  {family: 'Noto Sans Devanagari', file: 'fonts/NotoSansDevanagari-VF.ttf', weight: '100 900'},
  {family: 'Noto Sans Gujarati', file: 'fonts/NotoSansGujarati-VF.ttf', weight: '100 900'},
  {family: 'Mukta Vaani', file: 'fonts/MuktaVaani-Regular.ttf', weight: '400'},
];

/** CSS font stacks by role and script. Text in any script falls through to the next family, so a Gujarati word inside an English sentence still renders. */
export const STACKS = {
  ui: 'Inter, "Noto Sans Devanagari", "Noto Sans Gujarati", "Segoe UI", Arial, sans-serif',
  hand: 'Kalam, "Mukta Vaani", Caveat, "Noto Sans Devanagari", "Noto Sans Gujarati", cursive',
  devanagari: '"Noto Sans Devanagari", Inter, sans-serif',
  gujarati: '"Noto Sans Gujarati", Inter, sans-serif',
} as const;
