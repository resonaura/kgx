/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import type { FileGroupKey, FileManagerHandle, FileSort, FileViewMode } from '@kgx/ui';

/** How the person wants the file manager. */
export interface FilesWishes {
  /** The place that a new window opens at; that of the system where it is left out. */
  readonly first?: string;
  /** Names that begin with a dot. */
  readonly hidden: boolean;
  /** `.txt` and the like. */
  readonly endings: boolean;
  readonly foldersFirst: boolean;
  readonly confirmEmpty: boolean;
  readonly pathBar: boolean;
  /** What the Return key does; the way of the keyboard at hand where it is left out. */
  readonly returnKey?: 'open' | 'rename';
  readonly mode: FileViewMode;
  readonly sort?: FileSort;
  /** Gathered by nothing where it is left out. */
  readonly groupBy?: FileGroupKey;
  readonly iconSize?: number;
  /** Folders that the person has put at the side. */
  readonly own: readonly string[];
  /** Tags at the side. */
  readonly tags: boolean;
  /** Places that are not shown at the side. */
  readonly without: readonly string[];
}

const FIRST: FilesWishes = {
  hidden: false,
  endings: true,
  foldersFirst: true,
  confirmEmpty: true,
  pathBar: true,
  mode: 'icons',
  tags: true,
  without: [],
  own: [],
};

const MODES: readonly FileViewMode[] = ['icons', 'list', 'columns', 'gallery'];
const GROUPS = ['kind', 'modified', 'size', 'tags'] as const;
const SORTS = ['name', 'kind', 'modified', 'created', 'opened', 'added', 'size', 'tags'] as const;

function read(text: string | null): FilesWishes {
  if (text === null) return FIRST;
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    // What cannot be read is as if nothing was kept.
    return FIRST;
  }
  if (typeof saved !== 'object' || saved === null) return FIRST;
  const from: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(saved));
  const yes = (
    key: 'hidden' | 'endings' | 'foldersFirst' | 'confirmEmpty' | 'pathBar' | 'tags',
  ) => {
    const value = from[key];
    return typeof value === 'boolean' ? value : FIRST[key];
  };
  const sort = typeof from.sort === 'object' && from.sort !== null ? from.sort : {};
  const key = SORTS.find((one) => 'key' in sort && sort.key === one);
  const { first, returnKey, without, own, iconSize } = from;
  const groupBy = GROUPS.find((one) => one === from.groupBy);
  return {
    hidden: yes('hidden'),
    endings: yes('endings'),
    foldersFirst: yes('foldersFirst'),
    confirmEmpty: yes('confirmEmpty'),
    pathBar: yes('pathBar'),
    tags: yes('tags'),
    mode: MODES.find((mode) => mode === from.mode) ?? FIRST.mode,
    without: Array.isArray(without) ? without.filter((id) => typeof id === 'string') : [],
    own: Array.isArray(own) ? own.filter((id) => typeof id === 'string') : [],
    ...(groupBy ? { groupBy } : {}),
    ...(typeof iconSize === 'number' && iconSize >= 32 && iconSize <= 160 ? { iconSize } : {}),
    ...(typeof first === 'string' ? { first } : {}),
    ...(returnKey === 'open' || returnKey === 'rename' ? { returnKey } : {}),
    ...(key ? { sort: { key, descending: 'descending' in sort && sort.descending === true } } : {}),
  };
}

export type FilesDialog = 'settings' | 'connect';

export type TabAct = 'new' | 'close' | 'next' | 'previous';

/** A window of the file manager, for the menus. */
export interface FilesFront {
  readonly manager: () => FileManagerHandle | null;
  readonly show: (dialog: FilesDialog) => void;
  readonly tab: (act: TabAct) => void;
}

/** What all windows of the file manager share. */
export class FilesSession {
  readonly wishes: Value<FilesWishes>;
  /** The window that was used last. */
  readonly used: Value<FilesFront | null> = createValue<FilesFront | null>(null);
  /** The folder that the next window opens at, and what is chosen in it. */
  wanted: { readonly folder: string; readonly chosen: readonly string[] } | undefined;

  constructor(store?: StorePort) {
    this.wishes = createValue(read(store?.load() ?? null));
    if (store) this.wishes.subscribe(() => store.save(JSON.stringify(this.wishes.state())));
  }

  get front(): FilesFront | null {
    return this.used.state();
  }

  set front(window: FilesFront | null) {
    if (window !== this.front) this.used.set(() => window);
  }

  /** Goes to a folder in the window in front, or in the one that opens next. */
  visit(folder: string, chosen: readonly string[] = []): void {
    const manager = this.front?.manager();
    manager?.navigate(folder);
    manager?.choose(chosen);
    if (!manager) this.wanted = { folder, chosen };
  }

  /** Makes icons a step larger or smaller. */
  scale(by: 1 | -1): void {
    const { iconSize = 60 } = this.wishes.state();
    this.change({ iconSize: Math.max(32, Math.min(160, iconSize + by * 16)) });
  }

  /** Puts a folder at the side, or takes it away from there. */
  keep(folder: string, kept: boolean): void {
    const rest = this.wishes.state().own.filter((one) => one !== folder);
    this.change({ own: kept ? [...rest, folder] : rest });
  }

  change(next: Partial<FilesWishes>): void {
    this.wishes.set((was) => ({ ...was, ...next }));
  }
}
