/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError } from '../port/fs.js';

export type Chunks = AsyncIterable<Uint8Array> | Iterable<Uint8Array>;

/** Bytes that can be read from any place in them. */
export interface Source {
  readonly size: number;
  read(at: number, length: number): Promise<Uint8Array>;
}

export interface ArchiveEntry {
  /** The names on the way to it. None of them leads out. */
  readonly path: readonly string[];
  readonly kind: 'folder' | 'file' | 'link';
  readonly modified: number;
  /** The rights of a file, where the archive knows them. */
  readonly mode?: number;
}

/** What goes into an archive. */
export interface Packed extends ArchiveEntry {
  readonly size: number;
  /** What is in the file, or where the link leads. */
  readonly bytes: () => Chunks;
}

/** Where the things of an archive go. */
export interface Sink {
  folder(entry: ArchiveEntry): Promise<void>;
  file(entry: ArchiveEntry, bytes: Chunks): Promise<void>;
  link(entry: ArchiveEntry, target: string): Promise<void>;
}

export const broken = (message = 'This archive is damaged.'): FsError =>
  new FsError('failed', '', message);

/** The names of an entry, or a failure for one that would be written elsewhere. */
export function wayOf(name: string): readonly string[] {
  const names = name.split('/').filter((part) => part !== '' && part !== '.');
  const bad = names.some((part) => part === '..' || part.includes('\0') || part.length > 255);
  if (name.startsWith('/') || bad)
    throw new FsError('invalid', name, 'This archive has a file that would be put outside of it.');
  return names;
}

/**
 * Whether a link stays in the archive. It may go up only at its beginning: `a/link/..` is another
 * place than it looks when `link` is a link too.
 */
export function staysIn(from: readonly string[], target: string): boolean {
  if (target === '' || target.startsWith('/') || target.includes('\0')) return false;
  const parts = target.split('/').filter((part) => part !== '' && part !== '.');
  const up = parts.findIndex((part) => part !== '..');
  const ups = up < 0 ? parts.length : up;
  return ups < from.length && !parts.slice(ups).includes('..');
}

export async function whole(chunks: Chunks, most = Number.MAX_SAFE_INTEGER): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of chunks) {
    size += part.length;
    if (size > most) throw broken();
    parts.push(part);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** The chunks after a stream of the platform has worked on them. */
export async function* through(
  chunks: Chunks,
  stream: CompressionStream | DecompressionStream,
): AsyncGenerator<Uint8Array> {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let failure: unknown;
  const fed = (async () => {
    for await (const chunk of chunks) {
      await writer.ready;
      await writer.write(new Uint8Array(chunk));
    }
    await writer.close();
  })().catch(async (error: unknown) => {
    failure = error;
    // The reader hears of it as well, and this one is told instead.
    await writer.abort(error).catch(() => undefined);
  });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      yield value;
    }
    await fed;
    if (failure !== undefined) throw failure;
  } catch (error) {
    if (error instanceof FsError) throw error;
    if (failure instanceof FsError) throw failure;
    throw new FsError('failed', '', 'This archive is damaged.', { cause: failure ?? error });
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

const TABLE = Uint32Array.from({ length: 256 }, (_, start) => {
  let value = start;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes: Uint8Array, before = 0): number {
  let value = ~before;
  for (const byte of bytes) value = (value >>> 8) ^ (TABLE[(value ^ byte) & 255] ?? 0);
  return ~value >>> 0;
}
