/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Checkbox } from '../form/selection-groups.js';
import { useControllable } from '../kit/controllable.js';
import { useCollectionSelection, type CollectionKey, type SelectionMode } from './selection.js';
import {
  ColumnContext,
  TableColumnResizer,
  TableContext,
  TableSortableColumnHeader,
  type SortDescriptor,
  type SortDirection,
} from './table-columns.js';
import {
  TableBody,
  TableCell,
  TableFooter,
  TableLoadMore,
  TableLoadMoreContent,
  TableRow,
  type TableRowProps,
} from './table-body.js';
import { useSay } from '../provider/language.js';

export {
  TableBody,
  TableCell,
  TableColumnResizer,
  TableContext,
  TableFooter,
  TableLoadMore,
  TableLoadMoreContent,
  TableRow,
  TableSortableColumnHeader,
  type SortDescriptor,
  type SortDirection,
  type TableRowProps,
};

export interface TableProps {
  readonly id?: string;
  readonly variant?: 'default' | 'secondary';
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly defaultSelectedKeys?: 'all' | Iterable<CollectionKey>;
  readonly onSelectionChange?: (keys: 'all' | Set<CollectionKey>) => void;
  readonly disabledKeys?: Iterable<CollectionKey>;
  readonly sortDescriptor?: SortDescriptor;
  readonly defaultSortDescriptor?: SortDescriptor;
  readonly onSortChange?: (descriptor: SortDescriptor) => void;
  readonly onRowAction?: (key: CollectionKey) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function TableRoot({
  id,
  variant = 'default',
  selectionMode = 'none',
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  disabledKeys,
  sortDescriptor: controlledSort,
  defaultSortDescriptor,
  onSortChange,
  onRowAction,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: TableProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Table');
  const { theme } = useKgxUi();
  const sel = useCollectionSelection({
    selectionMode,
    selectedKeys,
    defaultSelectedKeys,
    disabledKeys,
    onSelectionChange,
  });
  const [sortDescriptor, setSortDescriptor] = useControllable<
    SortDescriptor | undefined,
    SortDescriptor
  >(controlledSort, defaultSortDescriptor, onSortChange);
  const [allRowKeys, setAllRowKeys] = React.useState<readonly CollectionKey[]>([]);
  const [columnWidths, setColumnWidths] = React.useState<Map<CollectionKey, number>>(
    () => new Map(),
  );

  const registerRowKey = React.useCallback((key: CollectionKey) => {
    setAllRowKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    return () => {
      setAllRowKeys((prev) => prev.filter((k) => k !== key));
    };
  }, []);

  const toggleSort = React.useCallback(
    (column: CollectionKey) => {
      const nextDir: SortDirection =
        sortDescriptor?.column === column && sortDescriptor.direction === 'ascending'
          ? 'descending'
          : 'ascending';
      setSortDescriptor({ column, direction: nextDir });
    },
    [setSortDescriptor, sortDescriptor],
  );

  const setColumnWidth = React.useCallback((column: CollectionKey, width: number) => {
    setColumnWidths((prev) => {
      const next = new Map(prev);
      next.set(column, Math.max(48, width));
      return next;
    });
  }, []);

  return (
    <TableContext.Provider
      value={{
        variant,
        selectionMode,
        isSelected: sel.isSelected,
        isDisabled: sel.isDisabled,
        toggleKey: sel.toggleKey,
        selectAll: sel.selectAll,
        allRowKeys,
        registerRowKey,
        sortDescriptor,
        toggleSort,
        onRowAction,
        columnWidths,
        setColumnWidth,
      }}
    >
      <Stack
        id={id}
        role="grid"
        ariaLabel={ariaLabel}
        ariaMultiSelectable={selectionMode === 'multiple' ? true : undefined}
        gapPx={0}
        className={className}
        dataKind="table"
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
        {children}
      </Stack>
    </TableContext.Provider>
  );
}

export function TableScrollContainer({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      orientation="horizontal"
      className={className}
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </ScrollView>
  );
}

export function TableResizableContainer({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="table-resizable-container"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Box>
  );
}

export function TableContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="table-content"
      style={composeStyles(
        { layout: { display: 'flex', direction: 'column', width: pct(100) } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function TableHeader<T = unknown>({
  columns,
  className,
  style,
  children,
}: {
  readonly columns?: readonly T[];
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((column: T) => React.ReactNode);
}): React.ReactElement {
  const t = useSay();
  const tbl = React.useContext(TableContext);
  const allSelected =
    tbl != null &&
    tbl.allRowKeys.length > 0 &&
    tbl.allRowKeys.every((k) => tbl.isDisabled(k) || tbl.isSelected(k));

  return (
    <Row
      role="row"
      gapPx={0}
      align="center"
      className={className}
      dataKind="table-header"
      style={composeStyles(
        {
          layout: { width: pct(100), minHeight: px(38) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('border') } },
          },
        },
        style,
      )}
    >
      {tbl?.selectionMode === 'multiple' && (
        <Box
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(40),
              padding: insets(0, 8),
              flexShrink: 0,
            },
          }}
        >
          <Checkbox
            aria-label={t('Select all rows')}
            isSelected={allSelected}
            onChange={() => tbl.selectAll(tbl.allRowKeys)}
          />
        </Box>
      )}
      {typeof children === 'function' && columns
        ? columns.map((col, idx) => <React.Fragment key={idx}>{children(col)}</React.Fragment>)
        : typeof children === 'function'
          ? null
          : children}
    </Row>
  );
}

