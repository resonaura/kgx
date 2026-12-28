/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileKind, type FileItem } from './model.js';

/** What entries are gathered by. */
export type FileGroupKey = 'kind' | 'modified' | 'size' | 'tags';

export const groupLabels: Readonly<Record<FileGroupKey, string>> = {
  kind: 'Kind',
  modified: 'Date Modified',
  size: 'Size',
  tags: 'Tags',
};

export interface FileGroup {
  /** None where nothing is gathered. */
  readonly label?: string;
  readonly items: readonly FileItem[];
}

/** The place of a group among the others, and what stands above it. */
type Band = readonly [order: number, label: string];

const DAY = 86_400_000;
const NEVER: Band = [Infinity, 'No Date'];
const SIZES: readonly (readonly [least: number, label: string])[] = [
  [1e9, 'Over 1 GB'],
  [1e8, '100 MB to 1 GB'],
  [1e6, '1 MB to 100 MB'],
  [1e4, '10 KB to 1 MB'],
  [0, 'Under 10 KB'],
];

function dateBand(when: number | undefined, now: number): Band {
  if (when === undefined || !Number.isFinite(when)) return NEVER;
  const today = new Date(now).setHours(0, 0, 0, 0);
  // Half a day more, for days that are an hour shorter.
  const days = Math.ceil((today - new Date(when).setHours(0, 0, 0, 0)) / DAY - 0.5);
  if (days <= 0) return [0, 'Today'];
  if (days === 1) return [1, 'Yesterday'];
  if (days <= 7) return [2, 'Previous 7 Days'];
  if (days <= 30) return [3, 'Previous 30 Days'];
  const year = new Date(when).getFullYear();
  return [1e4 - year, String(year)];
}

function sizeBand({ size, children }: FileItem): Band {
  if (children) return [-1, 'Folders'];
  const index = SIZES.findIndex(([least]) => (size ?? -1) >= least);
  return index < 0 ? [Infinity, 'No Size'] : [index, SIZES[index]?.[1] ?? ''];
}

function bandOf(item: FileItem, by: FileGroupKey, now: number): Band {
  if (by === 'modified') return dateBand(item.modified, now);
  if (by === 'size') return sizeBand(item);
  // An entry stands once, also where it has several tags.
  const tag = item.tags?.[0];
  if (by === 'tags') return tag === undefined ? [1, 'No Tags'] : [0, tag];
  return [0, item.children && !item.kind ? 'Folders' : fileKind(item)];
}

/** Gathers entries, and keeps their order inside of each group. */
export function groupFiles(
  items: readonly FileItem[],
  by: FileGroupKey | undefined,
  now = Date.now(),
): readonly FileGroup[] {
  if (by === undefined) return [{ items }];
  const groups = new Map<string, { readonly order: number; readonly items: FileItem[] }>();
  for (const item of items) {
    const [order, label] = bandOf(item, by, now);
    const group = groups.get(label);
    if (group) group.items.push(item);
    else groups.set(label, { order, items: [item] });
  }
  return [...groups]
    .sort(([a, one], [b, other]) =>
      one.order === other.order ? a.localeCompare(b) : one.order - other.order,
    )
    .map(([label, group]) => ({ label, items: group.items }));
}

/** The entry one line above or below in a field with so many beside each other. */
export function lineAway(
  groups: readonly FileGroup[],
  columns: number,
  index: number,
  by: 1 | -1,
): number {
  const lines: { readonly start: number; readonly count: number }[] = [];
  let start = 0;
  for (const { items } of groups)
    for (let done = 0; done < items.length; done += columns) {
      const count = Math.min(columns, items.length - done);
      lines.push({ start, count });
      start += count;
    }
  const at = lines.findIndex((line) => index >= line.start && index < line.start + line.count);
  const [from, to] = [lines[at], lines[at + by]];
  if (!from || !to) return index;
  return to.start + Math.min(index - from.start, to.count - 1);
}

export const ICON_SIZES = { least: 32, usual: 60, most: 160 } as const;

/** The most that a name takes: two lines. */
export const NAME_HEIGHT = 35;

/** How an icon and its name fill a field of such a width. */
export function gridOf(
  width: number,
  icon: number = ICON_SIZES.usual,
  withInfo = false,
  textScale = 1,
) {
  const count = Math.max(1, Math.floor((width - 10) / (icon + 54)));
  // Larger type gets the room of its two lines, and of the line under them.
  const more = Math.max(0, textScale - 1) * (NAME_HEIGHT + (withInfo ? 13 : 0));
  return {
    count,
    width: Math.floor((width - 10) / count),
    height: Math.ceil(icon + (withInfo ? 72 : 56) + more),
  };
}
