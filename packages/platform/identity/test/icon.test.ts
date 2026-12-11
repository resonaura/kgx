/* SPDX-License-Identifier: Apache-2.0. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ICNS_TYPES,
  LEGACY_DEPTHS,
  LEGACY_SIZES,
  LINUX_SIZES,
  VGA_PALETTE,
  buildIcons,
  decodeIconBmp,
  decodeIcoEntry,
  decodePng,
  encodeIconBmp,
  encodePng,
  readIcnsTypes,
  readIco,
  resize,
  writeIco,
  type Rgba,
} from '../src/index.js';

const BRAND = new URL('../../../../assets/brand/', import.meta.url);
const brand = (file: string) => new Uint8Array(readFileSync(new URL(file, BRAND)));
const logo = decodePng(brand('kgx.png'));
const small = resize(logo, 32, 32);

const opaque = (image: Rgba) =>
  Array.from({ length: image.width * image.height }, (_, p) => (image.data[p * 4 + 3] ?? 0) >= 128);
const colours = (image: Rgba) =>
  new Set(
    opaque(image).flatMap((on, p) =>
      on ? [Array.from(image.data.subarray(p * 4, p * 4 + 3)).join(',')] : [],
    ),
  );

describe('BMP icon entries', () => {
  it('keep true colour and alpha exactly at 32 bits and colour plus mask at 24', () => {
    expect(decodeIconBmp(encodeIconBmp(small, 32))).toEqual(small);
    const decoded = decodeIconBmp(encodeIconBmp(small, 24));
    expect(opaque(decoded)).toEqual(opaque(small));
    opaque(small).forEach((on, p) => {
      if (on)
        expect(decoded.data.subarray(p * 4, p * 4 + 3)).toEqual(
          small.data.subarray(p * 4, p * 4 + 3),
        );
    });
  });

  it('use only the VGA colours at 4 bits and at most 256 colours at 8, with the same mask', () => {
    const vga = new Set(VGA_PALETTE.map((c) => c.join(',')));
    const four = decodeIconBmp(encodeIconBmp(small, 4));
    expect([...colours(four)].every((c) => vga.has(c))).toBe(true);
    expect(opaque(four)).toEqual(opaque(small));
    const eight = decodeIconBmp(encodeIconBmp(small, 8));
    expect(colours(eight).size).toBeLessThanOrEqual(256);
    expect(opaque(eight)).toEqual(opaque(small));
  });

  it('store 5-5-5 at 16 bits, within one step of each channel', () => {
    const sixteen = decodeIconBmp(encodeIconBmp(small, 16));
    expect(opaque(sixteen)).toEqual(opaque(small));
    // A flat colour has no error to diffuse, so it lands on the nearest 5-bit level.
    const flat: Rgba = {
      width: 4,
      height: 4,
      data: new Uint8Array(64).map((_, i) => (i % 4 === 3 ? 255 : 100)),
    };
    expect(decodeIconBmp(encodeIconBmp(flat, 16)).data[0]).toBe(99);
  });

  it('write the header Windows 95 expects: double height, palette size, uncompressed', () => {
    const bytes = encodeIconBmp(small, 8);
    const view = new DataView(bytes.buffer);
    expect([view.getUint32(0, true), view.getInt32(4, true), view.getInt32(8, true)]).toEqual([
      40, 32, 64,
    ]);
    expect([view.getUint16(14, true), view.getUint32(16, true), view.getUint32(32, true)]).toEqual([
      8, 0, 256,
    ]);
    // 40 header + 1024 palette + 32 rows × 32 colour bytes + 32 rows × 4 mask bytes.
    expect(bytes.length).toBe(40 + 1024 + 32 * 32 + 32 * 4);
  });
});

describe('buildIcons', () => {
  it('turns the logo alone into every format, legacy depths included', () => {
    const set = buildIcons({ png: brand('kgx.png') });
    expect(set.warnings).toEqual([]);
    expect(readIcnsTypes(set.icns)).toEqual(ICNS_TYPES.map(({ type }) => type));
    const entries = readIco(set.ico);
    for (const size of LEGACY_SIZES) {
      for (const depth of LEGACY_DEPTHS) {
        const entry = entries.find((e) => e.size === size && e.depth === depth);
        expect(entry?.format, `${size} px ${depth} bit`).toBe('bmp');
        expect(decodeIcoEntry(entry!).width).toBe(size);
      }
    }
    // Windows XP cannot read PNG entries, so none sits at a size it draws.
    expect(entries.filter((e) => e.format === 'png').map((e) => e.size)).toEqual([256, 128, 64]);
    expect([...set.linux.keys()]).toEqual([...LINUX_SIZES]);
    expect(decodePng(set.linux.get(512)!).width).toBe(512);
    expect(readIco(set.favicon).map((e) => [e.size, e.format])).toEqual([
      [48, 'png'],
      [32, 'png'],
      [16, 'png'],
    ]);
  });

  it("keeps the owner's hand-made entries and draws legacy depths from them", () => {
    const supplied = readIco(brand('kgx.ico'));
    const set = buildIcons({
      png: brand('kgx.png'),
      ico: brand('kgx.ico'),
      icns: brand('kgx.icns'),
    });
    expect(set.icns).toEqual(brand('kgx.icns'));
    const entries = readIco(set.ico);
    // The supplied 16 px PNG becomes the 32-bit BMP pixel for pixel, so XP shows the same art.
    const given16 = decodeIcoEntry(supplied.find((e) => e.size === 16)!);
    expect(decodeIcoEntry(entries.find((e) => e.size === 16 && e.depth === 32)!)).toEqual(given16);
    // Supplied sizes above 48 px stay as they were.
    const given256 = supplied.find((e) => e.size === 256)!;
    expect(entries.find((e) => e.size === 256)?.bytes).toEqual(given256.bytes);
    expect(entries.some((e) => e.size === 20 && e.format === 'bmp')).toBe(true);
    expect(new Set(entries.map((e) => `${e.size}/${e.depth}`)).size).toBe(entries.length);
  });

  it('keeps a supplied low-depth entry instead of generating one', () => {
    // Hand-drawn 16-colour art: a flat VGA blue square, which dithering would never produce.
    const blue = new Uint8Array(16 * 16 * 4).map((_, i) => [0, 0, 128, 255][i % 4] ?? 0);
    const art = encodeIconBmp({ width: 16, height: 16, data: blue }, 4);
    const ico = writeIco([{ size: 16, depth: 4, format: 'bmp', bytes: art }]);
    const entries = readIco(buildIcons({ png: brand('kgx.png'), ico }).ico);
    expect(entries.find((e) => e.size === 16 && e.depth === 4)?.bytes).toEqual(art);
    // The other 16 px depths are generated from that art, the only 16 px image supplied.
    const eight = decodeIcoEntry(entries.find((e) => e.size === 16 && e.depth === 8)!);
    expect(Array.from(eight.data.subarray(0, 4))).toEqual([0, 0, 128, 255]);
  });

  it('uses supplied Linux PNGs, checks their size, and warns about a small master', () => {
    const own16 = encodePng(resize(logo, 16, 16));
    const set = buildIcons({
      png: encodePng(resize(logo, 512, 512)),
      linux: new Map([[16, own16]]),
    });
    expect(set.linux.get(16)).toBe(own16);
    expect(set.warnings).toEqual(['The icon PNG is 512 px; 1024 px keeps large icons sharp.']);
    expect(() => buildIcons({ png: brand('kgx.png'), linux: new Map([[32, own16]]) })).toThrow(
      'The 32 px Linux icon is 16×16.',
    );
    const wide = encodePng({ width: 2, height: 1, data: new Uint8Array(8) });
    expect(() => buildIcons({ png: wide })).toThrow('The icon PNG must be square, not 2×1.');
  });
});
