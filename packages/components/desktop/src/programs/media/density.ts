/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chunkOf } from './png.js';

const INCH = 0.0254;
const JFIF = [0x4a, 0x46, 0x49, 0x46, 0];

function joined(...parts: readonly Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** Writes down how many pixels lie on an inch of paper. Other formats have no place for it. */
export function withDensity(bytes: Uint8Array, mime: string, dpi: number): Uint8Array {
  if (mime === 'image/png') {
    const note = new Uint8Array(9);
    const view = new DataView(note.buffer);
    view.setUint32(0, Math.round(dpi / INCH));
    view.setUint32(4, Math.round(dpi / INCH));
    note[8] = 1;
    // Right after the signature and the head, which always take 33 bytes.
    return joined(bytes.subarray(0, 33), chunkOf('pHYs', note), bytes.subarray(33));
  }
  if (mime === 'image/jpeg' && bytes[3] === 0xe0 && JFIF.every((b, i) => bytes[6 + i] === b)) {
    const next = bytes.slice();
    const view = new DataView(next.buffer);
    const whole = Math.max(1, Math.min(65_535, Math.round(dpi)));
    next[13] = 1;
    view.setUint16(14, whole);
    view.setUint16(16, whole);
    return next;
  }
  return bytes;
}
