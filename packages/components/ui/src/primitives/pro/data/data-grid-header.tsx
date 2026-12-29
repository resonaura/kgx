/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { Box, Pressable, Row, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Checkbox } from '../../form/selection-groups.js';
import { columnWidth, type DataGridColumn, type DataGridSortDescriptor } from './data-grid-tree.js';
import { useSay } from '../../provider/language.js';

export interface DataGridHeaderRowProps<T> {
  readonly columns: readonly DataGridColumn<T>[];
  readonly colWidths: Readonly<Record<string, number>>;
  readonly sortDescriptor?: DataGridSortDescriptor;
  readonly allowsColumnResize: boolean;
  readonly showCheckboxes: boolean;
  readonly allSelected: boolean;
  readonly onSelectAll: () => void;
  readonly onToggleSort: (col: DataGridColumn<T>) => void;
  readonly onResizeStart: (col: DataGridColumn<T>, startX: number, startW: number) => void;
  readonly onResizeMove: (col: DataGridColumn<T>, clientX: number) => void;
  readonly onResizeEnd: (col: DataGridColumn<T>) => void;
}

export function DataGridHeaderRow<T>({
  columns,
  colWidths,
  sortDescriptor,
  allowsColumnResize,
  showCheckboxes,
  allSelected,
  onSelectAll,
  onToggleSort,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
}: DataGridHeaderRowProps<T>): React.ReactElement {
  const t = useSay();
  return (
    <Row
      role="row"
      gapPx={0}
      align="center"
      style={{
        layout: { width: pct(100), minHeight: px(40) },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { bottom: { width: 1, color: colorToken('border') } },
        },
      }}
    >
      {showCheckboxes && (
        <Box
          style={{
            layout: {
              width: px(42),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            },
          }}
        >
          <Checkbox
            aria-label={t('Select all rows')}
            isSelected={allSelected}
            onChange={onSelectAll}
          />
        </Box>
      )}
      {columns.map((col) => {
        const w = colWidths[col.id] ?? col.width ?? col.defaultWidth;
        const sorted = sortDescriptor?.column === col.id ? sortDescriptor.direction : undefined;
        const canResize = col.allowsResizing ?? allowsColumnResize;
        return (
          <Box
            key={col.id}
            role="columnheader"
            ariaSort={sorted ?? (col.allowsSorting ? 'none' : undefined)}
            style={{
              layout: {
                position: 'relative',
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent:
                  col.align === 'right' ? 'end' : col.align === 'center' ? 'center' : 'start',
                gap: px(6),
                padding: insets(8, 12),
                ...columnWidth(col, w),
              },
            }}
          >
            {col.allowsSorting ? (
              <Pressable
                onActivate={() => onToggleSort(col)}
                style={{
                  layout: {
                    display: 'inline-flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(4),
                  },
                  material: new SolidMaterial(transparentColor),
                  border: { width: 0, style: 'none', color: transparentColor },
                  cursor: 'pointer',
                }}
              >
                <Text size={12} weight={600} tone="muted">
                  {col.header}
                </Text>
                {sorted && (
                  <KgxIcon
                    name={sorted === 'ascending' ? 'arrow-up' : 'arrow-down'}
                    size={12}
                    strokeWidth={1.8}
                  />
                )}
              </Pressable>
            ) : (
              <Text size={12} weight={600} tone="muted">
                {col.header}
              </Text>
            )}
            {canResize && (
              <Box
                role="separator"
                ariaLabel={t('Resize {name}', { name: col.id })}
                onPointerDownEvent={(ev: HostSurfacePointerEvent) => {
                  ev.setPointerCapture();
                  onResizeStart(col, ev.clientX, w ?? 140);
                }}
                onPointerMoveEvent={(ev: HostSurfacePointerEvent) => onResizeMove(col, ev.clientX)}
                onPointerUpEvent={() => onResizeEnd(col)}
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { right: px(0), top: px(6), bottom: px(6) },
                    width: px(4),
                  },
                  material: new SolidMaterial(colorToken('borderSubtle')),
                  corners: corners(2),
                  cursor: 'grab',
                }}
              />
            )}
          </Box>
        );
      })}
    </Row>
  );
}
