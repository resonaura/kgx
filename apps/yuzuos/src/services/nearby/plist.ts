/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A value of a property list. Numbers are whole ones, as nothing here sends others. */
export type Plist =
  boolean | number | string | Uint8Array | readonly Plist[] | { readonly [key: string]: Plist };

const MAGIC = 'bplist00';
const TAIL = 32;
/** Nobody nearby has a reason to send lists in lists deeper than this. */
const DEEP = 16;
const MANY = 20_000;

export class PlistError extends Error {
  override readonly name = 'PlistError';
}

const isMap = (value: Plist): value is { readonly [key: string]: Plist } =>
  typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array);

const wide = (value: number): 1 | 2 | 4 => (value < 0x100 ? 1 : value < 0x10000 ? 2 : 4);

function whole(value: number): Buffer {
  if (!Number.isSafeInteger(value)) throw new PlistError(`${value} is not a whole number`);
  if (value < 0 || value > 0xffffffff) {
    const bytes = Buffer.alloc(9, 0x13);
    bytes.writeBigInt64BE(BigInt(value), 1);
    return bytes;
  }
  const size = wide(value);
  const bytes = Buffer.alloc(1 + size, 0x10 | Math.log2(size));
  bytes.writeUIntBE(value, 1, size);
  return bytes;
}

const head = (kind: number, count: number): Buffer =>
  count < 15
    ? Buffer.from([(kind << 4) | count])
    : Buffer.concat([Buffer.from([(kind << 4) | 15]), whole(count)]);

/** The binary form, which is the one that devices of Apple send to each other. */
export function writePlist(root: Plist): Buffer {
  const objects: (() => Buffer)[] = [];
  let refs: 1 | 2 | 4 = 1;
  const refsTo = (ids: readonly number[]): Buffer => {
    const bytes = Buffer.alloc(ids.length * refs);
    ids.forEach((id, index) => bytes.writeUIntBE(id, index * refs, refs));
    return bytes;
  };
  const add = (value: Plist): number => {
    const id = objects.length;
    const put = (make: () => Buffer): void => {
      objects[id] = make;
    };
    put(() => Buffer.alloc(0));
    if (typeof value === 'boolean') put(() => Buffer.from([value ? 9 : 8]));
    else if (typeof value === 'number') put(() => whole(value));
    else if (typeof value === 'string') {
      const ascii = [...value].every((sign) => sign < '\u0080');
      const bytes = Buffer.from(value, ascii ? 'latin1' : 'utf16le');
      put(() =>
        Buffer.concat([
          head(ascii ? 5 : 6, value.length),
          ascii ? bytes : Buffer.from(bytes).swap16(),
        ]),
      );
    } else if (value instanceof Uint8Array)
      put(() => Buffer.concat([head(4, value.length), value]));
    else if (isMap(value)) {
      const keys = Object.keys(value).map(add);
      const values = Object.values(value).map(add);
      put(() => Buffer.concat([head(13, keys.length), refsTo([...keys, ...values])]));
    } else {
      const items = value.map(add);
      put(() => Buffer.concat([head(10, items.length), refsTo(items)]));
    }
    return id;
  };
  const top = add(root);
  refs = wide(objects.length);
  const parts: Buffer[] = [Buffer.from(MAGIC, 'latin1')];
  let at = MAGIC.length;
  const places = objects.map((make) => {
    const bytes = make();
    const place = at;
    parts.push(bytes);
    at += bytes.length;
    return place;
  });
  const size = wide(at);
  const table = Buffer.alloc(places.length * size);
  places.forEach((place, index) => table.writeUIntBE(place, index * size, size));
  const tail = Buffer.alloc(TAIL);
  tail[6] = size;
  tail[7] = refs;
  tail.writeBigUInt64BE(BigInt(objects.length), 8);
  tail.writeBigUInt64BE(BigInt(top), 16);
  tail.writeBigUInt64BE(BigInt(at), 24);
  return Buffer.concat([...parts, table, tail]);
}

/** Reads what a stranger has sent: every number in it may be a lie. */
export function readPlist(bytes: Buffer): Plist {
  if (bytes.length < MAGIC.length + TAIL || bytes.toString('latin1', 0, 8) !== MAGIC)
    throw new PlistError('This is no binary property list');
  const end = bytes.length - TAIL;
  const size = bytes[end + 6] ?? 0;
  const refs = bytes[end + 7] ?? 0;
  const top = Number(bytes.readBigUInt64BE(end + 16));
  const table = Number(bytes.readBigUInt64BE(end + 24));
  let seen = 0;
  const number = (at: number, width: number): number => {
    if (width < 1 || width > 6 || at < 0 || at + width > bytes.length)
      throw new PlistError('A number is out of the list');
    return bytes.readUIntBE(at, width);
  };
  const part = (from: number, count: number): Buffer => {
    if (from + count > end) throw new PlistError('A value is longer than the list');
    return bytes.subarray(from, from + count);
  };
  const read = (index: number, depth: number): Plist => {
    seen += 1;
    if (depth > DEEP || seen > MANY) throw new PlistError('The list goes too deep');
    const at = number(table + index * size, size);
    const mark = number(at, 1);
    const kind = mark >> 4;
    const low = mark & 15;
    if (mark === 8 || mark === 9) return mark === 9;
    if (kind === 1) {
      if (low < 3) return number(at + 1, 1 << low);
      return Number(part(at + 1, 8).readBigInt64BE());
    }
    // Dates and real numbers are of no use here, and are passed by as nothing.
    if (kind === 0 || kind === 2 || kind === 3 || kind === 8) return 0;
    let count = low;
    let from = at + 1;
    if (low === 15) {
      const wideness = 1 << (number(at + 1, 1) & 15);
      count = number(at + 2, wideness);
      from = at + 2 + wideness;
    }
    if (kind === 4) return Uint8Array.from(part(from, count));
    if (kind === 5) return part(from, count).toString('latin1');
    if (kind === 6)
      return Buffer.from(part(from, count * 2))
        .swap16()
        .toString('utf16le');
    const child = (place: number): Plist => read(number(from + place * refs, refs), depth + 1);
    if (kind === 10 || kind === 12) {
      part(from, count * refs);
      return Array.from({ length: count }, (_, place) => child(place));
    }
    if (kind === 13) {
      part(from, count * refs * 2);
      return Object.fromEntries(
        Array.from({ length: count }, (_, place) => [String(child(place)), child(count + place)]),
      );
    }
    throw new PlistError(`A value of an unknown kind: ${kind}`);
  };
  return read(top, 0);
}
