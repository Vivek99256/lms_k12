// Safety rails shared by every renderer (render.mjs, render-science.mjs, render-motion.mjs). Nothing here draws a frame.
//
// PORT  Remotion's file server listens on 127.0.0.1 only, but the browser asks for "localhost", which can resolve to ::1. A dev server
//       started later on [::]:<port> (Next.js on 3000 did exactly this) then answers the render's asset requests with its own pages. So:
//         - every render takes a port from a dedicated range (VIDEO_ENGINE_PORT, default 3410..3449), never Remotion's 3000 default;
//         - a port is RESERVED with a lock file before use, so two renders on this machine never pick the same one (stale locks of dead
//           processes are taken over, locks of live processes are never touched, and no process is ever killed);
//         - the port must be free on 127.0.0.1, 0.0.0.0, ::1 and :: before it is taken;
//         - a SENTINEL file with a random token is served from the render's public folder and read back over http://localhost:<port>
//           while frames are drawn; any other answer means someone else owns the address, the chunk is abandoned and retried elsewhere.
// ASSETS  every scene WAV and every local picture the manifest names is checked before anything renders (a missing WAV used to become
//         silence without a word).
// RETRY   temporary failures (timeouts, dropped connections, a crashed browser, a hijacked port) are retried with a pause; permanent ones are not.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_PORT = 3410;
export const DEFAULT_SPAN = 40;

/** A failure worth retrying. `code` is a short machine word for logs. */
export class TransientError extends Error {
  constructor(message, code = 'TRANSIENT') { super(message); this.code = code; this.transient = true; }
}

/** A failure that a retry cannot fix (bad input, missing file). Carries the process exit code the renderer should use. */
export class PermanentError extends Error {
  constructor(message, exitCode = 2) { super(message); this.exitCode = exitCode; this.permanent = true; }
}

const TRANSIENT_PATTERNS = [
  /timed? ?out/i, /timeout/i, /ECONNRESET/, /ECONNREFUSED/, /EPIPE/, /ETIMEDOUT/, /socket hang up/i, /server sent no data/i,
  /Target closed/i, /Session closed/i, /Protocol error/i, /browser has disconnected/i, /Browser closed/i, /crashed/i, /Navigation failed/i,
  /net::ERR_/, /EADDRINUSE/, /already in use/i, /to be used for the HTTP server, but it is not available/i, /status code of (?:404|5\d\d)/, /Error while downloading/i, /delayRender\(\)/, /EBUSY/, /EAGAIN/, /EMFILE/,
];

/** True when another attempt can reasonably succeed. Explicit Transient/Permanent errors decide for themselves. */
export function isTransient(err) {
  if (!err) return false;
  if (err.permanent) return false;
  if (err.transient) return true;
  const text = String(err.stack ?? err.message ?? err);
  return TRANSIENT_PATTERNS.some((p) => p.test(text));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs `fn(attempt)` up to `attempts` times. Only transient errors are retried, after `delays[i]` ms. `onRetry(err, attempt, waitMs)` is called
 * before each pause (the renderer prints a STAGE line there so the teacher sees "Retrying a temporary error").
 */
export async function withRetry(fn, {attempts = 3, delays = [5000, 15000, 45000], onRetry = () => {}} = {}) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      last = err;
      if (attempt === attempts || !isTransient(err)) throw err;
      const wait = delays[Math.min(attempt - 1, delays.length - 1)];
      await onRetry(err, attempt, wait);
      await sleep(wait);
    }
  }
  throw last;
}

// ---- ports ------------------------------------------------------------------------------------------------------------------------------

/** Resolves true when `host:port` can be bound right now (the probe socket is closed again). An address family the OS lacks counts as free. */
export function canBind(port, host) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.unref();
    s.once('error', (e) => resolve(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL'));
    s.listen({port, host, exclusive: true, ipv6Only: host.includes(':')}, () => s.close(() => resolve(true)));
  });
}

/** Free on every address "localhost" can mean, and on the wildcards a dev server would take. */
export async function isPortFree(port) {
  for (const host of ['127.0.0.1', '0.0.0.0', '::1', '::']) if (!(await canBind(port, host))) return false;
  return true;
}

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

/** Ports this process holds right now (its own lock files must not be "taken over" by a second reservation in the same process). */
const heldHere = new Set();

export const lockDir = () => process.env.VIDEO_ENGINE_PORT_LOCKS || path.join(os.tmpdir(), 'video-engine-ports');

/**
 * Reserves a port for this process: lock file first (atomic create), then the bind probe. Returns {port, release}. Throws PermanentError
 * (exit 5) when the whole range is taken. `skip` lists ports this run must not reuse (a port found hijacked earlier in the same run).
 */
