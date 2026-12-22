/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Checkbox } from '../../form/selection-groups.js';
import { KgxSpinner } from '../../spinner.js';
import { useCollectionSelection, type CollectionKey } from '../../collection/selection.js';
import { useAdaptive } from '../../../adaptive/context.js';
import { cellContent, DataGridCards, gridWidth } from './data-grid-cards.js';
import { DataGridHeaderRow } from './data-grid-header.js';
import {
  flattenTreeRows,
  reorderGridTree,
  type DataGridColumn,
  type DataGridColumnSize,
  type DataGridProps,
  type DataGridReorderEvent,
  type DataGridSelection,
  type DataGridSortDescriptor,
  type DataGridSortDirection,
} from './data-grid-tree.js';

export {
  reorderGridTree,
  type DataGridColumn,
  type DataGridColumnSize,
  type DataGridProps,
  type DataGridReorderEvent,
  type DataGridSelection,
  type DataGridSortDescriptor,
  type DataGridSortDirection,
};

/** Full-featured typed data grid with sorting, selection, column resize, tree rows, and reorder. */
export function DataGrid<T>({
  id,
  data,
  columns,
  getRowId,
  variant = 'default',
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  showSelectionCheckboxes,
  disabledKeys,
  sortDescriptor: controlledSort,
  defaultSortDescriptor,
  onSortChange,
  allowsColumnResize = false,
  onColumnResize,
  onColumnResizeEnd,
  onReorder,
  onRowAction,
  renderEmptyState,
  footer,
  onLoadMore,
  isLoadingMore = false,
  loadMoreContent,
  getChildren,
  treeColumn,
  expandedKeys: controlledExpanded,
  defaultExpandedKeys,
  onExpandedChange,
  treeIndent = 18,
  layout = 'auto',
  'aria-label': ariaLabel = 'Data grid',
  className,
  style,
}: DataGridProps<T>): React.ReactElement {
  const { theme } = useKgxUi();
  const resolveId = React.useCallback(
    (row: T, index: number): CollectionKey => {
      if (getRowId) return getRowId(row, index);
      const rec = row as Record<string, unknown>;
      if (typeof rec.id === 'string' || typeof rec.id === 'number') return rec.id;
      return index;
    },
    [getRowId],
  );

  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    onSelectionChange: (keys) => onSelectionChange?.(keys === 'all' ? 'all' : keys),
  });

  const [internalSort, setInternalSort] = React.useState<DataGridSortDescriptor | undefined>(
    defaultSortDescriptor,
  );
  const sortDescriptor = controlledSort ?? internalSort;

  const [uncontrolledExp, setUncontrolledExp] = React.useState<Set<CollectionKey>>(() =>
    defaultExpandedKeys ? new Set(defaultExpandedKeys) : new Set(),
  );
  const expandedSet = React.useMemo(
    () => (controlledExpanded !== undefined ? new Set(controlledExpanded) : uncontrolledExp),
    [controlledExpanded, uncontrolledExp],
  );

  const toggleExpand = (key: CollectionKey) => {
    const next = new Set(expandedSet);
    if (!next.delete(key)) next.add(key);
    if (controlledExpanded === undefined) setUncontrolledExp(next);
    onExpandedChange?.(next);
  };

  const [colWidths, setColWidths] = React.useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const c of columns) {
      const w = c.width ?? c.defaultWidth;
      if (w !== undefined) init[c.id] = w;
    }
    return init;
  });

  const sortedData = React.useMemo(() => {
    if (!sortDescriptor) return data;
    const col = columns.find((c) => c.id === sortDescriptor.column);
    if (!col) return data;
    const copy = [...data];
    const mul = sortDescriptor.direction === 'ascending' ? 1 : -1;
    copy.sort((a, b) => {
      if (col.sortFn) return col.sortFn(a, b) * mul;
      if (col.accessorKey) {
        const va = (a as Record<string, unknown>)[col.accessorKey];
        const vb = (b as Record<string, unknown>)[col.accessorKey];
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
        return String(va ?? '').localeCompare(String(vb ?? '')) * mul;
      }
      return 0;
    });
    return copy;
  }, [columns, data, sortDescriptor]);

  const flatRows = React.useMemo(
    () => flattenTreeRows(sortedData, resolveId, getChildren, expandedSet),
    [expandedSet, getChildren, resolveId, sortedData],
  );

  const showCheckboxes = showSelectionCheckboxes ?? selectionMode === 'multiple';
  const allKeys = flatRows.map((r) => r.key);
  const chosen = (key: CollectionKey) => sel.isDisabled(key) || sel.isSelected(key);
  const allSelected = allKeys.length > 0 && allKeys.every(chosen);

  const toggleSort = (col: DataGridColumn<T>) => {
    if (!col.allowsSorting) return;
    const nextDir: DataGridSortDirection =
      sortDescriptor?.column === col.id && sortDescriptor.direction === 'ascending'
        ? 'descending'
        : 'ascending';
    const next: DataGridSortDescriptor = { column: col.id, direction: nextDir };
    if (controlledSort === undefined) setInternalSort(next);
    onSortChange?.(next);
  };

  const resizeStartRef = React.useRef<{
    id: string;
    startX: number;
    startW: number;
    min: number;
    max: number;
  } | null>(null);
  const dragKeyRef = React.useRef<CollectionKey | null>(null);

  const emitSizes = (widths: Record<string, number>, end: boolean) => {
    const sizes = columns.map((c) => ({
      id: c.id,
      width: widths[c.id] ?? c.width ?? c.defaultWidth ?? 140,
    }));
    if (end) onColumnResizeEnd?.(sizes);
    else onColumnResize?.(sizes);
  };

  const firstTreeCol = treeColumn ?? columns[0]?.id;
  const needed = gridWidth(columns, colWidths, showCheckboxes);
  const tight = useAdaptive((environment) => environment.container.width < needed);
  const cards = layout === 'cards' || (layout === 'auto' && tight && !onReorder);
  const emptyState = (
    <Box
      style={{
        layout: {
          padding: insets(28),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      {renderEmptyState?.() ?? (
        <Text size={13.5} tone="muted">
          No rows to display.
        </Text>
      )}
    </Box>
  );

  return (
    <Stack
      id={id}
      role={cards ? 'group' : 'grid'}
      ariaLabel={ariaLabel}
      ariaMultiSelectable={selectionMode === 'multiple' ? true : undefined}
      gapPx={0}
      className={className}
      dataKind="data-grid"
      style={composeStyles(
        {
          layout: { width: pct(100), overflow: 'hidden' },
          material: new SolidMaterial(
            variant === 'secondary' ? colorToken('surfaceSecondary') : colorToken('card'),
          ),
          corners: corners(theme.palette.radii.card),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {cards ? (
        <DataGridCards
          columns={columns}
          rows={flatRows}
          sortDescriptor={sortDescriptor}
          showCheckboxes={showCheckboxes}
          selectable={selectionMode !== 'none'}
          treeIndent={treeIndent}
          emptyState={emptyState}
          isSelected={sel.isSelected}
          isDisabled={sel.isDisabled}
          isExpanded={(key) => expandedSet.has(key)}
          onToggleRow={sel.toggleKey}
          onToggleExpand={toggleExpand}
          onToggleSort={toggleSort}
          onRowAction={onRowAction}
        />
      ) : (
        <ScrollView orientation="horizontal" style={{ layout: { width: pct(100) } }}>
          <Stack gapPx={0} style={{ layout: { width: pct(100) } }}>
            <DataGridHeaderRow
              columns={columns}
              colWidths={colWidths}
              sortDescriptor={sortDescriptor}
              allowsColumnResize={allowsColumnResize}
              showCheckboxes={showCheckboxes}
              allSelected={allSelected}
              onSelectAll={() => sel.selectAll(allKeys)}
              onToggleSort={toggleSort}
              onResizeStart={(col, startX, startW) => {
                resizeStartRef.current = {
                  id: col.id,
                  startX,
                  startW,
                  min: col.minWidth ?? 60,
                  max: col.maxWidth ?? 640,
                };
              }}
              onResizeMove={(col, clientX) => {
                const r = resizeStartRef.current;
                if (!r || r.id !== col.id) return;
                const nextW = Math.max(r.min, Math.min(r.max, r.startW + (clientX - r.startX)));
                setColWidths((prev) => {
                  const next = { ...prev, [col.id]: nextW };
                  emitSizes(next, false);
                  return next;
                });
              }}
              onResizeEnd={(col) => {
                if (resizeStartRef.current?.id === col.id) {
                  resizeStartRef.current = null;
                  emitSizes(colWidths, true);
                }
              }}
            />

            {flatRows.length === 0
              ? emptyState
              : flatRows.map(({ row, key, depth, hasChildren }, rowIdx) => {
                  const selected = sel.isSelected(key);
                  const disabled = sel.isDisabled(key);
                  return (
                    <Box
                      key={String(key)}
                      role="row"
                      ariaSelected={selectionMode !== 'none' ? selected : undefined}
                      ariaExpanded={hasChildren ? expandedSet.has(key) : undefined}
                      ariaLevel={getChildren ? depth + 1 : undefined}
                      disabled={disabled}
                      onPointerDown={() => {
                        if (onReorder && !disabled) dragKeyRef.current = key;
                      }}
                      onPointerUpEvent={() => {
                        const from = dragKeyRef.current;
                        dragKeyRef.current = null;
                        if (from != null && from !== key && onReorder) {
                          const set = new Set([from]);
                          const reorderedData = reorderGridTree(
                            data,
                            set,
                            key,
                            'after',
                            resolveId,
                            getChildren,
                          );
                          onReorder({
                            keys: set,
                            target: { key, dropPosition: 'after' },
                            reorderedData,
                          });
                        }
                      }}
                      style={{
                        layout: {
                          display: 'flex',
                          direction: 'row',
                          alignItems: 'center',
                          width: pct(100),
                          minHeight: px(42),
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
                        states: disabled
                          ? undefined
                          : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
                      }}
                    >
                      {showCheckboxes && (
                        <Box
                          stopPropagation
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
                            aria-label={`Select row ${String(key)}`}
                            isSelected={selected}
                            isDisabled={disabled}
                            onChange={() => sel.toggleKey(key)}
                          />
                        </Box>
                      )}
                      {columns.map((col) => {
                        const w = colWidths[col.id] ?? col.width ?? col.defaultWidth;
                        const isTreeCol = Boolean(getChildren && col.id === firstTreeCol);
                        const content = cellContent(col, row, rowIdx);
                        return (
                          <Box
                            key={col.id}
                            role="gridcell"
                            onPress={() => {
                              if (disabled) return;
                              if (selectionMode !== 'none') sel.toggleKey(key);
                              onRowAction?.(key, row);
                            }}
                            style={{
                              layout: {
                                display: 'flex',
                                direction: 'row',
                                alignItems: 'center',
                                justifyContent:
                                  col.align === 'right'
                                    ? 'end'
                                    : col.align === 'center'
                                      ? 'center'
                                      : 'start',
                                gap: px(6),
                                padding: insets(
                                  10,
                                  12,
                                  10,
                                  isTreeCol ? 12 + depth * treeIndent : 12,
                                ),
                                ...(w !== undefined
                                  ? { width: px(w), flexShrink: 0 }
                                  : {
                                      flexGrow: 1,
                                      flexShrink: 1,
                                      minWidth: px(col.minWidth ?? 90),
                                    }),
                              },
                            }}
                          >
                            {isTreeCol && hasChildren && (
                              <Box stopPropagation>
                                <Pressable
                                  ariaLabel={expandedSet.has(key) ? 'Collapse row' : 'Expand row'}
                                  onActivate={() => toggleExpand(key)}
                                  style={{
                                    layout: {
                                      width: px(18),
                                      height: px(18),
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                    },
                                    material: new SolidMaterial(transparentColor),
                                    border: { width: 0, style: 'none', color: transparentColor },
                                    cursor: 'pointer',
                                  }}
                                >
                                  <KgxIcon
                                    name={expandedSet.has(key) ? 'chevron-down' : 'chevron-right'}
                                    size={12}
                                    strokeWidth={1.8}
                                  />
                                </Pressable>
                              </Box>
                            )}
                            {typeof content === 'string' || typeof content === 'number' ? (
                              <Text size={13.5} tone="primary">
                                {content}
                              </Text>
                            ) : (
                              content
                            )}
                          </Box>
                        );
                      })}
                    </Box>
                  );
                })}
          </Stack>
        </ScrollView>
      )}

      {onLoadMore && (
        <Pressable
          disabled={isLoadingMore}
          onActivate={() => {
            if (!isLoadingMore) onLoadMore();
          }}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(10),
              width: pct(100),
            },
            material: new SolidMaterial(transparentColor),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { top: { width: 1, color: colorToken('borderSubtle') } },
            },
            cursor: isLoadingMore ? 'default' : 'pointer',
          }}
        >
          {isLoadingMore ? (
            <KgxSpinner size="sm" />
          ) : (
            (loadMoreContent ?? (
              <Text size={13} weight={500} tone="accent">
                Load more
              </Text>
            ))
          )}
        </Pressable>
      )}
      {footer != null && (
        <Row
          justify="between"
          align="center"
          style={{
            layout: { width: pct(100), padding: insets(10, 12) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { top: { width: 1, color: colorToken('border') } },
            },
          }}
        >
          {footer}
        </Row>
      )}
    </Stack>
  );
}