export interface TableColumnProps {
  readonly id?: CollectionKey;
  readonly allowsSorting?: boolean;
  readonly allowsResizing?: boolean;
  readonly isRowHeader?: boolean;
  readonly defaultWidth?: number;
  readonly minWidth?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function TableColumn({
  id = 'col',
  allowsSorting = false,
  isRowHeader: _isRowHeader,
  defaultWidth,
  minWidth = 80,
  align = 'left',
  className,
  style,
  children,
}: TableColumnProps): React.ReactElement {
  const tbl = React.useContext(TableContext);
  const explicitW = tbl?.columnWidths.get(id) ?? defaultWidth;
  const sorted = tbl?.sortDescriptor?.column === id ? tbl.sortDescriptor.direction : undefined;

  return (
    <ColumnContext.Provider value={{ id, allowsSorting, minWidth, width: explicitW ?? 140 }}>
      <Box
        role="columnheader"
        ariaSort={sorted ?? (allowsSorting ? 'none' : undefined)}
        className={className}
        dataKind="table-column"
        style={composeStyles(
          {
            layout: {
              position: 'relative',
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: align === 'right' ? 'end' : align === 'center' ? 'center' : 'start',
              gap: px(6),
              padding: insets(8, 12),
              ...(explicitW !== undefined
                ? { width: px(explicitW), flexShrink: 0 }
                : { width: px(0), flexGrow: 1, flexShrink: 1, minWidth: px(minWidth) }),
            },
          },
          style,
        )}
      >
        {allowsSorting ? (
          <Pressable
            onActivate={() => tbl?.toggleSort(id)}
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
            {typeof children === 'string' || typeof children === 'number' ? (
              <Text size={12} weight={600} tone="muted">
                {children}
              </Text>
            ) : (
              children
            )}
            {sorted && (
              <KgxIcon
                name={sorted === 'ascending' ? 'arrow-up' : 'arrow-down'}
                size={12}
                strokeWidth={1.8}
              />
            )}
          </Pressable>
        ) : typeof children === 'string' || typeof children === 'number' ? (
          <Text size={12} weight={600} tone="muted">
            {children}
          </Text>
        ) : (
          children
        )}
      </Box>
    </ColumnContext.Provider>
  );
}

export const Table = Object.assign(TableRoot, {
  ScrollContainer: TableScrollContainer,
  ResizableContainer: TableResizableContainer,
  Content: TableContent,
  Header: TableHeader,
  Column: TableColumn,
  SortableColumnHeader: TableSortableColumnHeader,
  ColumnResizer: TableColumnResizer,
  Body: TableBody,
  Row: TableRow,
  Cell: TableCell,
  Footer: TableFooter,
  LoadMore: TableLoadMore,
  LoadMoreContent: TableLoadMoreContent,
});