export async function reservePort({preferred = Number(process.env.VIDEO_ENGINE_PORT || DEFAULT_PORT), span = Number(process.env.VIDEO_ENGINE_PORT_SPAN || DEFAULT_SPAN), skip = []} = {}) {
  const dir = lockDir();
  fs.mkdirSync(dir, {recursive: true});
  for (let port = preferred; port < preferred + span; port++) {
    if (skip.includes(port) || heldHere.has(port)) continue;
    const file = path.join(dir, `${port}.lock`);
    let fd = null;
    try {
      fd = fs.openSync(file, 'wx');
    } catch (e) {
      if (e.code !== 'EEXIST') continue;
      // Taken over only when its owner is gone (a killed render); a live owner keeps it.
      let owner = NaN;
      try { owner = Number(JSON.parse(fs.readFileSync(file, 'utf8')).pid); } catch { /* unreadable = half-written by a dying process */ }
      if (alive(owner) && owner !== process.pid) continue;
      try { fs.rmSync(file, {force: true}); fd = fs.openSync(file, 'wx'); } catch { continue; }
    }
    fs.writeSync(fd, JSON.stringify({pid: process.pid, at: new Date().toISOString()}));
    fs.closeSync(fd);
    if (!(await isPortFree(port))) { fs.rmSync(file, {force: true}); continue; }
    heldHere.add(port);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      heldHere.delete(port);
      try { if (Number(JSON.parse(fs.readFileSync(file, 'utf8')).pid) === process.pid) fs.rmSync(file, {force: true}); } catch { /* already gone */ }
    };
    process.once('exit', release);
    return {port, release};
  }
  throw new PermanentError(`PORT_BUSY no free renderer port in ${preferred}-${preferred + span - 1} (set VIDEO_ENGINE_PORT to another range)`, 5);
}

// ---- sentinel ---------------------------------------------------------------------------------------------------------------------------

/** Writes the sentinel into the render's public folder and returns {name, token}. Served at /public/<name> by the render's own server. */
export function writeSentinel(publicDir) {
  const token = crypto.randomBytes(16).toString('hex');
  const name = `.render-sentinel-${process.pid}.txt`;
  fs.writeFileSync(path.join(publicDir, name), token);
  return {name, token};
}

/**
 * Reads the sentinel back the way the browser does (http://localhost:<port>). 'ok' = our server; 'foreign' = something else answered
 * (wrong body, HTML page, other status); 'down' = nobody listening (between chunks this is normal).
 */
export async function probeSentinel(port, sentinel, timeoutMs = 4000) {
  // Both addresses "localhost" can mean: the browser may use either, so a stranger on just one of them is already a hijack.
  let ok = false;
  for (const host of ['127.0.0.1', '[::1]']) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(`http://${host}:${port}/public/${sentinel.name}`, {signal: ac.signal, cache: 'no-store'});
      const body = await res.text();
      if (!(res.ok && body.trim() === sentinel.token)) return 'foreign';
      ok = true;
    } catch {
      /* nobody on this address: Remotion itself listens on 127.0.0.1 only, so ::1 is normally empty */
    } finally {
      clearTimeout(t);
    }
  }
  return ok ? 'ok' : 'down';
}

/**
 * Watches the sentinel while a chunk renders. `onForeign()` fires once, on the first foreign answer. Returns stop(). The check only runs
 * while the chunk is active, so it costs one tiny local request every `everyMs`.
 */
export function watchSentinel(port, sentinel, onForeign, everyMs = Number(process.env.VIDEO_ENGINE_SENTINEL_MS || 10000), onOk = () => {}) {
  let stopped = false, fired = false;
  const tick = async () => {
    if (stopped || fired) return;
    const at = Date.now();
    const state = await probeSentinel(port, sentinel);
    if (stopped) return;
    if (state === 'foreign') { fired = true; onForeign(); } else if (state === 'ok') onOk(at);
  };
  const id = setInterval(tick, everyMs);
  id.unref?.();
  return () => { stopped = true; clearInterval(id); };
}

// ---- assets -----------------------------------------------------------------------------------------------------------------------------

