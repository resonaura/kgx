/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One field of a message of protocol buffers: its number, and a number, bytes or a message. */
export type Part = readonly [field: number, value: number | bigint | boolean | string | Uint8Array];

function varint(value: bigint): Buffer {
  const bytes: number[] = [];
  let rest = BigInt.asUintN(64, value);
  do {
    const low = Number(rest & 127n);
    rest >>= 7n;
    bytes.push(rest > 0n ? low | 128 : low);
  } while (rest > 0n);
  return Buffer.from(bytes);
}

export const message = (...parts: readonly (Part | null)[]): Buffer =>
  Buffer.concat(
    parts.flatMap((part) => {
      if (part === null) return [];
      const [field, value] = part;
      if (typeof value === 'string' || value instanceof Uint8Array) {
        const bytes = typeof value === 'string' ? Buffer.from(value) : value;
        return [varint(BigInt((field << 3) | 2)), varint(BigInt(bytes.length)), bytes];
      }
      return [varint(BigInt(field << 3)), varint(BigInt(value))];
    }),
  );

/** What a message says, by the numbers of its fields. */
export class Said {
  readonly #numbers = new Map<number, bigint>();
  readonly #bytes = new Map<number, Buffer[]>();

  constructor(from: Uint8Array) {
    const bytes = Buffer.from(from);
    let at = 0;
    const next = (): bigint => {
      let value = 0n;
      for (let shift = 0n; shift < 70n; shift += 7n) {
        const byte = bytes[at];
        if (byte === undefined) break;
        at += 1;
        value |= BigInt(byte & 127) << shift;
        if (byte < 128) return BigInt.asUintN(64, value);
      }
      throw new Error('A broken message');
    };
    const piece = (length: number): Buffer => {
      if (length > bytes.length - at) throw new Error('A broken message');
      at += length;
      return bytes.subarray(at - length, at);
    };
    while (at < bytes.length) {
      const tag = Number(next());
      const field = tag >>> 3;
      const kind = tag & 7;
      if (kind === 0) this.#numbers.set(field, next());
      else if (kind === 1) piece(8);
      else if (kind === 5) piece(4);
      else if (kind === 2) {
        const list = this.#bytes.get(field) ?? [];
        list.push(piece(Number(next())));
        this.#bytes.set(field, list);
      } else throw new Error('A broken message');
    }
  }

  number(field: number): number {
    return Number(BigInt.asIntN(64, this.#numbers.get(field) ?? 0n));
  }
  /** Numbers of 64 bits, which name things and may be below zero. */
  big(field: number): bigint {
    return BigInt.asIntN(64, this.#numbers.get(field) ?? 0n);
  }
  bytes(field: number): Buffer {
    return this.#bytes.get(field)?.at(-1) ?? Buffer.alloc(0);
  }
  text(field: number): string {
    return this.bytes(field).toString('utf8');
  }
  in(field: number): Said {
    return new Said(this.bytes(field));
  }
  all(field: number): readonly Said[] {
    return (this.#bytes.get(field) ?? []).map((bytes) => new Said(bytes));
  }
}
