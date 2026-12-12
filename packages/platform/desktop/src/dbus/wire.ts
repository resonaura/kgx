/* SPDX-License-Identifier: Apache-2.0. */

// D-Bus marshaling: the values of a signature, each aligned to its natural boundary counted from
// the start of the message (dbus-specification, "Marshaling (Wire Format)").

/** A value with its own signature: the `v` type. */
export class Variant {
  readonly signature: string;
  readonly value: unknown;

  constructor(signature: string, value: unknown) {
    if (splitSignature(signature).length !== 1) {
      throw new TypeError(`A variant holds one complete type, not "${signature}".`);
    }
    this.signature = signature;
    this.value = value;
  }
}

const BASIC = 'ybnqiuxtdsogh';
const MAX_SIGNATURE = 255;
const MAX_DEPTH = 64;
const MAX_ARRAY = 64 * 1024 * 1024;
const PATH = /^\/$|^(\/[A-Za-z0-9_]+)+$/;

/** Splits a signature into its complete types, refusing a malformed one. */
export function splitSignature(signature: string): string[] {
  if (signature.length > MAX_SIGNATURE) throw new TypeError('Signature too long.');
  const types: string[] = [];
  for (let index = 0; index < signature.length;) {
    const end = completeType(signature, index, 0);
    types.push(signature.slice(index, end));
    index = end;
  }
  return types;
}

function completeType(signature: string, start: number, depth: number): number {
  if (depth > MAX_DEPTH) throw new TypeError('Signature nests too deeply.');
  const code = signature[start];
  if (code === undefined) throw new TypeError(`Signature "${signature}" ends early.`);
  if (BASIC.includes(code) || code === 'v') return start + 1;
  if (code === 'a') {
    if (signature[start + 1] !== '{') return completeType(signature, start + 1, depth + 1);
    const key = signature[start + 2];
    if (key === undefined || !BASIC.includes(key)) {
      throw new TypeError(`A dictionary key must be a basic type in "${signature}".`);
    }
    const end = completeType(signature, start + 3, depth + 1);
    if (signature[end] !== '}') throw new TypeError(`Unclosed dictionary in "${signature}".`);
    return end + 1;
  }
  if (code === '(') {
    let index = start + 1;
    if (signature[index] === ')') throw new TypeError(`Empty struct in "${signature}".`);
    while (signature[index] !== ')') {
      if (index >= signature.length) throw new TypeError(`Unclosed struct in "${signature}".`);
      index = completeType(signature, index, depth + 1);
    }
    return index + 1;
  }
  throw new TypeError(`Unknown type "${code}" in signature "${signature}".`);
}

function alignment(code: string | undefined): number {
  switch (code) {
    case 'y':
    case 'g':
    case 'v':
      return 1;
    case 'n':
    case 'q':
      return 2;
    case 'x':
    case 't':
    case 'd':
    case '(':
    case '{':
      return 8;
    default:
      return 4;
  }
}

export function isObjectPath(value: unknown): value is string {
  return typeof value === 'string' && PATH.test(value);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function integer(value: unknown, min: number, max: number, type: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new TypeError(`Expected ${type}, got ${String(value)}.`);
  }
  return value;
}

function big(value: unknown, min: bigint, max: bigint, type: string): bigint {
  const result =
    typeof value === 'bigint' ? value : BigInt(integer(value, -(2 ** 53), 2 ** 53, type));
  if (result < min || result > max) throw new TypeError(`Expected ${type}, got ${result}.`);
  return result;
}

function text(value: unknown): Uint8Array {
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new TypeError('Expected a string without NUL.');
  }
  return encoder.encode(value);
}

function entries(value: unknown): readonly (readonly [unknown, unknown])[] {
  if (value instanceof Map) return [...value.entries()];
  if (Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2)) {
    return value;
  }
  throw new TypeError('Expected a Map or [key, value] pairs.');
}

/** Writes values little-endian from offset zero, which must be 8-aligned in the message. */
export class Writer {
  #bytes = new Uint8Array(128);
  #view = new DataView(this.#bytes.buffer);
  #length = 0;
  #depth = 0;

  get length(): number {
    return this.#length;
  }

  bytes(): Uint8Array {
    return this.#bytes.slice(0, this.#length);
  }

