// Spike palette: a dark slate "classroom board" + warm ink on paper. Concept-led, flat, no cards.
export const BOARD = {
  bg: '#14302B', bgDeep: '#0E231F', chalk: '#F4F1E8', dim: '#8FB0A6', grid: 'rgba(244,241,232,0.06)',
  yellow: '#FFD45E', mint: '#6FE3B5', coral: '#FF8C73', sky: '#8CCBFF', pink: '#FFA6D5',
};
export const PAPER = {bg: '#F6F1E7', ink: '#1B1F3B', soft: '#4A4F73', indigo: '#3B4CCA', teal: '#1F9D8F', amber: '#F2A33A', red: '#D6453D', green: '#2E9E5B', grey: '#8D90A8'};
export const FONT_SANS = 'Inter, "Segoe UI", Arial, sans-serif';
export const FONT_HAND = 'Caveat, cursive';
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const prog = (f: number, s: number, d: number) => clamp((f - s) / Math.max(1, d));
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeBack = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
