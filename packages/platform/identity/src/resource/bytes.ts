/* SPDX-License-Identifier: Apache-2.0. */

/** A growable little-endian byte buffer for the Windows binary formats. */
export class ByteWriter {
  #bytes = new Uint8Array(256);
  #view = new DataView(this.#bytes.buffer);
  #length = 0;

  get length(): number {
    return this.#length;
  }

  #reserve(extra: number): number {
    const at = this.#length;
    const need = at + extra;
    if (need > this.#bytes.length) {
      const grown = new Uint8Array(Math.max(need, this.#bytes.length * 2));
      grown.set(this.#bytes.subarray(0, at));
      this.#bytes = grown;
      this.#view = new DataView(grown.buffer);
    }
    this.#length = need;
    return at;
  }

  u8(value: number): this {
    const at = this.#reserve(1);
    this.#view.setUint8(at, value);
    return this;
  }

  u16(value: number): this {
    const at = this.#reserve(2);
    this.#view.setUint16(at, value, true);
    return this;
  }

  u32(value: number): this {
    const at = this.#reserve(4);
    this.#view.setUint32(at, value >>> 0, true);
    return this;
  }

  bytes(data: Uint8Array): this {
    const at = this.#reserve(data.length);
    this.#bytes.set(data, at);
    return this;
  }

  /** UTF-16LE code units, with a terminating zero when `terminate` is set. */
  utf16(text: string, terminate = true): this {
    for (let i = 0; i < text.length; i += 1) this.u16(text.charCodeAt(i));
    if (terminate) this.u16(0);
    return this;
  }

  /** Zero bytes up to the next multiple of `alignment`. */
  align(alignment: number): this {
    const pad = (alignment - (this.#length % alignment)) % alignment;
    this.#reserve(pad);
    return this;
  }

  /** Overwrites a 16-bit value already written. */
  setU16(at: number, value: number): void {
    this.#view.setUint16(at, value, true);
  }

  /** Overwrites a 32-bit value already written. */
  setU32(at: number, value: number): void {
    this.#view.setUint32(at, value >>> 0, true);
  }

  finish(): Uint8Array {
    return this.#bytes.slice(0, this.#length);
  }
}

/** Little-endian reads with bounds checks, so a truncated file fails with a clear message. */
export class ByteReader {
  readonly #view: DataView;

  constructor(
    readonly bytes: Uint8Array,
    readonly what: string,
  ) {
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  #check(at: number, size: number): void {
    if (at < 0 || at + size > this.bytes.length) {
      throw new Error(`${this.what} is truncated or damaged (read at ${at}).`);
    }
  }

  u16(at: number): number {
    this.#check(at, 2);
    return this.#view.getUint16(at, true);
  }

  u32(at: number): number {
    this.#check(at, 4);
    return this.#view.getUint32(at, true);
  }

  slice(at: number, size: number): Uint8Array {
    this.#check(at, size);
    return new Uint8Array(this.bytes.buffer, this.bytes.byteOffset + at, size).slice();
  }

  /** `count` UTF-16LE code units from `at`. */
  utf16(at: number, count: number): string {
    this.#check(at, count * 2);
    let text = '';
    for (let i = 0; i < count; i += 1) text += String.fromCharCode(this.u16(at + i * 2));
    return text;
  }
}
