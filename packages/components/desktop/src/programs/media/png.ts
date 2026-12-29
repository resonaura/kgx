/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Pure TypeScript PNG encoder (RFC 1950 / RFC 1951 fixed-Huffman LZ77 deflate + PNG Sub filter)
 * and procedural landscape / still-life photo renderer for zero-dependency sample photography.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    crc = (CRC_TABLE[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    s1 = (s1 + (bytes[i] ?? 0)) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function reverseBits(value: number, bits: number): number {
  let out = 0;
  let v = value;
  for (let i = 0; i < bits; i += 1) {
    out = (out << 1) | (v & 1);
    v >>>= 1;
  }
  return out;
}

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
] as const;
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
] as const;
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
] as const;
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
] as const;

const FIXED_LIT_CODES = new Uint16Array(288);
const FIXED_LIT_LENS = new Uint8Array(288);
for (let i = 0; i <= 143; i += 1) {
  FIXED_LIT_CODES[i] = reverseBits(0x30 + i, 8);
  FIXED_LIT_LENS[i] = 8;
}
for (let i = 144; i <= 255; i += 1) {
  FIXED_LIT_CODES[i] = reverseBits(0x190 + (i - 144), 9);
  FIXED_LIT_LENS[i] = 9;
}
for (let i = 256; i <= 279; i += 1) {
  FIXED_LIT_CODES[i] = reverseBits(i - 256, 7);
  FIXED_LIT_LENS[i] = 7;
}
for (let i = 280; i <= 287; i += 1) {
  FIXED_LIT_CODES[i] = reverseBits(0xc0 + (i - 280), 8);
  FIXED_LIT_LENS[i] = 8;
}
const FIXED_DIST_CODES = new Uint8Array(30);
for (let i = 0; i < 30; i += 1) FIXED_DIST_CODES[i] = reverseBits(i, 5);

class BitWriter {
  private buf: Uint8Array;
  private bytePos = 0;
  private bitBuf = 0;
  private bitCount = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(Math.max(64, initialCapacity));
  }

  write(bits: number, count: number): void {
    this.bitBuf |= bits << this.bitCount;
    this.bitCount += count;
    while (this.bitCount >= 8) {
      if (this.bytePos >= this.buf.length) {
        const grown = new Uint8Array(this.buf.length * 2);
        grown.set(this.buf);
        this.buf = grown;
      }
      this.buf[this.bytePos] = this.bitBuf & 0xff;
      this.bytePos += 1;
      this.bitBuf >>>= 8;
      this.bitCount -= 8;
    }
  }

  finish(): Uint8Array {
    if (this.bitCount > 0) this.write(0, 8 - this.bitCount);
    return this.buf.subarray(0, this.bytePos);
  }
}

