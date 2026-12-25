/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The texts at the top of a property list, by their names. Everything else in it is passed by. */
export type Texts = ReadonlyMap<string, string>;

const BINARY = 'bplist00';
const TAIL = 32;
const NAMED: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  amp: '&',
};

const plain = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, ten, hex, name) => {
    if (name !== undefined) return NAMED[String(name)] ?? whole;
    const code = ten === undefined ? Number.parseInt(String(hex), 16) : Number(ten);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

function fromText(text: string): Texts {
  const found = new Map<string, string>();
  let depth = 0;
  let key: string | undefined;
  const parts =
    /<!--[^]*?-->|<(key|string)>([^<]*)<\/\1>|<(\/?)(dict|array)\s*(\/?)>|<(?!\/|[?!])[a-z]+/g;
  for (const [, kind, inner = '', closes, folds, empty] of text.matchAll(parts)) {
    if (folds !== undefined) {
      if (empty !== '/') depth += closes === '/' ? -1 : 1;
      if (depth <= 1) key = undefined;
    } else if (depth !== 1) {
      continue;
    } else if (kind === 'key') {
      key = plain(inner);
    } else {
      if (kind === 'string' && key !== undefined) found.set(key, plain(inner));
      key = undefined;
    }
  }
  return found;
}

/** The binary form: objects one after another, and a table of where each begins. */
function fromBytes(bytes: Buffer): Texts {
  const tail = bytes.length - TAIL;
  const [wide = 0, refs = 0] = [bytes[tail + 6], bytes[tail + 7]];
  const table = Number(bytes.readBigUInt64BE(tail + 24));
  const top = Number(bytes.readBigUInt64BE(tail + 16));
  const number = (at: number, size: number): number => bytes.readUIntBE(at, size);
  const place = (index: number): number => number(table + index * wide, wide);
  /** How long an object is, and where what is in it begins. */
  const spread = (at: number): readonly [count: number, from: number] => {
    const short = (bytes[at] ?? 0) & 0x0f;
    if (short !== 0x0f) return [short, at + 1];
    const size = 1 << ((bytes[at + 1] ?? 0) & 0x0f);
    return [number(at + 2, size), at + 2 + size];
  };
  const textAt = (index: number): string | undefined => {
    const at = place(index);
    const kind = (bytes[at] ?? 0) >> 4;
    if (kind !== 5 && kind !== 6) return undefined;
    const [count, from] = spread(at);
    if (kind === 5) return bytes.toString('latin1', from, from + count);
    return Buffer.from(bytes.subarray(from, from + count * 2))
      .swap16()
      .toString('utf16le');
  };
  const found = new Map<string, string>();
  const at = place(top);
  if ((bytes[at] ?? 0) >> 4 !== 0xd) return found;
  const [count, from] = spread(at);
  for (let index = 0; index < count; index += 1) {
    const key = textAt(number(from + index * refs, refs));
    const value = textAt(number(from + (count + index) * refs, refs));
    if (key !== undefined && value !== undefined) found.set(key, value);
  }
  return found;
}

/** Reads either form. Fails with a `RangeError` where the list is cut off or lies about itself. */
export function readTexts(bytes: Buffer): Texts {
  if (bytes.toString('latin1', 0, BINARY.length) !== BINARY) return fromText(bytes.toString());
  if (bytes.length < BINARY.length + TAIL) throw new RangeError('The list is cut off.');
  return fromBytes(bytes);
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
/** A square of so many points at most is enough for every place. */
const LARGEST = 512;

/** The largest picture in a file of icons that is a PNG; the older forms are left out. */
export function pictureIn(bytes: Buffer): Buffer | undefined {
  if (bytes.toString('latin1', 0, 4) !== 'icns') return undefined;
  let best: { readonly width: number; readonly data: Buffer } | undefined;
  for (let at = 8; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32BE(at + 4);
    if (size < 8) break;
    const data = bytes.subarray(at + 8, at + size);
    if (data.length > 24 && data.subarray(0, 4).equals(PNG)) {
      const width = data.readUInt32BE(16);
      if (width <= LARGEST && width > (best?.width ?? 0)) best = { width, data };
    }
    at += size;
  }
  return best?.data;
}