/** Seconds of audio in a PCM/float WAV (RIFF header + data chunk), or null when the file is not a readable WAV. */
export function wavSeconds(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(size, 1 << 16));
    fs.readSync(fd, head, 0, head.length, 0);
    if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') return null;
    let i = 12, byteRate = 0;
    while (i + 8 <= head.length) {
      const id = head.toString('ascii', i, i + 4), len = head.readUInt32LE(i + 4);
      if (id === 'fmt ') byteRate = head.readUInt32LE(i + 16);
      if (id === 'data') {
        if (!byteRate) return null;
        const avail = Math.min(len, size - (i + 8)); // a truncated file holds less than its header claims
        return avail / byteRate;
      }
      i += 8 + len + (len % 2);
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

/** Local picture paths named anywhere in a value (http(s) and data: URLs are not local files). */
function picturePaths(value, out = new Set()) {
  // only folder paths ("images/x.png"): a bare name ("beaker.svg") can be a built-in id, not a file of this job
  if (typeof value === 'string') { if (PICTURE.test(value) && value.includes('/') && !/^(https?:|data:)/i.test(value)) out.add(value.replace(/^\/+/, '')); }
  else if (Array.isArray(value)) for (const v of value) picturePaths(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) picturePaths(v, out);
  return out;
}

/** Last spoken second of a scene, from whichever timing shape the manifest carries (science `spoken` in seconds, hybrid `sentences` in frames). */
function lastWord(scene, fps) {
  let end = 0;
  for (const s of scene.spoken ?? scene.sentences ?? []) {
    end = Math.max(end, Number(s.end ?? 0), Number(s.endFrame ?? 0) / fps, ...((s.words ?? []).map((w) => Number(w.end ?? 0))));
  }
  return end;
}

/**
 * Every scene's audio exists, is a readable WAV and lasts at least to its last spoken word; every local picture exists. Returns the list of
 * problems (empty = ready). `publicDir` is where the manifest's relative paths live.
 */
export function checkAssets(manifest, publicDir) {
  const problems = [];
  for (const s of manifest.scenes ?? []) {
    if (!s.audio) continue;
    const file = path.join(publicDir, s.audio);
    if (!fs.existsSync(file)) { problems.push(`${s.id}: narration audio missing (${s.audio})`); continue; }
    const sec = wavSeconds(file);
    if (sec === null || sec <= 0) { problems.push(`${s.id}: narration audio unreadable (${s.audio})`); continue; }
    const need = lastWord(s, Number(manifest.fps) || 30);
    if (need > 0 && sec + 0.05 < need) problems.push(`${s.id}: narration audio is ${sec.toFixed(2)} s but the words run to ${need.toFixed(2)} s`);
  }
  for (const p of picturePaths(manifest.scenes ?? [])) {
    // a picture that is neither in the job's public folder nor at an absolute path is missing
    if (!fs.existsSync(path.join(publicDir, p)) && !(path.isAbsolute(p) && fs.existsSync(p))) problems.push(`picture missing (${p})`);
  }
  return problems;
}

/** Test-only fault switch (VIDEO_ENGINE_FAULT=name[,name]). Unset in production: every check below is then false. */
export const fault = (name) => String(process.env.VIDEO_ENGINE_FAULT ?? '').split(',').map((s) => s.trim()).includes(name);
/** Numeric test fault (VIDEO_ENGINE_FAULT=crash-after=40): the number, or null. */
export const faultValue = (name) => {
  const hit = String(process.env.VIDEO_ENGINE_FAULT ?? '').split(',').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return hit ? Number(hit.slice(name.length + 1)) : null;
};

/**
 * Removes what killed or timed-out renders left in the temp folder: their private work folders (video-engine-*, science-engine-*,
 * motion-engine-*) and Remotion bundles (remotion-webpack-bundle-*, about 50 MB each). Only folders untouched for `maxAgeHours`
 * (default 24, far beyond the 2 h render timeout) are removed, so a render that is still running never loses its files. Never throws.
 * @returns {{removed: number, bytes: number}}
 */
export function sweepStaleTemp({dir = os.tmpdir(), maxAgeHours = Number(process.env.VIDEO_ENGINE_TEMP_MAX_AGE_HOURS || 24), now = Date.now()} = {}) {
  const pattern = /^(video-engine-(?!ports$)|science-engine-|motion-engine-|remotion-webpack-bundle-)[A-Za-z0-9_-]+$/;
  let removed = 0, bytes = 0;
  let entries = [];
  try { entries = fs.readdirSync(dir, {withFileTypes: true}); } catch { return {removed, bytes}; }
  for (const e of entries) {
    if (!e.isDirectory() || !pattern.test(e.name)) continue;
    const f = path.join(dir, e.name);
    try {
      if (now - fs.statSync(f).mtimeMs < maxAgeHours * 3600_000) continue;
      const size = dirBytes(f);
      fs.rmSync(f, {recursive: true, force: true});
      removed++; bytes += size;
    } catch { /* in use or already gone: the next render tries again */ }
  }
  return {removed, bytes};
}

function dirBytes(d) {
  let n = 0;
  for (const e of fs.readdirSync(d, {withFileTypes: true})) {
    const f = path.join(d, e.name);
    try { n += e.isDirectory() ? dirBytes(f) : fs.statSync(f).size; } catch { /* vanished */ }
  }
  return n;
}
