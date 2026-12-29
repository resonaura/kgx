/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../png.js';
import { isIcns, readIcns } from './icns.js';
import { isIco, readIco } from './ico.js';
import { isPnm, isPsd, isQoi, readPnm, readPsd, readQoi, readTga } from './plain.js';
import { isTiff, readTiff } from './tiff.js';
import type { Frame } from './types.js';

export type { Frame } from './types.js';

type Reader = (bytes: Uint8Array) => readonly Frame[] | Promise<readonly Frame[]>;

const READERS: readonly (readonly [(bytes: Uint8Array) => boolean, Reader])[] = [
  [isIcns, readIcns],
  [isIco, readIco],
  [isTiff, readTiff],
  [isPsd, readPsd],
  [isQoi, readQoi],
  [isPnm, readPnm],
];

/**
 * The pictures in a file of a format that browsers do not read, the largest first. Null for all
 * other files. What the bytes are counts, and not the name.
 */
export async function framesOf(bytes: Uint8Array, name: string): Promise<readonly Frame[] | null> {
  const read = READERS.find(([is]) => is(bytes))?.[1] ?? (/\.tga$/i.test(name) ? readTga : null);
  if (!read) return null;
  const frames = await read(bytes);
  if (frames.length === 0) throw new Error('This picture cannot be read.');
  // Pages of a scan stay in their order; sizes of one icon do not have any.
  return read === readTiff
    ? frames
    : frames.toSorted((a, b) => b.width * b.height - a.width * a.height);
}

/** One picture as a file that every browser reads. */
export const fileOf = (frame: Frame): { readonly bytes: Uint8Array; readonly mime: string } =>
  frame.pixels
    ? {
        bytes: encodePng(new Uint8Array(frame.pixels), frame.width, frame.height),
        mime: 'image/png',
      }
    : { bytes: frame.file, mime: frame.mime };
