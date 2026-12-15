// The resumable part of a render, shared by render.mjs (Hybrid / Cinematic) and render-science.mjs: composition -> missing frames (in chunks,
// each retried on temporary errors) -> MP4 -> verified MP4. Frames live under <framesBase>/<key>/ and survive any failure, kill or restart;
// the next run validates them and draws only what is missing (see frame-store.mjs). Prints PROGRESS/STAGE/RESUME lines for Laravel.
import fs from 'node:fs';
import path from 'node:path';
import {makeCancelSignal, openBrowser, renderFrames, selectComposition} from '@remotion/renderer';
import {chunks, computeKey, missing, readCheckpoint, removeStale, scan, writeCheckpoint, writeFrame, frameName} from './frame-store.mjs';
import {encode, findTool, verifyMp4} from './encode.mjs';
import {PermanentError, TransientError, fault, faultValue, isTransient, reservePort, watchSentinel, withRetry, writeSentinel} from './render-guard.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portTaken = (e) => /EADDRINUSE|already in use|to be used for the HTTP server, but it is not available/i.test(String(e?.message));

/** Refuses to start drawing when the frames still to draw (about 0.4 MB each at 1080p) plus a 2 GB reserve do not fit on the disk. */
function assertDiskRoom(dir, framesLeft) {
  let free;
  try { const st = fs.statfsSync(dir); free = st.bavail * st.bsize; } catch { return; }
  const need = framesLeft * Number(process.env.VIDEO_ENGINE_BYTES_PER_FRAME || 400000) + 2 * 1024 ** 3;
  if (free < need) throw new PermanentError(`DISK_FULL ${(free / 1024 ** 3).toFixed(1)} GB free, about ${(need / 1024 ** 3).toFixed(1)} GB needed for the frames`, 6);
}

/**
 * @param o.serveUrl bundle folder; o.compositionId; o.inputProps; o.manifest (for the key and the audio); o.publicDir (bundle's public dir)
 * @param o.framesBase folder for kept frames (null = a temporary folder under o.work, nothing kept); o.scope owner string written to the checkpoint
 * @param o.outPath final MP4; o.encodeOpts {crf, preset, audioBitrate}; o.jpegQuality; o.keyExtra string folded into the frame key
 * @param o.log line printer; o.framesFrom first percent of the frame phase (earlier percents belong to the caller)
 */
