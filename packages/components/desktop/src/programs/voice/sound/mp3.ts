/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FOURS, PAIRS, WINDOW, type Book } from './codes.js';

const LINES = 576;
const BANDS = 32;
const SLOTS = 18;
const SIDE = 17 * 8;
const MOST_BITS = 4095;
/** The largest value that a table with extra bits can say. */
const MOST = 8191 + 15;
const EXTRA_16 = [1, 2, 3, 4, 6, 8, 10, 13];
const EXTRA_24 = [4, 5, 6, 7, 8, 9, 11, 13];

const RATES: Readonly<
  Record<number, { readonly code: number; readonly edges: readonly number[] }>
> = {
  48000: {
    code: 1,
    edges: [4, 4, 4, 4, 4, 4, 6, 6, 6, 8, 10, 12, 16, 18, 22, 28, 34, 40, 46, 54, 54, 192],
  },
  32000: {
    code: 2,
    edges: [4, 4, 4, 4, 4, 4, 6, 6, 8, 10, 12, 16, 20, 24, 30, 38, 46, 56, 68, 84, 102, 26],
  },
};
const KILOBITS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

export const hasMp3Rate = (rate: number): boolean => rate in RATES;

class Bits {
  readonly bytes: Uint8Array;
  at = 0;
  constructor(length: number) {
    this.bytes = new Uint8Array(length);
  }
  put(value: number, count: number): void {
    for (let bit = count - 1; bit >= 0; bit -= 1) {
      if ((value >>> bit) & 1) this.bytes[this.at >> 3]! |= 128 >> (this.at & 7);
      this.at += 1;
    }
  }
}

const cosines = (rows: number, columns: number, angle: (row: number, column: number) => number) =>
  Float64Array.from({ length: rows * columns }, (_, at) =>
    Math.cos(angle(Math.floor(at / columns), at % columns)),
  );
const SPLIT = cosines(BANDS, 64, (band, at) => ((2 * band + 1) * (at - 16) * Math.PI) / 64);
const TURN = cosines(SLOTS, 36, (line, at) => (Math.PI / 72) * (2 * at + 19) * (2 * line + 1)).map(
  (value, at) => (value * Math.sin((Math.PI / 36) * ((at % 36) + 0.5))) / 9,
);
const LEAKS = [-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037];
const STAY = LEAKS.map((leak) => 1 / Math.hypot(1, leak));
const CROSS = LEAKS.map((leak) => leak / Math.hypot(1, leak));

/** Turns sound into lines of its spectrum, a granule of 576 at a time. */
class Spectrum {
  private readonly past = new Float64Array(512);
  private slots = new Float64Array(BANDS * SLOTS);
  private before = new Float64Array(BANDS * SLOTS);
  private readonly sums = new Float64Array(64);

  take(sound: ArrayLike<number>, from: number): Float64Array {
    [this.slots, this.before] = [this.before, this.slots];
    const { past, slots, before, sums } = this;
    for (let slot = 0; slot < SLOTS; slot += 1) {
      past.copyWithin(BANDS, 0, 512 - BANDS);
      for (let at = 0; at < BANDS; at += 1)
        past[BANDS - 1 - at] = (sound[from + slot * BANDS + at] ?? 0) / 32768;
      for (let at = 0; at < 64; at += 1) {
        let sum = 0;
        for (let turn = at; turn < 512; turn += 64) sum += past[turn]! * WINDOW[turn]!;
        sums[at] = sum / (65536 * 32);
      }
      for (let band = 0; band < BANDS; band += 1) {
        let sum = 0;
        for (let at = 0; at < 64; at += 1) sum += SPLIT[band * 64 + at]! * sums[at]!;
        slots[band * SLOTS + slot] = band & slot & 1 ? -sum : sum;
      }
    }
    const lines = new Float64Array(LINES);
    for (let band = 0; band < BANDS; band += 1)
      for (let line = 0; line < SLOTS; line += 1) {
        let sum = 0;
        for (let at = 0; at < SLOTS; at += 1)
          sum +=
            before[band * SLOTS + at]! * TURN[line * 36 + at]! +
            slots[band * SLOTS + at]! * TURN[line * 36 + SLOTS + at]!;
        lines[band * SLOTS + line] = sum;
      }
    for (let edge = SLOTS; edge < LINES; edge += SLOTS)
      for (let at = 0; at < 8; at += 1) {
        const [low, high] = [lines[edge - 1 - at]!, lines[edge + at]!];
        lines[edge - 1 - at] = low * STAY[at]! + high * CROSS[at]!;
        lines[edge + at] = high * STAY[at]! - low * CROSS[at]!;
      }
    return lines;
  }
}

