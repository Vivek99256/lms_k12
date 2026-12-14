// Hex colour mixing (sRGB, simple lerp) for tinting 3D materials from the surface palette. Pure.
const parse = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
};
export function mixHex(a: string, b: string, t: number): string {
  const x = parse(a), y = parse(b), k = Math.min(1, Math.max(0, t));
  return '#' + [0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * k).toString(16).padStart(2, '0')).join('');
}
