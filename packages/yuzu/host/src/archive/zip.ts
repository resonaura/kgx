/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  broken,
  crc32,
  through,
  wayOf,
  whole,
  type ArchiveEntry,
  type Chunks,
  type Packed,
  type Source,
} from './bytes.js';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const DESCRIPTOR = 0x08074b50;
const FULL = 0xffffffff;
const FULL16 = 0xffff;
/** Sizes come after the bytes, and names are UTF-8. */
const FLAGS = 0x0808;
const LINK = 0o120000;
const FOLDER = 0o040000;
const FILE = 0o100000;
const KINDS = 0o170000;
/** The list of an archive is read as a whole, so it has an end. */
const LONGEST_LIST = 256 * 1024 * 1024;
const LONGEST_LINK = 4096;

/** Fields one after another, as the format has them. */
class Fields {
  private readonly parts: number[] = [];

  add(size: 2 | 4 | 8, value: number): this {
    let rest = value;
    for (let byte = 0; byte < size; byte += 1) {
      this.parts.push(rest % 256);
      rest = Math.floor(rest / 256);
    }
    return this;
  }

  bytes(...more: readonly Uint8Array[]): Uint8Array {
    const size = more.reduce((sum, { length }) => sum + length, this.parts.length);
    const all = new Uint8Array(size);
    all.set(this.parts);
    let at = this.parts.length;
    for (const part of more) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  }
}

const dosTime = (time: number): number => {
  const date = new Date(Math.max(time, Date.UTC(1980, 0, 2)));
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const clock =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return day * 65536 + clock;
};

const timeOf = (dos: number): number => {
  const [day, clock] = [Math.floor(dos / 65536), dos % 65536];
  return new Date(
    1980 + (day >> 9),
    ((day >> 5) & 15) - 1,
    day & 31,
    clock >> 11,
    (clock >> 5) & 63,
    (clock & 31) * 2,
  ).getTime();
};

/** The time in seconds, which has no zone in it. */
const stamp = (time: number): Uint8Array =>
  new Fields()
    .add(2, 0x5455)
    .add(2, 5)
    .bytes(Uint8Array.of(1), new Fields().add(4, Math.max(0, Math.floor(time / 1000))).bytes());

