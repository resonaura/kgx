/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  mediaKindOf,
  type EditorDisk,
  type MediaBridge,
  type MediaEntry,
} from '@kgx/desktop/programs';
import type { FsEntry, FsService } from '@kgx/yuzu-host';

/** Deeper than photos are sorted by hand. */
const DEEPEST = 12;

const seen = ({ name }: FsEntry): boolean => !name.startsWith('.');

/** The disk as the editor asks for it, to open documents and to save them. */
export const editorDiskOf = (fs: FsService): EditorDisk => ({
  places: [
    { id: 'documents', label: 'Documents', path: fs.places.documents, icon: 'file' },
    { id: 'notes', label: 'Notes', path: `${fs.places.home}/Notes`, icon: 'file' },
    { id: 'desktop', label: 'Desktop', path: fs.places.desktop, icon: 'monitor' },
    { id: 'downloads', label: 'Downloads', path: fs.places.downloads, icon: 'download' },
    { id: 'home', label: 'Home', path: fs.places.home, icon: 'home' },
  ],
  list: async (folder) =>
    (await fs.list(folder)).filter(seen).map(({ path, name, kind, size, modified }) => ({
      path,
      name,
      kind,
      modified,
      ...(size === undefined ? {} : { size }),
    })),
  read: (path) => fs.read(path),
  exists: async (path) => (await fs.stat(path)) !== null,
  write: async (path, data) => {
    await fs.write(path, data);
  },
  move: async (from, to) => {
    await fs.move(from, to);
  },
  watch: (path, listener) => fs.watch(path, listener),
});

/** Pictures, films and pages of the disk, for their small pictures and for the viewer. */
const mediaEntry = ({ path, name, size, modified }: FsEntry, folder: string): MediaEntry => ({
  id: path,
  name,
  kind: mediaKindOf(name),
  modified,
  folder,
  ...(size === undefined ? {} : { size }),
});

async function allIn(fs: FsService, folder: string, deep = 0): Promise<readonly MediaEntry[]> {
  const items = (await fs.list(folder)).filter(seen);
  const files = items.filter(({ kind }) => kind === 'file').map((item) => mediaEntry(item, folder));
  if (deep >= DEEPEST) return files;
  const inside: (readonly MediaEntry[])[] = [];
  for (const { kind, path, link } of items)
    // A folder that may not be read has nothing to show, and does not hide the others.
    if (kind === 'folder' && !link) inside.push(await allIn(fs, path, deep + 1).catch(() => []));
  return [files, ...inside].flat();
}

export const mediaBridgeOf = (
  fs: FsService,
  { importLocal, exportLocal }: Pick<MediaBridge, 'importLocal' | 'exportLocal'> = {},
): MediaBridge => ({
  read: (path) => fs.read(path),
  write: async (path, bytes) => {
    await fs.write(path, bytes);
  },
  folders: () => [
    { id: fs.places.pictures, label: 'Pictures', icon: 'image' },
    { id: fs.places.videos, label: 'Videos', icon: 'film' },
    { id: fs.places.documents, label: 'Documents', icon: 'file' },
    { id: fs.places.downloads, label: 'Downloads', icon: 'download' },
    { id: fs.places.desktop, label: 'Desktop', icon: 'monitor' },
  ],
  list: async (folder = fs.places.pictures) =>
    (await fs.list(folder))
      .filter((item) => seen(item) && item.kind === 'file')
      .map((item) => mediaEntry(item, folder)),
  all: (folder) => allIn(fs, folder),
  remove: async (path) => {
    await fs.trash(path);
  },
  ...(importLocal ? { importLocal } : {}),
  ...(exportLocal ? { exportLocal } : {}),
});
