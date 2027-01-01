/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  type FolderCacheEntry,
  cachedFile,
  FOLDER_TTL_MS,
  entryIdOf,
  drivewsidOf,
  safeFileName,
  docDirOf,
} from './drive-paths.js';
import { join } from 'node:path';
import { createValue, type Port } from '@kgx/desktop';
import {
  createICloudDriveFolder,
  downloadICloudDriveFile,
  listICloudDriveFolder,
  renameICloudDriveItem,
  trashICloudDriveItem,
  type AppleAccount,
  type ICloudDriveItem,
} from '@kgx/desktop/programs';
import {
  FileSystemError,
  validateFileName,
  type DirectoryEntry,
  type FileEntry,
  type FileOpener,
  type FileOperation,
  type FileSystemAdapter,
} from '@kgx/ui';
import { describe, ICLOUD_DRIVE, type Opening } from '@kgx/yuzu-files';
import type { FsService } from '@kgx/yuzu-host';

export interface ICloudDriveSyncStatus {
  readonly active: boolean;
  /** Fractional progress `0..1` while refreshing folders or downloading/uploading items. */
  readonly progress: number;
}

export interface ICloudDriveAdapterOptions {
  readonly account: AppleAccount;
  readonly cacheDir: string;
  readonly fs: FsService;
  readonly opening?: Opening;
  readonly report?: (message: string) => void;
}

export interface ICloudDriveAdapterResult {
  readonly localPath: (id: string) => string | undefined;
  readonly adapter: FileSystemAdapter;
  readonly sync: Port<ICloudDriveSyncStatus>;
}

/**
 * Virtual `FileSystemAdapter` exposing Apple iCloud Drive (`icloud:`) natively inside YuzuOS Files:
 * - Smart persistent disk folder cache (instant stale-while-revalidate browsing)
 * - Per-file & per-folder cloud status badges (`cloud` / `downloading` / `downloaded` / `pinned`)
 * - macOS Download Now, Keep Downloaded, and Remove Download actions
 * - Live sync progress port for the sidebar pie chart next to `iCloud Drive`
 */
