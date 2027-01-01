/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port, Volume, VolumesPort } from '@kgx/desktop';
import {
  FileSystemError,
  validateFileName,
  type DirectoryEntry,
  type FileEntry,
  type FileOpener,
  type FileOperation,
  type FileRights,
  type FileSystemAdapter,
  type FileWatch,
} from '@kgx/ui';
import {
  FsError,
  isArchive,
  type AssociationsService,
  type FsEntry,
  type FsErrorCode,
  type FsService,
  type RegistryService,
} from '@kgx/yuzu-host';
import { describe } from './kinds.js';
import type { Recents } from './recents.js';
import { APPLICATIONS, ICLOUD_DRIVE, NETWORK, RECENTS, TAG, TAGS, TRASH } from './places.js';

const THROWN = `${TRASH}/`;
/** Programs in the list of programs. */
const PROGRAM = 'app/';
const NOT_A_FILE = 'This is a program and not a file.';
/** What may be a program among the files. */
const BUNDLE = /\.(app|appimage)$/i;
/** Such a program is a folder. */
const FOLDER = /^\/.*\.app$/i;
const FOREIGN = { System: 'Made for another system' } as const;
const MOST_RECENT = 100;
/** A search ends with so many, or after so many folders. */
const MOST_FOUND = 500;
const MOST_FOLDERS = 20_000;

const OPERATIONS = [
  'createDirectory',
  'createFile',
  'rename',
  'move',
  'copy',
  'duplicate',
  'compress',
  'extract',
  'trash',
  'restore',
  'delete',
  'emptyTrash',
  'setTags',
  'undo',
  'download',
  'keepDownloaded',
  'removeDownload',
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
  stopped: 'stopped',
};

/** Which programs open a file, and how they are started. */
export type Opening = AssociationsService & Pick<RegistryService, 'list' | 'open'>;

/** Programs that lie among the files, and how one gets among those of the system. */
export interface Programs {
  /** What a bundle or an image at `path` is called and looks like; null for anything else. */
  readonly look: (path: string) => Promise<ProgramLook | null>;
  /** Starts it from where it lies. */
  readonly run: (path: string) => Promise<void>;
  /** Installs a copy. False when it is there already and is not to be replaced. */
  readonly install: (path: string, replace: boolean) => Promise<boolean>;
  readonly remove: (id: string) => Promise<void>;
  /** The folder with the parts of an installed program. */
  readonly folderOf?: (id: string) => string | undefined;
}
export interface ProgramLook {
  readonly name: string;
  readonly version?: string;
  /** It is made for another system. */
  readonly elsewhere?: boolean;
  readonly icon?: FileEntry['icon'];
}

export interface FilesOptions {
  readonly fs: FsService;
  /** Lists the programs. */
  readonly programs: FileSystemAdapter;
  /** Optional iCloud Drive adapter (`icloud:`). */
  readonly icloud?: FileSystemAdapter;
  /** Left out where programs are not installed. */
  readonly installer?: Programs;
  readonly opening?: Opening;
  readonly volumes?: VolumesPort;
  readonly recents?: Recents;
  /** Whether names that begin with a dot are shown. */
  readonly wishes?: Port<{ readonly hidden: boolean }>;
  /** Starts a program from the list of programs. */
  readonly launch?: (app: string) => void;
}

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
const inside = (folder: string, name: string): string =>
  folder === '/' ? `/${name}` : `${folder}/${name}`;
const isFolder = (entry: FileEntry): entry is DirectoryEntry => entry.type === 'directory';

const place = (id: string, name: string, childCount: number): DirectoryEntry => ({
  type: 'directory',
  id,
  name,
  parentId: null,
  readOnly: true,
  childCount,
});

