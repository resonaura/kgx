/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { Checkbox } from '../form/selection-groups.js';
import { KgxSpinner } from '../spinner.js';
import type { CollectionKey } from './selection.js';
import { TableContext } from './table.js';
import { useSay } from '../provider/language.js';

export function TableBody<T = unknown>({
  items,
  renderEmptyState,
  className,
  style,
  children,
}: {
  readonly items?: readonly T[];
  readonly renderEmptyState?: () => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((item: T) => React.ReactNode);
}): React.ReactElement {
  const isEmpty = items !== undefined && items.length === 0;
  const content =
    typeof children === 'function' && items
      ? items.map((item, idx) => <React.Fragment key={idx}>{children(item)}</React.Fragment>)
      : typeof children === 'function'
        ? null
        : children;

  return (
    <Stack
      gapPx={0}
      className={className}
      dataKind="table-body"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {isEmpty && renderEmptyState ? (
        <Box
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(28),
            },
          }}
        >
          {renderEmptyState()}
        </Box>
      ) : (
        content
      )}
    </Stack>
  );
}

export interface TableRowProps {
  readonly id?: CollectionKey;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onAction?: () => void;
  readonly children?: React.ReactNode;
}

export function TableRow({
  id,
  isDisabled = false,
  className,
  style,
  onAction,
  children,
}: TableRowProps): React.ReactElement {
  const t = useSay();
  const tbl = React.useContext(TableContext);
  const autoId = React.useId();
  const rowKey = id ?? autoId;
  const disabled = Boolean(isDisabled || tbl?.isDisabled(rowKey));
  const selected = Boolean(tbl?.isSelected(rowKey));

  const registerRowKey = tbl?.registerRowKey;
  React.useEffect(() => {
    if (id !== undefined && registerRowKey) return registerRowKey(id);
    return undefined;
  }, [id, registerRowKey]);

  return (
    <Box
      role="row"
      ariaSelected={tbl?.selectionMode !== 'none' ? selected : undefined}
      disabled={disabled}
      className={className}
      dataKind="table-row"
      dataAttrs={{ selected: selected ? 'true' : undefined }}
      onPress={() => {
        if (disabled) return;
        if (tbl?.selectionMode !== 'none') tbl?.toggleKey(rowKey);
        tbl?.onRowAction?.(rowKey);
        onAction?.();
      }}
      style={composeStyles(
        {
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
          cursor: disabled
            ? 'default'
            : tbl?.selectionMode !== 'none' || tbl?.onRowAction || onAction
              ? 'pointer'
              : 'default',
          states: disabled
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      {tbl?.selectionMode === 'multiple' && (
        <Box
          stopPropagation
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
            aria-label={t('Select row {row}', { row: String(rowKey) })}
            isSelected={selected}
            isDisabled={disabled}
            onChange={() => tbl.toggleKey(rowKey)}
          />
        </Box>
      )}
      {children}
    </Box>
  );
}

export function TableCell({
  align = 'left',
  className,
  style,
  children,
}: {
  readonly align?: 'left' | 'center' | 'right';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      role="gridcell"
      className={className}
      dataKind="table-cell"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: align === 'right' ? 'end' : align === 'center' ? 'center' : 'start',
            // Equal shares of the row, whatever is in them, so the cells stand under their column.
            width: px(0),
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(80),
            padding: insets(10, 12),
          },
        },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={13.5} tone="primary">
          {children}
        </Text>
      ) : (
        children
      )}
    </Box>
  );
}

export function TableFooter({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      className={className}
      dataKind="table-footer"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(10, 12) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 1, color: colorToken('border') } },
          },
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function TableLoadMore({
  isLoading = false,
  onLoadMore,
  className,
  style,
  children,
}: {
  readonly isLoading?: boolean;
  readonly onLoadMore?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      disabled={isLoading}
      className={className}
      dataKind="table-load-more"
      onActivate={() => {
        if (!isLoading) onLoadMore?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: pct(100),
            padding: insets(10),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: isLoading ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children ?? <TableLoadMoreContent isLoading={isLoading} />}
    </Pressable>
  );
}

export function TableLoadMoreContent({
  isLoading = false,
  children,
}: {
  readonly isLoading?: boolean;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  return isLoading ? (
    <KgxSpinner size="sm" />
  ) : (
    <Text size={13} weight={500} tone="accent">
      {children ?? t('Load more')}
    </Text>
  );
}
