// Safe handling of SVG path data supplied as component parameters: only drawing commands and numbers are accepted, so data can never smuggle in
// anything else, and a rough bounding box lets labels point at a shape by id. Pure; importable by plain Node.

const ALLOWED = /^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-., \t\r\n]*$/;
export const MAX_PATH_LEN = 6000;

/** The path data when it is safe to draw, otherwise null. */
export function safePath(d: unknown): string | null {
  if (typeof d !== 'string') return null;
  const s = d.trim();
  if (!s || s.length > MAX_PATH_LEN || !ALLOWED.test(s) || !/^[Mm]/.test(s)) return null;
  return s;
}

type Seg = {cmd: string; nums: number[]};
function tokenize(d: string): Seg[] | null {
  const segs: Seg[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const nums = (m[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    if (nums.some((n) => !Number.isFinite(n))) return null;
    segs.push({cmd: m[1], nums});
  }
  return segs.length ? segs : null;
}
const ARITY: Record<string, number> = {m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0};

/** Bounding box of the points a path visits (control points included, so it can be slightly larger than the drawn curve). Null for unreadable data. */
export function pathBBox(d: string): {minX: number; minY: number; maxX: number; maxY: number} | null {
  const segs = tokenize(d);
  if (!segs) return null;
  let x = 0, y = 0, sx = 0, sy = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const see = (px: number, py: number) => { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); };
  for (const {cmd, nums} of segs) {
    const lower = cmd.toLowerCase(), rel = cmd === lower, n = ARITY[lower];
    if (lower === 'z') { x = sx; y = sy; see(x, y); continue; }
    for (let i = 0; i + n <= nums.length && n > 0; i += n) {
      const a = nums.slice(i, i + n);
      const ox = rel ? x : 0, oy = rel ? y : 0;
      if (lower === 'h') x = ox + a[0];
      else if (lower === 'v') y = oy + a[0];
      else if (lower === 'a') { x = ox + a[5]; y = oy + a[6]; }
      else {
        for (let k = 0; k + 3 < n; k += 2) see(ox + a[k], oy + a[k + 1]); // control points bound the curve
        x = ox + a[n - 2]; y = oy + a[n - 1];
      }
      see(x, y);
      if (lower === 'm') { sx = x; sy = y; }
    }
  }
  return Number.isFinite(minX) ? {minX, minY, maxX, maxY} : null;
}
