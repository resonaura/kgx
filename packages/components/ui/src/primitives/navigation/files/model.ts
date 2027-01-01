/* SPDX-License-Identifier: Apache-2.0. */
import type { HostKeyEvent } from '@kgx/host';
import type * as React from 'react';
import { colorToken, type ColorValue } from '@kgx/ir';
import type { IconifyIconData, SemanticIconName } from '../../icons/types.js';
import type { MenuEntry } from '../../kit/menu.js';
import type { FileGroupKey } from './groups.js';
import { ENGLISH, type UiLanguage } from '../../provider/language.js';

// Resolve at paint time so theme changes never touch filesystem data.
export const fileTagColors: Readonly<Record<string, ColorValue>> = {
  Red: colorToken('hueRed'),
  Orange: colorToken('hueOrange'),
  Yellow: colorToken('hueYellow'),
  Green: colorToken('hueGreen'),
  Blue: colorToken('hueBlue'),
  Purple: colorToken('hueViolet'),
  Gray: colorToken('textSecondary'),
};

export function tagColorsFor(item: FileItem) {
  return (
    item.tagColors ??
    item.tags?.map((tag) =>
      Object.hasOwn(fileTagColors, tag) ? (fileTagColors[tag] ?? null) : null,
    ) ??
    []
  );
}

export const folderTint = (item: FileItem) =>
  tagColorsFor(item).find((color) => color !== null) ?? item.color;

export type FileItemIcon =
  SemanticIconName | (string & {}) | IconifyIconData | ((size: number) => React.ReactNode);

export type FileViewMode = 'icons' | 'list' | 'columns' | 'gallery';
export type FileSortKey =
  'name' | 'kind' | 'modified' | 'created' | 'opened' | 'added' | 'size' | 'tags';
export interface FileSort {
  readonly key: FileSortKey;
  readonly descending?: boolean;
}

/** Stable ids must be unique in the tree. An empty children array represents an empty folder. */
export interface FileItem {
  readonly id: string;
  readonly name: string;
  readonly children?: readonly FileItem[];
  /** May be known before the directory contents are requested. */
  readonly childCount?: number;
  readonly kind?: string;
  readonly size?: number;
  /** Milliseconds since the Unix epoch. */
  readonly modified?: number;
  readonly created?: number;
  readonly opened?: number;
  readonly added?: number;
  readonly tags?: readonly string[];
  /** Parallel to tags. A null entry represents an uncolored tag. */
  readonly tagColors?: readonly (ColorValue | null)[];
  /** Physical parents for a search result or a virtual collection entry. */
  readonly ancestors?: readonly FileItem[];
  readonly virtual?: boolean;
  readonly color?: ColorValue;
  readonly icon?: FileItemIcon;
  readonly badge?: FileItemIcon;
  /** Cloud synchronization status for iCloud Drive / remote cloud items. */
  readonly cloudStatus?: 'cloud' | 'downloading' | 'uploading' | 'downloaded' | 'pinned';
  /** Fractional transfer progress `0..1` while `cloudStatus` is `'downloading' | 'uploading'`. */
  readonly cloudProgress?: number;
  readonly info?: Readonly<Record<string, string>>;
}

export interface FileViewProps {
  readonly items: readonly FileItem[];
  readonly mode: FileViewMode;
  readonly collection?: boolean;
  readonly onTag?: (item: FileItem) => void;
  readonly selection?: string | null;
  readonly onSelectionChange?: (id: string | null) => void;
  /** All that is chosen, `selection` among them. Without it only that one is. */
  readonly selected?: readonly string[];
  readonly onSelectedChange?: (ids: readonly string[], lead: string | null) => void;
  /** What takes the keys while no entry does. */
  readonly groundRef?: React.Ref<unknown>;
  /** The entry whose name is being written. */
  readonly renaming?: string | null;
  /** That entry was made just now, and its name is only a proposal. */
  readonly unnamed?: boolean;
  readonly onRename?: (item: FileItem, name: string | null) => void;
  /** Entries were dragged to a folder; `copy` when the person holds the key for it. */
  readonly onDropItems?: (ids: readonly string[], target: string, copy: boolean) => void;
  readonly onDragChange?: (dragging: boolean) => void;
  /**
   * What is dragged rests on a folder, which opens then. Null when the drag has ended nowhere, and
   * the person wants to be back.
   */
  readonly onSpring?: (id: string | null) => void;
  /** The folder that has opened under a drag: what is let go beside its entries goes into it. */
  readonly sprung?: string | null;
  /**
   * What is dragged is at this point of the page, or `null` when the drag has ended elsewhere. True
   * where something beside the files takes it, and with `dropped` has taken it. `away` when the
   * drag has left the window and goes on without it.
   */
  readonly onDragOut?: (
    ids: readonly string[],
    at: { readonly x: number; readonly y: number } | null,
    dropped: boolean,
  ) => boolean | 'away';
  /**
   * Files of another program, or of another window, were let go here: into this folder, or into
   * the one that is shown.
   */
  readonly onFilesDrop?: (paths: readonly string[], folder?: string) => void;
  /** A place outside of the view under this point of the window. */
  readonly dropAt?: (x: number, y: number) => string | null;
  readonly foldersFirst?: boolean;
  /** Gathers entries under headings, as icons and in the list. */
  readonly groupBy?: FileGroupKey;
  /** The side of an icon in the view of icons. */
  readonly iconSize?: number;
  /** Shows item count / file size subtitles beneath grid labels, as in macOS Open/Save panels. */
  readonly showItemInfo?: boolean;
  /** Endings of names are left out where this is `false`. */
  readonly endings?: boolean;
  readonly onExpand?: (item: FileItem) => void;
  readonly onFileKeyDown?: (event: HostKeyEvent, item: FileItem | null) => boolean | void;
  readonly onOpen?: (item: FileItem) => void;
  readonly sort?: FileSort;
  readonly onSortChange?: (sort: FileSort) => void;
  readonly menu?: (item: FileItem | null) => readonly MenuEntry[];
  /** The menu of an entry or of the folder has the keys, or has gone. */
  readonly onMenuChange?: (open: boolean) => void;
  readonly preview?: (item: FileItem) => React.ReactNode;
  readonly empty?: React.ReactNode;
}

