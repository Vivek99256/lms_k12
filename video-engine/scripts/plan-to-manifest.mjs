// QA tool: turns a stored plan (the JSON of lms_video_projects.plan) into a manifest with ESTIMATED timings and no audio, so the visual
// templates can be looked at before any voice is paid for. Production manifests are written by Laravel from the real audio.
//   node scripts/plan-to-manifest.mjs plan.json manifest.json [--scenes s3,s7,s9] [--captions]
import fs from 'node:fs';

const [planPath, outPath, ...rest] = process.argv.slice(2);
const only = rest.includes('--scenes') ? new Set(rest[rest.indexOf('--scenes') + 1].split(',')) : null;
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
const fps = 30;

const scenes = [];
const cues = [];
let cursor = 0;
for (const s of plan.scenes) {
  if (only && !only.has(s.id)) continue;
  const sentences = s.sentences?.length ? s.sentences : [s.narration];
  const words = sentences.map((t) => t.split(/\s+/).length);
  let t = 0.5;
  const timed = sentences.map((text, i) => {
    const start = Math.round(t * fps);
    t += words[i] / 2.3;
    const end = Math.round(t * fps);
    t += 0.4;
    return {text, startFrame: start, endFrame: end};
  });
  const duration = Math.round((t + 0.6) * fps);
  const beats = (s.visual?.animation_sequence ?? []).map((b) => ({frame: timed[Math.min(timed.length, Math.max(1, b.at_sentence)) - 1].startFrame, action: b.action}));
  scenes.push({
    id: s.id, title: s.title, template: s.visual.template, params: s.visual.params ?? {}, onScreenText: s.on_screen_text ?? [], beats, sentences: timed,
    durationInFrames: duration, audio: null, concepts: (s.concept_ids ?? []).map((id) => plan.concepts?.[id] ?? String(id)),
  });
  for (const x of timed) cues.push({startFrame: cursor + x.startFrame, endFrame: cursor + x.endFrame, text: x.text});
  cursor += duration;
}

const manifest = {fps, width: 1920, height: 1080, meta: {title: plan.title, chapter: plan.title, subject: '', standard: String(plan.level?.grade ?? '')}, captions: rest.includes('--captions'), cues, scenes};
fs.writeFileSync(outPath, JSON.stringify(manifest));
console.log(`${scenes.length} scenes, ${(cursor / fps).toFixed(1)}s`);