export async function renderResumable(o) {
  const {log, publicDir, manifest} = o;
  let lastStage = null;
  const stage = (s) => { if (s !== lastStage) { lastStage = s; log(`STAGE ${s}`); } };
  const attempts = Math.max(1, Number(process.env.VIDEO_ENGINE_ATTEMPTS || 3));
  const delays = String(process.env.VIDEO_ENGINE_RETRY_DELAYS_MS || '5000,15000,45000').split(',').map(Number);
  // the server serves the BUNDLE's copy of the public folder (made by bundle() before we get here), so the sentinel goes there
  const servedPublic = fs.existsSync(path.join(o.serveUrl, 'public')) ? path.join(o.serveUrl, 'public') : publicDir;
  const sentinel = writeSentinel(servedPublic);
  const hijacked = [];
  let reservation = await reservePort();
  log(`PORT ${reservation.port}`);
  let browser = null;
  const closeBrowser = async () => { if (browser) { const b = browser; browser = null; await b.close({silent: true}).catch(() => {}); } };

  // Remotion starts a fresh server on our port for every call; another program may have bound it in between (e.g. a Next dev server
  // started while a chunk was being drawn). Then the call fails at once ("port N ... is not available"): take another port and retry.
  const movePort = async (e) => {
    hijacked.push(reservation.port);
    reservation.release();
    reservation = await reservePort({skip: hijacked});
    log(`PORT ${reservation.port}`);
    throw new TransientError(`PORT_TAKEN ${String(e?.message).split('\n')[0]}`, 'PORT_TAKEN');
  };

  try {
    const composition = await withRetry(
      () => selectComposition({serveUrl: o.serveUrl, id: o.compositionId, inputProps: o.inputProps, browserExecutable: o.browserExecutable, chromiumOptions: o.chromiumOptions, port: reservation.port})
        .catch(async (e) => { if (portTaken(e)) await movePort(e); throw e; }),
      {attempts, delays, onRetry: (e, n, w) => { stage(`Retrying a temporary error (attempt ${n + 1} of ${attempts})`); log(`RETRY select ${n} wait=${w} ${String(e.message).slice(0, 160)}`); }},
    );
    const total = composition.durationInFrames;
    const {fps, width, height} = composition;
    const jpegQuality = o.jpegQuality ?? 92;
    const key = computeKey({manifest, root: o.root, publicSrc: o.publicSrc, extra: `${o.keyExtra ? `${o.keyExtra}|` : ''}jpeg${jpegQuality}|${width}x${height}|${fps}` /* same key as before for render.mjs: kept frames stay valid */});
    const framesDir = o.framesBase ? path.join(o.framesBase, key) : path.join(o.work, 'frames');
    if (o.framesBase) removeStale(o.framesBase, key);
    // A folder whose recorded owner differs (a copied or renamed job folder) is never reused.
    const previous = readCheckpoint(framesDir);
    if (previous && (previous.scope ?? '') !== (o.scope ?? '')) fs.rmSync(framesDir, {recursive: true, force: true});

    const {valid, removed} = scan(framesDir, total, width, height);
    const meta = () => ({key, scope: o.scope ?? '', total, fps, width, height, valid: valid.size});
    writeCheckpoint(framesDir, meta());
    log(`RESUME ${valid.size}/${total} invalid_removed=${removed}`);
    const from = o.framesFrom ?? 5;
    const framePct = () => from + Math.floor((valid.size / total) * (90 - from));
    if (valid.size > 0 && valid.size < total) stage(`Resuming from saved frames (${valid.size} of ${total})`);
    log(`PROGRESS ${framePct()}`);

    const todo = missing(total, valid);
    assertDiskRoom(framesDir, todo.length);
    const crashAfter = faultValue('crash-after');
    let drawnHere = 0, transientOnce = fault('transient-once'), crashBrowserOnce = fault('browser-crash-once');
    if (todo.length) {
      if (valid.size === 0) stage('Rendering frames');
      let lastPct = -1;
      for (const batch of chunks(todo, Math.max(30, o.chunkSize ?? 600))) {
        await withRetry(async () => {
          const left = batch.filter((n) => !valid.has(n));
          if (!left.length) return;
          if (transientOnce) { transientOnce = false; throw new TransientError('injected temporary failure', 'TEST'); }
          if (!browser) browser = await openBrowser('chrome', {browserExecutable: o.browserExecutable, chromiumOptions: o.chromiumOptions});
          const {cancelSignal, cancel: cancelRemotion} = makeCancelSignal();
          // After a cancel Remotion normally stops at once, but a frame stuck on a dead page can still hold it for its 240 s timeout.
          // So a cancelled chunk waits at most 10 s, then the call is abandoned: frames it delivers late are ignored, the retry goes on.
          let live = true, abandon = null;
          const abandoned = new Promise((_, reject) => { abandon = reject; });
          const cancel = () => { cancelRemotion(); setTimeout(() => abandon(new Error('the cancelled render did not stop; abandoned')), 10000).unref?.(); };
          let foreign = false, lastOk = Date.now();
          const writtenAt = new Map();
          const stopWatch = watchSentinel(reservation.port, sentinel, () => { foreign = true; cancel(); }, undefined, (at) => { lastOk = at; });
          // A crashed browser used to leave renderFrames waiting for its 240 s frame timeout. One tiny DevTools call every 3 s notices the
          // dead connection at once (a closed connection rejects immediately), and the chunk is cancelled and retried with a new browser.
          let gone = false;
          const current = browser;
          const pulse = setInterval(() => {
            const send = current?.connection?.send?.bind(current.connection);
            if (!send || gone) return;
            Promise.race([send('Browser.getVersion'), sleep(15000).then(() => { throw new Error('no answer'); })])
              .catch(() => { if (!gone) { gone = true; cancel(); } });
          }, 3000);
          pulse.unref?.();
          try {
            const run = renderFrames({
              composition, serveUrl: o.serveUrl, inputProps: o.inputProps, browserExecutable: o.browserExecutable, chromiumOptions: o.chromiumOptions,
              puppeteerInstance: browser, concurrency: o.concurrency, port: reservation.port, cancelSignal,
              timeoutInMilliseconds: 240000, imageFormat: 'jpeg', jpegQuality, outputDir: null, frames: left, muted: true,
              // Our own writer: atomic (temp + rename), so a kill mid-frame never leaves a broken file under a real name.
              onFrameBuffer: (buffer, frame) => {
                if (!live) return;
                writeFrame(framesDir, frame, buffer);
                valid.add(frame);
                writtenAt.set(frame, Date.now());
                drawnHere++;
                if (crashAfter !== null && drawnHere >= crashAfter) { log(`TEST crash after ${drawnHere} frames`); process.exit(9); }
                if (crashBrowserOnce && drawnHere >= 10) { crashBrowserOnce = false; browser?.close({silent: true}).catch(() => {}); }
                const p = framePct();
                if (p !== lastPct) { lastPct = p; log(`PROGRESS ${p}`); }
              },
              onStart: () => {}, onFrameUpdate: () => {},
            });
            run.catch(() => {}); // an abandoned call may reject later: nobody waits for it
            try { await Promise.race([run, abandoned]); } finally { live = false; }
          } catch (e) {
            await closeBrowser(); // a failed chunk may leave a broken browser: the retry gets a fresh one
            if (foreign) {
              // Frames drawn after the last good sentinel answer may have loaded fonts or pictures from the stranger: draw them again.
              let dropped = 0;
              for (const [frame, at] of writtenAt) if (at >= lastOk - 1000) { fs.rmSync(path.join(framesDir, frameName(frame)), {force: true}); valid.delete(frame); dropped++; }
              log(`HIJACK port ${reservation.port} answered by another program; dropped ${dropped} frames, moving port`);
              hijacked.push(reservation.port);
              reservation.release();
              reservation = await reservePort({skip: hijacked});
              log(`PORT ${reservation.port}`);
              throw new TransientError(`PORT_HIJACKED another program answered on the render port`, 'PORT_HIJACKED');
            }
            if (portTaken(e)) await movePort(e); // throws PORT_TAKEN (temporary)
            if (gone) throw new TransientError('BROWSER_GONE the render browser stopped responding', 'BROWSER_GONE');
            throw e;
          } finally {
            clearInterval(pulse);
            stopWatch();
            writeCheckpoint(framesDir, meta());
          }
        }, {attempts, delays, onRetry: (e, n, w) => { stage(`Retrying a temporary error (attempt ${n + 1} of ${attempts})`); log(`RETRY chunk ${n} wait=${w} ${String(e.message).split('\n')[0].slice(0, 200)}`); }});
        if (valid.size < total) stage('Rendering frames');
      }
      await closeBrowser();
    }

    log(`DRAWN ${drawnHere}`); // frames drawn by THIS run (the rest were reused)
    // The folder must now hold every frame, whole.
    const after = scan(framesDir, total, width, height);
    if (after.valid.size !== total) throw new PermanentError(`FRAMES_INCOMPLETE ${after.valid.size}/${total}`, 2);
    writeCheckpoint(framesDir, {...meta(), valid: total, complete: true});
    reservation.release(); // the encode needs no server

    fs.mkdirSync(path.dirname(o.outPath), {recursive: true});
    stage('Encoding video');
    log('PROGRESS 90');
    let last = -1;
    const ffmpeg = findTool(o.root, 'ffmpeg'), ffprobe = findTool(o.root, 'ffprobe');
    // An encode failure (disk hiccup, a file briefly locked by a scanner) is retried once; the frames stay either way, so a later run only encodes.
    await withRetry(() => encode({
      ffmpeg, framesDir, total, fps, manifest, publicDir, out: o.outPath, ...(o.encodeOpts ?? {}),
      onProgress: (f) => { const p = 90 + Math.floor(f * 8); if (p !== last) { last = p; log(`PROGRESS ${p}`); } },
    }).catch((e) => { throw new TransientError(String(e.message), 'ENCODE'); }), {attempts: 2, delays: [3000], onRetry: (e) => { stage('Retrying a temporary error (encoding)'); log(`RETRY encode ${String(e.message).slice(0, 200)}`); }});
    stage('Verifying video');
    log('PROGRESS 99');
    const problems = await verifyMp4({ffprobe, file: o.outPath, total, fps, width, height});
    if (problems.length) {
      // a wrong file is renamed away (never deleted), so nothing good is overwritten and the evidence stays
      fs.renameSync(o.outPath, `${o.outPath}.rejected.mp4`);
      throw new PermanentError(`VIDEO_CHECK ${problems.join('; ')}`, 2);
    }
    return {total, fps, width, height, framesDir, key};
  } finally {
    await closeBrowser();
    reservation.release();
    fs.rmSync(path.join(servedPublic, sentinel.name), {force: true});
  }
}

export {isTransient, sleep};
