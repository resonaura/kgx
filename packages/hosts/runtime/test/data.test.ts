/* SPDX-License-Identifier: Apache-2.0. */
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { isRecord, isBytes } from '../src/data.js';
import {
  toValue,
  isValue,
  encodeMessagePack,
  decodeMessagePack,
  encodeJson,
  decodeJson,
} from '../src/index.js';

describe('protocol data across JS realms', () => {
  it('preserves host records, nested arrays and actual byte arrays through both codecs', () => {
    const foreign: unknown = runInNewContext(
      '({ supported: true, items: [{ bytes: new Uint8Array([0, 128, 255]) }], constructor: "data" })',
    );
    expect(isRecord(foreign)).toBe(true);
    expect(isValue(foreign)).toBe(true);
    const expected = {
      supported: true,
      items: [{ bytes: Uint8Array.of(0, 128, 255) }],
      constructor: 'data',
    };
    expect(decodeMessagePack(encodeMessagePack(foreign))).toEqual(expected);
    expect(decodeJson(encodeJson(foreign))).toEqual(expected);
    expect(toValue(foreign)).toEqual(expected);
  });

  it('rejects classes and functions in either realm without running JSON hooks', () => {
    const values: unknown[] = [
      new Date(),
      new Map(),
      () => 1,
      runInNewContext('new (class Event { constructor() { this.data = 1 } })()'),
      runInNewContext('new Date()'),
    ];
    let hooks = 0;
    values.push({
      toJSON: () => {
        hooks++;
        return 'must not run';
      },
    });
    for (const value of values) {
      expect(isValue(value)).toBe(false);
      expect(toValue(value)).toBeUndefined();
      expect(() => encodeMessagePack(value)).toThrow();
      expect(() => encodeJson(value)).toThrow();
    }
    expect(hooks).toBe(0);
  });

  it('uses the actual typed-array brand rather than user-controlled tags', () => {
    const foreign: unknown = runInNewContext('new Uint8Array([1, 2])');
    expect(isBytes(foreign)).toBe(true);
    expect(isBytes(Buffer.from([1, 2]))).toBe(true);
    const impostor = new Int8Array([1, 2]);
    Object.defineProperty(impostor, Symbol.toStringTag, { value: 'Uint8Array' });
    for (const value of [
      impostor,
      new Uint8ClampedArray(2),
      new DataView(new ArrayBuffer(2)),
      new Proxy(new Uint8Array(2), {}),
    ]) {
      expect(isBytes(value)).toBe(false);
      expect(isValue(value)).toBe(false);
      expect(() => encodeMessagePack(value)).toThrow();
    }
  });

  it('carries Buffer and typed-array bytes without invoking their JSON hooks', () => {
    let calls = 0;
    const bytes = Uint8Array.of(3, 4);
    Object.defineProperty(bytes, 'toJSON', {
      value: () => {
        calls++;
        return 'incorrect';
      },
    });
    const expected = { buffer: Uint8Array.of(1, 2), bytes: Uint8Array.of(3, 4) };
    expect(decodeJson(encodeJson({ buffer: Buffer.from([1, 2]), bytes }))).toEqual(expected);
    expect(calls).toBe(0);
  });

  it('retains prototype-looking keys safely and rejects non-data JSON values', () => {
    const original: unknown = JSON.parse('{"__proto__":{"polluted":true},"constructor":"data"}');
    const converted = toValue(original);
    expect(converted).toEqual(original);
    expect(Object.getPrototypeOf(converted)).toBeNull();
    expect(Object.keys(converted ?? {})).toEqual(['__proto__', 'constructor']);
    expect(decodeMessagePack(encodeMessagePack(converted))).toEqual(original);
    expect(decodeJson(encodeJson(converted))).toEqual(original);
    expect(Reflect.get({}, 'polluted')).toBeUndefined();
    for (const value of [NaN, Infinity, { value: -Infinity }])
      expect(() => encodeJson(value)).toThrow('protocol data');
    expect(encodeJson(undefined)).toBe('null');
  });
});