/** Writes a zip from the beginning to the end, so it can go anywhere. */
export async function writeZip(
  items: AsyncIterable<Packed> | Iterable<Packed>,
  write: (bytes: Uint8Array) => Promise<void> | void,
): Promise<void> {
  let at = 0;
  const put = async (bytes: Uint8Array): Promise<void> => {
    at += bytes.length;
    await write(bytes);
  };
  const list: Uint8Array[] = [];
  for await (const item of items) {
    const { kind, modified, size } = item;
    const name = new TextEncoder().encode(item.path.join('/') + (kind === 'folder' ? '/' : ''));
    const [from, dos, time] = [at, dosTime(modified), stamp(modified)];
    const method = kind === 'file' && size > 0 ? 8 : 0;
    // Bytes that do not shrink grow a little.
    const big = size > FULL * 0.99;
    const wide = big ? new Fields().add(2, 1).add(2, 16).add(8, 0).add(8, 0).bytes() : EMPTY;
    await put(
      new Fields()
        .add(4, LOCAL)
        .add(2, big ? 45 : 20)
        .add(2, FLAGS)
        .add(2, method)
        .add(4, dos)
        .add(4, 0)
        .add(4, big ? FULL : 0)
        .add(4, big ? FULL : 0)
        .add(2, name.length)
        .add(2, wide.length + time.length)
        .bytes(name, wide, time),
    );
    let [crc, real] = [0, 0];
    const start = at;
    if (kind !== 'folder') {
      const counted = async function* (): AsyncGenerator<Uint8Array> {
        for await (const chunk of item.bytes()) {
          crc = crc32(chunk, crc);
          real += chunk.length;
          yield chunk;
        }
      };
      const bytes =
        method === 8 ? through(counted(), new CompressionStream('deflate-raw')) : counted();
      for await (const chunk of bytes) await put(chunk);
    }
    const packed = at - start;
    if (!big && (packed >= FULL || real >= FULL)) throw broken('A file grew while it was packed.');
    await put(
      new Fields()
        .add(4, DESCRIPTOR)
        .add(4, crc)
        .add(big ? 8 : 4, packed)
        .add(big ? 8 : 4, real)
        .bytes(),
    );
    const long = [big ? real : null, big ? packed : null, from >= FULL ? from : null].filter(
      (value) => value !== null,
    );
    const extra =
      long.length === 0
        ? EMPTY
        : long
            .reduce(
              (fields, value) => fields.add(8, value),
              new Fields().add(2, 1).add(2, long.length * 8),
            )
            .bytes();
    const mode =
      (kind === 'folder' ? FOLDER : kind === 'link' ? LINK : FILE) |
      (item.mode ?? (kind === 'file' ? 0o644 : 0o755));
    list.push(
      new Fields()
        .add(4, CENTRAL)
        // Made on a system that has rights of files.
        .add(2, 0x0300 | 45)
        .add(2, extra.length > 0 ? 45 : 20)
        .add(2, FLAGS)
        .add(2, method)
        .add(4, dos)
        .add(4, crc)
        .add(4, big ? FULL : packed)
        .add(4, big ? FULL : real)
        .add(2, name.length)
        .add(2, extra.length + time.length)
        .add(2, 0)
        .add(2, 0)
        .add(2, 0)
        .add(4, mode * 65536 + (kind === 'folder' ? 16 : 0))
        .add(4, Math.min(from, FULL))
        .bytes(name, extra, time),
    );
  }
  const begin = at;
  for (const part of list) await put(part);
  const length = at - begin;
  if (list.length >= FULL16 || begin >= FULL || length >= FULL) {
    const end = at;
    await put(
      new Fields()
        .add(4, END64)
        .add(8, 44)
        .add(2, 45)
        .add(2, 45)
        .add(4, 0)
        .add(4, 0)
        .add(8, list.length)
        .add(8, list.length)
        .add(8, length)
        .add(8, begin)
        .bytes(),
    );
    await put(new Fields().add(4, LOCATOR64).add(4, 0).add(8, end).add(4, 1).bytes());
  }
  const count = Math.min(list.length, FULL16);
  await put(
    new Fields()
      .add(4, END)
      .add(2, 0)
      .add(2, 0)
      .add(2, count)
      .add(2, count)
      .add(4, Math.min(length, FULL))
      .add(4, Math.min(begin, FULL))
      .add(2, 0)
      .bytes(),
  );
}

const EMPTY = new Uint8Array();

export interface ZipEntry extends ArchiveEntry {
  readonly size: number;
  readonly bytes: () => AsyncGenerator<Uint8Array>;
  /** Of a link: where it leads. */
  readonly target: () => Promise<string>;
}

const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const long = (view: DataView, at: number): number => {
  const value = Number(view.getBigUint64(at, true));
  if (!Number.isSafeInteger(value)) throw broken();
  return value;
};

/** Old programs wrote names in the letters of their own system, and said so by saying nothing. */
function nameFrom(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('ibm866').decode(bytes);
  }
}

async function listOf(source: Source): Promise<{ readonly bytes: Uint8Array; count: number }> {
  const tail = Math.min(source.size, 22 + 65535 + 20);
  const bytes = await source.read(source.size - tail, tail);
  const view = viewOf(bytes);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end -= 1;
  if (end < 0) throw broken('This is no zip archive, or its end is missing.');
  let count = view.getUint16(end + 10, true);
  let size = view.getUint32(end + 12, true);
  let from = view.getUint32(end + 16, true);
  if (end >= 20 && view.getUint32(end - 20, true) === LOCATOR64) {
    const wide = await source.read(long(view, end - 12), 56);
    const about = viewOf(wide);
    if (wide.length < 56 || about.getUint32(0, true) !== END64) throw broken();
    [count, size, from] = [long(about, 32), long(about, 40), long(about, 48)];
  }
  if (from + size > source.size || size > LONGEST_LIST) throw broken();
  return { bytes: await source.read(from, size), count };
}

