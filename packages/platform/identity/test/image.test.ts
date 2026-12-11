/* SPDX-License-Identifier: Apache-2.0. */
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, resize, type Rgba } from '../src/index.js';

const BRAND = new URL('../../../../assets/brand/', import.meta.url);
const logo = () => decodePng(readFileSync(new URL('kgx.png', BRAND)));
const pixel = (image: Rgba, x: number, y: number) =>
  Array.from(image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));

/** A PNG from raw chunks, for colour types the encoder does not write. */
function rawPng(
  width: number,
  height: number,
  depth: number,
  colorType: number,
  rows: number[][],
  extra: [string, number[]][] = [],
): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    Buffer.from(data).copy(out, 8);
    return out; // The decoder does not check CRCs.
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = colorType;
  const raw = Uint8Array.from(rows.flatMap((row) => [0, ...row]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra.map(([type, data]) => chunk(type, Uint8Array.from(data))),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

describe('PNG', () => {
  it('decodes the KazumiGX logo: transparent corners around a black squircle', () => {
    const image = logo();
    expect([image.width, image.height]).toEqual([1024, 1024]);
    expect(pixel(image, 0, 0)[3]).toBe(0);
    expect(pixel(image, 512, 512)).toEqual([0, 0, 0, 255]);
  });

  it('round-trips through the encoder without changing a pixel', () => {
    const image = resize(logo(), 64, 64);
    expect(decodePng(encodePng(image))).toEqual(image);
  });

  it('reads palettes with transparency and low-depth grey', () => {
    // 4-bit palette: two pixels per byte, index 1 is half transparent red.
    const palette = rawPng(
      2,
      1,
      4,
      3,
      [[0x01]],
      [
        ['PLTE', [0, 0, 255, 255, 0, 0]],
        ['tRNS', [255, 128]],
      ],
    );
    expect(Array.from(decodePng(palette).data)).toEqual([0, 0, 255, 255, 255, 0, 0, 128]);
    // 2-bit grey: levels 0..3 scale to 0..255.
    const grey = rawPng(4, 1, 2, 0, [[0b00011011]]);
    expect(Array.from(decodePng(grey).data).filter((_, i) => i % 4 === 0)).toEqual([
      0, 85, 170, 255,
    ]);
  });

  it('rejects files that are not PNG and interlaced PNGs', () => {
    expect(() => decodePng(Uint8Array.of(1, 2, 3))).toThrow('Not a PNG file.');
    const interlaced = rawPng(1, 1, 8, 6, [[0, 0, 0, 0]]);
    interlaced[8 + 8 + 12] = 1; // IHDR interlace byte
    expect(() => decodePng(interlaced)).toThrow('Interlaced PNGs are not supported');
  });
});

describe('resize', () => {
  it('averages area in premultiplied alpha, so transparent black does not darken edges', () => {
    // White and fully transparent black columns: the average is half-transparent white, not grey.
    const image: Rgba = {
      width: 2,
      height: 1,
      data: Uint8Array.of(255, 255, 255, 255, 0, 0, 0, 0),
    };
    expect(pixel(resize(image, 1, 1), 0, 0)).toEqual([255, 255, 255, 128]);
  });

  it('keeps flat colour flat at fractional scales, up and down', () => {
    const flat: Rgba = { width: 7, height: 7, data: new Uint8Array(7 * 7 * 4).fill(200) };
    for (const size of [3, 5, 16]) {
      expect(new Set(resize(flat, size, size).data)).toEqual(new Set([200]));
    }
  });
});