export function createICloudDriveAdapter(
  options: ICloudDriveAdapterOptions,
): ICloudDriveAdapterResult {
  const { account, cacheDir, fs, opening, report } = options;
  mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
  const foldersFile = join(cacheDir, 'folders.json');
  const pinnedFile = join(cacheDir, 'pinned.json');

  const itemsById = new Map<string, ICloudDriveItem>();
  const folderNames = new Map<string, string>([[ICLOUD_DRIVE, 'iCloud Drive']]);
  const parentOf = new Map<string, string | null>([[ICLOUD_DRIVE, null]]);
  const folderCache = new Map<string, FolderCacheEntry>();
  const pinnedIds = new Set<string>();
  const transfers = new Map<string, number>();
  const refreshing = new Set<string>();
  const listeners = new Set<() => void>();
  const syncStore = createValue<ICloudDriveSyncStatus>({ active: false, progress: 0 });

  try {
    if (existsSync(foldersFile)) {
      const parsed = JSON.parse(readFileSync(foldersFile, 'utf8')) as Record<
        string,
        FolderCacheEntry
      >;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && Array.isArray(v.items)) folderCache.set(k, v);
      }
    }
    if (existsSync(pinnedFile)) {
      const parsed = JSON.parse(readFileSync(pinnedFile, 'utf8')) as string[];
      for (const id of parsed) pinnedIds.add(id);
    }
  } catch {
    // Ignore corrupt cache files; clean rebuild happens on next fetch.
  }

  const saveFolderCache = (): void => {
    try {
      const obj = Object.fromEntries([...folderCache.entries()].slice(-120));
      writeFileSync(foldersFile, JSON.stringify(obj), { mode: 0o600 });
    } catch {
      // Non-fatal disk cache write failure.
    }
  };
  const savePinned = (): void => {
    try {
      writeFileSync(pinnedFile, JSON.stringify([...pinnedIds]), { mode: 0o600 });
    } catch {
      // Non-fatal.
    }
  };

  const publishSync = (): void => {
    const active = transfers.size > 0 || refreshing.size > 0;
    if (!active) {
      syncStore.set(() => ({ active: false, progress: 0 }));
      return;
    }
    if (transfers.size > 0) {
      const avg = [...transfers.values()].reduce((a, b) => a + b, 0) / transfers.size;
      syncStore.set(() => ({ active: true, progress: Math.max(0.12, Math.min(0.98, avg)) }));
    } else {
      syncStore.set(() => ({ active: true, progress: 0.35 }));
    }
  };

  const notify = (): void => {
    publishSync();
    for (const fn of listeners) fn();
  };

  const isDownloaded = (item: ICloudDriveItem) => cachedFile(cacheDir, item);
  const folderStatus = (id: string): { status: FileEntry['cloudStatus']; progress?: number } => {
    const active = transfers.get(id);
    if (active !== undefined) return { status: 'downloading', progress: active };
    const cached = folderCache.get(id);
    if (cached && cached.items.length > 0) {
      const files = cached.items.filter((x) => x.type === 'FILE');
      const dl = files.filter((x) => transfers.has(entryIdOf(x.drivewsid)));
      if (dl.length > 0) {
        const avg =
          dl.reduce((s, x) => s + (transfers.get(entryIdOf(x.drivewsid)) ?? 0.2), 0) / dl.length;
        return { status: 'downloading', progress: avg };
      }
      if (pinnedIds.has(id)) return { status: 'pinned' };
      if (files.length > 0 && files.every((x) => isDownloaded(x))) return { status: 'downloaded' };
      if (files.length > 0) return { status: 'cloud' };
    }
    return { status: pinnedIds.has(id) ? 'pinned' : 'cloud' };
  };

  account.follow(() => {
    itemsById.clear();
    notify();
  });

  const buildPath = (folderId: string): readonly DirectoryEntry[] => {
    const chain: DirectoryEntry[] = [];
    const seen = new Set<string>();
    let cur: string | null = folderId;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const parent: string | null =
        parentOf.get(cur) ?? (cur === ICLOUD_DRIVE ? null : ICLOUD_DRIVE);
      chain.push({
        type: 'directory',
        id: cur,
        name: folderNames.get(cur) ?? (cur === ICLOUD_DRIVE ? 'iCloud Drive' : 'Folder'),
        parentId: parent,
        icon: cur === ICLOUD_DRIVE ? 'cloud' : 'folder',
      });
      cur = parent;
    }
    return chain.reverse();
  };

  const toFileEntry = (item: ICloudDriveItem, parentId: string): FileEntry => {
    const id = entryIdOf(item.drivewsid);
    itemsById.set(id, item);
    parentOf.set(id, parentId);
    if (item.type === 'FOLDER' || item.type === 'APP_LIBRARY') {
      folderNames.set(id, item.name);
      const st = folderStatus(id);
      return {
        type: 'directory',
        id,
        parentId,
        name: item.name,
        modified: item.modified,
        created: item.created,
        icon: item.type === 'APP_LIBRARY' ? 'app-window' : undefined,
        cloudStatus: st.status,
        ...(st.progress !== undefined ? { cloudProgress: st.progress } : {}),
        can: ['rename', 'trash', 'download', 'keepDownloaded', 'removeDownload'],
      };
    }
    const progress = transfers.get(id);
    const downloaded = isDownloaded(item);
    const pinned = pinnedIds.has(id);
    const cloudStatus: FileEntry['cloudStatus'] =
      progress !== undefined
        ? 'downloading'
        : pinned && downloaded
          ? 'pinned'
          : downloaded
            ? 'downloaded'
            : 'cloud';
    return {
      type: 'file',
      id,
      parentId,
      name: item.name,
      size: item.size,
      modified: item.modified,
      created: item.created,
      kind: describe('application/octet-stream', item.name),
      cloudStatus,
      ...(progress !== undefined ? { cloudProgress: progress } : {}),
      can: ['copy', 'rename', 'trash', 'download', 'keepDownloaded', 'removeDownload'],
    };
  };

  /** Downloads and caches a file locally under `$XDG_CACHE_HOME/yuzuos/icloud-drive/files/` using ETag. */
  const materialize = async (item: ICloudDriveItem): Promise<string> => {
    if (!item.docwsid) {
      throw new FileSystemError(
        'notFound',
        'This iCloud Drive item has no downloadable document ID.',
      );
    }
    const id = entryIdOf(item.drivewsid);
    const dir = docDirOf(cacheDir, item.docwsid);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const filePath = join(dir, safeFileName(item.name));
    if (isDownloaded(item)) return filePath;
    transfers.set(id, 0.25);
    notify();
    try {
      const bytes = await downloadICloudDriveFile(account, item.zone, item.docwsid);
      transfers.set(id, 0.9);
      publishSync();
      writeFileSync(filePath, bytes, { mode: 0o600 });
      if (item.etag) writeFileSync(join(dir, '.etag'), item.etag, { mode: 0o600 });
      return filePath;
    } finally {
      transfers.delete(id);
      notify();
    }
  };

  const evict = (item: ICloudDriveItem): void => {
    const id = entryIdOf(item.drivewsid);
    pinnedIds.delete(id);
    savePinned();
    if (item.docwsid) {
      rmSync(docDirOf(cacheDir, item.docwsid), { recursive: true, force: true });
    }
  };

  const refreshFolderInBackground = (folderId: string): void => {
    if (refreshing.has(folderId)) return;
    refreshing.add(folderId);
    publishSync();
    const wsId = drivewsidOf(folderId);
    void listICloudDriveFolder(account, wsId)
      .then(({ name, items }) => {
        const prev = folderCache.get(folderId);
        const next: FolderCacheEntry = { name, items, at: Date.now() };
        folderCache.set(folderId, next);
        folderNames.set(folderId, name);
        saveFolderCache();
        if (!prev || JSON.stringify(prev.items) !== JSON.stringify(items)) notify();
      })
      .catch(() => undefined)
      .finally(() => {
        refreshing.delete(folderId);
        publishSync();
      });
  };

  const downloadTree = async (id: string, pin: boolean): Promise<void> => {
    const item = itemsById.get(id);
    if (!item) throw new FileSystemError('notFound', 'iCloud Drive item not found.');
    if (pin) {
      pinnedIds.add(id);
      savePinned();
    }
    if (item.type === 'FILE') {
      await materialize(item);
      return;
    }
    transfers.set(id, 0.15);
    notify();
    try {
      const { name, items } = await listICloudDriveFolder(account, item.drivewsid);
      folderCache.set(id, { name, items, at: Date.now() });
      saveFolderCache();
      const files = items.filter((child) => child.type === 'FILE');
      let done = 0;
      for (const child of files) {
        const cid = entryIdOf(child.drivewsid);
        itemsById.set(cid, child);
        if (pin) pinnedIds.add(cid);
        await materialize(child);
        done += 1;
        transfers.set(id, Math.max(0.2, done / Math.max(1, files.length)));
        publishSync();
      }
      if (pin) savePinned();
    } finally {
      transfers.delete(id);
      notify();
    }
  };

  const openers = async (entry: FileEntry): Promise<readonly FileOpener[]> => {
    if (!opening || entry.type !== 'file') return [];
    const all = await opening.list();
    return all.map(({ id, name }) => ({ id, name }));
  };

  const adapter: FileSystemAdapter = {
    rootId: ICLOUD_DRIVE,
    operations: [
      'createDirectory',
      'rename',
      'trash',
      'delete',
      'copy',
      'download',
      'keepDownloaded',
      'removeDownload',
    ],

    list: async (folderId, listing) => {
      if (!account.has('drivews')) {
        return {
          path: [
            {
              type: 'directory',
              id: ICLOUD_DRIVE,
              name: 'iCloud Drive',
              parentId: null,
              icon: 'cloud',
              readOnly: true,
            },
          ],
          entries: [],
        };
      }
      const query = listing.query?.trim().toLowerCase() ?? '';
      const cached = folderCache.get(folderId);
      if (cached) {
        folderNames.set(folderId, cached.name);
        if (Date.now() - cached.at > FOLDER_TTL_MS) refreshFolderInBackground(folderId);
        const entries = cached.items
          .map((item) => toFileEntry(item, folderId))
          .filter((entry) => !query || entry.name.toLowerCase().includes(query));
        return { path: buildPath(folderId), entries };
      }
      refreshing.add(folderId);
      publishSync();
      try {
        const { name, items } = await listICloudDriveFolder(account, drivewsidOf(folderId));
        listing.signal.throwIfAborted();
        folderCache.set(folderId, { name, items, at: Date.now() });
        folderNames.set(folderId, name);
        saveFolderCache();
        const entries = items
          .map((item) => toFileEntry(item, folderId))
          .filter((entry) => !query || entry.name.toLowerCase().includes(query));
        return { path: buildPath(folderId), entries };
      } finally {
        refreshing.delete(folderId);
        publishSync();
      }
    },

    execute: async (operation: FileOperation): Promise<FileEntry | null> => {
      if (!account.has('drivews')) {
        throw new FileSystemError('readOnly', 'Sign in to your Apple Account to use iCloud Drive.');
      }
      if (operation.type === 'download' || operation.type === 'keepDownloaded') {
        await downloadTree(operation.id, operation.type === 'keepDownloaded');
        return null;
      }
      if (operation.type === 'removeDownload') {
        const item = itemsById.get(operation.id);
        if (!item) throw new FileSystemError('notFound', 'iCloud Drive item not found.');
        if (item.type === 'FILE') evict(item);
        else {
          pinnedIds.delete(operation.id);
          savePinned();
          for (const child of folderCache.get(operation.id)?.items ?? []) {
            if (child.type === 'FILE') evict(child);
          }
        }
        notify();
        return null;
      }
      if (operation.type === 'createDirectory') {
        validateFileName(operation.name);
        const created = await createICloudDriveFolder(
          account,
          drivewsidOf(operation.parentId),
          operation.name,
        );
        folderCache.delete(operation.parentId);
        saveFolderCache();
        notify();
        return created ? toFileEntry(created, operation.parentId) : null;
      }
      if (operation.type === 'rename') {
        validateFileName(operation.name);
        const item = itemsById.get(operation.id);
        if (!item) throw new FileSystemError('notFound', 'iCloud Drive item not found.');
        await renameICloudDriveItem(account, item, operation.name);
        const parent = parentOf.get(operation.id);
        if (parent) folderCache.delete(parent);
        saveFolderCache();
        notify();
        return null;
      }
      if (operation.type === 'trash' || operation.type === 'delete') {
        const item = itemsById.get(operation.id);
        if (!item) throw new FileSystemError('notFound', 'iCloud Drive item not found.');
        await trashICloudDriveItem(account, item);
        evict(item);
        itemsById.delete(operation.id);
        const parent = parentOf.get(operation.id);
        if (parent) folderCache.delete(parent);
        saveFolderCache();
        notify();
        return null;
      }
      if (operation.type === 'copy' && operation.parentId.startsWith('/')) {
        const item = itemsById.get(operation.id);
        if (!item || item.type !== 'FILE') {
          throw new FileSystemError(
            'invalidDestination',
            'Only files can be copied out of iCloud Drive right now.',
          );
        }
        const localCached = await materialize(item);
        const dest =
          operation.parentId === '/' ? `/${item.name}` : `${operation.parentId}/${item.name}`;
        await fs.copy(
          localCached,
          dest,
          operation.conflict === 'keepBoth' ? 'keep-both' : (operation.conflict ?? 'fail'),
        );
        return null;
      }
      throw new FileSystemError('readOnly', 'This action is not supported in iCloud Drive.');
    },

    openers,

    open: async (entry, signal, app) => {
      if (entry.type !== 'file') return;
      const item = itemsById.get(entry.id);
      if (!item) throw new FileSystemError('notFound', 'iCloud Drive file not loaded.');
      const localPath = await materialize(item);
      signal.throwIfAborted();
      if (!opening) return;
      const mime = await opening.typeOf(localPath);
      const able = await opening.appsFor(mime);
      const chosen = app ?? able[0]?.id;
      if (!chosen) {
        report?.(`No program opens iCloud Drive file ${item.name}`);
        throw new FileSystemError('notFound', `No program opens “${item.name}”.`);
      }
      await opening.open(chosen, [localPath]);
    },

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  return {
    adapter,
    sync: syncStore,
    localPath(id) {
      const item = itemsById.get(id);
      if (item?.type !== 'FILE' || !item.docwsid || !isDownloaded(item) || transfers.has(id))
        return undefined;
      return join(docDirOf(cacheDir, item.docwsid), safeFileName(item.name));
    },
  };
}