async function* piecesOf(source: Source, from: number, size: number): AsyncGenerator<Uint8Array> {
  const PIECE = 256 * 1024;
  for (let at = 0; at < size; at += PIECE) {
    const piece = await source.read(from + at, Math.min(PIECE, size - at));
    if (piece.length === 0) throw broken();
    yield piece;
  }
}

/** What is in a zip, by the list at its end. */
export async function readZip(source: Source): Promise<readonly ZipEntry[]> {
  const { bytes, count } = await listOf(source);
  const view = viewOf(bytes);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== CENTRAL) throw broken();
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    let modified = timeOf(view.getUint32(at + 12, true));
    const crc = view.getUint32(at + 16, true);
    let packed = view.getUint32(at + 20, true);
    let size = view.getUint32(at + 24, true);
    const [names, extras, notes] = [28, 30, 32].map((field) => view.getUint16(at + field, true));
    const system = view.getUint8(at + 5);
    const outer = view.getUint32(at + 38, true);
    let from = view.getUint32(at + 42, true);
    const name = nameFrom(bytes.subarray(at + 46, at + 46 + (names ?? 0)));
    let extra = at + 46 + (names ?? 0);
    const next = extra + (extras ?? 0) + (notes ?? 0);
    const last = extra + (extras ?? 0);
    if (next > bytes.length) throw broken();
    while (extra + 4 <= last) {
      const [id, length] = [view.getUint16(extra, true), view.getUint16(extra + 2, true)];
      let field = extra + 4;
      if (field + length > last) break;
      if (id === 1) {
        const take = (value: number): number => {
          if (value !== FULL) return value;
          if (field + 8 > extra + 4 + length) throw broken();
          field += 8;
          return long(view, field - 8);
        };
        size = take(size);
        packed = take(packed);
        from = take(from);
      } else if (id === 0x5455 && length >= 5 && (view.getUint8(field) & 1) === 1) {
        modified = view.getInt32(field + 1, true) * 1000;
      }
      extra += 4 + length;
    }
    at = next;
    const mode = system === 3 ? outer >>> 16 : 0;
    const kind = name.endsWith('/') ? 'folder' : (mode & KINDS) === LINK ? 'link' : 'file';
    const content = async function* (): AsyncGenerator<Uint8Array> {
      if ((flags & 1) === 1) throw broken('This archive is locked with a password.');
      if (method !== 0 && method !== 8)
        throw broken('This archive is packed in a way that is not known here.');
      const head = await source.read(from, 30);
      if (head.length < 30 || viewOf(head).getUint32(0, true) !== LOCAL) throw broken();
      const start = from + 30 + viewOf(head).getUint16(26, true) + viewOf(head).getUint16(28, true);
      if (start + packed > source.size) throw broken();
      const raw: Chunks = piecesOf(source, start, packed);
      let [sum, real] = [0, 0];
      const plain = method === 0 ? raw : through(raw, new DecompressionStream('deflate-raw'));
      for await (const chunk of plain) {
        real += chunk.length;
        // It says how much there is, and more than that is a trap.
        if (real > size) throw broken();
        sum = crc32(chunk, sum);
        yield chunk;
      }
      if (real !== size || sum !== crc) throw broken();
    };
    entries.push({
      path: wayOf(name),
      kind,
      modified,
      size,
      ...((mode & 0o777) === 0 ? {} : { mode: mode & 0o777 }),
      bytes: content,
      target: async () => new TextDecoder().decode(await whole(content(), LONGEST_LINK)),
    });
  }
  return entries;
}
