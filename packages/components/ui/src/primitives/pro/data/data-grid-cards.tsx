/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { CollectionKey } from '../../collection/selection.js';
import { Checkbox } from '../../form/selection-groups.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { DataGridColumn, DataGridSortDescriptor, FlatGridRow } from './data-grid-tree.js';
import { useSay } from '../../provider/language.js';

export interface DataGridCardsProps<T> {
  readonly columns: readonly DataGridColumn<T>[];
  readonly rows: readonly FlatGridRow<T>[];
  readonly sortDescriptor?: DataGridSortDescriptor;
  readonly showCheckboxes: boolean;
  readonly selectable: boolean;
  readonly treeIndent: number;
  readonly emptyState: React.ReactNode;
  readonly isSelected: (key: CollectionKey) => boolean;
  readonly isDisabled: (key: CollectionKey) => boolean;
  readonly isExpanded: (key: CollectionKey) => boolean;
  readonly onToggleRow: (key: CollectionKey) => void;
  readonly onToggleExpand: (key: CollectionKey) => void;
  readonly onToggleSort: (column: DataGridColumn<T>) => void;
  readonly onRowAction?: (key: CollectionKey, row: T) => void;
}

/** The narrowest a grid can be before its columns stop fitting. */
export function gridWidth<T>(
  columns: readonly DataGridColumn<T>[],
  widths: Readonly<Record<string, number>>,
  showCheckboxes: boolean,
): number {
  return columns.reduce(
    (total, column) =>
      total + (widths[column.id] ?? column.width ?? column.defaultWidth ?? column.minWidth ?? 90),
    showCheckboxes ? 42 : 0,
  );
}

export function cellContent<T>(column: DataGridColumn<T>, row: T, index: number): React.ReactNode {
  if (column.cell) return column.cell(row, index);
  return column.accessorKey
    ? String((row as Record<string, unknown>)[column.accessorKey] ?? '')
    : null;
}

const plain = {
  material: new SolidMaterial(transparentColor),
  border: { width: 0, style: 'none' as const, color: transparentColor },
};

const asText = (content: React.ReactNode, strong: boolean) =>
  typeof content === 'string' || typeof content === 'number' ? (
    <Text size={strong ? 14.5 : 13} weight={strong ? 600 : 400} tone="primary">
      {content}
    </Text>
  ) : (
    content
  );

/**
 * A grid in a container too narrow for its columns. Each row becomes a card that names its
 * values, so nothing hides behind a sideways scroll. Sorting, selection, expansion and the row
 * action stay, and their state is the grid's own, so it survives the change of shape.
 */
export function DataGridCards<T>({
  columns,
  rows,
  sortDescriptor,
  showCheckboxes,
  selectable,
  treeIndent,
  emptyState,
  isSelected,
  isDisabled,
  isExpanded,
  onToggleRow,
  onToggleExpand,
  onToggleSort,
  onRowAction,
}: DataGridCardsProps<T>): React.ReactElement {
  const t = useSay();
  const title = columns.find((column) => column.isRowHeader) ?? columns[0];
  const details = columns.filter((column) => column !== title);
  const sortable = columns.filter((column) => column.allowsSorting);
  return (
    <Stack gapPx={0} style={{ layout: { width: pct(100) } }}>
      {sortable.length > 0 && (
        <Row
          role="toolbar"
          ariaLabel={t('Sort rows')}
          gapPx={6}
          style={{
            layout: { wrap: 'wrap', padding: insets(8, 12) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
          }}
        >
          {sortable.map((column) => {
            const sorted =
              sortDescriptor?.column === column.id ? sortDescriptor.direction : undefined;
            return (
              <Pressable
                key={column.id}
                ariaPressed={sorted !== undefined}
                onActivate={() => onToggleSort(column)}
                style={{
                  ...plain,
                  layout: {
                    display: 'inline-flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(4),
                    minHeight: px(32),
                    padding: insets(4, 10),
                  },
                  corners: corners(16),
                  cursor: 'pointer',
                  ...(sorted
                    ? { material: new SolidMaterial(colorToken('selectionHighlight')) }
                    : {}),
                }}
              >
                <Text size={12} weight={600} tone={sorted ? 'primary' : 'muted'}>
                  {column.header}
                </Text>
                {sorted && (
                  <KgxIcon
                    name={sorted === 'ascending' ? 'arrow-up' : 'arrow-down'}
                    size={12}
                    strokeWidth={1.8}
                  />
                )}
              </Pressable>
            );
          })}
        </Row>
      )}
      {rows.length === 0 ? emptyState : null}
      <Stack semantic="list" gapPx={0} style={{ layout: { width: pct(100) } }}>
        {rows.map(({ row, key, depth, hasChildren }, index) => {
          const selected = isSelected(key);
          const disabled = isDisabled(key);
          const expanded = isExpanded(key);
          return (
            <Box
              key={String(key)}
              semantic="listitem"
              dataKind="data-grid-card"
              ariaSelected={selectable ? selected : undefined}
              ariaExpanded={hasChildren ? expanded : undefined}
              ariaLevel={hasChildren || depth > 0 ? depth + 1 : undefined}
              disabled={disabled}
              onPress={
                disabled
                  ? undefined
                  : () => {
                      if (selectable) onToggleRow(key);
                      onRowAction?.(key, row);
                    }
              }
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'start',
                  gap: px(10),
                  minHeight: px(52),
                  padding: insets(12, 14, 12, 14 + depth * treeIndent),
                },
                material: new SolidMaterial(
                  selected ? colorToken('selectionHighlight') : transparentColor,
                ),
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
                },
                opacity: disabled ? 0.45 : 1,
                cursor: disabled ? 'default' : 'pointer',
              }}
            >
              {showCheckboxes && (
                <Box stopPropagation>
                  <Checkbox
                    aria-label={t('Select row {row}', { row: String(key) })}
                    isSelected={selected}
                    isDisabled={disabled}
                    onChange={() => onToggleRow(key)}
                  />
                </Box>
              )}
              <Stack gapPx={6} style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}>
                {title ? asText(cellContent(title, row, index), true) : null}
                {details.map((column) => (
                  <Row key={column.id} gapPx={12} align="center" justify="between">
                    <Text size={12} tone="muted">
                      {column.header}
                    </Text>
                    <Box style={{ layout: { flexShrink: 1, minWidth: px(0) } }}>
                      {asText(cellContent(column, row, index), false)}
                    </Box>
                  </Row>
                ))}
              </Stack>
              {hasChildren && (
                <Box stopPropagation>
                  <Pressable
                    ariaLabel={expanded ? t('Collapse row') : t('Expand row')}
                    ariaExpanded={expanded}
                    onActivate={() => onToggleExpand(key)}
                    style={{ ...plain, layout: { padding: insets(6) }, cursor: 'pointer' }}
                  >
                    <KgxIcon
                      name={expanded ? 'chevron-down' : 'chevron-right'}
                      size={16}
                      strokeWidth={1.8}
                    />
                  </Pressable>
                </Box>
              )}
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
}
