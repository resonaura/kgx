/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import {
  decodeJson,
  decodeMessagePack,
  encodeJson,
  encodeMessagePack,
  type Value,
} from '../src/index.js';

const hex = (bytes: Uint8Array) =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
const bytes = (text: string) =>
  Uint8Array.from(text.split(' ').map((byte) => Number.parseInt(byte, 16)));

describe('MessagePack', () => {
  it('writes the spec example and the smallest forms', () => {
    expect(hex(encodeMessagePack({ compact: true, schema: 0 }))).toBe(
      '82 a7 63 6f 6d 70 61 63 74 c3 a6 73 63 68 65 6d 61 00',
    );
    expect(hex(encodeMessagePack(null))).toBe('c0');
    expect(hex(encodeMessagePack(-1))).toBe('ff');
    expect(hex(encodeMessagePack(-33))).toBe('d2 ff ff ff df');
    expect(hex(encodeMessagePack(200))).toBe('cc c8');
    expect(hex(encodeMessagePack(70000))).toBe('ce 00 01 11 70');
    expect(hex(encodeMessagePack(1.5))).toBe('cb 3f f8 00 00 00 00 00 00');
    expect(hex(encodeMessagePack(Uint8Array.of(1, 2)))).toBe('c4 02 01 02');
    expect(hex(encodeMessagePack('é'))).toBe('a2 c3 a9');
  });

  it('round-trips every value kind across the length boundaries', () => {
    const values: Value[] = [
      true,
      false,
      0,
      127,
      128,
      255,
      256,
      65535,
      65536,
      0xffffffff,
      0x100000000,
      -32,
      -0x80000000,
      -0x80000001,
      Number.MAX_SAFE_INTEGER,
      3.25,
      '',
      'a'.repeat(31),
      'b'.repeat(32),
      'c'.repeat(256),
      'd'.repeat(65536),
      'Привет, 世界, 😀',
      new Uint8Array(300).fill(7),
      new Uint8Array(70000).fill(9),
      Array.from({ length: 16 }, (_, i) => i),
      Array.from({ length: 70000 }, () => 1),
      Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`k${i}`, i])),
      { nested: { list: [null, 'x', { deep: [1.5] }] } },
    ];
    for (const value of values) expect(decodeMessagePack(encodeMessagePack(value))).toEqual(value);
    expect(Object.is(decodeMessagePack(encodeMessagePack(-0)), -0)).toBe(true);
  });

  it('reads the forms other encoders write', () => {
    expect(decodeMessagePack(bytes('ca 3f c0 00 00'))).toBe(1.5);
    expect(decodeMessagePack(bytes('d0 80'))).toBe(-128);
    expect(decodeMessagePack(bytes('d1 80 00'))).toBe(-32768);
    expect(decodeMessagePack(bytes('cf 00 00 00 01 00 00 00 00'))).toBe(0x100000000);
    expect(decodeMessagePack(bytes('d3 ff ff ff ff ff ff ff ff'))).toBe(-1);
    expect(decodeMessagePack(bytes('d9 01 41'))).toBe('A');
  });

  it('refuses what protocol data cannot hold', () => {
    expect(() => decodeMessagePack(bytes('d4 01 00'))).toThrow('not supported');
    expect(() => decodeMessagePack(bytes('cf 00 20 00 00 00 00 00 00'))).toThrow('2^53');
    expect(() => decodeMessagePack(bytes('81 01 02'))).toThrow('keys must be strings');
    expect(() => decodeMessagePack(bytes('a3 41'))).toThrow('truncated');
    expect(() => decodeMessagePack(bytes('c0 c0'))).toThrow('after the value');
    expect(() => encodeMessagePack(Number.NaN)).toThrow('finite');
    expect(() => encodeMessagePack(() => 1)).toThrow('function');
  });

  it('keeps "__proto__" as a plain key', () => {
    const decoded = decodeMessagePack(
      encodeMessagePack(JSON.parse('{"__proto__": {"polluted": true}}')),
    );
    expect(Object.keys(decoded ?? {})).toEqual(['__proto__']);
    expect(Reflect.get({}, 'polluted')).toBeUndefined();
  });

  it('replaces malformed UTF-8 instead of failing', () => {
    expect(decodeMessagePack(bytes('a3 ff 41 c3'))).toBe('\uFFFDA\uFFFD');
    expect(decodeMessagePack(encodeMessagePack('\uD800x'))).toBe('\uFFFDx');
    expect(decodeMessagePack(bytes('a2 f8 41'))).toBe('\uFFFDA');
    expect(decodeMessagePack(bytes('a2 c0 80'))).toBe('\uFFFD\uFFFD');
  });
});

describe('JSON', () => {
  it('carries bytes as base64 and back', () => {
    const value = { data: Uint8Array.of(0, 255, 16, 1), empty: new Uint8Array(0), text: 'ok' };
    const text = encodeJson(value);
    expect(text).toBe('{"data":{"$bytes":"AP8QAQ=="},"empty":{"$bytes":""},"text":"ok"}');
    expect(decodeJson(text)).toEqual(value);
    for (const length of [1, 2, 3, 4, 5]) {
      const data = Uint8Array.from({ length }, (_, i) => i * 50);
      expect(decodeJson(encodeJson(data))).toEqual(data);
    }
  });

  it('refuses bad base64', () => {
    expect(() => decodeJson('{"$bytes":"*"}')).toThrow('base64');
  });
});
