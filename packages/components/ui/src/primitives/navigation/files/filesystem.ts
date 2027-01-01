/* SPDX-License-Identifier: Apache-2.0. */
import type { ColorValue } from '@kgx/ir';
import type { FileItem } from './model.js';

export interface FileTag {
  readonly name: string;
  /** Omit to draw a hollow marker without tinting folders. */
  readonly color?: ColorValue;
}

/** Opaque stable ids. Only the adapter resolves them into local paths or remote URLs. */
interface EntryMetadata extends Omit<
  FileItem,
  'children' | 'childCount' | 'virtual' | 'ancestors'
> {
  readonly parentId: string | null;
  readonly ancestors?: readonly DirectoryEntry[];
  readonly readOnly?: boolean;
  readonly shared?: boolean;
  readonly inTrash?: boolean;
  /** All that can be done with it. Left out where that is whatever the volume can. */
  readonly can?: readonly FileOperation['type'][];
}
export interface DirectoryEntry extends EntryMetadata {
  readonly type: 'directory';
  readonly childCount?: number;
  readonly virtual?: boolean;
  /** Nothing can be put into it. */
  readonly fixed?: boolean;
}
export type FileEntry = DirectoryEntry | (EntryMetadata & { readonly type: 'file' });
export interface FileListing {
  /** Ordered from the volume to the requested directory, inclusive. */
  readonly path: readonly DirectoryEntry[];
  readonly entries: readonly FileEntry[];
}

export type FileOperation =
  | {
      readonly type: 'createDirectory' | 'createFile';
      readonly parentId: string;
      readonly name: string;
    }
  | { readonly type: 'rename'; readonly id: string; readonly name: string }
  | {
      readonly type: 'move' | 'copy';
      readonly id: string;
      readonly parentId: string;
      /** What to do when the name is taken there. Without it that is a `conflict`. */
      readonly conflict?: 'replace' | 'keepBoth';
    }
  | { readonly type: 'duplicate'; readonly id: string }
  /** Packs the entries into one archive in the folder. */
  | {
      readonly type: 'compress';
      readonly ids: readonly string[];
      readonly parentId: string;
    }
  /** Takes everything out of an archive, into the folder. */
  | { readonly type: 'extract'; readonly id: string; readonly parentId: string }
  | { readonly type: 'trash'; readonly id: string }
  /** For good, past the trash and also out of it. */
  | { readonly type: 'delete'; readonly id: string }
  /** Takes back the last operation that can be. */
  | { readonly type: 'undo' }
  | { readonly type: 'restore'; readonly id: string }
  | { readonly type: 'emptyTrash' }
  | { readonly type: 'setTags'; readonly id: string; readonly tags: readonly string[] }
  | { readonly type: 'setShared'; readonly id: string; readonly shared: boolean }
  | { readonly type: 'download' | 'keepDownloaded' | 'removeDownload'; readonly id: string };

export interface FileListOptions {
  readonly signal: AbortSignal;
  /** Filter by name within this location. Implementations may also return descendants. */
  readonly query?: string;
}
/** Goes with an operation that may take long. */
export interface FileWatch {
  /** The person does not want it any more, and all is to be as it was. */
  readonly stop: AbortSignal;
  /** In bytes, or in whatever the adapter counts. */
  readonly onProgress: (done: number, total: number) => void;
}
export interface FileSystemAdapter {
  readonly rootId: string;
  readonly trashId?: string;
  readonly tags?: readonly FileTag[];
  /** The tag that a place of the sidebar stands for: what is dropped there gets it. */
  tagOf?(id: string): string | undefined;
  /** Read-only adapters omit both operations and execute. Enforce permissions at the adapter. */
  readonly operations?: readonly FileOperation['type'][];
  list(directoryId: string, options: FileListOptions): Promise<FileListing>;
  /** With `signal` nobody waits for the answer any more; only `watch.stop` takes the wish back. */
  execute?(
    operation: FileOperation,
    signal: AbortSignal,
    watch?: FileWatch,
  ): Promise<FileEntry | null>;
  /** Opens with the program for such files, or with the one named by `opener`. */
  open?(entry: FileEntry, signal: AbortSignal, opener?: string): Promise<void>;
  /** Whether `extract` can take the entry apart. */
  isArchive?(entry: FileEntry): boolean;
  /** The programs that can open the entry, the one that does first. */
  openers?(entry: FileEntry): Promise<readonly FileOpener[]>;
  /** From now on all files of this kind open with that program. */
  setOpener?(entry: FileEntry, opener: string): Promise<void>;
  /** The folder inside of an entry that is shown as one thing, such as a program. */
  contentsOf?(item: Pick<FileItem, 'id' | 'kind'>): string | undefined;
  /** How many bytes are left on the volume of a folder; null where that says nothing. */
  space?(directoryId: string): Promise<number | null>;
  /** Adds up what is in a folder, and tells the sum also while it grows. */
  measure?(
    entry: FileEntry,
    signal: AbortSignal,
    tell: (bytes: number, items: number) => void,
  ): Promise<void>;
  /** Who may use the entry; null where that cannot be told. */
  access?(entry: FileEntry): Promise<FileAccess | null>;
  /** With `inside` all that lies in the folder gets the rights too. */
  setAccess?(entry: FileEntry, rights: FileRights, inside: boolean): Promise<void>;
  /** Takes entries that were let go on a place at the side; false where that place is a folder. */
  dropped?(entries: readonly FileEntry[], place: string): boolean;
  /** Mirrors file copy/cut staging to the system clipboard (e.g. Wayland `text/uri-list`). */
  stageClipboard?(type: 'copy' | 'move', entries: readonly FileEntry[]): void;
  /** Reads externally copied file paths from the system clipboard when nothing is staged locally. */
  readClipboard?(): Promise<{
    readonly type: 'copy' | 'move';
    readonly ids: readonly string[];
  } | null>;
  /** Notify the view when another client changes the volume. */
  subscribe?(invalidate: () => void): () => void;
}

/** `write` is to read and to write. */
export type FileRight = 'none' | 'read' | 'write';
export interface FileRights {
  readonly owner: FileRight;
  readonly group: FileRight;
  readonly others: FileRight;
  /** A file that can be started as a program. */
  readonly runs: boolean;
}
export interface FileAccess extends FileRights {
  /** The names of the owner and of the group. */
  readonly user: string;
  readonly team: string;
  readonly mayChange: boolean;
}

export interface FileOpener {
  readonly id: string;
  readonly name: string;
  readonly icon?: FileItem['icon'];
  /** It does not say that it opens such files, but the person may want it to. */
  readonly other?: boolean;
}

export class FileSystemError extends Error {
  constructor(
    readonly code:
      | 'stopped'
      | 'notFound'
      | 'conflict'
      | 'invalidName'
      | 'readOnly'
      | 'invalidDestination'
      | 'invalidData',
    message: string,
  ) {
    super(message);
    this.name = 'FileSystemError';
  }
}

export function validateFileName(name: string) {
  if (!name.trim() || name === '.' || name === '..' || /[/\\\0]/.test(name))
    throw new FileSystemError('invalidName', 'Enter a name without path separators.');
}

export function validateListing(id: string, listing: FileListing): FileListing {
  const ids = new Set<string>();
  if (listing.path.at(-1)?.id !== id)
    throw new FileSystemError('invalidData', 'The provider returned the wrong folder.');
  for (const item of [...listing.path, ...listing.entries]) {
    if (!item.id || ids.has(item.id))
      throw new FileSystemError('invalidData', 'Missing or repeated file identifier.');
    ids.add(item.id);
  }
  return listing;
}
