// Is this machine ready to render? Prints one JSON object: node, the Remotion version, ffmpeg/ffprobe (the ones Remotion ships), the browser,
// and the licence reminder. Exit code 0 only when everything needed is present. Nothing is downloaded here.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const out = {ok: false, node: process.version, problems: []};

try {
  out.remotion = require('remotion/package.json').version;
} catch {
  out.problems.push('Remotion is not installed: run "npm ci" in video-engine.');
}

const platformPkgs = ['@remotion/compositor-win32-x64-msvc', '@remotion/compositor-linux-x64-gnu', '@remotion/compositor-linux-x64-musl', '@remotion/compositor-linux-arm64-gnu', '@remotion/compositor-darwin-x64', '@remotion/compositor-darwin-arm64'];
for (const p of platformPkgs) {
  try {
    const dir = path.dirname(require.resolve(`${p}/package.json`));
    const ext = process.platform === 'win32' ? '.exe' : '';
    out.ffmpeg = path.join(dir, `ffmpeg${ext}`);
    out.ffprobe = path.join(dir, `ffprobe${ext}`);
    out.ffmpegVersion = execFileSync(out.ffmpeg, ['-version'], {encoding: 'utf8'}).split('\n')[0];
    break;
  } catch {
    /* try the next platform package */
  }
}
if (!out.ffmpeg) out.problems.push('Remotion compositor (ffmpeg/ffprobe) not found.');

const envBrowser = process.env.VIDEO_ENGINE_BROWSER;
const shellDir = path.join(root, 'node_modules', '.remotion', 'chrome-headless-shell');
const found = [];
const walk = (dir, depth = 0) => {
  if (depth > 4 || !fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const f = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(f, depth + 1);
    else if (entry.name === 'chrome-headless-shell.exe' || entry.name === 'chrome-headless-shell') found.push(f);
  }
};
walk(shellDir);
out.browser = [envBrowser, ...found].find((c) => c && fs.existsSync(c)) ?? null;
if (!out.browser) out.problems.push('No browser for rendering: run "npx remotion browser ensure" in video-engine, or set VIDEO_ENGINE_BROWSER to a Chrome/Chromium executable.');

// The renderer's own port range (render-guard.mjs): at least one port must be free on IPv4 and IPv6, or no render can start.
{
  const {DEFAULT_PORT, DEFAULT_SPAN, isPortFree} = await import('./render-guard.mjs');
  const from = Number(process.env.VIDEO_ENGINE_PORT || DEFAULT_PORT), span = Number(process.env.VIDEO_ENGINE_PORT_SPAN || DEFAULT_SPAN);
  out.portRange = `${from}-${from + span - 1}`;
  let free = null;
  for (let p = from; p < from + span && free === null; p++) if (await isPortFree(p)) free = p;
  out.freePort = free;
  if (free === null) out.problems.push(`No free port for the video engine in ${out.portRange}: another program uses them all. Set VIDEO_ENGINE_PORT to a free range.`);
}

out.license ='Remotion needs a paid Company License for for-profit organisations with more than 3 employees (https://www.remotion.dev/docs/license).';
out.ok = out.problems.length === 0;
console.log(JSON.stringify(out, null, 2));
process.exit(out.ok ? 0 : 1);
