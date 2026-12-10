import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import {decodePng, panelRectOnCanvas, previewCanvas, scanBlank, scanOverflow} from './qa-scan.ts';
import type {Raster} from './qa-scan.ts';

// minimal PNG writer for tests; each row uses a different filter so the decoder's unfiltering is exercised
function encodePng(w: number, h: number, px: (x: number, y: number) => [number, number, number], rgba = false): Buffer {
  const bpp = rgba ? 4 : 3, stride = w * bpp;
  const rows: Buffer[] = [];
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < w; x++) { const [r, g, b] = px(x, y); cur[x * bpp] = r; cur[x * bpp + 1] = g; cur[x * bpp + 2] = b; if (rgba) cur[x * bpp + 3] = 255; }
    const ft = y % 5, line = Buffer.alloc(stride + 1); line[0] = ft;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const pred = ft === 0 ? 0 : ft === 1 ? a : ft === 2 ? up : ft === 3 ? (a + up) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      line[i + 1] = (cur[i] - pred) & 255;
    }
    rows.push(line); prev = cur;
  }
  const chunk = (type: string, body: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]); }; // crc not checked by the decoder
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = rgba ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const W = 240, H = 160, PANEL = {x: 50, y: 40, w: 140, h: 80};
const GREEN: [number, number, number] = [0, 255, 0], MAG: [number, number, number] = [255, 0, 255], PAPER: [number, number, number] = [246, 241, 231], INK: [number, number, number] = [27, 31, 59];
const scene = (extra?: (x: number, y: number) => [number, number, number] | null) => (x: number, y: number): [number, number, number] => {
  const e = extra?.(x, y); if (e) return e;
  const inP = x >= PANEL.x && x < PANEL.x + PANEL.w && y >= PANEL.y && y < PANEL.y + PANEL.h;
  const inO = x >= PANEL.x - 2 && x < PANEL.x + PANEL.w + 2 && y >= PANEL.y - 2 && y < PANEL.y + PANEL.h + 2;
  return inP ? PAPER : inO ? MAG : GREEN;
};

test('PNG decoding round-trips every filter type, RGB and RGBA', () => {
  const f = (x: number, y: number): [number, number, number] => [(x * 7 + y) & 255, (x + y * 13) & 255, (x * y) & 255];
  for (const rgba of [false, true]) {
    const img = decodePng(encodePng(37, 23, f, rgba));
    assert.equal(img.width, 37); assert.equal(img.height, 23);
    for (let y = 0; y < 23; y++) for (let x = 0; x < 37; x++) { const o = (y * 37 + x) * 4; assert.deepEqual([img.data[o], img.data[o + 1], img.data[o + 2]], f(x, y)); }
  }
  assert.throws(() => decodePng(Buffer.from('nope')));
});

test('a clean panel has no overflow; ink painted on the green margin is reported with its box', () => {
  const clean = decodePng(encodePng(W, H, scene()));
  assert.equal(scanOverflow(clean, PANEL).pixels, 0);
  const spill = decodePng(encodePng(W, H, scene((x, y) => (x >= 180 && x < 210 && y >= 60 && y < 70 ? INK : null))));
  const r = scanOverflow(spill, PANEL);
  assert.ok(r.pixels > 0);
  assert.deepEqual(r.bbox, {x: 192, y: 60, w: 18, h: 10}, 'only the part outside the outline counts');
});

test('overflow above and below the panel is found too', () => {
  const img = decodePng(encodePng(W, H, scene((x, y) => (y < 20 && x === 100 ? INK : y > 140 && x === 90 ? INK : null))));
  const r = scanOverflow(img, PANEL);
  assert.equal(r.pixels, 20 + 19);
});

test('blank detection: an empty surface is blank, drawn content is not', () => {
  const empty = decodePng(encodePng(W, H, scene()));
  assert.equal(scanBlank(empty, PANEL).blank, true);
  const drawn = decodePng(encodePng(W, H, scene((x, y) => (x >= 70 && x < 120 && y >= 60 && y < 80 ? INK : null))));
  const b = scanBlank(drawn, PANEL);
  assert.equal(b.blank, false);
  assert.equal(b.changed, 50 * 20);
});

test('panel placement helpers match PanelPreview and Root.tsx', () => {
  assert.deepEqual(previewCanvas({w: 1600, h: 800}), {w: 1920, h: 1080});
  assert.deepEqual(previewCanvas({w: 1900, h: 1100}), {w: 2020, h: 1220});
  assert.deepEqual(panelRectOnCanvas({w: 1920, h: 1080}, {w: 1600, h: 800}), {x: 160, y: 140, w: 1600, h: 800});
});

