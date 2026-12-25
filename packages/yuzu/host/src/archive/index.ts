/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError } from '../port/fs.js';
import {
  broken,
  staysIn,
  through,
  type ArchiveEntry,
  type Chunks,
  type Sink,
  type Source,
} from './bytes.js';
import { readTar } from './tar.js';
import { readZip } from './zip.js';

const ENDINGS = /\.(zip|tar|tar\.gz|tgz)$/i;
const PIECE = 256 * 1024;
/** What some systems put beside the files, for themselves alone. */
const JUNK = /^(\._.+|__MAC\w+|\.DS_Store|desktop\.ini|Thumbs\.db)$/;

/** Whether the name is that of an archive that can be unpacked. */
export const isArchive = (name: string): boolean => ENDINGS.test(name);
/** `Photos` for `Photos.tar.gz`. */
export const stemOf = (name: string): string => name.replace(ENDINGS, '') || name;
/** `Letter.zip` for one thing and `Archive.zip` for more. */
export const archiveName = (names: readonly string[]): string =>
  `${names.length === 1 ? (names[0] ?? 'Archive') : 'Archive'}.zip`;

async function* chunksOf(source: Source): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < source.size; at += PIECE)
    yield await source.read(at, Math.min(PIECE, source.size - at));
}

export interface UnpackOptions {
  /** So many bytes at most come out. */
  readonly most?: number;
}

/**
 * Puts what is in an archive into `sink`. Links come last, so nothing is written through one, and
 * those that lead out are refused.
 */
export async function unpack(
  source: Source,
  sink: Sink,
  { most = Number.MAX_SAFE_INTEGER }: UnpackOptions = {},
): Promise<void> {
  let left = most;
  const metered = async function* (bytes: Chunks): AsyncGenerator<Uint8Array> {
    for await (const chunk of bytes) {
      left -= chunk.length;
      if (left < 0) throw new FsError('full', '', 'What is in this archive is too large.');
      yield chunk;
    }
  };
  const links: { readonly entry: ArchiveEntry; readonly target: string }[] = [];
  const put = async (
    entry: ArchiveEntry,
    bytes: () => Chunks,
    target: () => Promise<string> | string,
  ): Promise<void> => {
    if (entry.path.length === 0 || entry.path.some((name) => JUNK.test(name))) return;
    if (entry.kind === 'folder') return sink.folder(entry);
    if (entry.kind === 'file') return sink.file(entry, metered(bytes()));
    const to = await target();
    if (!staysIn(entry.path, to))
      throw new FsError('invalid', to, 'This archive has a link that leads out of it.');
    links.push({ entry, target: to });
  };
  const head = await source.read(0, 4);
  if (head[0] === 0x50 && head[1] === 0x4b) {
    for (const entry of await readZip(source)) await put(entry, entry.bytes, entry.target);
  } else {
    const packed = head[0] === 0x1f && head[1] === 0x8b;
    const chunks = chunksOf(source);
    const plain = packed ? through(chunks, new DecompressionStream('gzip')) : chunks;
    for await (const entry of readTar(plain)) {
      await put(
        entry,
        () => entry.bytes,
        () => {
          if (entry.target === undefined) throw broken();
          return entry.target;
        },
      );
    }
  }
  for (const { entry, target } of links) await sink.link(entry, target);
}

export { writeZip } from './zip.js';
export {
  broken,
  type ArchiveEntry,
  type Chunks,
  type Packed,
  type Sink,
  type Source,
} from './bytes.js';
