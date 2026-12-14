// Path and file safety for the job interface. No remote input, no overwriting by accident, no escaping the allowed roots.
import fs from 'node:fs';
import path from 'node:path';
import { JobError } from './errors.mjs';

// Any URL scheme (web, file, data, s3 ...) is refused; a drive letter "C:\" has one letter and is not matched.
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:(\/\/|[^\\/])/;

export function refuseRemote(p) {
  if (typeof p !== 'string' || !p) throw new JobError('invalid_args', 'A path is required.');
  if (SCHEME.test(p)) throw new JobError('remote_input_refused', 'Only local file paths are accepted; URLs are never fetched.');
  if (p.includes('\0')) throw new JobError('invalid_args', 'The path contains an invalid character.');
}

const within = (root, p) => { const r = path.relative(root, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

/** Resolves symlinks, then checks the real location is inside one of the roots (when roots are configured). */
export function assertAllowed(realPath, roots) {
  if (!roots?.length) return;
  const ok = roots.some((root) => { let rr; try { rr = fs.realpathSync(root); } catch { rr = path.resolve(root); } return within(rr, realPath); });
  if (!ok) throw new JobError('path_not_allowed', 'The path is outside the directories this engine may use.');
}

/** An input file: a regular file, readable, inside the allowed roots, within the size limit. Returns the real path and size. */
export function checkInput(p, { roots, maxBytes }) {
  refuseRemote(p);
  const abs = path.resolve(p);
  let real, st;
  try { real = fs.realpathSync(abs); st = fs.statSync(real); } catch (e) { throw new JobError(e?.code === 'ENOENT' ? 'input_not_found' : 'input_unreadable', e?.code === 'ENOENT' ? 'The input file does not exist.' : 'The input file cannot be read.'); }
  if (!st.isFile()) throw new JobError('input_not_file', 'The input path is not a regular file.');
  assertAllowed(real, roots);
  if (st.size === 0) throw new JobError('empty_file', 'The file is empty.');
  if (maxBytes && st.size > maxBytes) throw new JobError('file_too_large', `The file is larger than the ${maxBytes} byte limit.`);
  return { real, size: st.size };
}

/** An output file: its folder must exist and be allowed; the file itself must not exist unless overwriting is requested. */
export function checkOutput(p, { roots, overwrite, ext, label }) {
  refuseRemote(p);
  const abs = path.resolve(p);
  if (path.extname(abs).toLowerCase() !== ext) throw new JobError('output_path_invalid', `The ${label} output path must end in ${ext}.`);
  let dir;
  try { dir = fs.realpathSync(path.dirname(abs)); if (!fs.statSync(dir).isDirectory()) throw new Error('x'); } catch { throw new JobError('output_path_invalid', `The ${label} output folder does not exist.`); }
  assertAllowed(dir, roots);
  const target = path.join(dir, path.basename(abs));
  let exists = false; try { const l = fs.lstatSync(target); exists = true; if (l.isSymbolicLink() || l.isDirectory()) throw new JobError('output_path_invalid', `The ${label} output path is a link or a folder.`); } catch (e) { if (e instanceof JobError) throw e; }
  if (exists && !overwrite) throw new JobError('output_exists', `The ${label} output file already exists; it is not overwritten.`);
  return { target, dir, exists };
}

/** Moves a finished file into place. Without overwrite this cannot replace a file another job created in the meantime (hard link fails with EEXIST). */
export function commit(tmp, target, overwrite) {
  try {
    if (overwrite) {
      try { fs.renameSync(tmp, target); return; }
      catch (e) {
        if (e?.code !== 'EXDEV') throw e;
        const sibling = path.join(path.dirname(target), `.tmp-${process.pid}-${Date.now()}-${path.basename(target)}`);
        try { fs.copyFileSync(tmp, sibling); fs.renameSync(sibling, target); fs.unlinkSync(tmp); }
        catch (err) { try { fs.unlinkSync(sibling); } catch { /* ignore */ } throw err; }
        return;
      }
    }
    try { fs.linkSync(tmp, target); fs.unlinkSync(tmp); }
    catch (e) {
      if (e?.code === 'EEXIST') throw new JobError('output_exists', 'The output file already exists; it is not overwritten.');
      if (e?.code === 'EPERM' || e?.code === 'ENOSYS' || e?.code === 'EXDEV' || e?.code === 'ENOTSUP') { fs.copyFileSync(tmp, target, fs.constants.COPYFILE_EXCL); fs.unlinkSync(tmp); } else throw e;
    }
  } catch (e) {
    if (e instanceof JobError) throw e;
    if (e?.code === 'EEXIST') throw new JobError('output_exists', 'The output file already exists; it is not overwritten.');
    throw new JobError('output_write_failed', 'The output file could not be written.', e);
  }
}
