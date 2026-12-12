import { inflateSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { SKIN_ART } from '../../web/src/arena/sprites/probe-art';
import { encodePng } from '../src/render/png';
import { skinStrips } from '../src/render/skins';

// Portada v2, PR 2: the season the server writes shows the skins of its shop at /skins/<probe>-<line>.png. The build
// draws every strip from the game's own art (apps/web/src/arena/sprites/probe-art.ts), so the landing shows what the
// game shows, whichever season it is.

/** The image's size and its rows of RGBA pixels (only filter 0, which is what encodePng writes). */
function decode(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  let w = 0;
  let h = 0;
  const idat: Uint8Array[] = [];
  const kinds: string[] = [];
  while (at < png.length) {
    const len = view.getUint32(at);
    const kind = String.fromCharCode(...png.subarray(at + 4, at + 8));
    kinds.push(kind);
    const data = png.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') {
      w = view.getUint32(at + 8);
      h = view.getUint32(at + 12);
      expect([...data.subarray(8)]).toEqual([8, 6, 0, 0, 0]);
    }
    if (kind === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  expect(kinds).toEqual(['IHDR', 'IDAT', 'IEND']);
  const raw = inflateSync(Buffer.concat(idat));
  expect(raw.length).toBe(h * (1 + w * 4));
  const rows = Array.from({ length: h }, (_, y) => {
    expect(raw[y * (1 + w * 4)]).toBe(0);
    return [...raw.subarray(y * (1 + w * 4) + 1, (y + 1) * (1 + w * 4))];
  });
  return { w, h, rows };
}

test('el PNG que escribe la compilación se lee igual que se pintó', () => {
  const rgba = new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0, 0, 255, 0, 128, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const { w, h, rows } = decode(encodePng(3, 2, rgba));
  expect([w, h]).toEqual([3, 2]);
  expect(rows.flat()).toEqual([...rgba]);
});

test('cada skin del juego sale como tira: sus fotogramas de 24 px en fila, con sus colores', () => {
  const strips = skinStrips();
  expect(strips.map((s) => s.file).sort()).toEqual(Object.keys(SKIN_ART).map((id) => `${id.replace(/^skin-/, '')}.png`).sort());
  const lumen = strips.find((s) => s.file === 'lumen-escarcha.png')!;
  const def = SKIN_ART['skin-lumen-escarcha']!;
  const { w, h, rows } = decode(lumen.png);
  expect([w, h]).toEqual([def.w * def.frames.length, def.h]);
  // Each pixel is its letter's colour (transparent for a dot), frame after frame.
  def.frames.forEach((frame, f) =>
    frame.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const px = rows[y]!.slice((f * def.w + x) * 4, (f * def.w + x) * 4 + 4);
        if (ch === '.') expect(px[3], `${f} ${x},${y}`).toBe(0);
        else expect(`#${px.slice(0, 3).map((c) => c.toString(16).padStart(2, '0')).join('')}`, `${f} ${x},${y}`).toBe(def.palette[ch]!.toLowerCase());
      }),
    ),
  );
});
