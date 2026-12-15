// MP4 from saved frames + scene audio, and the check that the result is whole. Shared by render.mjs and render-science.mjs (moved here from
// render.mjs unchanged; quality settings are parameters so each style keeps its own: Hybrid/Cinematic crf 20, Science crf 18).
import {execFile, spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {FRAME_PATTERN} from './frame-store.mjs';
import {fault} from './render-guard.mjs';

const PLATFORMS = ['@remotion/compositor-win32-x64-msvc', '@remotion/compositor-linux-x64-gnu', '@remotion/compositor-linux-x64-musl', '@remotion/compositor-linux-arm64-gnu', '@remotion/compositor-darwin-x64', '@remotion/compositor-darwin-arm64'];

/** The ffmpeg / ffprobe Remotion ships (free, local; no system install needed). */
export function findTool(root, name = 'ffmpeg') {
  for (const p of PLATFORMS) {
    const f = path.join(root, 'node_modules', p, process.platform === 'win32' ? `${name}.exe` : name);
    if (fs.existsSync(f)) return f;
  }
  throw new Error(`The video engine ${name} was not found.`);
}

/**
 * Encodes the MP4 from the saved frames. The audio is each scene's WAV starting at its scene's first frame and padded/trimmed to the scene
 * length (exactly what <Audio> inside the scene's <Sequence> plays), so picture and sound stay locked. Writes <out>.part.mp4 and renames it
 * only when ffmpeg succeeded, so a failed encode never leaves a broken file under the real name (and never touches an older good one).
 */
export function encode({ffmpeg, framesDir, total, fps, manifest, publicDir, out, onProgress = () => {}, crf = 20, preset = 'medium', audioBitrate = '192k'}) {
  const inputs = ['-framerate', String(fps), '-start_number', '0', '-i', path.join(framesDir, FRAME_PATTERN)];
  const filters = [];
  manifest.scenes.forEach((s, i) => {
    const dur = (s.durationInFrames / fps).toFixed(6);
    const file = s.audio ? path.join(publicDir, s.audio) : null;
    if (file && fs.existsSync(file)) {
      inputs.push('-i', file);
      filters.push(`[${i + 1}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${dur},atrim=end=${dur},asetpts=N/SR/TB[a${i}]`);
    } else {
      // only scenes WITHOUT narration get here: a named but missing WAV is stopped earlier by checkAssets
      inputs.push('-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=48000:cl=stereo');
      filters.push(`[${i + 1}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
    }
  });
  filters.push(`${manifest.scenes.map((_, i) => `[a${i}]`).join('')}concat=n=${manifest.scenes.length}:v=0:a=1[aout]`);
  const part = `${out}.part.mp4`;
  const argv = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', ...inputs,
    '-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[aout]',
    '-frames:v', String(total), '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-c:a', 'aac', '-b:a', audioBitrate, '-movflags', '+faststart', part];
  if (fault('ffmpeg-fail')) argv.splice(argv.indexOf('-c:v'), 2, '-c:v', 'no_such_encoder');
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, argv, {stdio: ['ignore', 'pipe', 'pipe']});
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => { const m = /frame=(\d+)/.exec(String(d)); if (m) onProgress(Math.min(1, Number(m[1]) / total)); });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) { fs.rmSync(part, {force: true}); return reject(new Error(`ffmpeg failed: ${err.trim().split('\n').pop()}`)); }
      fs.renameSync(part, out);
      resolve();
    });
  });
}

/**
 * The finished file must hold every frame and the whole soundtrack, both starting at 0. Returns the problems found (empty = good).
 * Reads only the container headers (ffprobe), so it is quick even for a 270 MB file.
 */
export function verifyMp4({ffprobe, file, total, fps, width, height}) {
  return new Promise((resolve) => {
    execFile(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,nb_frames,start_time,duration', '-of', 'json', file], {maxBuffer: 1 << 20}, (e, stdout) => {
      if (e) return resolve([`ffprobe could not read the video (${String(e.message).split('\n')[0]})`]);
      let streams = [];
      try { streams = JSON.parse(stdout).streams ?? []; } catch { return resolve(['ffprobe output unreadable']); }
      const v = streams.find((s) => s.codec_type === 'video'), a = streams.find((s) => s.codec_type === 'audio');
      const problems = [];
      const want = total / fps;
      if (!v) problems.push('no video stream');
      else {
        if (Number(v.width) !== width || Number(v.height) !== height) problems.push(`video is ${v.width}x${v.height}, expected ${width}x${height}`);
        if (v.nb_frames !== undefined && Number(v.nb_frames) !== total) problems.push(`video has ${v.nb_frames} frames, expected ${total}`);
        if (Math.abs(Number(v.start_time ?? 0)) > 0.001) problems.push(`video starts at ${v.start_time}`);
      }
      if (!a) problems.push('no audio stream');
      else {
        if (Math.abs(Number(a.start_time ?? 0)) > 0.001) problems.push(`audio starts at ${a.start_time}`);
        if (Math.abs(Number(a.duration) - want) > 0.1) problems.push(`audio lasts ${Number(a.duration).toFixed(2)} s, expected ${want.toFixed(2)} s`);
      }
      resolve(problems);
    });
  });
}
