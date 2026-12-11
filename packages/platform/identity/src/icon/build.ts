/* SPDX-License-Identifier: Apache-2.0. */
import { decodePng, encodePng, type Rgba } from '../image/png.js';
import { resize } from '../image/resize.js';
import type { BmpDepth } from './bmp.js';
import { ICNS_SIZES, readIcnsTypes, writeIcns } from './icns.js';
import { decodeIcoEntry, icoEntry, readIco, writeIco, type IcoEntry } from './ico.js';

/** The icon files a project supplies. Only `png` is required; the rest replace generated ones. */
export interface IconSources {
  /** Square master image, 1024 px recommended. */
  readonly png: Uint8Array;
  /** Hand-made Windows icon; its entries are kept, missing ones generated. */
  readonly ico?: Uint8Array;
  /** Hand-made macOS icon, used as given. */
  readonly icns?: Uint8Array;
  /** Hand-made Linux PNGs by pixel size, used as given. */
  readonly linux?: ReadonlyMap<number, Uint8Array>;
}

export interface IconSet {
  readonly icns: Uint8Array;
  /** Windows icon for every version: BMP entries for 95 to XP, PNG entries for Vista on. */
  readonly ico: Uint8Array;
  /** PNGs for Linux hicolor, by size. */
  readonly linux: ReadonlyMap<number, Uint8Array>;
  /** `favicon.ico` for the web: 16, 32 and 48 px PNG entries. */
  readonly favicon: Uint8Array;
  /** The master image at any size, e.g. for a web manifest or Expo. */
  readonly png: (size: number) => Uint8Array;
  readonly warnings: readonly string[];
}

/** Sizes Windows 95 to XP draw (small, large, and XP's extra large) and the depths they pick from. */
export const LEGACY_SIZES = [16, 32, 48] as const;
export const LEGACY_DEPTHS: readonly BmpDepth[] = [4, 8, 16, 24, 32];
/** Further sizes modern Windows draws: true-colour BMP up to 48 px, PNG above. */
const MODERN_BMP_SIZES = [20, 24, 40];
const MODERN_PNG_SIZES = [64, 128, 256];
export const LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512] as const;

function square(image: Rgba, what: string): Rgba {
  if (image.width !== image.height)
    throw new Error(`${what} must be square, not ${image.width}×${image.height}.`);
  return image;
}

/**
 * The Windows icon: every supplied BMP entry stays (hand-drawn pixel art wins); supplied PNG
 * entries of 48 px and less become 32-bit BMP so Windows XP can read them; missing legacy depths
 * are dithered from the best image of that size, the supplied one or else the resized master.
 */
function buildIco(master: Rgba, supplied: readonly IcoEntry[]): Uint8Array {
  const entries: IcoEntry[] = [];
  const has = (size: number, depth: number) =>
    entries.some((e) => e.size === size && e.depth === depth);
  for (const entry of supplied) {
    if (entry.format === 'png' && entry.size <= 48) {
      if (!supplied.some((e) => e.format === 'bmp' && e.size === entry.size && e.depth === 32)) {
        entries.push(icoEntry(decodeIcoEntry(entry), 32));
      }
    } else if (!has(entry.size, entry.depth)) entries.push(entry);
  }
  const sourceFor = (size: number): Rgba => {
    const best = supplied.filter((e) => e.size === size).sort((a, b) => b.depth - a.depth)[0];
    return best ? decodeIcoEntry(best) : resize(master, size, size);
  };
  for (const size of LEGACY_SIZES) {
    const source = sourceFor(size);
    for (const depth of LEGACY_DEPTHS) if (!has(size, depth)) entries.push(icoEntry(source, depth));
  }
  for (const size of MODERN_BMP_SIZES) {
    if (!entries.some((e) => e.size === size)) entries.push(icoEntry(sourceFor(size), 32));
  }
  for (const size of MODERN_PNG_SIZES) {
    if (!entries.some((e) => e.size === size))
      entries.push(icoEntry(resize(master, size, size), 'png'));
  }
  return writeIco(entries);
}

/** Builds every platform's icons from the project's sources. */
export function buildIcons(sources: IconSources): IconSet {
  const warnings: string[] = [];
  const master = square(decodePng(sources.png), 'The icon PNG');
  if (master.width < 1024) {
    warnings.push(`The icon PNG is ${master.width} px; 1024 px keeps large icons sharp.`);
  }
  const cache = new Map<number, Rgba>();
  const at = (size: number) => {
    let image = cache.get(size);
    if (!image) {
      image = resize(master, size, size);
      cache.set(size, image);
    }
    return image;
  };

  let icns = sources.icns;
  if (icns) readIcnsTypes(icns);
  else icns = writeIcns(new Map(ICNS_SIZES.map((size) => [size, at(size)])));

  const linux = new Map<number, Uint8Array>();
  for (const size of LINUX_SIZES) {
    const given = sources.linux?.get(size);
    if (given) {
      const { width, height } = decodePng(given);
      if (width !== size || height !== size) {
        throw new Error(`The ${size} px Linux icon is ${width}×${height}.`);
      }
      linux.set(size, given);
    } else linux.set(size, encodePng(at(size)));
  }

  return {
    icns,
    ico: buildIco(master, sources.ico ? readIco(sources.ico) : []),
    linux,
    favicon: writeIco([16, 32, 48].map((size) => icoEntry(at(size), 'png'))),
    png: (size) => encodePng(at(size)),
    warnings,
  };
}
