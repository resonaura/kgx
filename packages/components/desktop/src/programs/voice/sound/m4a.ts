/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Coded sound for an M4A: blocks of AAC and the few bytes that tell how to read them. */
export interface AacTrack {
  readonly rate: number;
  readonly config: Uint8Array;
  readonly blocks: readonly Uint8Array[];
  /** Samples before the sound begins, which the coder put there. */
  readonly delay: number;
  /** Samples of the sound itself. */
  readonly length: number;
}

const BLOCK = 1024;

const joined = (parts: readonly Uint8Array[]): Uint8Array => {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
/** Whole numbers of 32 bits, the high byte first. */
const longs = (...values: readonly number[]): Uint8Array => {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, at) => view.setUint32(at * 4, value));
  return new Uint8Array(view.buffer);
};
const shorts = (...values: readonly number[]): Uint8Array =>
  Uint8Array.from(values.flatMap((value) => [(value >> 8) & 255, value & 255]));
const box = (name: string, ...inside: readonly Uint8Array[]): Uint8Array => {
  const body = joined(inside);
  return joined([longs(body.length + 8), text(name), body]);
};
/** The matrix that turns nothing. */
const PLAIN = longs(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** A part of the description of a stream: its kind, its length and what is in it. */
const part = (kind: number, ...inside: readonly Uint8Array[]): Uint8Array => {
  const body = joined(inside);
  return joined([Uint8Array.of(kind, 0x80, 0x80, 0x80, body.length), body]);
};

function sampleEntry({ rate, config }: AacTrack): Uint8Array {
  const reader = part(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), longs(0, 0), part(5, config));
  const stream = box(
    'esds',
    longs(0),
    part(3, shorts(1), Uint8Array.of(0), reader, part(6, Uint8Array.of(2))),
  );
  return box('mp4a', shorts(0, 0, 0, 1, 0, 0, 0, 0, 1, 16, 0, 0, rate, 0), stream);
}

const titleBoxes = (title: string): Uint8Array => {
  const value = box('data', longs(1, 0), text(title));
  const item = joined([longs(value.length + 8), Uint8Array.of(0xa9), text('nam'), value]);
  const handler = box('hdlr', longs(0, 0), text('mdirappl'), longs(0, 0), Uint8Array.of(0));
  return box('udta', box('meta', longs(0), handler, box('ilst', item)));
};

/** Puts blocks of AAC into the file that everyone plays. */
export function writeM4a(track: AacTrack, title: string): Uint8Array {
  const { rate, blocks, delay, length } = track;
  const whole = blocks.length * BLOCK;
  const head = box('ftyp', text('M4A '), longs(512), text('M4A isomiso2'));
  const movie = (place: number): Uint8Array =>
    box(
      'moov',
      box(
        'mvhd',
        longs(0, 0, 0, rate, length, 0x10000),
        shorts(0x100, 0),
        longs(0, 0),
        PLAIN,
        longs(0, 0, 0, 0, 0, 0, 2),
      ),
      box(
        'trak',
        box('tkhd', longs(7, 0, 0, 1, 0, length, 0, 0), shorts(0, 0, 0x100, 0), PLAIN, longs(0, 0)),
        // Leaves out what the coder put before the beginning.
        box('edts', box('elst', longs(0, 1, length, delay, 0x10000))),
        box(
          'mdia',
          box('mdhd', longs(0, 0, 0, rate, whole), shorts(0x55c4, 0)),
          box('hdlr', longs(0, 0), text('soun'), longs(0, 0, 0), text('Sound\0')),
          box(
            'minf',
            box('smhd', longs(0, 0)),
            box('dinf', box('dref', longs(0, 1), box('url ', longs(1)))),
            box(
              'stbl',
              box('stsd', longs(0, 1), sampleEntry(track)),
              box('stts', longs(0, 1, blocks.length, BLOCK)),
              box('stsc', longs(0, 1, 1, blocks.length, 1)),
              box('stsz', longs(0, 0, blocks.length, ...blocks.map((block) => block.length))),
              box('stco', longs(0, 1, place)),
            ),
          ),
        ),
      ),
      titleBoxes(title),
    );
  const place = head.length + movie(0).length + 8;
  return joined([head, movie(place), box('mdat', ...blocks)]);
}
