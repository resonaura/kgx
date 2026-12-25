/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  FileSystemError,
  validateFileName,
  type DirectoryEntry,
  type FileEntry,
  type FileOperation,
  type FileSidebarSection,
  type FileSystemAdapter,
} from '@kgx/ui';
import { FsError, type FsEntry, type FsErrorCode, type FsService } from '@kgx/yuzu-host';

/** The programs, which are no files on the disk. */
export const APPLICATIONS = 'Applications';
const TRASH = 'Trash';
const THROWN = `${TRASH}/`;

const OPERATIONS = [
  'createDirectory',
  'createFile',
  'rename',
  'move',
  'copy',
  'duplicate',
  'trash',
  'restore',
  'emptyTrash',
  'setTags',
] as const satisfies readonly FileOperation['type'][];

const CODES: Readonly<Record<FsErrorCode, FileSystemError['code']>> = {
  missing: 'notFound',
  exists: 'conflict',
  invalid: 'invalidDestination',
  'not-a-folder': 'invalidDestination',
  'not-a-file': 'invalidDestination',
  protected: 'readOnly',
  full: 'invalidData',
  failed: 'invalidData',
};

async function told<Value>(work: Promise<Value>): Promise<Value> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof FsError) throw new FileSystemError(CODES[error.code], error.message);
    throw error;
  }
}

const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/';
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const isFolder = (entry: FileEntry): entry is DirectoryEntry => entry.type === 'directory';

export function placesOf({ places }: FsService): readonly FileSidebarSection[] {
  return [
    {
      title: 'Favourites',
      items: [
        { id: APPLICATIONS, label: 'Applications', icon: 'app-window' },
        { id: places.desktop, label: 'Desktop', icon: 'monitor' },
        { id: places.documents, label: 'Documents', icon: 'file' },
        { id: places.downloads, label: 'Downloads', icon: 'download' },
        { id: places.music, label: 'Music', icon: 'music' },
        { id: places.pictures, label: 'Pictures', icon: 'image' },
      ],
    },
    { title: 'Locations', muted: true, items: [{ id: TRASH, label: 'Trash', icon: 'trash' }] },
  ];
}

/** The files of a system for the file manager of the kit. The id of an entry is its path. */
export function openFiles(fs: FsService, programs: FileSystemAdapter): FileSystemAdapter {
  const entry = (from: FsEntry): FileEntry => {
    const { path, name, kind, tags, size, created, modified, protected: readOnly } = from;
    const shared = { id: path, name, tags, created, modified, readOnly };
    if (path === '/')
      return { ...shared, name: 'YuzuOS', icon: 'hard-drive', parentId: null, type: 'directory' };
    const parentId = folderOf(path);
    return kind === 'folder'
      ? { ...shared, parentId, type: 'directory' }
      : { ...shared, parentId, type: 'file', size: size ?? 0 };
  };
  const at = async (path: string): Promise<FileEntry> => {
    const found = await fs.stat(path);
    if (!found) throw new FileSystemError('notFound', 'This item is not there any more.');
    return entry(found);
  };
  const way = async (path: string): Promise<readonly DirectoryEntry[]> => {
    const names = path.split('/').filter(Boolean);
    const paths = names.map((_, end) => `/${names.slice(0, end + 1).join('/')}`);
    return (await Promise.all(['/', ...paths].map(at))).filter(isFolder);
  };
  const thrown = async (): Promise<readonly FileEntry[]> =>
    (await fs.trashed()).map((item) => ({
      ...entry(item.entry),
      id: THROWN + item.id,
      parentId: TRASH,
      inTrash: true,
      readOnly: true,
    }));
  const trash = (childCount: number): DirectoryEntry => ({
    type: 'directory',
    id: TRASH,
    name: 'Trash',
    parentId: null,
    readOnly: true,
    inTrash: true,
    childCount,
  });
  const below = async (folder: string, wanted: string): Promise<readonly FsEntry[]> => {
    const entries = await fs.list(folder);
    if (wanted === '') return entries;
    const inside = entries.filter(({ kind }) => kind === 'folder');
    const deeper = await Promise.all(inside.map(({ path }) => below(path, wanted)));
    const here = entries.filter(({ name }) => name.toLowerCase().includes(wanted));
    return [...here, ...deeper.flat()];
  };

  const work = async (operation: FileOperation): Promise<FileEntry | null> => {
    switch (operation.type) {
      case 'createDirectory':
      case 'createFile': {
        validateFileName(operation.name);
        const path = `${operation.parentId}/${operation.name}`;
        if (await fs.stat(path))
          throw new FileSystemError('conflict', 'An item with this name already exists.');
        return entry(
          await (operation.type === 'createFile' ? fs.write(path, '') : fs.makeFolder(path)),
        );
      }
      case 'rename':
        validateFileName(operation.name);
        return entry(await fs.move(operation.id, `${folderOf(operation.id)}/${operation.name}`));
      case 'move':
        return entry(await fs.move(operation.id, `${operation.parentId}/${nameOf(operation.id)}`));
      case 'copy':
      case 'duplicate': {
        const { id } = operation;
        const folder = operation.type === 'copy' ? operation.parentId : folderOf(id);
        return entry(await fs.copy(id, `${folder}/${nameOf(id)}`, 'keep-both'));
      }
      case 'trash':
        await fs.trash(operation.id);
        return null;
      case 'restore':
        return entry(await fs.restore(operation.id.slice(THROWN.length)));
      case 'emptyTrash':
        await fs.emptyTrash();
        return null;
      case 'setTags':
        return entry(await fs.setTags(operation.id, operation.tags));
      default:
        throw new FileSystemError('readOnly', 'This is not possible here.');
    }
  };

  return {
    rootId: '/',
    trashId: TRASH,
    operations: OPERATIONS,
    ...(programs.tags ? { tags: programs.tags } : {}),
    list: async (folder, options) => {
      if (folder === APPLICATIONS) return programs.list(folder, options);
      const wanted = options.query?.trim().toLowerCase() ?? '';
      if (folder === TRASH) {
        const entries = await told(thrown());
        options.signal.throwIfAborted();
        const shown = entries.filter(({ name }) => name.toLowerCase().includes(wanted));
        return { path: [trash(entries.length)], entries: shown };
      }
      const [path, entries] = await told(Promise.all([way(folder), below(folder, wanted)]));
      options.signal.throwIfAborted();
      return { path, entries: entries.map(entry) };
    },
    execute: async (operation, signal) => {
      signal.throwIfAborted();
      return told(work(operation));
    },
    subscribe: (listener) => fs.watch('/', listener),
  };
}
