/* SPDX-License-Identifier: Apache-2.0. */
import type * as React from 'react';
import { px, type LayoutStyle, type UiStyleSpec } from '@kgx/ir';
import type { CollectionKey, SelectionMode } from '../../collection/selection.js';
import type { SortDirection } from '../../collection/table.js';

export type DataGridSelection = 'all' | Set<CollectionKey>;
export type DataGridSortDirection = SortDirection;

export interface DataGridSortDescriptor {
  readonly column: string;
  readonly direction: DataGridSortDirection;
}

export interface DataGridColumnSize {
  readonly id: string;
  readonly width: number;
}

export interface DataGridReorderEvent<T> {
  readonly keys: Set<CollectionKey>;
  readonly target: {
    readonly key: CollectionKey;
    readonly dropPosition: 'before' | 'after' | 'on';
  };
  readonly reorderedData: T[];
}

export interface DataGridColumn<T> {
  readonly id: string;
  readonly header: React.ReactNode;
  readonly accessorKey?: keyof T & string;
  readonly cell?: (row: T, index: number) => React.ReactNode;
  readonly isRowHeader?: boolean;
  readonly allowsSorting?: boolean;
  readonly sortFn?: (a: T, b: T) => number;
  readonly allowsResizing?: boolean;
  readonly width?: number;
  readonly defaultWidth?: number;
  readonly minWidth?: number;
  readonly maxWidth?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly pinned?: 'left' | 'right';
}

export interface DataGridProps<T> {
  readonly id?: string;
  readonly data: readonly T[];
  readonly columns: readonly DataGridColumn<T>[];
  readonly getRowId?: (row: T, index: number) => CollectionKey;
  readonly variant?: 'default' | 'secondary';
  readonly stickyHeader?: boolean;
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: DataGridSelection) => void;
  readonly showSelectionCheckboxes?: boolean;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly sortDescriptor?: DataGridSortDescriptor;
  readonly defaultSortDescriptor?: DataGridSortDescriptor;
  readonly onSortChange?: (descriptor: DataGridSortDescriptor) => void;
  readonly allowsColumnResize?: boolean;
  readonly onColumnResize?: (sizes: readonly DataGridColumnSize[]) => void;
  readonly onColumnResizeEnd?: (sizes: readonly DataGridColumnSize[]) => void;
  readonly onReorder?: (event: DataGridReorderEvent<T>) => void;
  readonly onRowAction?: (key: CollectionKey, row: T) => void;
  readonly renderEmptyState?: () => React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly onLoadMore?: () => void;
  readonly isLoadingMore?: boolean;
  readonly loadMoreContent?: React.ReactNode;
  readonly getChildren?: (row: T) => readonly T[] | undefined;
  readonly treeColumn?: string;
  readonly expandedKeys?: Iterable<CollectionKey>;
  readonly defaultExpandedKeys?: Iterable<CollectionKey>;
  readonly onExpandedChange?: (keys: Set<CollectionKey>) => void;
  readonly treeIndent?: number;
  /**
   * `auto` draws rows as cards when the columns do not fit the container. A grid whose rows can
   * be dragged keeps its columns, because cards have nowhere to drop between.
   */
  readonly layout?: 'auto' | 'columns' | 'cards';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export interface FlatGridRow<T> {
  readonly row: T;
  readonly key: CollectionKey;
  readonly depth: number;
  readonly hasChildren: boolean;
}

export function flattenTreeRows<T>(
  rows: readonly T[],
  getId: (row: T, idx: number) => CollectionKey,
  getChildren: ((row: T) => readonly T[] | undefined) | undefined,
  expanded: ReadonlySet<CollectionKey>,
  depth = 0,
): FlatGridRow<T>[] {
  const out: FlatGridRow<T>[] = [];
  rows.forEach((row, idx) => {
    const key = getId(row, idx);
    const children = getChildren?.(row);
    const hasChildren = Boolean(children && children.length > 0);
    out.push({ row, key, depth, hasChildren });
    if (hasChildren && children && expanded.has(key)) {
      out.push(...flattenTreeRows(children, getId, getChildren, expanded, depth + 1));
    }
  });
  return out;
}

/** Reorders rows at root or inside nested tree hierarchies without losing or duplicating items. */
export function reorderGridTree<T>(
  items: readonly T[],
  movingKeys: ReadonlySet<CollectionKey>,
  targetKey: CollectionKey,
  position: 'before' | 'after' | 'on',
  getId: (row: T, idx: number) => CollectionKey,
  getChildren?: (row: T) => readonly T[] | undefined,
  setChildren?: (row: T, next: T[]) => T,
): T[] {
  const extracted: T[] = [];
  const strip = (list: readonly T[]): T[] => {
    const kept: T[] = [];
    list.forEach((item, idx) => {
      const k = getId(item, idx);
      if (movingKeys.has(k)) {
        extracted.push(item);
        return;
      }
      const ch = getChildren?.(item);
      if (ch && setChildren) kept.push(setChildren(item, strip(ch)));
      else kept.push(item);
    });
    return kept;
  };
  const stripped = strip(items);
  if (extracted.length === 0) return [...items];

  const insert = (list: readonly T[]): { readonly next: T[]; readonly placed: boolean } => {
    const out: T[] = [];
    let placed = false;
    list.forEach((item, idx) => {
      const k = getId(item, idx);
      if (k === targetKey) {
        placed = true;
        if (position === 'before') out.push(...extracted, item);
        else if (position === 'after') out.push(item, ...extracted);
        else if (getChildren && setChildren) {
          out.push(setChildren(item, [...(getChildren(item) ?? []), ...extracted]));
        } else out.push(item, ...extracted);
        return;
      }
      const ch = getChildren?.(item);
      if (ch && setChildren) {
        const sub = insert(ch);
        if (sub.placed) placed = true;
        out.push(setChildren(item, sub.next));
      } else {
        out.push(item);
      }
    });
    return { next: out, placed };
  };
  const res = insert(stripped);
  return res.placed ? res.next : [...stripped, ...extracted];
}

/**
 * A column's place in a row. Columns without a width share the free space equally. Growing from
 * their content instead would give the header and each row different columns.
 */
export function columnWidth<T>(column: DataGridColumn<T>, width: number | undefined): LayoutStyle {
  return width === undefined
    ? { width: px(0), flexGrow: 1, flexShrink: 1, minWidth: px(column.minWidth ?? 90) }
    : { width: px(width), flexShrink: 0 };
}
