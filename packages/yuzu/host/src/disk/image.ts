/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FsPlaces } from '../port/fs.js';
import { split } from './path.js';
import { ROOT, TRASH, type DiskNode } from './node.js';

export interface ImageEntry {
  readonly path: string;
  /** Without it the entry is a folder. */
  readonly data?: string | Uint8Array;
  /** A part of the system: the person can neither change it nor throw it away. */
  readonly protected?: boolean;
  readonly modified?: number;
  readonly tags?: readonly string[];
}

/** What a new disk starts with, and what every later version of the system adds to an old one. */
export interface DiskImage {
  readonly entries: readonly ImageEntry[];
  readonly time: number;
}

export interface BuiltImage {
  /** Folders come before what is in them. */
  readonly nodes: readonly DiskNode[];
  readonly bytes: ReadonlyMap<string, Uint8Array>;
}

export const encode = (data: string | Uint8Array): Uint8Array =>
  typeof data === 'string' ? new TextEncoder().encode(data) : data;

/** A short name for bytes, so that a file of the image is written anew only when it changed. */
function mark(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return `${hash.toString(36)}-${bytes.length.toString(36)}`;
}

export function buildImage({ entries, time }: DiskImage): BuiltImage {
  const nodes = new Map<string, DiskNode>();
  const bytes = new Map<string, Uint8Array>();
  const base = { created: time, modified: time, size: 0, kind: 'folder' } as const;
  nodes.set(ROOT, { ...base, id: ROOT, parent: null, name: '', protected: true });
  nodes.set(TRASH, { ...base, id: TRASH, parent: null, name: 'Trash', protected: true });
  for (const { path, data, modified = time, tags, protected: kept } of entries) {
    const names = split(path);
    let parent = ROOT;
    names.forEach((name, at) => {
      const id = `image:/${names.slice(0, at + 1).join('/')}`;
      if (at < names.length - 1) {
        if (!nodes.has(id)) nodes.set(id, { ...base, id, parent, name });
        parent = id;
        return;
      }
      const content = data === undefined ? undefined : encode(data);
      const key = content && content.length > 0 ? `image:${mark(content)}` : undefined;
      if (content && key !== undefined) bytes.set(key, content);
      nodes.set(id, {
        ...base,
        id,
        parent,
        name,
        modified,
        kind: content ? 'file' : 'folder',
        size: content?.length ?? 0,
        ...(key === undefined ? {} : { bytes: key }),
        ...(content ? { pristine: true } : {}),
        ...(tags ? { tags } : {}),
        ...(kept ? { protected: true } : {}),
      });
    });
  }
  return { nodes: [...nodes.values()], bytes };
}

export const placesOf = (home: string): FsPlaces => ({
  home,
  desktop: `${home}/Desktop`,
  documents: `${home}/Documents`,
  downloads: `${home}/Downloads`,
  music: `${home}/Music`,
  pictures: `${home}/Pictures`,
  videos: `${home}/Videos`,
});
