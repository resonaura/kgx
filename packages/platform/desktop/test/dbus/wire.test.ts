/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { parseBusAddresses } from '../../src/dbus/address.js';
import { decodeMessage, encodeMessage, MAX_MESSAGE } from '../../src/dbus/message.js';
import { Reader, splitSignature, Variant, Writer } from '../../src/dbus/wire.js';

// Expected bytes are laid out by hand from the specification, not with the code under test.
class Bytes {
  readonly list: number[] = [];
  readonly little: boolean;
  constructor(little = true) {
    this.little = little;
  }
  pad(to: number): this {
    while (this.list.length % to) this.list.push(0);
    return this;
  }
  u8(...values: number[]): this {
    this.list.push(...values);
    return this;
  }
  u32(value: number): this {
    this.pad(4);
    const bytes = [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, value >>> 24];
    this.list.push(...(this.little ? bytes : bytes.reverse()));
    return this;
  }
  text(value: string): this {
    this.u32(value.length);
    this.list.push(...Buffer.from(value, 'latin1'), 0);
    return this;
  }
  field(code: number, type: string, value: string): this {
    this.pad(8).u8(code, 1, type.charCodeAt(0), 0);
    if (type === 'g') return this.u8(value.length, ...Buffer.from(value, 'latin1'), 0);
    return this.text(value);
  }
  get bytes(): Uint8Array {
    return Uint8Array.from(this.list);
  }
}

function hello(): Uint8Array {
  const fields = new Bytes()
    .field(1, 'o', '/org/freedesktop/DBus')
    .field(2, 's', 'org.freedesktop.DBus')
    .field(3, 's', 'Hello')
    .field(6, 's', 'org.freedesktop.DBus').list;
  return new Bytes()
    .u8(0x6c, 1, 0, 1)
    .u32(0)
    .u32(1)
    .u32(fields.length)
    .u8(...fields)
    .pad(8).bytes;
}

describe('D-Bus wire format', () => {
  it('lays out a Hello call as the specification does', () => {
    const bytes = encodeMessage({
      kind: 'call',
      serial: 1,
      path: '/org/freedesktop/DBus',
      interface: 'org.freedesktop.DBus',
      member: 'Hello',
      destination: 'org.freedesktop.DBus',
    });
    expect(bytes).toEqual(hello());
    expect(bytes.length).toBe(128);
  });

  it('reads a big-endian signal with a body', () => {
    const fields = new Bytes(false)
      .field(1, 'o', '/a')
      .field(2, 's', 'x.y')
      .field(3, 's', 'Z')
      .field(8, 'g', 'u').list;
    const bytes = new Bytes(false)
      .u8(0x42, 4, 0, 1)
      .u32(4)
      .u32(7)
      .u32(fields.length)
      .u8(...fields)
      .pad(8)
      .u32(0x01020304).bytes;
    expect(decodeMessage(bytes)).toEqual({
      size: 76,
      message: expect.objectContaining({
        kind: 'signal',
        serial: 7,
        path: '/a',
        interface: 'x.y',
        member: 'Z',
        body: [0x01020304],
      }),
    });
    expect(decodeMessage(bytes.subarray(0, 75))).toBeUndefined();
  });

  it('round-trips nested containers and variants', () => {
    const layout = [
      0,
      new Map([['children-display', new Variant('s', 'submenu')]]),
      [new Variant('(ia{sv}av)', [1, new Map([['label', new Variant('s', 'File')]]), []])],
    ];
    const values = [7n, -3, true, 2.5, ['a', 'b'], layout, new Variant('aas', [['Control', 'n']])];
    const signature = 'xnbdas(ia{sv}av)v';
    const bytes = new Writer().write(signature, values).bytes();
    expect(new Reader(bytes, true, 0).read(signature)).toEqual(values);
  });

  it('pads an empty array to its element alignment', () => {
    const bytes = new Writer().write('ya(ii)', [1, []]).bytes();
    expect([...bytes]).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('frames messages arriving together', () => {
    const one = hello();
    const two = encodeMessage({
      kind: 'return',
      serial: 2,
      replySerial: 1,
      signature: 's',
      body: [':1.7'],
    });
    const joined = new Uint8Array([...one, ...two]);
    const first = decodeMessage(joined);
    expect(first?.size).toBe(one.length);
    expect(decodeMessage(joined.subarray(first?.size))?.message?.body).toEqual([':1.7']);
  });

  it('refuses malformed signatures and values', () => {
    for (const bad of ['a', '(', '()', 'a{vs}', '{ss}', 'z', 'a{s}', '(i']) {
      expect(() => splitSignature(bad), bad).toThrow();
    }
    expect(() => splitSignature('a'.repeat(65) + 'i')).toThrow(/deeply/);
    expect(() => new Writer().write('s', ['a\0b'])).toThrow(/NUL/);
    expect(() => new Writer().write('o', ['no/slash'])).toThrow(/object path/);
    expect(() => new Writer().write('y', [256])).toThrow();
    expect(() => new Writer().write('u', [-1])).toThrow();
    expect(() => new Writer().write('v', ['bare'])).toThrow(/Variant/);
    expect(() => new Writer().write('(is)', [[1]])).toThrow(/struct/);
    expect(() => new Variant('ss', 'two')).toThrow(/one complete type/);
  });

  it('refuses malformed bytes', () => {
    const boolean = new Writer().write('u', [2]).bytes();
    expect(() => new Reader(boolean, true, 0).read('b')).toThrow(/Boolean/);
    const string = new Writer().write('s', ['ab']).bytes();
    string[6] = 1;
    expect(() => new Reader(string, true, 0).read('s')).toThrow(/NUL/);
    const array = new Writer().write('ai', [[1, 2]]).bytes();
    array[0] = 6;
    expect(() => new Reader(array, true, 0, array.length).read('ai')).toThrow();
    const huge = hello();
    new DataView(huge.buffer).setUint32(4, MAX_MESSAGE, true);
    expect(() => decodeMessage(huge)).toThrow(/too large/);
    const orphan = hello();
    orphan[0] = 0x58;
    expect(() => decodeMessage(orphan)).toThrow(/byte order/);
  });

  it('reads Unix socket addresses and skips other transports', () => {
    expect(
      parseBusAddresses(
        'tcp:host=x,port=1;unix:abstract=/tmp/dbus-a%2Cb,guid=1;unix:path=/run/user/1000/bus',
      ),
    ).toEqual([
      { kind: 'abstract', path: '/tmp/dbus-a,b' },
      { kind: 'path', path: '/run/user/1000/bus' },
    ]);
    expect(() => parseBusAddresses('unix:path=/a%2')).toThrow(/escape/);
  });
});
