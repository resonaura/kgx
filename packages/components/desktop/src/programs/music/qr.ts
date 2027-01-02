/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Self-contained standard ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level L,
 * Versions 1–10 up to 271 UTF-8 bytes) returning a crisp scannable SVG data URI with zero
 * external network requests.
 */

// [totalCodewords, ecCodewordsPerBlock, numBlocks] for EC Level L, Versions 1..10
const EC_L: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [26, 7, 1],
  [44, 10, 1],
  [70, 15, 1],
  [100, 20, 1],
  [134, 26, 1],
  [172, 18, 2],
  [196, 20, 2],
  [242, 24, 2],
  [292, 30, 2],
  [346, 18, 4],
];

const ALIGN_POS: readonly (readonly number[])[] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]!;
}

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGenerator(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ poly[j]!;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j += 1) {
      rem[j] = rem[j]! ^ gfMul(gen[j + 1]!, factor);
    }
  }
  return rem;
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v < EC_L.length; v += 1) {
    const [total, ecPerBlock, blocks] = EC_L[v]!;
    const dataCap = total - ecPerBlock * blocks;
    const headerBits = 4 + (v < 10 ? 8 : 16);
    if (Math.ceil((headerBits + byteLen * 8) / 8) <= dataCap) return v;
  }
  return 10;
}

function encodeCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [total, ecPerBlock, numBlocks] = EC_L[version]!;
  const dataCap = total - ecPerBlock * numBlocks;
  const maxBytes = dataCap - (version < 10 ? 2 : 3);
  const payload = bytes.length > maxBytes ? bytes.subarray(0, maxBytes) : bytes;

  const bits: number[] = [];
  const pushBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(payload.length, version < 10 ? 8 : 16);
  for (const b of payload) pushBits(b, 8);
  const capBits = dataCap * 8;
  pushBits(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(dataCap);
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | (bits[i + j] ?? 0);
    data[i >> 3] = b;
  }
  let padIdx = bits.length >> 3;
  let toggle = 0;
  while (padIdx < dataCap) {
    data[padIdx++] = toggle === 0 ? 0xec : 0x11;
    toggle ^= 1;
  }

  const shortBlocks = numBlocks - (dataCap % numBlocks);
  const shortLen = Math.floor(dataCap / numBlocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const len = shortLen + (b >= shortBlocks ? 1 : 0);
    const slice = data.subarray(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, ecPerBlock));
  }

  const out = new Uint8Array(total);
  let pos = 0;
  const maxBlockLen = shortLen + (shortBlocks < numBlocks ? 1 : 0);
  for (let i = 0; i < maxBlockLen; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) out[pos++] = blk[i]!;
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const ec of ecBlocks) out[pos++] = ec[i]!;
  }
  return out;
}

function bchFormat(ecBits: number, mask: number): number {
  const data = (ecBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersion(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i -= 1) if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  return (version << 12) | rem;
}

/** Generates a 2D boolean QR module matrix (`true` = dark module). */
export function encodeQrMatrix(text: string): readonly (readonly boolean[])[] {
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length);
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );

  const setFn = (r: number, c: number, dark: boolean): void => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r]![c] = dark;
    reserved[r]![c] = true;
  };

  const placeFinder = (top: number, left: number): void => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inside &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(top + dr, left + dc, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  const aligns = ALIGN_POS[version] ?? [];
  for (const r of aligns) {
    for (const c of aligns) {
      if (reserved[r]?.[c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8]![i]) setFn(8, i, false);
    if (!reserved[i]![8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  if (version >= 7) {
    const vBits = bchVersion(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((vBits >>> i) & 1);
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  const codewords = encodeCodewords(bytes, version);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  const mask = 0; // (r + c) % 2 === 0
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    const upward = ((size - 1 - col) >> 1) % 2 === 0;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (reserved[r]![c]) continue;
        const bit =
          bitIdx < totalBits
            ? Boolean((codewords[bitIdx >> 3]! >>> (7 - (bitIdx & 7))) & 1)
            : false;
        bitIdx += 1;
        modules[r]![c] = (r + c) % 2 === 0 ? !bit : bit;
      }
    }
  }

  // Format bits (EC Level L = 0b01, mask = 0)
  const fmt = bchFormat(0b01, mask);
  for (let i = 0; i <= 5; i += 1) setFn(8, i, Boolean((fmt >>> i) & 1));
  setFn(8, 7, Boolean((fmt >>> 6) & 1));
  setFn(8, 8, Boolean((fmt >>> 7) & 1));
  setFn(7, 8, Boolean((fmt >>> 8) & 1));
  for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, Boolean((fmt >>> i) & 1));
  for (let i = 0; i < 8; i += 1) setFn(size - 1 - i, 8, Boolean((fmt >>> i) & 1));
  for (let i = 8; i < 15; i += 1) setFn(8, size - 15 + i, Boolean((fmt >>> i) & 1));
  setFn(size - 8, 8, true);

  return modules;
}

/** Renders a scannable QR code as a crisp white-backed SVG `data:` URI ready for `<Image>`. */
export function qrSvgDataUri(text: string): string {
  const m = encodeQrMatrix(text);
  const n = m.length;
  const quiet = 3;
  const dim = n + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (m[r]![c]) rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges">` +
    `<rect width="${dim}" height="${dim}" rx="3" fill="#ffffff"/>` +
    `<path d="${rects.join('')}" fill="#0b0c10"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