  write(signature: string, values: readonly unknown[]): this {
    const types = splitSignature(signature);
    if (types.length !== values.length) {
      throw new TypeError(`"${signature}" takes ${types.length} values, got ${values.length}.`);
    }
    types.forEach((type, index) => this.#value(type, values[index]));
    return this;
  }

  align(size: number): void {
    const end = Math.ceil(this.#length / size) * size;
    this.#reserve(end - this.#length);
    this.#bytes.fill(0, this.#length, end);
    this.#length = end;
  }

  #reserve(size: number): void {
    if (this.#length + size <= this.#bytes.length) return;
    let capacity = this.#bytes.length * 2;
    while (capacity < this.#length + size) capacity *= 2;
    const bytes = new Uint8Array(capacity);
    bytes.set(this.#bytes.subarray(0, this.#length));
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer);
  }

  #fixed(size: number, set: (view: DataView, offset: number) => void): void {
    this.align(size);
    this.#reserve(size);
    set(this.#view, this.#length);
    this.#length += size;
  }

  #raw(bytes: Uint8Array): void {
    this.#reserve(bytes.length + 1);
    this.#bytes.set(bytes, this.#length);
    this.#bytes[this.#length + bytes.length] = 0;
    this.#length += bytes.length + 1;
  }

  #u32(value: number): void {
    this.#fixed(4, (view, at) => view.setUint32(at, value, true));
  }

  #value(type: string, value: unknown): void {
    const code = type[0];
    switch (code) {
      case 'y':
        return this.#fixed(1, (v, at) => v.setUint8(at, integer(value, 0, 255, 'a byte')));
      case 'b':
        if (typeof value !== 'boolean') throw new TypeError('Expected a boolean.');
        return this.#u32(value ? 1 : 0);
      case 'n':
        return this.#fixed(2, (v, at) =>
          v.setInt16(at, integer(value, -32768, 32767, 'int16'), true),
        );
      case 'q':
        return this.#fixed(2, (v, at) => v.setUint16(at, integer(value, 0, 65535, 'uint16'), true));
      case 'i':
        return this.#fixed(4, (v, at) =>
          v.setInt32(at, integer(value, -(2 ** 31), 2 ** 31 - 1, 'int32'), true),
        );
      case 'u':
      case 'h':
        return this.#u32(integer(value, 0, 2 ** 32 - 1, 'uint32'));
      case 'x':
        return this.#fixed(8, (v, at) =>
          v.setBigInt64(at, big(value, -(2n ** 63n), 2n ** 63n - 1n, 'int64'), true),
        );
      case 't':
        return this.#fixed(8, (v, at) =>
          v.setBigUint64(at, big(value, 0n, 2n ** 64n - 1n, 'uint64'), true),
        );
      case 'd':
        if (typeof value !== 'number') throw new TypeError('Expected a number.');
        return this.#fixed(8, (v, at) => v.setFloat64(at, value, true));
      case 's':
      case 'o': {
        if (code === 'o' && !isObjectPath(value))
          throw new TypeError(`Not an object path: ${String(value)}.`);
        const bytes = text(value);
        this.#u32(bytes.length);
        return this.#raw(bytes);
      }
      case 'g': {
        if (typeof value !== 'string') throw new TypeError('Expected a signature.');
        splitSignature(value);
        this.#fixed(1, (v, at) => v.setUint8(at, value.length));
        return this.#raw(encoder.encode(value));
      }
      default:
        return this.#container(type, value);
    }
  }

  #container(type: string, value: unknown): void {
    if (++this.#depth > MAX_DEPTH) throw new TypeError('Value nests too deeply.');
    try {
      if (type[0] === 'v') {
        if (!(value instanceof Variant)) throw new TypeError('Expected a Variant.');
        this.#value('g', value.signature);
        this.#value(value.signature, value.value);
      } else if (type[0] === '(') {
        const types = splitSignature(type.slice(1, -1));
        if (!Array.isArray(value) || value.length !== types.length) {
          throw new TypeError(`Expected a ${types.length}-value struct for "${type}".`);
        }
        this.align(8);
        types.forEach((inner, index) => this.#value(inner, value[index]));
      } else {
        this.#array(type.slice(1), value);
      }
    } finally {
      this.#depth -= 1;
    }
  }

  #array(element: string, value: unknown): void {
    this.align(4);
    const at = this.#length;
    this.#u32(0);
    this.align(alignment(element[0]));
    const start = this.#length;
    if (element[0] === '{') {
      const key = element[1] ?? '';
      const type = element.slice(2, -1);
      for (const [k, v] of entries(value)) {
        this.align(8);
        this.#value(key, k);
        this.#value(type, v);
      }
    } else {
      if (!Array.isArray(value)) throw new TypeError(`Expected an array for "a${element}".`);
      for (const item of value) this.#value(element, item);
    }
    const size = this.#length - start;
    if (size > MAX_ARRAY) throw new TypeError('Array too long.');
    this.#view.setUint32(at, size, true);
  }
}

