/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { FrameDecoder, FrameError, encodeFrame, type Value } from '../src/index.js';

function concat(...chunks: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
function payload(...bytes: number[]): Uint8Array {
  const frame = new Uint8Array(4 + bytes.length);
  new DataView(frame.buffer).setUint32(0, bytes.length);
  frame.set(bytes, 4);
  return frame;
}

describe('length-prefixed MessagePack frames', () => {
  it('uses a network-order length and owns outgoing bytes', () => {
    const original = new Uint8Array([4, 5]);
    const frame = encodeFrame(original);
    expect([...frame]).toEqual([0, 0, 0, 4, 0xc4, 2, 4, 5]);
    original[0] = 99;
    expect(frame[6]).toBe(4);
  });

  it('delivers the same messages at every split, byte by byte and coalesced', () => {
    const values: Value[] = [
      { v: 1, type: 'hello', text: 'Привет 😀' },
      [null, true, -5],
      new Uint8Array([0, 255]),
      'last',
    ];
    const stream = concat(...values.map((value) => encodeFrame(value)));
    for (let split = 0; split <= stream.length; split++) {
      const messages: Value[] = [];
      const reader = new FrameDecoder((value) => messages.push(value));
      reader.push(stream.subarray(0, split));
      reader.push(new Uint8Array());
      reader.push(stream.subarray(split));
      reader.end();
      reader.end();
      expect(messages, `split ${split}`).toEqual(values);
    }
    const messages: Value[] = [];
    const reader = new FrameDecoder((value) => messages.push(value));
    for (const byte of stream) reader.push(Uint8Array.of(byte));
    reader.end();
    expect(messages).toEqual(values);
  });

  it('does not retain or mutate input buffers after push returns', () => {
    const frame = encodeFrame('hello');
    const messages: Value[] = [];
    const reader = new FrameDecoder((value) => messages.push(value));
    const first = frame.slice(0, 6);
    reader.push(first);
    first.fill(0);
    reader.push(frame.subarray(6));
    reader.end();
    expect(messages).toEqual(['hello']);
  });

  it('rejects empty/oversized headers before allocating a payload, and accepts the exact limit', () => {
    for (const size of [0, 9, 0xffffffff]) {
      const header = new Uint8Array(4);
      new DataView(header.buffer).setUint32(0, size);
      expect(() =>
        new FrameDecoder(() => {
          throw new Error('Unexpected delivery');
        }, 8).push(header),
      ).toThrowError(expect.objectContaining({ code: 'size' }));
    }
    const messages: Value[] = [];
    const reader = new FrameDecoder((value) => messages.push(value), 2);
    reader.push(encodeFrame('a', 2));
    reader.end();
    expect(messages).toEqual(['a']);
    expect(() => encodeFrame('ab', 2)).toThrowError(expect.objectContaining({ code: 'size' }));
    for (const size of [0, -1, 1.5, NaN, Infinity, 0x100000000]) {
      expect(() => new FrameDecoder(() => undefined, size)).toThrow(RangeError);
      expect(() => encodeFrame(null, size)).toThrow(RangeError);
    }
  });

  it('detects EOF at every incomplete header/payload boundary', () => {
    const frame = encodeFrame({ unicode: '世界' });
    for (let length = 1; length < frame.length; length++) {
      const reader = new FrameDecoder(() => {
        throw new Error('Unexpected delivery');
      });
      reader.push(frame.subarray(0, length));
      expect(() => reader.end(), `EOF at ${length}`).toThrowError(
        expect.objectContaining({ code: 'truncated' }),
      );
      expect(() => reader.push(frame)).toThrow(FrameError);
    }
    const reader = new FrameDecoder(() => undefined);
    reader.end();
    expect(() => reader.push(new Uint8Array())).toThrowError(
      expect.objectContaining({ code: 'closed' }),
    );
  });

  it('fails terminally on malformed, trailing, deeply nested or unsupported MessagePack', () => {
    const malformed = [
      payload(0xc1),
      payload(0xa2, 0x61),
      payload(0xc0, 0xc0),
      payload(0xd4, 0, 0),
      payload(...Array.from({ length: 66 }, () => 0x91), 0xc0),
    ];
    for (const bad of malformed) {
      const messages: Value[] = [];
      const reader = new FrameDecoder((value) => messages.push(value));
      expect(() =>
        reader.push(concat(encodeFrame('before'), bad, encodeFrame('after'))),
      ).toThrowError(expect.objectContaining({ code: 'payload' }));
      expect(messages).toEqual(['before']);
      expect(() => reader.push(encodeFrame('retry'))).toThrow(FrameError);
      expect(() => reader.end()).toThrow(FrameError);
    }
  });

  it('rejects non-finite floats before they enter protocol values', () => {
    for (const value of [NaN, Infinity, -Infinity])
      for (const size of [4, 8]) {
        const bytes = new Uint8Array(size + 1);
        bytes[0] = size === 4 ? 0xca : 0xcb;
        const view = new DataView(bytes.buffer);
        if (size === 4) view.setFloat32(1, value);
        else view.setFloat64(1, value);
        const reader = new FrameDecoder(() => undefined);
        expect(() => reader.push(payload(...bytes))).toThrowError(
          expect.objectContaining({ code: 'payload' }),
        );
      }
  });

  it('propagates consumer errors and stops before the next coalesced frame', () => {
    const failure = new Error('consumer failed');
    let count = 0;
    const reader = new FrameDecoder(() => {
      count++;
      throw failure;
    });
    expect(() => reader.push(concat(encodeFrame(1), encodeFrame(2)))).toThrow(failure);
    expect(count).toBe(1);
    expect(() => reader.end()).toThrow(failure);
    let recursive: FrameDecoder;
    recursive = new FrameDecoder(() => recursive.push(encodeFrame(2)));
    expect(() => recursive.push(encodeFrame(1))).toThrowError(
      expect.objectContaining({ code: 'reentrant' }),
    );
  });
});