export const sortLabels: Record<FileSortKey, string> = {
  name: 'Name',
  kind: 'Kind',
  opened: 'Date Last Opened',
  added: 'Date Added',
  modified: 'Date Modified',
  created: 'Date Created',
  size: 'Size',
  tags: 'Tags',
};
/** The name as it is shown: without its ending where the person wants none. */
export const shownName = ({ name, children }: FileItem, endings = true): string =>
  endings || children ? name : name.slice(0, stemOf(name)) || name;
/** Where the ending of a name begins. */
export const stemOf = (name: string): number => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? dot : name.length;
};
export const fileKind = (item: FileItem) => item.kind ?? (item.children ? 'Folder' : 'Document');
export function formatSize(size?: number, { locale, say }: UiLanguage = ENGLISH) {
  if (size === undefined || !Number.isFinite(size) || size < 0) return '–';
  const units = ['{size} bytes', '{size} KB', '{size} MB', '{size} GB', '{size} TB'] as const;
  let index = 0;
  while (size >= 1000 && index < units.length - 1) {
    size /= 1000;
    index++;
  }
  const rounded = Number(size.toFixed(index ? 1 : 0));
  return say(units[index] ?? units[0], {
    size: locale === undefined ? rounded : rounded.toLocaleString(locale),
  });
}
export function formatDate(stamp?: number, { locale }: UiLanguage = ENGLISH) {
  if (stamp === undefined || !Number.isFinite(new Date(stamp).valueOf())) return '–';
  return new Date(stamp).toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function sortFiles(
  files: readonly FileItem[],
  { key, descending }: FileSort,
  foldersFirst = key === 'name',
): readonly FileItem[] {
  const field = (item: FileItem) =>
    key === 'kind'
      ? fileKind(item)
      : key === 'tags'
        ? (item.tags?.join(', ') ?? '')
        : (item[key] ?? -1);
  return [...files].sort((left, right) => {
    if (foldersFirst && !!left.children !== !!right.children) return left.children ? -1 : 1;
    const a = field(left),
      b = field(right);
    const diff =
      typeof a === 'number' && typeof b === 'number' ? a - b : names.compare(String(a), String(b));
    return (diff || names.compare(left.name, right.name)) * (descending ? -1 : 1);
  });
}
export function filePath(items: readonly FileItem[], id?: string | null): FileItem[] {
  if (id == null) return [];
  for (const item of items) {
    if (item.id === id) return [item];
    if (!item.children) continue;
    const nested = filePath(item.children, id);
    if (nested.length) return [item, ...nested];
  }
  return [];
}

export const itemCount = (count: number, { say }: UiLanguage = ENGLISH): string =>
  count === 1 ? say('1 item') : say('{count} items', { count });

/** “12 items”, or “2 of 12 selected, 4 KB”. */
export function fileCount(
  items: readonly FileItem[],
  selected: readonly string[],
  language: UiLanguage = ENGLISH,
): string {
  const chosen = items.filter(({ id }) => selected.includes(id));
  if (chosen.length === 0) return itemCount(items.length, language);
  // Nobody knows the size of a folder without a walk through it.
  const known = chosen.every(({ size, children }) => size !== undefined && !children);
  const size = chosen.reduce((sum, item) => sum + (item.size ?? 0), 0);
  const count = language.say('{count} of {total} selected', {
    count: chosen.length,
    total: items.length,
  });
  return known ? `${count}, ${formatSize(size, language)}` : count;
}

type Tail<List extends readonly unknown[]> = List extends readonly [unknown, ...infer Rest]
  ? Rest
  : never;

/** What `onDragOut` tells beside the entries. */
export type DragOutRest = Tail<Parameters<NonNullable<FileViewProps['onDragOut']>>>;
