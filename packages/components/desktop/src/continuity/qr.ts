/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1..10)
 * used to render scannable iOS Shortcuts setup QR codes inside Settings -> Focus.
 */

export interface QrMatrix {
  readonly size: number;
  readonly modules: readonly (readonly boolean[])[];
}

// Version 1..10 Level L: [dataCodewords, ecCodewordsPerBlock, numBlocks]
const VERSION_TABLE: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [19, 7, 1], // v1 (21x21)
  [34, 10, 1], // v2 (25x25)
  [55, 15, 1], // v3 (29x29)
  [80, 20, 1], // v4 (33x33)
  [108, 26, 1], // v5 (37x37)
  [136, 18, 2], // v6 (41x41)
  [156, 20, 2], // v7 (45x45)
  [194, 24, 2], // v8 (49x49)
  [232, 30, 2], // v9 (53x53)
  [274, 18, 4], // v10 (57x57)
];

const ALIGNMENT: readonly (readonly number[])[] = [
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

// Format info bits for ECC Level L (01) and Mask 0 (000) -> 0x77C4 (15 bits, MSB first)
const FORMAT_BITS_L_M0 = 0x77c4;

// Version info bits (18 bits) for Versions 7..10
const VERSION_INFO: Readonly<Record<number, number>> = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
};

function gfMul(a: number, b: number): number {
  let x = a;
  let y = b;
  let r = 0;
  for (let i = 0; i < 8; i += 1) {
    if ((y & 1) !== 0) r ^= x;
    const hi = (x & 0x80) !== 0;
    x = (x << 1) & 0xff;
    if (hi) x ^= 0x1d;
    y >>= 1;
  }
  return r;
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    const next = Array.from({ length: poly.length + 1 }, () => 0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ poly[j]!;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j]!, root);
    }
    poly = next;
    root = gfMul(root, 2);
  }
  return poly.slice(1);
}

function rsRemainder(data: readonly number[], ecLen: number): number[] {
  const gen = rsGenerator(ecLen);
  const rem = Array.from({ length: ecLen }, () => 0);
  for (const byte of data) {
    const factor = byte ^ (rem.shift() ?? 0);
    rem.push(0);
    for (let i = 0; i < ecLen; i += 1) {
      rem[i] = (rem[i] ?? 0) ^ gfMul(gen[i]!, factor);
    }
  }
  return rem;
}

function encodeDataBits(bytes: Uint8Array, version: number, dataCap: number): number[] {
  const bits: number[] = [];
  const push = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };
  push(0b0100, 4); // Byte mode
  push(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) push(b, 8);
  const maxBits = dataCap * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j += 1) cw = (cw << 1) | (bits[i + j] ?? 0);
    codewords.push(cw);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (codewords.length < dataCap) {
    codewords.push(pads[p % 2]!);
    p += 1;
  }
  return codewords;
}

/** Generates a scannable QR code boolean matrix (true = dark module) for UTF-8 `text`. */
export function encodeQrMatrix(text: string): QrMatrix {
  const raw = new TextEncoder().encode(text);
  let version = 1;
  while (version < VERSION_TABLE.length - 1) {
    const cap = VERSION_TABLE[version]![0];
    const overhead = version >= 10 ? 3 : 2;
    if (raw.length + overhead <= cap) break;
    version += 1;
  }
  const [dataCap, ecPerBlock, numBlocks] = VERSION_TABLE[version]!;
  const truncated = raw.subarray(0, Math.max(0, dataCap - (version >= 10 ? 3 : 2)));
  const data = encodeDataBits(truncated, version, dataCap);

  const shortBlocks = numBlocks - (dataCap % numBlocks);
  const shortLen = Math.floor(dataCap / numBlocks);
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let off = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const len = shortLen + (b >= shortBlocks ? 1 : 0);
    const slice = data.slice(off, off + len);
    off += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, ecPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < shortLen + 1; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]!);
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const blk of ecBlocks) interleaved.push(blk[i]!);
  }

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const func = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const setFunc = (r: number, c: number, dark: boolean): void => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r]![c] = dark;
    func[r]![c] = true;
  };

  // Finder patterns + separators
  for (const [fr, fc] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ] as const) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inBox &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(fr + dr, fc + dc, dark);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = ALIGNMENT[version] ?? [];
  for (const cr of centers) {
    for (const cc of centers) {
      if (func[cr]![cc]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Format info (ECC L, Mask 0) + dark module
  const fmtBit = (i: number): boolean => ((FORMAT_BITS_L_M0 >> (14 - i)) & 1) === 1;
  for (let i = 0; i <= 5; i += 1) setFunc(8, i, fmtBit(i));
  setFunc(8, 7, fmtBit(6));
  setFunc(8, 8, fmtBit(7));
  setFunc(7, 8, fmtBit(8));
  for (let i = 9; i < 15; i += 1) setFunc(14 - i, 8, fmtBit(i));
  for (let i = 0; i < 8; i += 1) setFunc(8, size - 1 - i, fmtBit(14 - i));
  for (let i = 0; i < 7; i += 1) setFunc(size - 7 + i, 8, fmtBit(6 - i));
  setFunc(size - 8, 8, true);

  // Version info for v7+
  const vbits = VERSION_INFO[version];
  if (vbits !== undefined) {
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vbits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, dark);
      setFunc(c, r, dark);
    }
  }

  // Place data bits in zig-zag columns with Mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = interleaved.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (func[r]![c]) continue;
        const bit =
          bitIdx < totalBits
            ? ((interleaved[bitIdx >> 3]! >> (7 - (bitIdx & 7))) & 1) === 1
            : false;
        bitIdx += 1;
        grid[r]![c] = (r + c) % 2 === 0 ? !bit : bit;
      }
    }
  }
  return { size, modules: grid };
}
