/* SPDX-License-Identifier: Apache-2.0. */
// MessagePack for protocol values, written for the runtime's engines (QuickJS-ng and Hermes
// lack TextEncoder): nil, booleans, numbers, strings, binary, arrays and string-keyed maps.
// Extension types are refused.
import type { Value } from '../protocol.js';
import { isRecord, isBytes } from '../data.js';
import { utf8Decode, utf8Encode } from './utf8.js';

const MAX_DEPTH = 64;

class Writer {
  #bytes = new Uint8Array(256);
  #view = new DataView(this.#bytes.buffer);
  #length = 0;

  #reserve(size: number): number {
    const at = this.#length;
    if (at + size > this.#bytes.length) {
      let capacity = this.#bytes.length * 2;
      while (capacity < at + size) capacity *= 2;
      const next = new Uint8Array(capacity);
      next.set(this.#bytes.subarray(0, at));
      this.#bytes = next;
      this.#view = new DataView(next.buffer);
    }
    this.#length += size;
    return at;
  }

  // Reserve before reading #bytes or #view: reserving may replace them.
  u8(value: number): void {
    const at = this.#reserve(1);
    this.#bytes[at] = value;
  }

  u16(value: number): void {
    const at = this.#reserve(2);
    this.#view.setUint16(at, value);
  }

  u32(value: number): void {
    const at = this.#reserve(4);
    this.#view.setUint32(at, value);
  }

  f64(value: number): void {
    const at = this.#reserve(8);
    this.#view.setFloat64(at, value);
  }

  raw(bytes: Uint8Array): void {
    const at = this.#reserve(bytes.length);
    this.#bytes.set(bytes, at);
  }

  /** A type byte and length: a fix form when `fix` is set and the length fits, else 8/16/32. */
  head(
    length: number,
    fix: { readonly base: number; readonly max: number } | null,
    codes: readonly [number | null, number, number],
  ): void {
    const [c8, c16, c32] = codes;
    if (fix && length <= fix.max) this.u8(fix.base | length);
    else if (c8 !== null && length <= 0xff) this.tagged(c8, 1, length);
    else if (length <= 0xffff) this.tagged(c16, 2, length);
    else this.tagged(c32, 4, length);
  }

  /** A type byte, then an unsigned integer of `size` bytes. */
  tagged(code: number, size: 1 | 2 | 4, value: number): void {
    this.u8(code);
    if (size === 1) this.u8(value);
    else if (size === 2) this.u16(value);
    else this.u32(value);
  }

  done(): Uint8Array {
    return this.#bytes.slice(0, this.#length);
  }
}

function writeNumber(writer: Writer, value: number): void {
  if (!Number.isFinite(value)) throw new Error('MessagePack: numbers must be finite');
  if (
    !Number.isInteger(value) ||
    value > 0xffffffff ||
    value < -0x80000000 ||
    Object.is(value, -0)
  ) {
    writer.u8(0xcb);
    writer.f64(value);
  } else if (value >= 0) {
    if (value < 0x80) writer.u8(value);
    else if (value <= 0xff) writer.tagged(0xcc, 1, value);
    else if (value <= 0xffff) writer.tagged(0xcd, 2, value);
    else writer.tagged(0xce, 4, value);
  } else if (value >= -32) writer.u8(value & 0xff);
  else writer.tagged(0xd2, 4, value >>> 0);
}

function write(writer: Writer, value: unknown, depth: number): void {
  if (depth > MAX_DEPTH) throw new Error('MessagePack: nested too deeply');
  if (value === null || value === undefined) writer.u8(0xc0);
  else if (typeof value === 'boolean') writer.u8(value ? 0xc3 : 0xc2);
  else if (typeof value === 'number') writeNumber(writer, value);
  else if (typeof value === 'string') {
    const bytes = utf8Encode(value);
    writer.head(bytes.length, { base: 0xa0, max: 31 }, [0xd9, 0xda, 0xdb]);
    writer.raw(bytes);
  } else if (isBytes(value)) {
    writer.head(value.length, null, [0xc4, 0xc5, 0xc6]);
    writer.raw(value);
  } else if (Array.isArray(value)) {
    writer.head(value.length, { base: 0x90, max: 15 }, [null, 0xdc, 0xdd]);
    for (const item of value) write(writer, item, depth + 1);
  } else if (isRecord(value)) {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    writer.head(entries.length, { base: 0x80, max: 15 }, [null, 0xde, 0xdf]);
    for (const [key, item] of entries) {
      write(writer, key, depth + 1);
      write(writer, item, depth + 1);
    }
  } else throw new Error(`MessagePack: cannot encode a ${typeof value}`);
}

