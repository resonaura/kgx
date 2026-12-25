/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { broken, wayOf, type ArchiveEntry, type Chunks } from './bytes.js';

const BLOCK = 512;
/** Names and the like that do not fit into a header. */
const LONGEST_NOTE = 1024 * 1024;

/** Takes bytes from chunks in the sizes that are wanted. */
class Reader {
  private readonly from: AsyncIterator<Uint8Array> | Iterator<Uint8Array>;
  private rest: Uint8Array = new Uint8Array();

  constructor(chunks: Chunks) {
    this.from =
      Symbol.asyncIterator in chunks ? chunks[Symbol.asyncIterator]() : chunks[Symbol.iterator]();
  }

  /** At most `size` bytes, and none at the end. */
  async some(size: number): Promise<Uint8Array> {
    while (this.rest.length === 0) {
      const { done, value } = await this.from.next();
      if (done === true) return this.rest;
      this.rest = value;
    }
    const part = this.rest.subarray(0, size);
    this.rest = this.rest.subarray(part.length);
    return part;
  }

  /** Exactly `size` bytes, or `null` where nothing is left. */
  async exact(size: number): Promise<Uint8Array | null> {
    const all = new Uint8Array(size);
    let at = 0;
    while (at < size) {
      const part = await this.some(size - at);
      if (part.length === 0) {
        if (at === 0) return null;
        throw broken();
      }
      all.set(part, at);
      at += part.length;
    }
    return all;
  }
}

export interface TarEntry extends ArchiveEntry {
  /** They have to be taken before the next entry comes; what is left is passed by. */
  readonly bytes: AsyncGenerator<Uint8Array>;
  readonly target?: string;
}

function textAt(block: Uint8Array, at: number, length: number): string {
  const field = block.subarray(at, at + length);
  const end = field.indexOf(0);
  return new TextDecoder().decode(end < 0 ? field : field.subarray(0, end));
}

function numberAt(block: Uint8Array, at: number, length: number): number {
  const field = block.subarray(at, at + length);
  // Numbers that do not fit as digits are written as they are.
  if (((field[0] ?? 0) & 0x80) !== 0)
    return field.reduce((sum, byte, index) => sum * 256 + (index === 0 ? byte & 0x7f : byte), 0);
  const digits = textAt(block, at, length).trim();
  const value = digits === '' ? 0 : Number.parseInt(digits, 8);
  if (!Number.isSafeInteger(value) || value < 0) throw broken();
  return value;
}

/** `27 path=a very long name\n`, one after another. */
function recordsOf(bytes: Uint8Array): ReadonlyMap<string, string> {
  const records = new Map<string, string>();
  let at = 0;
  while (at < bytes.length) {
    const space = bytes.indexOf(32, at);
    const length = Number.parseInt(new TextDecoder().decode(bytes.subarray(at, space)), 10);
    if (space < 0 || !(length > space - at)) throw broken();
    const text = new TextDecoder().decode(bytes.subarray(space + 1, at + length - 1));
    const equals = text.indexOf('=');
    records.set(text.slice(0, equals), text.slice(equals + 1));
    at += length;
  }
  return records;
}

/** What is in a tar, from its beginning to its end. */
export async function* readTar(chunks: Chunks): AsyncGenerator<TarEntry> {
  const reader = new Reader(chunks);
  const note = async (size: number): Promise<Uint8Array> => {
    if (size > LONGEST_NOTE) throw broken();
    const bytes = await reader.exact(Math.ceil(size / BLOCK) * BLOCK);
    if (!bytes && size > 0) throw broken();
    return (bytes ?? new Uint8Array()).subarray(0, size);
  };
  const plain = (bytes: Uint8Array): string => new TextDecoder().decode(bytes).replace(/\0+$/, '');
  let own = new Map<string, string>();
  let first = true;
  for (;;) {
    const head = await reader.exact(BLOCK);
    if (!head || head.every((byte) => byte === 0)) {
      if (first) throw broken('This is no archive.');
      return;
    }
    const sum = head.reduce((all, byte, at) => all + (at >= 148 && at < 156 ? 32 : byte), 0);
    if (sum !== numberAt(head, 148, 8)) throw broken(first ? 'This is no archive.' : undefined);
    first = false;
    const type = String.fromCharCode(head[156] ?? 0);
    const size = numberAt(head, 124, 12);
    if (type === 'x' || type === 'g') {
      const records = recordsOf(await note(size));
      if (type === 'x') own = new Map([...own, ...records]);
      continue;
    }
    if (type === 'L' || type === 'K') {
      own.set(type === 'L' ? 'path' : 'linkpath', plain(await note(size)));
      continue;
    }
    const before = textAt(head, 257, 5) === 'ustar' ? textAt(head, 345, 155) : '';
    const short = textAt(head, 0, 100);
    const name = own.get('path') ?? (before === '' ? short : `${before}/${short}`);
    const target = own.get('linkpath') ?? textAt(head, 157, 100);
    const real = own.has('size') ? Number(own.get('size')) : size;
    const time = own.has('mtime') ? Number(own.get('mtime')) : numberAt(head, 136, 12);
    if (!Number.isSafeInteger(real) || real < 0) throw broken();
    own = new Map();
    let left = real;
    const bytes = (async function* (): AsyncGenerator<Uint8Array> {
      while (left > 0) {
        const part = await reader.some(left);
        if (part.length === 0) throw broken();
        left -= part.length;
        yield part;
      }
    })();
    const about = {
      path: wayOf(name),
      modified: Number.isFinite(time) ? time * 1000 : 0,
      mode: numberAt(head, 100, 8) & 0o777,
      bytes,
    };
    if (type === '5' || (name.endsWith('/') && type !== '2')) yield { ...about, kind: 'folder' };
    else if (type === '2') yield { ...about, kind: 'link', target };
    else if (type === '0' || type === '\0' || type === '7') yield { ...about, kind: 'file' };
    else throw broken('This archive has things in it that cannot be made here.');
    while (left > 0) left -= (await reader.some(left)).length || Infinity;
    if (left < 0) throw broken();
    const padding = (BLOCK - (real % BLOCK)) % BLOCK;
    if (padding > 0) await reader.exact(padding);
  }
}
