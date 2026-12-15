// A small, bounded pool of OFFLINE tesseract.js workers. Default concurrency is 1. Workers are reused across pages; a worker whose
// recognition hangs is terminated and replaced; terminate() leaves no thread or file behind. All models come from resources/tessdata.
import { createWorker, OEM } from 'tesseract.js';
import { ensureTessdata } from '../resources.mjs';
import { ExtractionError } from '../extract/errors.mjs';

const keyOf = (langs) => [...langs].sort().join('+');

export class OcrPool {
  /** @param {{concurrency?:number, signal?:AbortSignal, workerFactory?:Function}} [opts] */
  constructor({ concurrency = 1, signal = null, workerFactory = null } = {}) {
    this.concurrency = Math.max(1, Math.min(8, concurrency | 0 || 1));
    this.signal = signal;
    this.slots = [];            // { worker, key, busy }
    this.waiters = [];
    this.closed = false;
    this.created = 0;
    this.factory = workerFactory || (async (langs) => {
      const langPath = ensureTessdata();
      // langPath is mandatory: without it tesseract.js downloads models from a CDN. cacheMethod 'none' keeps it from writing into the cwd.
      return createWorker(langs, OEM.LSTM_ONLY, { langPath, gzip: true, cacheMethod: 'none' });
    });
  }

  async #acquire(langs) {
    const key = keyOf(langs);
    for (;;) {
      if (this.closed) throw new ExtractionError('ocr_closed', 'The OCR pool was closed.');
      if (this.signal?.aborted) throw new ExtractionError('aborted', 'The extraction was cancelled.');
      let slot = this.slots.find((s) => !s.busy && s.key === key);
      if (!slot) slot = this.slots.find((s) => !s.busy);
      if (slot) {
        slot.busy = true;
        if (slot.key !== key) {
          // same worker, different language set: reinitialise instead of paying for a new thread
          try { await slot.worker.reinitialize(langs, OEM.LSTM_ONLY); slot.key = key; } catch (e) { slot.busy = false; await this.#drop(slot); throw e; }
        }
        return slot;
      }
      if (this.slots.length < this.concurrency) {
        const slot2 = { worker: null, key, busy: true };
        this.slots.push(slot2);
        try { slot2.worker = await this.factory(langs); this.created++; } catch (e) { this.slots.splice(this.slots.indexOf(slot2), 1); throw e; }
        return slot2;
      }
      await new Promise((resolve) => this.waiters.push(resolve));
    }
  }

  #release(slot) { slot.busy = false; const w = this.waiters.shift(); if (w) w(); }

  async #drop(slot) {
    const i = this.slots.indexOf(slot);
    if (i >= 0) this.slots.splice(i, 1);
    try { await slot.worker?.terminate(); } catch { /* already gone */ }
    const w = this.waiters.shift(); if (w) w();
  }

  /**
   * @param {Buffer} png  image bytes (PNG)
   * @param {{langs:string[], timeoutMs?:number, psm?:number}} o
   * @returns {Promise<{text:string, confidence:number, lines:object[], words:object[], langs:string[], ms:number}>}
   */
  async recognize(png, { langs, timeoutMs = 120_000, psm = 3 } = {}) {
    const slot = await this.#acquire(langs);
    const t0 = performance.now();
    let timer, onAbort;
    try {
      if (slot.psm !== psm) { await slot.worker.setParameters({ tessedit_pageseg_mode: String(psm) }); slot.psm = psm; }
      const guard = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ExtractionError('ocr_timeout', `OCR exceeded ${timeoutMs} ms.`)), timeoutMs);
        if (this.signal) { onAbort = () => reject(new ExtractionError('aborted', 'The extraction was cancelled.')); this.signal.addEventListener('abort', onAbort, { once: true }); }
      });
      const run = slot.worker.recognize(png, {}, { blocks: true, text: true });
      run.catch(() => {}); // a late rejection after a timeout must not become an unhandled rejection
      const { data } = await Promise.race([run, guard]);
      this.#release(slot);
      return { ...flatten(data), langs, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      // After a timeout or abort the worker may still be busy inside WASM: it cannot be reused, so it is terminated.
      await this.#drop(slot);
      throw e;
    } finally {
      clearTimeout(timer);
      if (onAbort) this.signal.removeEventListener('abort', onAbort);
    }
  }

  async terminate() {
    this.closed = true;
    const slots = this.slots.splice(0);
    await Promise.allSettled(slots.map((s) => s.worker?.terminate()));
    for (const w of this.waiters.splice(0)) w();
  }
}

/** tesseract.js blocks -> flat lines and words with page-pixel boxes [x0,y0,x1,y1] and 0..100 confidences. */
export function flatten(data) {
  const lines = [], words = [];
  let paragraph = 0;
  for (const block of data.blocks || []) {
    for (const par of block.paragraphs || []) {
      paragraph++;
      for (const line of par.lines || []) {
        const lineIdx = lines.length;
        const ws = [];
        for (const w of line.words || []) {
          const text = (w.text ?? '').trim();
          if (!text) continue;
          const rec = { text, bbox: [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1], confidence: w.confidence, line: lineIdx, paragraph };
          ws.push(rec); words.push(rec);
        }
        if (!ws.length) continue;
        const bl = line.baseline && line.baseline.has_baseline !== false ? [line.baseline.x0, line.baseline.y0, line.baseline.x1, line.baseline.y1] : null; // the engine's own baseline of the line
        lines.push({ text: ws.map((w) => w.text).join(' '), bbox: [line.bbox.x0, line.bbox.y0, line.bbox.x1, line.bbox.y1], baseline: bl, confidence: line.confidence, paragraph, words: ws });
      }
    }
  }
  return { text: (data.text || '').trim(), confidence: data.confidence ?? 0, lines, words };
}
