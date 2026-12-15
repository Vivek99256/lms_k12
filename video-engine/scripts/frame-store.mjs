// Persistent frame checkpoints for resumable renders. A frame is "done" only when its file is a complete JPEG of the right size; files are
// written to a temporary name and renamed, so a killed process never leaves a half-written frame under a real name (validation still runs, for
// disk errors and manual damage). Nothing here knows about Remotion, so it is unit-testable.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const frameName = (n) => `f-${String(n).padStart(8, '0')}.jpg`;
export const FRAME_PATTERN = 'f-%08d.jpg';

/** Hash of everything that changes how a frame looks: the manifest, the engine's source, and the job's non-audio assets (pictures). Audio is excluded: it never changes a frame. */
export function computeKey({manifest, root, publicSrc, extra = ''}) {
  const h = crypto.createHash('sha256');
  h.update(JSON.stringify(manifest));
  h.update(extra);
  const walk = (base, dir, skip, skipFile = () => false) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { if (!skip.includes(e.name)) walk(base, f, skip, skipFile); }
      else if (!skipFile(path.relative(base, f).split(path.sep).join('/'), e.name)) { const s = fs.statSync(f); h.update(`${path.relative(base, f)}:${s.size}|`); if (s.size < 2_000_000) h.update(fs.readFileSync(f)); }
    }
  };
  walk(path.join(root, 'src'), path.join(root, 'src'), []);
  h.update(fs.readFileSync(path.join(root, 'package.json')));
  // The job folder also receives this render's OUTPUTS (Laravel writes subtitles, the poster, preserved/ and the MP4 there after a run; a failed
  // encode leaves .part/.rejected files). They must not change the key, or a retry after a failed store would throw every saved frame away.
  const output = (rel, name) => !rel.includes('/') && /^(manifest\.json|poster\.png|subtitles\.(vtt|srt)|.*\.mp4)$/i.test(name) || /\.(part|rejected)\.mp4$/i.test(name) || /\.(log|tmp)$/i.test(name);
  if (publicSrc) walk(publicSrc, publicSrc, ['audio', 'voice', 'frames', 'preserved', 'out'], output);
  return h.digest('hex').slice(0, 16);
}

/** {ok,width,height} for a JPEG file: SOI at the start, EOI at the end, and a readable frame header. */
export function jpegInfo(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    if (size < 1000) return {ok: false};
    const head = Buffer.alloc(Math.min(size, 65536));
    fs.readSync(fd, head, 0, head.length, 0);
    const tail = Buffer.alloc(2);
    fs.readSync(fd, tail, 0, 2, size - 2);
    if (head[0] !== 0xff || head[1] !== 0xd8 || tail[0] !== 0xff || tail[1] !== 0xd9) return {ok: false};
    let i = 2;
    while (i + 9 < head.length) {
      if (head[i] !== 0xff) { i++; continue; }
      const m = head[i + 1];
      if (m === 0xff) { i += 1; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return {ok: true, height: head.readUInt16BE(i + 5), width: head.readUInt16BE(i + 7)};
      i += 2 + head.readUInt16BE(i + 2);
    }
    return {ok: false};
  } catch {
    return {ok: false};
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Valid frame numbers in [0,total); invalid, temporary and out-of-range files are deleted. */
export function scan(dir, total, width, height) {
  const valid = new Set();
  let removed = 0;
  fs.mkdirSync(dir, {recursive: true});
  for (const name of fs.readdirSync(dir)) {
    const m = /^f-(\d{8})\.jpg$/.exec(name);
    const f = path.join(dir, name);
    if (!m) { if (name.endsWith('.tmp')) { fs.rmSync(f, {force: true}); removed++; } continue; }
    const n = Number(m[1]);
    const info = n < total ? jpegInfo(f) : {ok: false};
    if (info.ok && info.width === width && info.height === height) valid.add(n);
    else { fs.rmSync(f, {force: true}); removed++; }
  }
  return {valid, removed};
}

export function writeFrame(dir, n, buffer) {
  const target = path.join(dir, frameName(n));
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, target);
}

/** Missing frames from 0..total-1 given the valid set, in order. */
export function missing(total, valid) {
  const out = [];
  for (let n = 0; n < total; n++) if (!valid.has(n)) out.push(n);
  return out;
}

export function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function readCheckpoint(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'checkpoint.json'), 'utf8')); } catch { return null; }
}

export function writeCheckpoint(dir, data) {
  const f = path.join(dir, 'checkpoint.json');
  fs.writeFileSync(`${f}.tmp`, JSON.stringify({...data, updatedAt: new Date().toISOString()}));
  fs.renameSync(`${f}.tmp`, f);
}

/** Frame folders next to the current one that belong to an older plan or engine: they can never be reused. */
export function removeStale(base, keepKey) {
  if (!fs.existsSync(base)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(base, {withFileTypes: true})) {
    if (e.isDirectory() && /^[0-9a-f]{16}$/.test(e.name) && e.name !== keepKey) { fs.rmSync(path.join(base, e.name), {recursive: true, force: true}); n++; }
  }
  return n;
}
