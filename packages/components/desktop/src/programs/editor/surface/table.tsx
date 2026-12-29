/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text, TextArea } from '@kgx/ui';
import type { TableBlock } from '../model/types.js';
import { ACCENT, CLEAR } from './look.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

const canFocus = (value: unknown): value is { focus: () => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

function TableAction({
  label,
  icon,
  action,
}: {
  readonly label: string;
  readonly icon: 'plus' | 'minus' | 'trash';
  readonly action: () => void;
}) {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      title={localize(label)}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(4),
          padding: insets(3, 8),
        },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.14)) } },
      }}
    >
      <KgxIcon name={icon} size={11} strokeWidth={2.2} />
      <Text size={11} tone="secondary">
        {localize(label)}
      </Text>
    </Pressable>
  );
}

/** Inline editable table for rich documents. Supports Tab navigation and dynamic rows/columns. */
export function EditableTable({
  block,
  size,
  chosen,
  readOnly,
  onRows,
  onRemove,
  onLeave,
}: {
  readonly block: TableBlock;
  readonly size: number;
  readonly chosen: boolean;
  readonly readOnly: boolean;
  readonly onRows: (rows: TableBlock['rows'], typing: boolean) => void;
  readonly onRemove: () => void;
  readonly onLeave: (by: -1 | 1) => void;
}) {
  const t = useTranslation();
  const [at, setAt] = React.useState<readonly [number, number] | null>(null);
  const cells = React.useRef<Map<string, unknown>>(new Map());
  const { rows } = block;
  const width = Math.max(1, rows[0]?.length ?? 1);

  const focusCell = (row: number, col: number): void => {
    setAt([row, col]);
    setTimeout(() => {
      const node = cells.current.get(`${row}:${col}`);
      if (canFocus(node)) node.focus();
    }, 0);
  };

  const setCell = (rowIdx: number, colIdx: number, value: string): void => {
    onRows(
      rows.map((row, r) =>
        r === rowIdx ? row.map((c, idx) => (idx === colIdx ? value : c)) : row,
      ),
      true,
    );
  };

  const addRow = (): void => {
    const nextRow = Array.from({ length: width }, () => '');
    onRows([...rows, nextRow], false);
    focusCell(rows.length, 0);
  };

  const removeRow = (): void => {
    if (rows.length <= 1) {
      onRemove();
      return;
    }
    const target = at ? at[0] : rows.length - 1;
    onRows(
      rows.filter((_, idx) => idx !== target),
      false,
    );
  };

  const addColumn = (): void => {
    onRows(
      rows.map((row, idx) => [
        ...row,
        idx === 0 && block.headerRow ? t('Column {number}', { number: width + 1 }) : '',
      ]),
      false,
    );
  };

  const removeColumn = (): void => {
    if (width <= 1) {
      onRemove();
      return;
    }
    const target = at ? at[1] : width - 1;
    onRows(
      rows.map((row) => row.filter((_, idx) => idx !== target)),
      false,
    );
  };

  return (
    <Box
      dataKind="editor-table"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(6),
          width: pct(100),
          margin: insets(10, 0),
        },
      }}
    >
      <Box
        style={{
          layout: { display: 'flex', direction: 'column', width: pct(100), overflow: 'hidden' },
          corners: corners(8, 'superellipse', 1.4),
          border: {
            width: chosen ? 2 : 1,
            style: 'solid',
            color: chosen ? ACCENT : colorToken('border'),
          },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        {rows.map((row, rowIdx) => (
          <Box
            key={rowIdx}
            style={{
              layout: { display: 'flex', direction: 'row', width: pct(100) },
              ...(block.headerRow && rowIdx === 0
                ? { material: new SolidMaterial(colorToken('textPrimary', 0.05)) }
                : {}),
              ...(rowIdx > 0
                ? {
                    border: {
                      width: 0,
                      style: 'solid',
                      color: CLEAR,
                      sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                    },
                  }
                : {}),
            }}
          >
            {row.map((cell, colIdx) => (
              <Box
                key={colIdx}
                style={{
                  layout: { flexGrow: 1, minWidth: px(60), padding: insets(5, 8) },
                  ...(colIdx > 0
                    ? {
                        border: {
                          width: 0,
                          style: 'solid',
                          color: CLEAR,
                          sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                        },
                      }
                    : {}),
                }}
              >
                <TextArea
                  textAreaRef={(node: unknown) => {
                    const key = `${rowIdx}:${colIdx}`;
                    if (node) cells.current.set(key, node);
                    else cells.current.delete(key);
                  }}
                  ariaLabel={t('Row {y}, column {x}', {
                    y: rowIdx + 1,
                    x: colIdx + 1,
                  })}
                  value={cell}
                  rows={1}
                  readOnly={readOnly}
                  onFocus={() => setAt([rowIdx, colIdx])}
                  onBlur={() =>
                    setAt((cur) => (cur?.[0] === rowIdx && cur[1] === colIdx ? null : cur))
                  }
                  onChange={(val) => setCell(rowIdx, colIdx, val)}
                  onKeyDown={(event) => {
                    if (event.key === 'Tab') {
                      event.preventDefault();
                      event.stopPropagation();
                      const step = event.shiftKey ? -1 : 1;
                      const flat = rowIdx * width + colIdx + step;
                      if (flat < 0) onLeave(-1);
                      else if (flat >= rows.length * width) {
                        if (!readOnly) addRow();
                        else onLeave(1);
                      } else {
                        focusCell(Math.floor(flat / width), flat % width);
                      }
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      onLeave(1);
                    }
                  }}
                  style={{
                    layout: { width: pct(100), padding: insets(0) },
                    material: new SolidMaterial(CLEAR),
                    border: { width: 0, style: 'none', color: CLEAR },
                    typography: {
                      size: Math.max(11, size - 1),
                      weight: block.headerRow && rowIdx === 0 ? 600 : 400,
                      color: colorToken('textPrimary'),
                    },
                  }}
                />
              </Box>
            ))}
          </Box>
        ))}
      </Box>
      {(at !== null || chosen) && !readOnly && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              wrap: 'wrap',
            },
          }}
        >
          <TableAction label={t('Add Row')} icon="plus" action={addRow} />
          <TableAction label={t('Add Column')} icon="plus" action={addColumn} />
          <TableAction label={t('Remove Row')} icon="minus" action={removeRow} />
          <TableAction label={t('Remove Column')} icon="minus" action={removeColumn} />
          <TableAction label={t('Delete Table')} icon="trash" action={onRemove} />
        </Box>
      )}
    </Box>
  );
}

/** Crisp horizontal rule divider block for rich documents. */
export function HorizontalRule({ chosen }: { readonly chosen: boolean }) {
  return (
    <Box
      dataKind="editor-rule"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          width: pct(100),
          padding: insets(12, 0),
        },
      }}
    >
      <Box
        style={{
          layout: { width: pct(100), height: px(chosen ? 2 : 1) },
          corners: corners(1, 'round'),
          material: new SolidMaterial(chosen ? ACCENT : colorToken('border')),
        }}
      />
    </Box>
  );
}