/** Reads values from a whole message, at offsets counted from its start. */
export class Reader {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #little: boolean;
  readonly #end: number;
  #offset: number;
  #depth = 0;

  constructor(bytes: Uint8Array, little: boolean, offset: number, end = bytes.length) {
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.#little = little;
    this.#offset = offset;
    this.#end = end;
  }

  get offset(): number {
    return this.#offset;
  }

  read(signature: string): unknown[] {
    return splitSignature(signature).map((type) => this.#value(type));
  }

  #take(size: number, align = size): number {
    this.#offset = Math.ceil(this.#offset / align) * align;
    const at = this.#offset;
    if (at + size > this.#end) throw new RangeError('Message ends early.');
    this.#offset += size;
    return at;
  }

  #u32(): number {
    return this.#view.getUint32(this.#take(4), this.#little);
  }

  #string(length: number): string {
    const at = this.#take(length + 1, 1);
    if (this.#bytes[at + length] !== 0) throw new RangeError('String without its NUL.');
    const value = decoder.decode(this.#bytes.subarray(at, at + length));
    if (value.includes('\0')) throw new RangeError('String with a NUL inside.');
    return value;
  }

  #value(type: string): unknown {
    const view = this.#view;
    const little = this.#little;
    switch (type[0]) {
      case 'y':
        return view.getUint8(this.#take(1));
      case 'b': {
        const value = this.#u32();
        if (value > 1) throw new RangeError('Boolean neither 0 nor 1.');
        return value === 1;
      }
      case 'n':
        return view.getInt16(this.#take(2), little);
      case 'q':
        return view.getUint16(this.#take(2), little);
      case 'i':
        return view.getInt32(this.#take(4), little);
      case 'u':
      case 'h':
        return this.#u32();
      case 'x':
        return view.getBigInt64(this.#take(8), little);
      case 't':
        return view.getBigUint64(this.#take(8), little);
      case 'd':
        return view.getFloat64(this.#take(8), little);
      case 's':
        return this.#string(this.#u32());
      case 'o': {
        const value = this.#string(this.#u32());
        if (!isObjectPath(value)) throw new RangeError('Malformed object path.');
        return value;
      }
      case 'g': {
        const value = this.#string(view.getUint8(this.#take(1)));
        splitSignature(value);
        return value;
      }
      default:
        return this.#container(type);
    }
  }

  #container(type: string): unknown {
    if (++this.#depth > MAX_DEPTH) throw new RangeError('Value nests too deeply.');
    try {
      if (type[0] === 'v') {
        const signature = this.#value('g');
        if (typeof signature !== 'string' || splitSignature(signature).length !== 1) {
          throw new RangeError('A variant holds one complete type.');
        }
        return new Variant(signature, this.#value(signature));
      }
      if (type[0] === '(') {
        this.#take(0, 8);
        return splitSignature(type.slice(1, -1)).map((inner) => this.#value(inner));
      }
      return this.#array(type.slice(1));
    } finally {
      this.#depth -= 1;
    }
  }

  #array(element: string): unknown {
    const size = this.#u32();
    if (size > MAX_ARRAY) throw new RangeError('Array too long.');
    this.#take(0, alignment(element[0]));
    const end = this.#offset + size;
    if (end > this.#end) throw new RangeError('Message ends early.');
    const dictionary = element[0] === '{';
    const map = new Map<unknown, unknown>();
    const list: unknown[] = [];
    while (this.#offset < end) {
      if (dictionary) {
        this.#take(0, 8);
        const key = this.#value(element[1] ?? '');
        map.set(key, this.#value(element.slice(2, -1)));
      } else {
        list.push(this.#value(element));
      }
    }
    if (this.#offset !== end) throw new RangeError('Array element crosses its end.');
    return dictionary ? map : list;
  }
}