/** The files of a system for the file manager of the kit. The id of an entry is its path. */
export function openFiles(options: FilesOptions): FileSystemAdapter {
  const { fs, programs, icloud, installer, opening, volumes, recents, wishes, launch } = options;
  const isICloud = (id: string): boolean => id === ICLOUD_DRIVE || id.startsWith(`${ICLOUD_DRIVE}/`);
  const hides = (name: string): boolean => name.startsWith('.') && wishes?.state().hidden !== true;
  const mounted = (path: string): Volume | undefined =>
    volumes?.state().find((volume) => volume.path === path);

  /** As it is on the disk: `whole` for a program that is shown as one thing. */
  const entry = async (from: FsEntry, whole = true): Promise<FileEntry> => {
    const { path, name, kind, tags, size, created, modified, protected: readOnly } = from;
    const shared = { id: path, name, tags, created, modified, readOnly };
    if (path === '/')
      return { ...shared, name: 'YuzuOS', icon: 'hard-drive', parentId: null, type: 'directory' };
    const parentId = folderOf(path);
    const program = whole && BUNDLE.test(name) ? await installer?.look(path) : undefined;
    if (program) {
      const { icon } = program;
      return {
        ...shared,
        name: program.name,
        parentId,
        type: 'file',
        kind: 'Application',
        // Its name is that of the program, which only the program can change.
        can: ['move', 'copy', 'duplicate', 'compress', 'trash', 'delete', 'setTags', 'undo'],
        ...(size === undefined || kind === 'folder' ? {} : { size }),
        ...(icon === undefined ? {} : { icon }),
        info: {
          ...(program.version === undefined ? {} : { Version: program.version }),
          ...(program.elsewhere === true ? FOREIGN : {}),
        },
      };
    }
    if (kind === 'folder') {
      const volume = mounted(path);
      return {
        ...shared,
        parentId,
        type: 'directory',
        ...(volume ? { name: volume.name, icon: 'hard-drive' } : {}),
      };
    }
    const type = opening && describe(await opening.typeOf(path), name);
    return { ...shared, parentId, type: 'file', size: size ?? 0, ...(type ? { kind: type } : {}) };
  };
  const at = async (path: string): Promise<FileEntry> => {
    const found = await fs.stat(path);
    if (!found) throw new FileSystemError('notFound', 'This item is not there any more.');
    return entry(found, false);
  };
  const way = async (path: string): Promise<readonly DirectoryEntry[]> => {
    const names = path.split('/').filter(Boolean);
    const paths = names.map((_, end) => `/${names.slice(0, end + 1).join('/')}`);
    // A disk begins its own way: where the system put it says nothing to a person.
    const start = paths.findLastIndex((part) => mounted(part) !== undefined);
    const parts = start < 0 ? ['/', ...paths] : paths.slice(start);
    return (await Promise.all(parts.map(at))).filter(isFolder);
  };
  const withWay = async (found: FsEntry): Promise<FileEntry> => ({
    ...(await entry(found)),
    ancestors: await way(folderOf(found.path)),
  });
  const thrown = async (): Promise<readonly FileEntry[]> =>
    Promise.all(
      (await fs.trashed()).map(async (item) => ({
        ...(await entry(item.entry)),
        name: item.entry.name,
        id: THROWN + item.id,
        parentId: TRASH,
        inTrash: true,
        readOnly: true,
      })),
    );
  /** Those that are still there, except what was thrown away. */
  const lately = async (): Promise<readonly FileEntry[]> => {
    const known = (await recents?.list()) ?? [];
    const found = await Promise.all(
      known.slice(0, MOST_RECENT).map(async ({ path, when }) => {
        const item = await fs.stat(path).catch(() => null);
        return item && !hides(item.name) ? { ...(await withWay(item)), opened: when } : null;
      }),
    );
    return found.filter((item) => item !== null);
  };
  /** Folder by folder, the near ones first. What cannot be read is passed by. */
  const search = async (
    root: string,
    wanted: string,
    signal: AbortSignal,
  ): Promise<readonly FsEntry[]> => {
    const found: FsEntry[] = [];
    const folders = [root];
    for (let index = 0; index < folders.length && index < MOST_FOLDERS; index += 1) {
      const folder = folders[index] ?? root;
      const entries = await fs.list(folder).catch((error: unknown) => {
        if (index > 0 && error instanceof FsError) return [];
        throw error;
      });
      signal.throwIfAborted();
      for (const item of entries) {
        if (hides(item.name)) continue;
        if (item.name.toLowerCase().includes(wanted)) found.push(item);
        if (item.kind === 'folder' && item.link !== true) folders.push(item.path);
      }
      if (found.length >= MOST_FOUND) return found.slice(0, MOST_FOUND);
    }
    return found;
  };

  const install = async (
    path: string,
    move: boolean,
    conflict: 'replace' | 'keepBoth' | undefined,
  ): Promise<null> => {
    if (!installer) throw new FileSystemError('readOnly', 'Programs are not installed here.');
    if (path.startsWith(PROGRAM)) return null;
    if (conflict === 'keepBoth')
      throw new FileSystemError('invalidDestination', 'A program can be there only once.');
    if (!(await installer.install(path, conflict === 'replace')))
      throw new FileSystemError('conflict', 'This program is there already.');
    // The copy is in its place, and the first one can still be taken out of the trash.
    if (move) await fs.trash(path);
    return null;
  };

  const work = async (operation: FileOperation, watch?: FileWatch): Promise<FileEntry | null> => {
    switch (operation.type) {
      case 'createDirectory':
      case 'createFile': {
        validateFileName(operation.name);
        const path = inside(operation.parentId, operation.name);
        if (await fs.stat(path))
          throw new FileSystemError('conflict', 'An item with this name already exists.');
        return entry(
          await (operation.type === 'createFile' ? fs.write(path, '') : fs.makeFolder(path)),
        );
      }
      case 'rename':
        validateFileName(operation.name);
        return entry(await fs.move(operation.id, inside(folderOf(operation.id), operation.name)));
      case 'move':
      case 'copy': {
        const { id, parentId, conflict } = operation;
        if (parentId === APPLICATIONS) return install(id, operation.type === 'move', conflict);
        if (id.startsWith(PROGRAM)) throw new FileSystemError('readOnly', NOT_A_FILE);
        const to = inside(parentId, nameOf(id));
        const how = conflict === 'keepBoth' ? 'keep-both' : (conflict ?? 'fail');
        return entry(
          await (operation.type === 'move' ? fs.move : fs.copy).call(fs, id, to, how, watch),
        );
      }
      case 'duplicate':
        return entry(await fs.copy(operation.id, operation.id, 'keep-both', watch));
      case 'compress':
        return entry(await fs.compress(operation.ids, operation.parentId));
      case 'extract':
        return entry(await fs.extract(operation.id, operation.parentId));
      case 'trash':
        if (operation.id.startsWith(PROGRAM)) {
          await installer?.remove(operation.id.slice(PROGRAM.length));
          return null;
        }
        await fs.trash(operation.id);
        return null;
      case 'restore':
        return entry(await fs.restore(operation.id.slice(THROWN.length)));
      case 'delete':
        if (operation.id.startsWith(THROWN)) await fs.discard(operation.id.slice(THROWN.length));
        else await fs.remove(operation.id);
        return null;
      case 'emptyTrash':
        await fs.emptyTrash();
        return null;
      case 'setTags':
        return entry(await fs.setTags(operation.id, operation.tags));
      case 'undo':
        await fs.undo();
        return null;
      default:
        throw new FileSystemError('readOnly', 'This is not possible here.');
    }
  };

  const openers = async (item: FileEntry): Promise<readonly FileOpener[]> => {
    const { id, type } = item;
    if (icloud && isICloud(id)) return (await icloud.openers?.(item)) ?? [];
    if (!opening || type !== 'file' || id.startsWith(PROGRAM)) return [];
    const [able, all] = await Promise.all([
      opening.typeOf(id).then((kind) => opening.appsFor(kind)),
      opening.list(),
    ]);
    const others = all.filter((app) => !able.some((one) => one.id === app.id));
    return [
      ...able.map(({ id: app, name }) => ({ id: app, name })),
      ...others.map(({ id: app, name }) => ({ id: app, name, other: true })),
    ];
  };

  return {
    rootId: '/',
    trashId: TRASH,
    operations: OPERATIONS,
    tags: TAGS,
    contentsOf: ({ id, kind }) => {
      if (kind !== 'Application') return undefined;
      if (id.startsWith(PROGRAM)) return installer?.folderOf?.(id.slice(PROGRAM.length));
      return FOLDER.test(id) ? id : undefined;
    },
    space: async (id) => told(fs.space(id.startsWith('/') ? id : fs.places.home)),
    tagOf: (id) => (id.startsWith(TAG) ? id.slice(TAG.length) : undefined),
    list: async (folder, listing) => {
      const { signal } = listing;
      if (icloud && isICloud(folder)) {
        return icloud.list(folder, listing);
      }
      if (folder === APPLICATIONS) {
        const { path, entries } = await programs.list(folder, listing);
        const fixed = path.map((part) => ({ ...part, fixed: true }));
        return {
          path: fixed,
          entries: entries.map((item) =>
            installer && item.readOnly !== true
              ? { ...item, can: ['trash'] }
              : { ...item, readOnly: true },
          ),
        };
      }
      const wanted = listing.query?.trim().toLowerCase() ?? '';
      const matches = ({ name }: { readonly name: string }): boolean =>
        name.toLowerCase().includes(wanted);
      if (folder === TRASH) {
        const entries = await told(thrown());
        signal.throwIfAborted();
        const path = [{ ...place(TRASH, 'Trash', entries.length), inTrash: true }];
        return { path, entries: entries.filter(matches) };
      }
      if (folder === RECENTS) {
        const entries = await told(lately());
        signal.throwIfAborted();
        const path = [{ ...place(RECENTS, 'Recents', entries.length), virtual: true }];
        return { path, entries: entries.filter(matches) };
      }
      if (folder === NETWORK) {
        const paths = (volumes?.state() ?? []).flatMap(({ kind, path }) =>
          kind === 'network' && path !== undefined ? [path] : [],
        );
        const entries = await told(Promise.all(paths.map(at)));
        const path = [{ ...place(NETWORK, 'Network', entries.length), virtual: true }];
        return { path, entries: entries.filter(matches) };
      }
      if (folder.startsWith(TAG)) {
        const tag = folder.slice(TAG.length);
        const found = await told(fs.tagged(tag));
        const entries = await told(Promise.all(found.filter(matches).map(withWay)));
        signal.throwIfAborted();
        return { path: [{ ...place(folder, tag, entries.length), virtual: true }], entries };
      }
      const path = await told(way(folder));
      if (wanted !== '') {
        const found = await told(search(folder, wanted, signal));
        const entries = await told(Promise.all(found.map(withWay)));
        signal.throwIfAborted();
        return { path, entries };
      }
      const shown = (await told(fs.list(folder))).filter(({ name }) => !hides(name));
      const entries = await told(Promise.all(shown.map((item) => entry(item))));
      signal.throwIfAborted();
      return { path, entries };
    },
    execute: (operation, signal, watch) => {
      if (icloud) {
        const hit =
          ('id' in operation && isICloud(operation.id)) ||
          ('parentId' in operation && isICloud(operation.parentId));
        if (hit && icloud.execute) return told(icloud.execute(operation, signal, watch));
      }
      return told(work(operation, watch));
    },
    measure: async ({ id }, signal, tell) => {
      // The whole computer has files that are none, and disks of others.
      if (!id.startsWith('/') || id === '/') return;
      let [bytes, items, told] = [0, 0, Date.now()];
      const folders = [id];
      for (const folder of folders) {
        const entries = await fs.list(folder).catch(() => []);
        signal.throwIfAborted();
        for (const { path, kind, link, size = 0 } of entries) {
          items += 1;
          if (link === true) continue;
          if (kind === 'folder') folders.push(path);
          else bytes += size;
        }
        if (Date.now() - told < 200) continue;
        told = Date.now();
        tell(bytes, items);
      }
      tell(bytes, items);
    },
    ...(fs.access
      ? {
          access: async ({ id }: FileEntry) =>
            id.startsWith('/') ? told(Promise.resolve(fs.access?.(id) ?? null)) : null,
          setAccess: async ({ id }: FileEntry, rights: FileRights, inside: boolean) =>
            told(Promise.resolve(fs.setAccess?.(id, rights, inside))),
        }
      : {}),
    isArchive: ({ type, name }) => type === 'file' && isArchive(name),
    ...(opening
      ? {
          openers,
          setOpener: async ({ id }: FileEntry, app: string) =>
            opening.choose(await opening.typeOf(id), app),
        }
      : {}),
    open: async (item, signal, app) => {
      if (icloud && isICloud(item.id)) {
        await icloud.open?.(item, signal, app);
        return;
      }
      if (item.id.startsWith(PROGRAM)) return launch?.(item.id.slice(PROGRAM.length));
      if (item.inTrash)
        throw new FileSystemError('readOnly', 'Put this item back before you open it.');
      if (BUNDLE.test(nameOf(item.id)) && (await installer?.look(item.id)))
        return installer?.run(item.id);
      const [first] = await openers(item);
      signal.throwIfAborted();
      const chosen = app ?? (first?.other === true ? undefined : first?.id);
      if (chosen === undefined && isArchive(item.name) && item.parentId !== null) {
        await told(fs.extract(item.id, item.parentId));
        return;
      }
      if (chosen === undefined)
        throw new FileSystemError('notFound', `No program opens “${item.name}”.`);
      await opening?.open(chosen, [item.id]);
    },
    subscribe: (listener) => {
      const stops = [
        fs.watch('/', listener),
        volumes?.subscribe(listener),
        recents?.subscribe(listener),
        wishes?.subscribe(listener),
        programs.subscribe?.(listener),
        icloud?.subscribe?.(listener),
      ];
      return () => {
        for (const stop of stops) stop?.();
      };
    },
  };
}
