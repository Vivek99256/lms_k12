// Helpers for the v2 preview scripts: turn a small fixture (a SceneV2 plus narration lines with seconds) into a manifest the ChapterVideo composition
// renders, with display-token times synthesised from the text (preview only: in production the voice engine measures them).
const FPS = 30;
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('und', {granularity: 'grapheme'}) : null;
const glen = (s) => (seg ? [...seg.segment(s)].length : [...s].length);

/** Whitespace tokens of a sentence with start/end seconds spread over [start, end] in proportion to their length (grapheme clusters). */
export function synthTokens(text, start, end) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const w = words.map((x) => Math.max(1, glen(x)));
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  return words.map((t, i) => { const s = start + ((end - start) * acc) / total; acc += w[i]; return {i, text: t, start: +s.toFixed(3), end: +(start + ((end - start) * acc) / total).toFixed(3)}; });
}

export function fixtureToManifest(fx, {fps = FPS, width = 1920, height = 1080} = {}) {
  const sentences = fx.narration.map((n) => {
    const tokens = synthTokens(n.text, n.start, n.end);
    const cues = (n.cues ?? []).map((c) => ({id: c.id, tokenIndex: c.tokenIndex, time: tokens[Math.min(tokens.length - 1, c.tokenIndex ?? 0)].start}));
    return {text: n.text, startFrame: Math.round(n.start * fps), endFrame: Math.round(n.end * fps), tokens, cues};
  });
  const last = fx.narration[fx.narration.length - 1];
  const durationInFrames = Math.round(((last ? last.end : 2) + (fx.tailSeconds ?? 1.5)) * fps);
  return {
    fps, width, height, captions: true, cues: [], captionStyle: fx.captionStyle, visualSpeed: fx.visualSpeed,
    meta: {title: 'v2 preview', chapter: 'v2 preview', subject: '', standard: ''},
    scenes: [{id: 'v2-preview', title: fx.about ?? 'v2 preview', template: 'scene_v2', params: fx.scene, onScreenText: [], beats: [], sentences, durationInFrames, audio: null, concepts: []}],
  };
}
