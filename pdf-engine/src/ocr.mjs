// Step 1 proof-of-concept OCR wrapper: ONE offline tesseract.js worker, all resources local.
import { createWorker, OEM } from 'tesseract.js';
import { ensureTessdata } from './resources.mjs';

/** langs e.g. ['eng'] or ['guj','eng']. The caller must terminate() the returned worker. */
export async function createOcrWorker(langs) {
  const langPath = ensureTessdata();
  // langPath is mandatory: without it tesseract.js downloads models from a CDN. cacheMethod 'none' keeps it from writing into the cwd.
  return createWorker(langs, OEM.LSTM_ONLY, { langPath, gzip: true, cacheMethod: 'none' });
}

export async function recognize(worker, png) {
  const { data } = await worker.recognize(png);
  return { text: data.text.trim(), confidence: data.confidence };
}
