/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = (CRC_TABLE[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function adler(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const [a = 0, b = 0, c = 0] = bytes.subarray(index, index + 3);
    const word = (a << 16) | (b << 8) | c;
    const left = bytes.length - index;
    text +=
      BASE64.charAt((word >> 18) & 63) +
      BASE64.charAt((word >> 12) & 63) +
      (left > 1 ? BASE64.charAt((word >> 6) & 63) : '=') +
      (left > 2 ? BASE64.charAt(word & 63) : '=');
  }
  return text;
}

/**
 * Encodes pixels as a PNG data URI. React Native has no canvas to do it. The data is stored, not
 * compressed: these images are small and drawn once.
 */
export function encodePng(width: number, height: number, rgba: ArrayLike<number>): string {
  const row = width * 4;
  const raw = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < row; x += 1) raw[y * (row + 1) + 1 + x] = rgba[y * row + x] ?? 0;
  }
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const data = new Uint8Array(raw.length + blocks * 5 + 6);
  const zlib = new DataView(data.buffer);
  data.set([0x78, 0x01]);
  let offset = 2;
  for (let block = 0; block < blocks; block += 1) {
    const chunk = raw.subarray(block * 65535, (block + 1) * 65535);
    data[offset] = block === blocks - 1 ? 1 : 0;
    zlib.setUint16(offset + 1, chunk.length, true);
    zlib.setUint16(offset + 3, ~chunk.length & 0xffff, true);
    data.set(chunk, offset + 5);
    offset += 5 + chunk.length;
  }
  zlib.setUint32(offset, adler(raw));

  const header = new Uint8Array(13);
  const fields = new DataView(header.buffer);
  fields.setUint32(0, width);
  fields.setUint32(4, height);
  // Eight bits a channel, red green blue alpha.
  header.set([8, 6], 8);

  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', header),
    chunk('IDAT', data),
    chunk('IEND', new Uint8Array(0)),
  ];
  const file = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return `data:image/png;base64,${base64(file)}`;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) bytes[4 + index] = type.charCodeAt(index);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc(bytes.subarray(4, 8 + data.length)));
  return bytes;
}
