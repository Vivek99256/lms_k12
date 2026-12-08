// "Motion along a line": reads the legs of a journey (Run 100 m to Point A, Return 60 m to Point B) from the plan's own setup steps and turns them into a
// continuous, frame-exact path. Nothing here knows a chapter: any scene whose steps name distances and movement words gets a real demonstration;
// any other scene returns null and keeps its catalogue layout. Pure functions of the frame (no clocks, no randomness).

export type Leg = {meters: number; dir: 1 | -1; from: number; to: number; text: string};
export type LinePoint = {name: string; pos: number};
export type LineMotion = {legs: Leg[]; points: LinePoint[]; distance: number; displacement: number; unit: string; min: number; max: number};

const NUM = /(\d+(?:[.,]\d+)?)\s*(km|kilomet(?:re|er)s?|m|met(?:re|er)s?)\b/i;
const MOVE = /\b(run|ran|runs|running|walk|walks|walking|jog|move|moves|moving|travel|travels|go|goes|drive|drives|cycle|cycles|ride|rides|swim|swims|roll|rolls|slide|slides|return|returns|back)\b/i;
const BACK = /\b(return|returns|back|backward|backwards|reverse|opposite|towards the start|toward the start|west|left)\b/i;
const POINT = /\b(?:point|position|mark|station|spot)\s+([A-Z])\b/g;

/** The journey described by the setup steps, or null when the steps are not a journey along a line. */
export function deriveLineMotion(setup: string[]): LineMotion | null {
  const named: string[] = [];
  for (const s of setup) for (const m of s.matchAll(POINT)) if (!named.includes(m[1])) named.push(m[1]);
  const legs: Leg[] = [];
  let pos = 0, unit = 'm';
  for (const s of setup) {
    const n = NUM.exec(s);
    if (!n || !MOVE.test(s)) continue;
    const km = /^k/i.test(n[2]);
    if (legs.length === 0) unit = km ? 'km' : 'm';
    else if ((unit === 'km') !== km) return null; // mixed units: leave it to the catalogue layout
    const meters = Number(n[1].replace(',', '.'));
    if (!(meters > 0)) continue;
    const dir: 1 | -1 = BACK.test(s) ? -1 : 1;
    legs.push({meters, dir, from: pos, to: pos + dir * meters, text: s});
    pos += dir * meters;
  }
  if (legs.length === 0 || legs.length > 5) return null;
  const letters = 'OABCDEFGH'.split('');
  const names = [...named];
  for (const l of letters) { if (names.length >= legs.length + 1) break; if (!names.includes(l)) names.push(l); }
  const points: LinePoint[] = [{name: names[0], pos: 0}, ...legs.map((l, i) => ({name: names[i + 1], pos: l.to}))];
  const positions = points.map((p) => p.pos);
  return {
    legs, points, unit, min: Math.min(...positions), max: Math.max(...positions),
    distance: legs.reduce((a, l) => a + l.meters, 0), displacement: Math.abs(pos),
  };
}

export type PathSample = {x: number; travelled: number; speed: number; face: number; leg: number; moving: boolean};

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Position along a leg (0..1) at progress p: speed ramps up, cruises, and ramps down to a stop, so the mover never starts or halts in a single frame. */
export function legEase(p: number, ramp = 0.2): number {
  const q = Math.min(1, Math.max(0, p));
  const v = 1 / (1 - ramp);
  if (q < ramp) return (v * q * q) / (2 * ramp);
  if (q < 1 - ramp) return v * (ramp / 2 + (q - ramp));
  return 1 - (v * (1 - q) * (1 - q)) / (2 * ramp);
}

/**
 * Where the mover is at `frame`, running the legs between frames `start` and `end` with a short pause at every turn.
 * `speed` is in metres per frame (always >= 0), `face` is -1..1 (it passes smoothly through 0 while the mover turns), `travelled` is the odometer.
 */
