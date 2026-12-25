/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { unpack, type ArchiveEntry, type Packed } from '../archive/index.js';
import { whole } from '../archive/bytes.js';
import { FsError } from '../port/fs.js';
import type { DiskNode, Draft } from './node.js';
import { freeName } from './path.js';

/** A folder or a file that came out of an archive. */
export interface Unpacked extends ArchiveEntry {
  readonly bytes?: Uint8Array;
}

/** So much comes out of an archive at most: all of it is in memory for a while. */
const MOST = 512 * 1024 * 1024;

/** The nodes and all below them, as an archive takes them. */
export function* treeOf(
  draft: Draft,
  nodes: readonly DiskNode[],
  read: (path: string) => Promise<Uint8Array>,
  above: readonly string[] = [],
): Generator<Packed> {
  for (const node of nodes) {
    const path = [...above, node.name];
    const { modified, size, kind } = node;
    const at = draft.path(node) ?? '';
    yield {
      path,
      kind,
      modified,
      size,
      bytes: async function* () {
        yield await read(at);
      },
    };
    if (kind === 'folder') yield* treeOf(draft, draft.children(node.id), read, path);
  }
}

/** All that is in an archive. This disk has no links, so they are left out. */
export async function unpacked(archive: Uint8Array): Promise<readonly Unpacked[]> {
  const found: Unpacked[] = [];
  await unpack(
    {
      size: archive.length,
      read: (at, length) => Promise.resolve(archive.subarray(at, at + length)),
    },
    {
      folder: async (entry) => void found.push(entry),
      file: async (entry, bytes) => void found.push({ ...entry, bytes: await whole(bytes) }),
      link: async () => undefined,
    },
    { most: MOST },
  );
  return found;
}

/** Puts them into `parent`: the one thing that they are, or a folder named `stem` with them. */
export function planted(
  draft: Draft,
  parent: DiskNode,
  files: readonly Unpacked[],
  ids: readonly string[],
  make: (parent: string, name: string, kind: DiskNode['kind']) => DiskNode,
  stem?: string,
): DiskNode {
  const tops = new Set(files.map(({ path }) => path[0]));
  const free = (name: string): string =>
    freeName(name, (taken) => draft.child(parent.id, taken) !== undefined);
  const [only] = tops.size === 1 ? tops : [];
  const top = draft.set(
    make(
      parent.id,
      free(only ?? stem ?? 'Archive'),
      only !== undefined && files.some(({ path, kind }) => path.length === 1 && kind === 'file')
        ? 'file'
        : 'folder',
    ),
  );
  let result = top;
  files.forEach(({ path, kind, bytes, modified }, index) => {
    let at = top;
    const way = only === undefined ? path : path.slice(1);
    way.forEach((name, depth) => {
      const there = draft.child(at.id, name);
      const last = depth === way.length - 1;
      if (at.kind !== 'folder' || (there && last && (kind === 'file' || there.kind === 'file')))
        throw new FsError('failed', name, 'This archive has two things with one name.');
      at = there ?? draft.set(make(at.id, name, last && kind === 'file' ? 'file' : 'folder'));
    });
    if (kind !== 'file') return;
    const id = ids[index];
    const made = draft.set({
      ...at,
      ...(modified > 0 ? { modified } : {}),
      size: bytes?.length ?? 0,
      ...(id === undefined || !bytes?.length ? {} : { bytes: id }),
    });
    if (at === top) result = made;
  });
  return result;
}
