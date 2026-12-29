/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { CollectionKey, SelectionMode } from './selection.js';
import { useSay } from '../provider/language.js';

export type SortDirection = 'ascending' | 'descending';

export interface SortDescriptor {
  readonly column: CollectionKey;
  readonly direction: SortDirection;
}

export interface TableCtx {
  readonly variant: 'default' | 'secondary';
  readonly selectionMode: SelectionMode;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly toggleKey: (key: CollectionKey) => void;
  readonly selectAll: (keys: readonly CollectionKey[]) => void;
  readonly allRowKeys: readonly CollectionKey[];
  readonly registerRowKey: (key: CollectionKey) => () => void;
  readonly sortDescriptor?: SortDescriptor;
  readonly toggleSort: (column: CollectionKey) => void;
  readonly onRowAction?: (key: CollectionKey) => void;
  readonly columnWidths: ReadonlyMap<CollectionKey, number>;
  readonly setColumnWidth: (column: CollectionKey, width: number) => void;
}

export const TableContext = React.createContext<TableCtx | null>(null);
export const ColumnContext = React.createContext<{
  readonly id: CollectionKey;
  readonly allowsSorting: boolean;
  readonly minWidth: number;
  readonly width: number;
} | null>(null);

export function TableSortableColumnHeader({
  indicator,
  showIndicator = true,
  children,
}: {
  readonly sortDirection?: SortDirection;
  readonly showIndicator?: boolean;
  readonly indicator?: React.ReactNode;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const tbl = React.useContext(TableContext);
  const col = React.useContext(ColumnContext);
  const dir =
    col && tbl?.sortDescriptor?.column === col.id ? tbl.sortDescriptor.direction : undefined;
  return (
    <Pressable
      onActivate={() => col && tbl?.toggleSort(col.id)}
      style={{
        layout: { display: 'inline-flex', direction: 'row', alignItems: 'center', gap: px(4) },
        material: new SolidMaterial(transparentColor),
        border: { width: 0, style: 'none', color: transparentColor },
        cursor: 'pointer',
      }}
    >
      <Text size={12} weight={600} tone="muted">
        {children}
      </Text>
      {showIndicator &&
        dir &&
        (indicator ?? (
          <KgxIcon
            name={dir === 'ascending' ? 'arrow-up' : 'arrow-down'}
            size={12}
            strokeWidth={1.8}
          />
        ))}
    </Pressable>
  );
}

export function TableColumnResizer({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const tbl = React.useContext(TableContext);
  const col = React.useContext(ColumnContext);
  const startRef = React.useRef<{ x: number; w: number } | null>(null);
  return (
    <Box
      role="separator"
      ariaLabel={t('Resize column')}
      className={className}
      dataKind="table-column-resizer"
      onPointerDownEvent={(ev: HostSurfacePointerEvent) => {
        if (!col) return;
        ev.setPointerCapture();
        startRef.current = { x: ev.clientX - ev.rect.left, w: col.width };
      }}
      onPointerMoveEvent={(ev: HostSurfacePointerEvent) => {
        if (!startRef.current || !col || !tbl) return;
        const localX = ev.clientX - ev.rect.left;
        tbl.setColumnWidth(
          col.id,
          Math.max(col.minWidth, startRef.current.w + (localX - startRef.current.x)),
        );
      }}
      onPointerUpEvent={() => {
        startRef.current = null;
      }}
      onPointerCancel={() => {
        startRef.current = null;
      }}
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            inset: { right: px(0), top: px(6), bottom: px(6) },
            width: px(4),
          },
          material: new SolidMaterial(colorToken('borderSubtle')),
          corners: corners(2),
          cursor: 'grab',
        },
        style,
      )}
    />
  );
}
