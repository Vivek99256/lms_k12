// Label placement for DOM labels over a 3D view: keep every label inside the panel and apart from the others. Deterministic and continuous in the anchor
// positions (no random search), so labels move smoothly with the camera instead of jumping.
export type LabelIn = {id: string; x: number; y: number; w: number; h: number; /** higher stays put when two collide */ priority?: number};
export type LabelOut = {id: string; x: number; y: number; w: number; h: number};

/** Centre of the label box is (x, y). Highest priority keeps its anchor; each next label moves vertically to the nearest free slot, inside bounds. */
export function placeLabels(items: LabelIn[], bounds: {w: number; h: number}, gap = 8, margin = 8): LabelOut[] {
  const clampBox = (l: LabelOut) => ({...l, x: Math.min(bounds.w - margin - l.w / 2, Math.max(margin + l.w / 2, l.x)), y: Math.min(bounds.h - margin - l.h / 2, Math.max(margin + l.h / 2, l.y))});
  const out = items.map((l) => clampBox({id: l.id, x: l.x, y: l.y, w: l.w, h: l.h}));
  const prio = new Map(items.map((l) => [l.id, l.priority ?? 0]));
  const order = out.map((_, i) => i).sort((a, b) => (prio.get(out[b].id)! - prio.get(out[a].id)!) || (out[a].y - out[b].y) || (a - b));
  // Greedy by priority: each label takes the free vertical position nearest to its anchor, given the labels already placed (interval candidates, so it is exact).
  const placed: LabelOut[] = [];
  for (const idx of order) {
    const l = out[idx];
    const blockers = placed.filter((p) => (p.w + l.w) / 2 + gap - Math.abs(p.x - l.x) > 0);
    const lo = margin + l.h / 2, hi = bounds.h - margin - l.h / 2;
    const free = (y: number) => blockers.every((p) => Math.abs(p.y - y) >= (p.h + l.h) / 2 + gap - 1e-9);
    let best = l.y;
    if (!free(l.y)) {
      const cands = [lo, hi];
      for (const p of blockers) cands.push(p.y - (p.h + l.h) / 2 - gap, p.y + (p.h + l.h) / 2 + gap);
      let bd = Infinity, found = false;
      for (const c of cands) {
        const y = Math.min(hi, Math.max(lo, c));
        if (!free(y)) continue;
        const d = Math.abs(y - l.y);
        if (d < bd - 1e-9 || (Math.abs(d - bd) <= 1e-9 && y < best)) {bd = d; best = y; found = true;}
      }
      if (!found) best = l.y; // no room at all: leave it where the anchor is
    }
    const r = {...l, y: best};
    out[idx] = r;
    placed.push(r);
  }
  return out;
}

/** Rough text box for a label (no DOM measuring: frame-pure). `k` = em width factor (Indic scripts are wider than Latin). */
export function textBox(text: string, fontPx: number, padX = 0.5, padY = 0.3): {w: number; h: number} {
  const indic = /[\u0900-\u097F\u0A80-\u0AFF]/.test(text);
  const k = indic ? 0.72 : 0.6;
  return {w: Math.ceil(text.length * fontPx * k + fontPx * padX * 2), h: Math.ceil(fontPx * (1 + padY * 2))};
}
