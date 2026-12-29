/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { exposureLabel, shotOf } from '../../src/programs/media/shot.js';

type Note = readonly [id: number, type: number, values: string | readonly number[]];

/** Notes as a camera packs them, in the order of bytes that `little` says. */
function notes(lists: readonly (readonly Note[])[], little: boolean): Uint8Array {
  const out = new DataView(new ArrayBuffer(2048));
  out.setUint16(0, little ? 0x4949 : 0x4d4d);
  out.setUint16(2, 42, little);
  out.setUint32(4, 8, little);
  const starts = lists.map((_, at) => 8 + at * 200);
  let free = 1000;
  lists.forEach((list, which) => {
    const start = starts[which] ?? 8;
    out.setUint16(start, list.length, little);
    list.forEach(([id, type, values], index) => {
      const at = start + 2 + index * 12;
      out.setUint16(at, id, little);
      out.setUint16(at + 2, type, little);
      if (typeof values === 'string') {
        const text = `${values}\0`;
        out.setUint32(at + 4, text.length, little);
        const to = text.length <= 4 ? at + 8 : free;
        if (text.length > 4) out.setUint32(at + 8, free, little);
        for (let one = 0; one < text.length; one += 1) out.setUint8(to + one, text.charCodeAt(one));
        if (text.length > 4) free += text.length + (text.length % 2);
        return;
      }
      const pairs = type === 5 || type === 10;
      out.setUint32(at + 4, pairs ? values.length / 2 : values.length, little);
      if (type === 3) out.setUint16(at + 8, values[0] ?? 0, little);
      else if (type === 1) out.setUint8(at + 8, values[0] ?? 0);
      else if (type === 4) out.setUint32(at + 8, values[0] ?? 0, little);
      else {
        out.setUint32(at + 8, free, little);
        for (const value of values) {
          out.setInt32(free, value, little);
          free += 4;
        }
      }
    });
  });
  return new Uint8Array(out.buffer);
}

const packed = (little: boolean): Uint8Array =>
  notes(
    [
      [
        [0x010f, 2, 'Yuzu'],
        [0x0110, 2, 'Y1'],
        [0x8769, 4, [208]],
        [0x8825, 4, [408]],
      ],
      [
        [0x829a, 5, [1, 250]],
        [0x829d, 5, [28, 10]],
        [0x8827, 3, [400]],
        [0x9003, 2, '2026:07:01 18:40:05'],
        [0x9204, 10, [-7, 10]],
        [0x9209, 3, [16]],
        [0x920a, 5, [350, 10]],
      ],
      [
        [1, 2, 'S'],
        [2, 5, [33, 1, 30, 1, 0, 1]],
        [3, 2, 'E'],
        [4, 5, [151, 1, 12, 1, 36, 1]],
        [5, 1, [0]],
        [6, 5, [58, 1]],
      ],
    ],
    little,
  );

const jpegWith = (inside: Uint8Array): Uint8Array => {
  const size = inside.length + 8;
  const head = [0xff, 0xd8, 0xff, 0xe1, size >> 8, size & 255, 0x45, 0x78, 0x69, 0x66, 0, 0];
  return Uint8Array.from([...head, ...inside, 0xff, 0xda]);
};

describe('what a camera wrote', () => {
  it.each([true, false])('is read in both orders of bytes (little: %s)', (little) => {
    expect(shotOf(jpegWith(packed(little)))).toMatchObject({
      make: 'Yuzu',
      model: 'Y1',
      taken: '2026-07-01T18:40:05',
      exposure: 0.004,
      aperture: 2.8,
      iso: 400,
      focal: 35,
      bias: -0.7,
      flash: false,
      place: { latitude: -33.5, longitude: 151.21 },
      altitude: 58,
    });
  });

  it('is nothing in a photo without notes, or with damaged ones', () => {
    expect(shotOf(Uint8Array.of(0xff, 0xd8, 0xff, 0xda, 0, 0))).toBeNull();
    const broken = packed(true).slice(0, 40);
    expect(() => shotOf(jpegWith(broken))).not.toThrow();
    const endless = packed(true);
    new DataView(endless.buffer).setUint32(4, 0xffff_fff0, true);
    expect(shotOf(jpegWith(endless))).toBeNull();
  });

  it('says a time as cameras do', () => {
    expect([exposureLabel(0.004), exposureLabel(0.5), exposureLabel(30)]).toEqual([
      '1/250',
      '0.5',
      '30',
    ]);
  });
});