interface Table {
  readonly book: Book;
  readonly number: number;
  readonly extra: number;
}
const NO_TABLE: Table = { book: PAIRS[0]!, number: 0, extra: 0 };

const lengthOf = (word: number): number => 31 - Math.clz32(word);

function pairBits({ book, extra, number }: Table, values: Int32Array, from: number, to: number) {
  if (number === 0) return 0;
  let bits = 0;
  for (let at = from; at < to; at += 2) {
    const [x, y] = [values[at]!, values[at + 1]!];
    if (extra > 0) bits += (x > 14 ? extra : 0) + (y > 14 ? extra : 0);
    bits += lengthOf(book.words[Math.min(15, x) * book.size + Math.min(15, y)]!);
    bits += (x > 0 ? 1 : 0) + (y > 0 ? 1 : 0);
  }
  return bits;
}

/** The table that says these values in the fewest bits. */
function tableFor(values: Int32Array, from: number, to: number): Table & { readonly bits: number } {
  let most = 0;
  for (let at = from; at < to; at += 1) most = Math.max(most, values[at]!);
  if (most === 0) return { ...NO_TABLE, bits: 0 };
  const tables: Table[] = [];
  for (const book of PAIRS) {
    if (book.table < 16) {
      if (book.size > most) tables.push({ book, number: book.table, extra: 0 });
      continue;
    }
    const extras = book.table === 16 ? EXTRA_16 : EXTRA_24;
    const at = extras.findIndex((extra) => most - 15 < 2 ** extra);
    if (at >= 0) tables.push({ book, number: book.table + at, extra: extras[at]! });
  }
  let best = { ...NO_TABLE, bits: Infinity };
  for (const table of tables) {
    const bits = pairBits(table, values, from, to);
    if (bits < best.bits) best = { ...table, bits };
  }
  return best;
}

interface Granule {
  readonly values: Int32Array;
  readonly lines: Float64Array;
  readonly gain: number;
  readonly bits: number;
  readonly pairs: number;
  readonly fours: number;
  readonly fourTable: 0 | 1;
  readonly ends: readonly [number, number, number];
  readonly parts: readonly [number, number];
  readonly tables: readonly Table[];
}

function fourOf(values: Int32Array, at: number): number {
  return (values[at]! << 3) | (values[at + 1]! << 2) | (values[at + 2]! << 1) | values[at + 3]!;
}
const fourWord = (table: 0 | 1, four: number): number =>
  table === 0 ? FOURS[four]! : 16 | (15 - four);

function shape(lines: Float64Array, power: Float64Array, gain: number, edges: readonly number[]) {
  const values = new Int32Array(LINES);
  const scale = 2 ** ((-3 / 16) * (gain - 210));
  let end = 0;
  for (let at = 0; at < LINES; at += 1) {
    const value = Math.floor(power[at]! * scale + 0.4054);
    if (value > MOST) return null;
    if (value > 0) end = at + 1;
    values[at] = value;
  }
  end += end & 1;
  let small = end;
  while (small >= 4 && fourOf(values, small - 4) < 16 && smallAt(values, small - 4)) small -= 4;
  // Four values go together, and the last of them may be past what there is.
  const fours = (end - small) >> 2;
  let [fourBits, otherBits] = [0, 0];
  for (let at = small; at < end; at += 4) {
    const four = fourOf(values, at);
    fourBits += lengthOf(fourWord(0, four));
    otherBits += 4;
    for (let bit = four; bit > 0; bit &= bit - 1)
      [fourBits, otherBits] = [fourBits + 1, otherBits + 1];
  }
  let bands = 0;
  while (bands < edges.length - 1 && edges[bands]! < small) bands += 1;
  const first = Math.max(1, Math.min(16, Math.round(bands / 3)));
  const second = Math.max(1, Math.min(8, Math.round(bands / 3)));
  const ends = [
    Math.min(small, edges[first - 1] ?? LINES),
    Math.min(small, edges[first + second - 1] ?? LINES),
    small,
  ] as const;
  const tables = [
    tableFor(values, 0, ends[0]),
    tableFor(values, ends[0], ends[1]),
    tableFor(values, ends[1], ends[2]),
  ];
  const bits = tables.reduce((sum, table) => sum + table.bits, Math.min(fourBits, otherBits));
  const granule: Granule = {
    values,
    lines,
    gain,
    bits,
    pairs: small / 2,
    fours,
    fourTable: otherBits < fourBits ? 1 : 0,
    ends,
    parts: [first, second],
    tables,
  };
  return granule;
}
const smallAt = (values: Int32Array, at: number): boolean =>
  values[at]! < 2 && values[at + 1]! < 2 && values[at + 2]! < 2 && values[at + 3]! < 2;