/** `value` as MessagePack. */
export function encodeMessagePack(value: unknown): Uint8Array {
  const writer = new Writer();
  write(writer, value, 0);
  return writer.done();
}

class Reader {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  #at = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.#at === this.#bytes.length;
  }

  #take(size: number): number {
    const at = this.#at;
    if (at + size > this.#bytes.length) throw new Error('MessagePack: truncated');
    this.#at += size;
    return at;
  }

  u8 = (): number => this.#view.getUint8(this.#take(1));
  u16 = (): number => this.#view.getUint16(this.#take(2));
  u32 = (): number => this.#view.getUint32(this.#take(4));

  bytes(length: number): Uint8Array {
    const at = this.#take(length);
    return this.#bytes.slice(at, at + length);
  }

  number(code: number): number {
    switch (code) {
      case 0xca:
      case 0xcb: {
        const value =
          code === 0xca
            ? this.#view.getFloat32(this.#take(4))
            : this.#view.getFloat64(this.#take(8));
        if (!Number.isFinite(value)) throw new Error('MessagePack: numbers must be finite');
        return value;
      }
      case 0xd0:
        return this.#view.getInt8(this.#take(1));
      case 0xd1:
        return this.#view.getInt16(this.#take(2));
      case 0xd2:
        return this.#view.getInt32(this.#take(4));
      case 0xcf:
      case 0xd3: {
        const at = this.#take(8);
        const high = code === 0xd3 ? this.#view.getInt32(at) : this.#view.getUint32(at);
        const value = high * 0x1_0000_0000 + this.#view.getUint32(at + 4);
        if (!Number.isSafeInteger(value)) throw new Error('MessagePack: integer beyond 2^53');
        return value;
      }
      default:
        throw new Error(`MessagePack: type 0x${code.toString(16)} is not supported`);
    }
  }
}

function read(reader: Reader, depth: number): Value {
  if (depth > MAX_DEPTH) throw new Error('MessagePack: nested too deeply');
  const code = reader.u8();
  if (code < 0x80) return code;
  if (code >= 0xe0) return code - 0x100;
  if (code >= 0xa0 && code <= 0xbf) return utf8Decode(reader.bytes(code & 31));
  if (code >= 0x90 && code <= 0x9f) return list(reader, code & 15, depth);
  if (code >= 0x80 && code <= 0x8f) return map(reader, code & 15, depth);
  switch (code) {
    case 0xc0:
      return null;
    case 0xc2:
      return false;
    case 0xc3:
      return true;
    case 0xc4:
      return reader.bytes(reader.u8());
    case 0xc5:
      return reader.bytes(reader.u16());
    case 0xc6:
      return reader.bytes(reader.u32());
    case 0xcc:
      return reader.u8();
    case 0xcd:
      return reader.u16();
    case 0xce:
      return reader.u32();
    case 0xd9:
      return utf8Decode(reader.bytes(reader.u8()));
    case 0xda:
      return utf8Decode(reader.bytes(reader.u16()));
    case 0xdb:
      return utf8Decode(reader.bytes(reader.u32()));
    case 0xdc:
      return list(reader, reader.u16(), depth);
    case 0xdd:
      return list(reader, reader.u32(), depth);
    case 0xde:
      return map(reader, reader.u16(), depth);
    case 0xdf:
      return map(reader, reader.u32(), depth);
    default:
      return reader.number(code);
  }
}

function list(reader: Reader, length: number, depth: number): Value[] {
  const items: Value[] = [];
  for (let i = 0; i < length; i++) items.push(read(reader, depth + 1));
  return items;
}

function map(reader: Reader, length: number, depth: number): Record<string, Value> {
  // A null prototype, so a "__proto__" key is a key like any other.
  const record: Record<string, Value> = Object.create(null);
  for (let i = 0; i < length; i++) {
    const key = read(reader, depth + 1);
    if (typeof key !== 'string') throw new Error('MessagePack: map keys must be strings');
    record[key] = read(reader, depth + 1);
  }
  return record;
}

/** The one value in `bytes`; trailing bytes are an error. */
export function decodeMessagePack(bytes: Uint8Array): Value {
  const reader = new Reader(bytes);
  const value = read(reader, 0);
  if (!reader.done) throw new Error('MessagePack: bytes after the value');
  return value;
}
