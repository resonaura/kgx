/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Channels of the kinds of colour that are read here. */
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 4: 2, 6: 4 };

async function inflated(parts: readonly Uint8Array[]): Promise<Uint8Array> {
  const stream = new Blob(parts.map((part) => new Uint8Array(part))).stream();
  const plain = stream.pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

export interface PlainPicture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
}

/** Reads a plain PNG of eight bits where nothing else reads pictures. Others are null. */
export async function decodePng(bytes: Uint8Array): Promise<PlainPicture | null> {
  if (!SIGNATURE.every((byte, index) => bytes[index] === byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const channels = CHANNELS[bytes[25] ?? -1];
  if (bytes[24] !== 8 || channels === undefined || bytes[28] !== 0) return null;
  const parts: Uint8Array[] = [];
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    // The word IDAT.
    if (view.getUint32(at + 4) === 0x49444154) parts.push(bytes.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = await inflated(parts);
  const wide = width * channels;
  if (raw.length < (wide + 1) * height) return null;
  const plain = new Uint8Array(wide * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (wide + 1)] ?? 0;
    for (let x = 0; x < wide; x += 1) {
      const at = y * wide + x;
      const left = x >= channels ? (plain[at - channels] ?? 0) : 0;
      const up = y > 0 ? (plain[at - wide] ?? 0) : 0;
      const corner = x >= channels && y > 0 ? (plain[at - wide - channels] ?? 0) : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter] ?? 0;
      plain[at] = (raw[y * (wide + 1) + 1 + x] ?? 0) + guess;
    }
  }
  const pixels = new Uint8ClampedArray(width * height * 4);
  const grey = channels < 3;
  for (let index = 0; index < width * height; index += 1) {
    const from = index * channels;
    for (let channel = 0; channel < 3; channel += 1)
      pixels[index * 4 + channel] = plain[grey ? from : from + channel] ?? 0;
    pixels[index * 4 + 3] = channels % 2 === 0 ? (plain[from + channels - 1] ?? 255) : 255;
  }
  return { width, height, pixels };
}