/** As fine as the bits allow. */
function fit(lines: Float64Array, room: number, edges: readonly number[]): Granule {
  const power = lines.map((line) => Math.abs(line) ** 0.75);
  let [low, high] = [0, 255];
  let best: Granule | null = null;
  while (low <= high) {
    const gain = (low + high) >> 1;
    const granule = shape(lines, power, gain, edges);
    if (granule && granule.bits <= Math.min(room, MOST_BITS)) {
      best = granule;
      high = gain - 1;
    } else low = gain + 1;
  }
  const silent = best ?? shape(new Float64Array(LINES), new Float64Array(LINES), 210, edges);
  if (!silent) throw new Error('Nothing fits in an MP3 frame.');
  return silent;
}

function write(out: Bits, granule: Granule): void {
  const { values, lines, ends, tables, fourTable, pairs, fours } = granule;
  const sign = (at: number): void => {
    if (values[at]! > 0) out.put(lines[at]! < 0 ? 1 : 0, 1);
  };
  let at = 0;
  tables.forEach(({ book, number, extra }, region) => {
    if (number === 0) {
      at = ends[region]!;
      return;
    }
    for (; at < ends[region]!; at += 2) {
      const pair = [values[at]!, values[at + 1]!] as const;
      const word = book.words[Math.min(15, pair[0]) * book.size + Math.min(15, pair[1])]!;
      out.put(word, lengthOf(word));
      pair.forEach((value, side) => {
        if (extra > 0 && value > 14) out.put(value - 15, extra);
        sign(at + side);
      });
    }
  });
  for (let four = 0; four < fours; four += 1) {
    const from = pairs * 2 + four * 4;
    const word = fourWord(fourTable, fourOf(values, from));
    out.put(word, lengthOf(word));
    for (let side = 0; side < 4; side += 1) sign(from + side);
  }
}

/**
 * Makes an MP3 of one channel at a steady rate of bits. Every frame stands by itself, so the file
 * can be cut anywhere. `rest` is waited for now and then, to let the window go on.
 */
export async function encodeMp3(
  sound: Int16Array,
  rate: number,
  {
    kilobits = 128,
    rest,
  }: { readonly kilobits?: number; readonly rest?: () => Promise<void> } = {},
): Promise<Uint8Array> {
  const known = RATES[rate];
  const bitrate = KILOBITS.indexOf(kilobits);
  if (!known || bitrate < 1) throw new Error(`An MP3 of ${rate} Hz is not made here.`);
  let sum = 0;
  const edges = known.edges.map((width) => (sum += width));
  const size = Math.floor((144_000 * kilobits) / rate);
  // The filters hold back this much of the end.
  const frames = Math.ceil((sound.length + 1105) / (2 * LINES));
  const bytes = new Uint8Array(frames * size);
  const spectrum = new Spectrum();
  for (let frame = 0; frame < frames; frame += 1) {
    if (rest && frame % 64 === 63) await rest();
    const room = size * 8 - 32 - SIDE;
    const first = fit(spectrum.take(sound, frame * 2 * LINES), room / 2, edges);
    const second = fit(spectrum.take(sound, (frame * 2 + 1) * LINES), room - first.bits, edges);
    const out = new Bits(size);
    out.put(0xfffb, 16);
    out.put((bitrate << 4) | (known.code << 2), 8);
    out.put(0b11000100, 8);
    // Where the data begins, what is private and whether the scales are shared.
    out.put(0, 18);
    for (const granule of [first, second]) {
      out.put(granule.bits, 12);
      out.put(granule.pairs, 9);
      out.put(granule.gain, 8);
      out.put(0, 5);
      for (const { number } of granule.tables) out.put(number, 5);
      out.put(granule.parts[0] - 1, 4);
      out.put(granule.parts[1] - 1, 3);
      out.put(0, 2);
      out.put(granule.fourTable, 1);
    }
    write(out, first);
    write(out, second);
    bytes.set(out.bytes, frame * size);
  }
  return bytes;
}