/** Compresses bytes into a valid RFC 1950 zlib stream using fixed-Huffman LZ77 deflate. */
export function deflateZlib(input: Uint8Array): Uint8Array {
  const writer = new BitWriter(Math.max(128, Math.ceil(input.length / 2)));
  // Final block (BFINAL=1), Fixed Huffman (BTYPE=01) -> 3 bits: 0b011
  writer.write(0b011, 3);

  const HASH_BITS = 14;
  const HASH_SIZE = 1 << HASH_BITS;
  const HASH_MASK = HASH_SIZE - 1;
  const head = new Int32Array(HASH_SIZE).fill(-1);
  const n = input.length;

  const hashAt = (p: number): number =>
    ((((input[p] ?? 0) << 10) ^ ((input[p + 1] ?? 0) << 5) ^ (input[p + 2] ?? 0)) * 2654435761) >>>
    (32 - HASH_BITS);

  const emitLit = (sym: number): void => {
    writer.write(FIXED_LIT_CODES[sym] ?? 0, FIXED_LIT_LENS[sym] ?? 8);
  };

  let i = 0;
  while (i < n) {
    let bestLen = 0;
    let bestDist = 0;
    if (i + 2 < n) {
      const h = hashAt(i) & HASH_MASK;
      const prev = head[h] ?? -1;
      head[h] = i;
      if (prev >= 0 && i - prev <= 32768) {
        const dist = i - prev;
        const maxLen = Math.min(258, n - i);
        let len = 0;
        while (len < maxLen && input[prev + len] === input[i + len]) len += 1;
        if (len >= 3) {
          bestLen = len;
          bestDist = dist;
        }
      }
    }
    if (bestLen >= 3) {
      let li = 0;
      while (li < LEN_BASE.length - 1 && bestLen >= (LEN_BASE[li + 1] ?? 259)) li += 1;
      emitLit(257 + li);
      const lExtra = LEN_EXTRA[li] ?? 0;
      if (lExtra > 0) writer.write(bestLen - (LEN_BASE[li] ?? 3), lExtra);

      let di = 0;
      while (di < DIST_BASE.length - 1 && bestDist >= (DIST_BASE[di + 1] ?? 32769)) di += 1;
      writer.write(FIXED_DIST_CODES[di] ?? 0, 5);
      const dExtra = DIST_EXTRA[di] ?? 0;
      if (dExtra > 0) writer.write(bestDist - (DIST_BASE[di] ?? 1), dExtra);

      const end = Math.min(n - 2, i + bestLen);
      for (let p = i + 1; p < end; p += 1) head[hashAt(p) & HASH_MASK] = p;
      i += bestLen;
    } else {
      emitLit(input[i] ?? 0);
      i += 1;
    }
  }
  emitLit(256); // End-of-block symbol
  const body = writer.finish();
  const out = new Uint8Array(2 + body.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  out.set(body, 2);
  const adler = adler32(input);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(2 + body.length, adler, false);
  return out;
}

/** A part of a PNG, with its length and the sum that proves it. */
export function chunkOf(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk, 4, 8 + data.length), false);
  return chunk;
}

