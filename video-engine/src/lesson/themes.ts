// The looks of an offline lesson video. One theme holds for a whole video, so it stays consistent. Flat colours only.
export type ThemeName = 'light' | 'dark' | 'blackboard' | 'classroom';

export type Theme = {
  bg: string;
  surface: string;
  ink: string;
  soft: string;
  line: string;
  accents: [string, string, string];
  good: string;
  bad: string;
  /** Highlighter drawn behind a key word. */
  mark: string;
  heading: string;
  body: string;
};

// The Indic fonts follow the Latin ones, so a mixed line draws every script.
const SANS = 'Inter, LessonGujarati, LessonDevanagari, "Segoe UI", sans-serif';
const CHALK = 'LessonKalam, LessonGujarati, LessonDevanagari, "Segoe UI", sans-serif';

export const THEMES: Record<ThemeName, Theme> = {
  light: {bg: '#FAF8F3', surface: '#FFFFFF', ink: '#182033', soft: '#5B6478', line: '#DED8CB', accents: ['#3346C8', '#0F8B7E', '#C4690B'], good: '#1E8E4E', bad: '#C93A32', mark: '#FFE08A', heading: SANS, body: SANS},
  dark: {bg: '#10142B', surface: '#1B2142', ink: '#F4F5FB', soft: '#A9B0D0', line: '#333A66', accents: ['#8FA0FF', '#4FD6C4', '#FFB454'], good: '#57D68D', bad: '#FF7A70', mark: '#4C3F8F', heading: SANS, body: SANS},
  blackboard: {bg: '#1F3A32', surface: '#27473D', ink: '#F3F1E4', soft: '#B9C9BE', line: '#557267', accents: ['#FFE27A', '#9FD8FF', '#FFB0A0'], good: '#A8EE9C', bad: '#FF9B8E', mark: '#4F6B3A', heading: CHALK, body: CHALK},
  classroom: {bg: '#EAF2F4', surface: '#FFFFFF', ink: '#0F2A3A', soft: '#4C6675', line: '#C3D8DE', accents: ['#0B6E99', '#B4470E', '#5B3FA8'], good: '#17804A', bad: '#B8322B', mark: '#FFD9A8', heading: SANS, body: SANS},
};
