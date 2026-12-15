// Beam geometry (pure): where a horizontal beam along +x crosses upright cylindrical vessels.
export type BeamSegment = {x0: number; x1: number; scatter: number; vesselId: string};

/** Where a beam at height y, depth z along +x from x0 crosses vertical cylinders (vessels) of inner radius r centred at (cx, cz). */
export function beamSegments(x0: number, xEnd: number, z: number, vessels: {id: string; cx: number; cz: number; r: number; scatter: number; yTop: number; yBot: number}[], y: number): BeamSegment[] {
  const out: BeamSegment[] = [];
  for (const v of vessels) {
    const dz = z - v.cz;
    if (Math.abs(dz) >= v.r || y > v.yTop || y < v.yBot) continue;
    const h = Math.sqrt(v.r * v.r - dz * dz);
    const a = Math.max(x0, v.cx - h), b = Math.min(xEnd, v.cx + h);
    if (b > a) out.push({x0: a, x1: b, scatter: v.scatter, vesselId: v.id});
  }
  return out.sort((p, q) => p.x0 - q.x0);
}
