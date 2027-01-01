/* SPDX-License-Identifier: Apache-2.0. */
import {
  FileSystemError,
  validateFileName,
  type FileEntry,
  type DirectoryEntry,
  type FileOperation,
  type FileSystemAdapter,
  type FileTag,
} from './filesystem.js';
import { fileTagColors, type FileItem } from './model.js';

export interface MemoryFileSystemOptions {
  readonly trashId?: string;
  readonly tags?: readonly FileTag[];
  readonly collections?: Readonly<
    Record<string, { readonly name: string; readonly filter: (entry: FileEntry) => boolean }>
  >;
  /** Pinned folders cannot be renamed or moved. They can receive new children. */
  readonly pinned?: readonly string[];
}

/** A session-local volume. Never calls disk, clipboard or network APIs. */
export function createMemoryFileSystem(
  root: FileItem,
  options: MemoryFileSystemOptions = {},
): FileSystemAdapter {
  const records = new Map<string, FileEntry>();
  const previousParents = new Map<string, string>();
  const { trashId, collections = {} } = options;
  const tags =
    options.tags ?? Object.entries(fileTagColors).map(([name, color]) => ({ name, color }));
  const palette = new Map(tags.map(({ name, color }) => [name, color]));
  const pinned = new Set([root.id, ...(options.pinned ?? [])]);
  if (trashId) pinned.add(trashId);
  let nextId = 0;
  const freshId = () => {
    let id: string;
    do {
      id = 'entry-' + ++nextId;
    } while (records.has(id) || Object.hasOwn(collections, id));
    return id;
  };
  const add = (
    { children, ancestors: _parents, virtual: _virtual, ...item }: FileItem,
    parentId: string | null,
  ) => {
    if (!item.id || records.has(item.id) || Object.hasOwn(collections, item.id))
      throw new FileSystemError('invalidData', 'File ids must be unique.');
    records.set(
      item.id,
      children ? { ...item, type: 'directory', parentId } : { ...item, type: 'file', parentId },
    );
    for (const child of children ?? []) add(child, item.id);
  };
  add(root, null);

  const get = (id: string) => {
    const item = records.get(id);
    if (!item) throw new FileSystemError('notFound', 'This item is no longer available.');
    return item;
  };
  const directory = (id: string): DirectoryEntry => {
    const item = get(id);
    if (item.type !== 'directory')
      throw new FileSystemError('invalidDestination', 'Choose a folder.');
    return item;
  };
  directory(root.id);
  if (trashId) {
    const trash = directory(trashId);
    if (trashId === root.id || trash.parentId !== root.id)
      throw new FileSystemError('invalidDestination', 'Trash must be a folder at the volume root.');
  }

  const children = (id: string) => [...records.values()].filter((entry) => entry.parentId === id);
  function path(item: FileEntry): DirectoryEntry[] {
    const chain: DirectoryEntry[] = [];
    for (let id = item.parentId; id !== null;) {
      const parent = directory(id);
      chain.unshift(parent);
      id = parent.parentId;
    }
    return chain;
  }
  const trashed = (item: FileEntry) =>
    !!trashId && (item.id === trashId || path(item).some((dir) => dir.id === trashId));
  function describe(item: FileEntry): FileEntry {
    const inTrash = trashed(item);
    const readOnly = pinned.has(item.id) || inTrash;
    const tagColors = item.tagColors ?? item.tags?.map((name) => palette.get(name) ?? null);
    const color = tagColors?.find((tag) => tag !== null) ?? item.color;
    return item.type === 'directory'
      ? { ...item, readOnly, inTrash, color, tagColors, childCount: children(item.id).length }
      : { ...item, readOnly, inTrash, color, tagColors };
  }
  function available(parentId: string, name: string, skip?: string, auto = false) {
    validateFileName(name);
    const names = new Set(
      children(parentId)
        .filter((child) => child.id !== skip)
        .map((child) => child.name.toLowerCase()),
    );
    if (!names.has(name.toLowerCase())) return name;
    if (!auto) throw new FileSystemError('conflict', 'An item with this name already exists.');
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const suffix = dot > 0 ? name.slice(dot) : '';
    for (let n = 1; ; n++) {
      const candidate = stem + ' copy' + (n === 1 ? '' : ' ' + n) + suffix;
      if (!names.has(candidate.toLowerCase())) return candidate;
    }
  }
  function write(item: FileEntry) {
    records.set(item.id, item);
    return item;
  }
  function clone(item: FileEntry, parentId: string, name: string): FileEntry {
    const copy = write({
      ...item,
      parentId,
      name,
      id: freshId(),
      added: Date.now(),
      shared: false,
    });
    if (item.type === 'directory')
      for (const child of children(item.id)) clone(child, copy.id, child.name);
    return copy;
  }
  const writable = (id: string) => {
    const target = directory(id);
    if (trashed(target))
      throw new FileSystemError('invalidDestination', 'Restore the folder first.');
    return target;
  };
  const remove = (entry: FileEntry) => {
    if (entry.type === 'directory') for (const child of children(entry.id)) remove(child);
    records.delete(entry.id);
    previousParents.delete(entry.id);
  };
  /** What the last operations found, for `undo`. */
  const past: {
    readonly records: Map<string, FileEntry>;
    readonly parents: Map<string, string>;
  }[] = [];
  function undo(): null {
    const last = past.pop();
    if (!last) return null;
    records.clear();
    previousParents.clear();
    for (const [id, entry] of last.records) records.set(id, entry);
    for (const [id, parent] of last.parents) previousParents.set(id, parent);
    return null;
  }
  function apply(op: FileOperation): FileEntry | null {
    const now = Date.now();
    if (op.type === 'undo') return undo();
    if (op.type === 'emptyTrash') {
      if (!trashId) throw new FileSystemError('notFound', 'This volume has no Trash.');
      for (const item of children(trashId)) remove(item);
      return null;
    }
    if (op.type === 'compress' || op.type === 'extract')
      throw new FileSystemError('invalidData', 'This volume has no archives.');
    if (!('id' in op)) {
      writable(op.parentId);
      const name = available(op.parentId, op.name);
      const common = {
        name,
        id: freshId(),
        parentId: op.parentId,
        added: now,
        modified: now,
        created: now,
      };
      return write(
        op.type === 'createDirectory'
          ? { ...common, type: 'directory' }
          : { ...common, type: 'file', size: 0 },
      );
    }
    const item = get(op.id);
    if (!item.parentId || pinned.has(op.id))
      throw new FileSystemError('readOnly', 'This location is pinned.');
    if (op.type === 'delete') {
      remove(item);
      return null;
    }
    if (op.type === 'restore') {
      const origin = previousParents.get(op.id);
      if (!origin || item.parentId !== trashId)
        throw new FileSystemError('invalidDestination', 'Restore the parent folder first.');
      writable(origin);
      const name = available(origin, item.name, undefined, true);
      previousParents.delete(op.id);
      return write({ ...item, parentId: origin, name });
    }
    if (trashed(item)) throw new FileSystemError('readOnly', 'Restore this item first.');
    switch (op.type) {
      case 'rename':
        return write({ ...item, name: available(item.parentId, op.name, item.id), modified: now });
      case 'trash':
        if (!trashId) throw new FileSystemError('notFound', 'This volume has no Trash.');
        previousParents.set(item.id, item.parentId);
        return write({ ...item, parentId: trashId });
      case 'setTags':
        return write({ ...item, tagColors: undefined, tags: [...new Set(op.tags)] });
      case 'setShared':
        return write({ ...item, shared: op.shared });
      case 'duplicate':
      case 'copy':
      case 'move': {
        const parent = writable(op.type === 'duplicate' ? item.parentId : op.parentId);
        if (parent.id === item.id || path(parent).some((ancestor) => ancestor.id === item.id))
          throw new FileSystemError('invalidDestination', 'A folder cannot contain itself.');
        const moving = op.type === 'move';
        const conflict = op.type === 'duplicate' ? 'keepBoth' : op.conflict;
        const skip = moving ? item.id : undefined;
        if (conflict === 'replace') {
          const taken = children(parent.id).find(
            ({ id, name }) => id !== item.id && name.toLowerCase() === item.name.toLowerCase(),
          );
          if (taken && pinned.has(taken.id))
            throw new FileSystemError('readOnly', 'This location is pinned.');
          if (taken) remove(taken);
        }
        const beside = !moving && parent.id === item.parentId;
        const name = available(parent.id, item.name, skip, beside || conflict === 'keepBoth');
        return moving
          ? write({ ...item, name, parentId: parent.id, modified: now })
          : clone(item, parent.id, name);
      }
      case 'download':
      case 'keepDownloaded':
      case 'removeDownload':
        return null;
    }
  }

  const operations: FileOperation['type'][] = [
    'createDirectory',
    'createFile',
    'rename',
    'copy',
    'move',
    'duplicate',
    'setShared',
    'delete',
    'undo',
  ];
  if (trashId) operations.push('trash', 'restore', 'emptyTrash');
  if (tags.length) operations.push('setTags');
  const listeners = new Set<() => void>();
  return {
    rootId: root.id,
    trashId,
    tags,
    operations,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async list(id, { signal, query }) {
      signal.throwIfAborted();
      const virtual = Object.hasOwn(collections, id) ? collections[id] : undefined;
      const folder: DirectoryEntry = virtual
        ? {
            type: 'directory',
            name: virtual.name,
            id,
            parentId: null,
            virtual: true,
            readOnly: true,
          }
        : directory(id);
      const term = query?.trim().toLowerCase();
      const matches = (entry: FileEntry) => !term || entry.name.toLowerCase().includes(term);
      const entries = virtual
        ? [...records.values()].filter(
            (entry) =>
              !pinned.has(entry.id) && !trashed(entry) && virtual.filter(entry) && matches(entry),
          )
        : term
          ? [...records.values()].filter(
              (entry) =>
                matches(entry) &&
                path(entry).some((parent) => parent.id === id) &&
                (trashed(folder) || !trashed(entry)),
            )
          : children(id);
      return {
        path: [...path(folder), folder].map((entry) => ({
          ...entry,
          inTrash: !virtual && trashed(entry),
          childCount: entry.virtual ? entries.length : children(entry.id).length,
        })),
        entries: entries.map((item) =>
          virtual || term
            ? {
                ...describe(item),
                ancestors: path(item).map((parent) => ({
                  ...parent,
                  childCount: children(parent.id).length,
                })),
              }
            : describe(item),
        ),
      };
    },
    async execute(operation) {
      const before = { records: new Map(records), parents: new Map(previousParents) };
      const result = apply(operation);
      if (operation.type === 'delete' || operation.type === 'emptyTrash') past.length = 0;
      else if (operation.type !== 'undo') past.push(before);
      if (past.length > 50) past.shift();
      for (const refresh of listeners) refresh();
      return result ? describe(result) : null;
    },
  };
}
