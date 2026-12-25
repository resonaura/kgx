/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Support } from '@kgx/app';

export type FsErrorCode =
  /** Nothing is there. */
  | 'missing'
  /** Something else is there already. */
  | 'exists'
  /** The path or the name cannot be used, or a folder would go into itself. */
  | 'invalid'
  | 'not-a-folder'
  | 'not-a-file'
  /** A part of the system, or a place that the person may not write to. */
  | 'protected'
  /** The disk is full. */
  | 'full'
  /** The person did not want it any more. Nothing is changed. */
  | 'stopped'
  | 'failed';

export class FsError extends Error {
  override readonly name = 'FsError';

  constructor(
    readonly code: FsErrorCode,
    readonly path: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export interface FsEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  /** A name for something elsewhere, which a walk through folders does not follow. */
  readonly link?: boolean;
  /** In bytes; of a folder it is not known without a walk through it. */
  readonly size?: number;
  /** In milliseconds since 1970. */
  readonly created: number;
  readonly modified: number;
  readonly tags: readonly string[];
  /** It cannot be changed, moved or removed. Its tags can. */
  readonly protected: boolean;
}

/** `write` is to read and to write. */
export type FsRight = 'none' | 'read' | 'write';

export interface FsRights {
  readonly owner: FsRight;
  readonly group: FsRight;
  readonly others: FsRight;
  /** A file that can be started as a program. */
  readonly runs: boolean;
}

export interface FsAccess extends FsRights {
  /** The names of the owner and of the group. */
  readonly user: string;
  readonly team: string;
  readonly mayChange: boolean;
}

/** What to do when the name is taken where something goes. */
export type FsConflict = 'fail' | 'replace' | 'keep-both';

export interface FsTrashed {
  /** Names the thing in the trash, where two may have had one path. */
  readonly id: string;
  /** Where it was. */
  readonly origin: string;
  readonly deleted: number;
  readonly entry: FsEntry;
}

export interface FsPlaces {
  readonly home: string;
  readonly desktop: string;
  readonly documents: string;
  readonly downloads: string;
  readonly music: string;
  readonly pictures: string;
  readonly videos: string;
}

/** Looks after a change that may take long. A host whose changes take no time leaves it out. */
export interface FsWatch {
  readonly stop?: AbortSignal;
  /** In bytes. */
  readonly onProgress?: (done: number, total: number) => void;
}

/**
 * Files by their paths, which are those of Linux on every host. A call either happens as a whole or
 * not at all: nobody finds half a file or half a copy under its own name.
 */
export interface FsService {
  readonly support: Support;
  readonly places: FsPlaces;
  stat(path: string): Promise<FsEntry | null>;
  /** What a folder holds, in the order of names. */
  list(path: string): Promise<readonly FsEntry[]>;
  read(path: string): Promise<Uint8Array>;
  readText(path: string): Promise<string>;
  /** Makes the file or replaces what is in it. Its folder has to be there. */
  write(path: string, data: Uint8Array | string): Promise<FsEntry>;
  /** Makes a folder, with those around it. A folder that is there already is no fault. */
  makeFolder(path: string): Promise<FsEntry>;
  /** Moves or renames; `to` is the new path itself. */
  move(from: string, to: string, conflict?: FsConflict, watch?: FsWatch): Promise<FsEntry>;
  copy(from: string, to: string, conflict?: FsConflict, watch?: FsWatch): Promise<FsEntry>;
  /** Packs things into one archive in the folder `to`, and names it after them. */
  compress(paths: readonly string[], to: string): Promise<FsEntry>;
  /**
   * Unpacks an archive into the folder `to`. What comes out is one thing: that which is in the
   * archive, or a folder with the name of the archive when there are more.
   */
  extract(path: string, to: string): Promise<FsEntry>;
  /** All that has the tag, wherever it is, without what is in the trash. */
  tagged(tag: string): Promise<readonly FsEntry[]>;
  setTags(path: string, tags: readonly string[]): Promise<FsEntry>;
  /** For good, past the trash. */
  remove(path: string): Promise<void>;
  trash(path: string): Promise<FsTrashed>;
  trashed(): Promise<readonly FsTrashed[]>;
  /** Back to where it was, or beside what has its name now. Folders that are gone are made. */
  restore(id: string): Promise<FsEntry>;
  /** One thing in the trash, for good. */
  discard(id: string): Promise<void>;
  emptyTrash(): Promise<void>;
  /** Takes back the last change that can be, and says what it was; null when there is none. */
  undo(): Promise<string | null>;
  /** Who may use a file. Left out, with the next one, where files belong to nobody. */
  access?(path: string): Promise<FsAccess>;
  /** With `inside` all that lies in the folder gets the rights too. Undo does not take it back. */
  setAccess?(path: string, rights: FsRights, inside: boolean): Promise<void>;
  /** How many bytes can still be written where the folder is; null where nobody can say. */
  space(path: string): Promise<number | null>;
  /** Calls `listener` after something in the folder or below it changed; returns unsubscribe. */
  watch(path: string, listener: () => void): () => void;
}
