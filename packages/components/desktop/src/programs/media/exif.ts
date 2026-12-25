/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const APP1 = 0xe1;
const SCAN = 0xda;
const HEAD = [0x45, 0x78, 0x69, 0x66, 0, 0];
const ORIENTATION = 0x0112;

/** What a camera wrote about a photo: when, where and how it was taken. */
function exifOf(jpeg: Uint8Array): Uint8Array | null {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  for (let at = 2; at + 4 <= jpeg.length && jpeg[at] === 0xff;) {
    const kind = jpeg[at + 1];
    if (kind === SCAN) return null;
    const end = at + 2 + view.getUint16(at + 2);
    if (kind === APP1 && HEAD.every((byte, index) => jpeg[at + 4 + index] === byte))
      return end <= jpeg.length ? jpeg.slice(at, end) : null;
    at = end;
  }
  return null;
}

/** The pixels are turned already, so the note that says how to turn them must not do it again. */
function upright(exif: Uint8Array): Uint8Array {
  const start = 4 + HEAD.length;
  const view = new DataView(exif.buffer, exif.byteOffset + start, exif.byteLength - start);
  if (view.byteLength < 8) return exif;
  const little = view.getUint16(0) === 0x4949;
  const list = view.getUint32(4, little);
  if (list + 2 > view.byteLength) return exif;
  const count = view.getUint16(list, little);
  for (let index = 0; index < count; index += 1) {
    const at = list + 2 + index * 12;
    if (at + 12 > view.byteLength) break;
    if (view.getUint16(at, little) === ORIENTATION) view.setUint16(at + 8, 1, little);
  }
  return exif;
}

/** Puts what the camera wrote in `from` into a photo that was encoded anew. */
export function withExif(photo: Uint8Array, from: Uint8Array): Uint8Array {
  const exif = exifOf(from);
  if (!exif) return photo;
  const note = upright(exif);
  const out = new Uint8Array(photo.length + note.length);
  out.set(photo.subarray(0, 2));
  out.set(note, 2);
  out.set(photo.subarray(2), 2 + note.length);
  return out;
}