export function samplePath(m: LineMotion, frame: number, start: number, end: number, turn = 12): PathSample {
  const gaps = (m.legs.length - 1) * turn;
  const run = Math.max(1, end - start - gaps);
  const total = m.distance;
  let t0 = start, travelled = 0;
  let x = 0, leg = 0, moving = false, face: number = m.legs[0].dir;
  for (let i = 0; i < m.legs.length; i++) {
    const L = m.legs[i];
    const dur = Math.max(1, (run * L.meters) / total);
    const t1 = t0 + dur;
    face = L.dir;
    if (frame <= t0) { x = L.from; leg = i; break; }
    if (frame < t1) {
      const p = (frame - t0) / dur;
      // Speed ramps up, cruises, and brakes to a stop at the end of the leg.
      const e = legEase(p);
      x = L.from + L.dir * L.meters * e; travelled += L.meters * e; leg = i; moving = true;
      break;
    }
    x = L.to; travelled += L.meters; leg = i;
    const next = m.legs[i + 1];
    if (next) {
      const t2 = t1 + turn;
      if (frame < t2) {
        // The turn: the mover stands still and swings round (face passes through 0 in the middle of the pause).
        const q = Math.min(1, Math.max(0, (frame - t1) / Math.max(1, turn)));
        face = L.dir + (next.dir - L.dir) * (L.dir === next.dir ? 0 : smooth(q));
        break;
      }
      t0 = t2;
    } else {
      face = L.dir;
    }
  }
  const x2 = frame >= end ? m.legs[m.legs.length - 1].to : x;
  // Speed from the position function itself, so the pose can never disagree with the motion.
  const ahead = frame < end ? samplePosition(m, frame + 1, start, end, turn) : x2;
  const behind = frame > start ? samplePosition(m, frame - 1, start, end, turn) : x2;
  const speed = Math.abs(ahead - behind) / 2;
  return {x: frame >= end ? x2 : x, travelled: frame >= end ? total : travelled, speed, face: frame >= end ? m.legs[m.legs.length - 1].dir : face, leg, moving: moving && speed > 1e-6};
}

function samplePosition(m: LineMotion, frame: number, start: number, end: number, turn: number): number {
  const gaps = (m.legs.length - 1) * turn;
  const run = Math.max(1, end - start - gaps);
  let t0 = start;
  for (let i = 0; i < m.legs.length; i++) {
    const L = m.legs[i];
    const dur = Math.max(1, (run * L.meters) / m.distance);
    if (frame <= t0) return L.from;
    if (frame < t0 + dur) { const p = (frame - t0) / dur; return L.from + L.dir * L.meters * legEase(p); }
    t0 += dur + (i < m.legs.length - 1 ? turn : 0);
  }
  return m.legs[m.legs.length - 1].to;
}

/** When each step of the demonstration happens: taken from the plan's own animation beats (each is tied to the sentence being spoken). */
export type Stages = {intro: number; run: number; runEnd: number; path: number; displacement: number; label: number; conclusion: number};
export function stagesFrom(beats: number[], duration: number): Stages {
  const n = beats.length;
  const fallback = [0.04, 0.16, 0.38, 0.52, 0.68, 0.84].map((f) => Math.round(duration * f));
  const at = (k: number) => (n > k ? beats[k] : fallback[k]);
  if (n < 5) {
    return {intro: fallback[0], run: fallback[1], runEnd: fallback[2], path: fallback[2], displacement: fallback[3], label: fallback[4], conclusion: fallback[5]};
  }
  // The run ends where the next beat (the path highlight) begins.
  return {intro: at(0), run: at(1), runEnd: Math.max(at(1) + 30, at(2) - 12), path: at(2), displacement: at(3), label: at(4), conclusion: Math.min(duration - 30, at(5))};
}

/** Frame at which the mover is at the end of each leg (arrival at point i+1) and when it leaves the origin. */
export function legTimes(m: LineMotion, start: number, end: number, turn = 12): {depart: number; arrive: number}[] {
  const run = Math.max(1, end - start - (m.legs.length - 1) * turn);
  let t = start;
  return m.legs.map((L, i) => {
    const dur = Math.max(1, (run * L.meters) / m.distance);
    const out = {depart: t, arrive: t + dur};
    t += dur + (i < m.legs.length - 1 ? turn : 0);
    return out;
  });
}

/** A readable tick step (1, 2, 5, 10, 20, 25, 50, 100 ...) giving at most `max` labels across `span`. */
export function tickStep(span: number, max = 11): number {
  for (const base of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]) if (span / base <= max) return base;
  return Math.ceil(span / max);
}