/** Encodes raw RGBA pixels into a standards-compliant PNG binary. */
export function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  // PNG Filter Type 1 (Sub): makes smooth photography gradients compress dramatically better.
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const srcStart = y * stride;
    raw[rowStart] = 1;
    for (let x = 0; x < stride; x += 1) {
      const cur = rgba[srcStart + x] ?? 0;
      const left = x >= 4 ? (rgba[srcStart + x - 4] ?? 0) : 0;
      raw[rowStart + 1 + x] = (cur - left) & 0xff;
    }
  }
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateZlib(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = chunkOf('IHDR', ihdr);
  const c2 = chunkOf('IDAT', idat);
  const c3 = chunkOf('IEND', new Uint8Array(0));
  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let at = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export type SamplePhotoScene =
  'kyoto-dusk' | 'yuzu-coast' | 'alpine-mist' | 'botanical-yuzu' | 'neon-rain' | 'golden-dunes';

const clampByte = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const ridge = (x: number, seed: number): number =>
  Math.sin(x * 5.2 + seed) * 0.42 +
  Math.sin(x * 11.7 + seed * 1.9) * 0.24 +
  Math.sin(x * 23.1 + seed * 3.1) * 0.1 +
  Math.cos(x * 3.4 - seed * 0.7) * 0.24;

type RGB = readonly [number, number, number];
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

function sampleScenePixel(scene: SamplePhotoScene, u: number, v: number): RGB {
  if (scene === 'kyoto-dusk') {
    const horizon = 0.6;
    const isWater = v > horizon;
    const sv = isWater ? horizon - (v - horizon) * 1.15 : v;
    const skyBase = mixRgb([22, 34, 78], [156, 86, 128], smoothstep(0, 0.48, sv));
    let col = mixRgb(skyBase, [252, 168, 108], smoothstep(0.32, horizon, sv));
    const dx = u - 0.66;
    const dy = (sv - 0.42) * 0.72;
    const sunD = Math.hypot(dx, dy);
    col = mixRgb(col, [255, 240, 200], Math.exp(-sunD * 8.5) * 0.85);
    col = mixRgb(col, [255, 250, 232], 1 - smoothstep(0.055, 0.068, sunD));
    const m1 = 0.45 + ridge(u * 0.9, 1.3) * 0.09;
    const m2 = 0.52 + ridge(u * 1.25, 4.1) * 0.065;
    if (sv > m1) col = mixRgb(col, [78, 62, 108], 0.82);
    if (sv > m2) col = mixRgb(col, [32, 28, 56], 0.94);
    if (isWater) {
      const ripple = Math.sin(v * 140 + Math.sin(u * 26) * 1.8) * 0.5 + 0.5;
      col = mixRgb([18, 22, 46], col, 0.72);
      const gl = Math.exp(-Math.abs(u - 0.66) * (10 + (v - horizon) * 12)) * ripple;
      col = mixRgb(col, [255, 214, 152], gl * 0.65);
    }
    return col;
  }
  if (scene === 'yuzu-coast') {
    const horizon = 0.52;
    if (v < horizon) {
      let sky = mixRgb([26, 112, 212], [126, 198, 245], smoothstep(0, 0.4, v));
      sky = mixRgb(sky, [255, 234, 196], smoothstep(0.34, horizon, v) * 0.7);
      const sun = Math.hypot(u - 0.28, (v - 0.26) * 0.72);
      sky = mixRgb(sky, [255, 248, 224], Math.exp(-sun * 7) * 0.75);
      const cloud =
        smoothstep(0.2, 0.75, Math.sin(u * 9 + 0.5) * Math.cos(v * 14 - 1.2) + 0.35) *
        smoothstep(0.45, 0.14, v) *
        0.35;
      return mixRgb(sky, [255, 250, 244], cloud);
    }
    const depth = (v - horizon) / (1 - horizon);
    let sea = mixRgb([24, 134, 168], [10, 62, 108], smoothstep(0, 0.85, depth));
    const foam = Math.sin(v * 95 + Math.sin(u * 18) * 2.2) * 0.5 + 0.5;
    sea = mixRgb(sea, [186, 240, 248], Math.pow(foam, 6) * 0.45);
    const cliff = 0.56 + (u - 0.55) * 0.42 + ridge(u * 2.2, 2.5) * 0.04;
    if (u > 0.52 && v > cliff - 0.18 && v < 0.88) {
      const lit = smoothstep(0.52, 0.85, u);
      sea = mixRgb([56, 86, 64], [198, 152, 92], lit * 0.55);
    }
    return sea;
  }
  if (scene === 'alpine-mist') {
    let col = mixRgb([196, 210, 224], [240, 244, 248], smoothstep(0, 0.55, v));
    const p1 = 0.34 + Math.abs(Math.sin(u * 4.4 + 0.6)) * 0.18 + ridge(u * 1.8, 0.7) * 0.06;
    const p2 = 0.5 + ridge(u * 1.4, 2.8) * 0.09;
    const p3 = 0.68 + ridge(u * 2.1, 5.4) * 0.06;
    if (v > p1) {
      const snow = smoothstep(p1 + 0.1, p1, v);
      col = mixRgb([76, 94, 118], [238, 244, 252], snow * 0.8);
    }
    col = mixRgb(col, [224, 232, 240], smoothstep(0.46, 0.62, v) * 0.55);
    if (v > p2) col = mixRgb([44, 62, 82], [110, 128, 146], smoothstep(p2, p2 + 0.18, v));
    if (v > p3) col = mixRgb([18, 30, 42], [32, 46, 60], smoothstep(p3, 1, v));
    return col;
  }
  if (scene === 'botanical-yuzu') {
    let col = mixRgb([244, 236, 222], [224, 208, 184], smoothstep(0, 1, v * 0.8 + u * 0.2));
    // Soft table shadow
    if (v > 0.72) col = mixRgb(col, [196, 178, 152], smoothstep(0.72, 0.76, v) * 0.65);
    const sh = Math.hypot((u - 0.53) * 0.85, (v - 0.75) * 3.2);
    col = mixRgb(col, [118, 98, 74], Math.exp(-sh * sh * 6) * 0.45);
    // Crisp green leaf behind fruit
    const lx = (u - 0.58) * 1.15;
    const ly = (v - 0.34) * 1.35;
    const rotX = lx * 0.78 - ly * 0.62;
    const rotY = lx * 0.62 + ly * 0.78;
    if (Math.hypot(rotX * 0.9, rotY * 2.3) < 0.22) {
      const vein = Math.exp(-Math.abs(rotY) * 36) * 0.25;
      col = mixRgb([58, 116, 62], [116, 170, 96], smoothstep(-0.2, 0.2, rotX) + vein);
    }
    // Golden Yuzu sphere with studio lighting and dimpled peel texture
    const fx = u - 0.46;
    const fy = (v - 0.55) * 0.76;
    const r = Math.hypot(fx, fy);
    const radius = 0.225;
    if (r < radius) {
      const nz = Math.sqrt(Math.max(0, 1 - (r / radius) ** 2));
      const nx = fx / radius;
      const ny = fy / radius;
      const light = Math.max(0, nx * -0.48 + ny * -0.56 + nz * 0.68);
      const spec = Math.pow(Math.max(0, nx * -0.35 + ny * -0.45 + nz * 0.82), 18);
      const dimple = (Math.sin(u * 210) * Math.cos(v * 180) + 1) * 0.04;
      const base = mixRgb([204, 134, 14], [254, 212, 54], Math.min(1, light * 1.15 - dimple));
      col = mixRgb(base, [255, 250, 224], spec * 0.7);
    }
    return col;
  }
  if (scene === 'neon-rain') {
    let col = mixRgb([10, 14, 30], [24, 18, 48], v);
    const orbs: readonly (readonly [number, number, number, RGB])[] = [
      [0.22, 0.34, 0.13, [255, 72, 136]],
      [0.52, 0.28, 0.16, [52, 210, 255]],
      [0.78, 0.42, 0.14, [255, 178, 64]],
      [0.36, 0.56, 0.1, [164, 96, 255]],
      [0.68, 0.62, 0.11, [255, 88, 92]],
      [0.16, 0.68, 0.09, [64, 240, 198]],
    ];
    for (const [ox, oy, rad, rgb] of orbs) {
      const d = Math.hypot((u - ox) * 1.25, v - oy);
      const disc = 1 - smoothstep(rad * 0.72, rad, d);
      const halo = Math.exp(-d * 6.5) * 0.38;
      col = mixRgb(col, rgb, Math.min(1, disc * 0.62 + halo));
    }
    if (v > 0.68) {
      const streak = Math.sin(u * 48 + v * 12) * 0.5 + 0.5;
      col = mixRgb(col, [255, 140, 210], streak * (v - 0.68) * 0.55);
    }
    return col;
  }
  // golden-dunes
  let col = mixRgb([44, 96, 166], [234, 198, 152], smoothstep(0, 0.44, v));
  const d1 = 0.42 + Math.sin(u * 4.2 + 0.4) * 0.055;
  const d2 = 0.58 + Math.sin(u * 3.1 - 1.2) * 0.075;
  const d3 = 0.76 + Math.sin(u * 5.0 + 2.1) * 0.05;
  if (v > d1) col = mixRgb([214, 152, 92], [148, 86, 48], smoothstep(0.15, 0.85, u));
  if (v > d2) {
    const crest = 0.48 + (v - d2) * 0.4;
    col =
      u < crest
        ? mixRgb([244, 186, 114], [224, 150, 82], v)
        : mixRgb([126, 68, 38], [88, 44, 28], v);
  }
  if (v > d3) col = mixRgb([198, 128, 72], [112, 58, 32], smoothstep(0.2, 0.9, u));
  return col;
}

/** Generates a real valid PNG photograph for a built-in YuzuOS gallery scene. */
export function renderSamplePhotoPng(
  scene: SamplePhotoScene,
  width = 480,
  height = 320,
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = y / Math.max(1, height - 1);
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const u = x / Math.max(1, width - 1);
      const [r, g, b] = sampleScenePixel(scene, u, v);
      const at = row + x * 4;
      rgba[at] = clampByte(r);
      rgba[at + 1] = clampByte(g);
      rgba[at + 2] = clampByte(b);
      rgba[at + 3] = 255;
    }
  }
  return encodePng(rgba, width, height);
}
