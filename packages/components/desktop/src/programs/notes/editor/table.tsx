/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, TextInput, type MenuEntry } from '@kgx/ui';
import type { TableBlock } from '../text/types.js';
import { CLEAR, ACCENT } from './look.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

type Rows = TableBlock['rows'];

/** Rows and columns come and go beside the cell that was used last; one of each always stays. */
export function tableMenu(
  rows: Rows,
  [row, column]: readonly [number, number],
  change: (rows: Rows) => void,
  remove: () => void,
): readonly MenuEntry[] {
  const wide = rows[0]?.length ?? 1;
  const addRow = (at: number): void => change(rows.toSpliced(at, 0, Array(wide).fill('')));
  const addColumn = (at: number): void => change(rows.map((cells) => cells.toSpliced(at, 0, '')));
  return [
    { label: 'Add Row Above', onSelect: () => addRow(row) },
    { label: 'Add Row Below', onSelect: () => addRow(row + 1) },
    { label: 'Add Column Before', onSelect: () => addColumn(column) },
    { label: 'Add Column After', onSelect: () => addColumn(column + 1) },
    'separator',
    {
      label: 'Delete Row',
      disabled: rows.length < 2,
      onSelect: () => change(rows.toSpliced(row, 1)),
    },
    {
      label: 'Delete Column',
      disabled: wide < 2,
      onSelect: () => change(rows.map((cells) => cells.toSpliced(column, 1))),
    },
    { label: 'Delete Table', destructive: true, onSelect: remove },
  ];
}

const canFocus = (value: unknown): value is { focus: () => void } =>
  typeof value === 'object' &&
  value !== null &&
  'focus' in value &&
  typeof value.focus === 'function';

/** Cells that are written in like any field. Tab goes on to the next one, and adds a row last. */
export function Table({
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
  readonly onRows: (rows: Rows, typing: boolean) => void;
  readonly onRemove: () => void;
  /** Out of the table, to the line before or after it. */
  readonly onLeave: (by: -1 | 1) => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const { rows } = block;
  const cells = React.useRef(new Map<string, unknown>());
  const wanted = React.useRef<string | null>(null);
  const [last, setLast] = React.useState<readonly [number, number]>([0, 0]);
  const wide = rows[0]?.length ?? 1;
  const focus = (row: number, column: number): boolean => {
    const cell = cells.current.get(`${row}:${column}`);
    if (!canFocus(cell)) return false;
    cell.focus();
    return true;
  };
  React.useEffect(() => {
    if (wanted.current === null) return;
    const [row = 0, column = 0] = wanted.current.split(':').map(Number);
    wanted.current = null;
    focus(row, column);
  }, [rows]);
  const tab = (row: number, column: number, by: -1 | 1): void => {
    const next = row * wide + column + by;
    if (next < 0) onLeave(-1);
    else if (next < rows.length * wide) focus(Math.floor(next / wide), next % wide);
    else {
      wanted.current = `${rows.length}:0`;
      onRows([...rows, Array(wide).fill('')], false);
    }
  };
  const line = colorToken('textPrimary', 0.18);
  return (
    <Box
      dataKind="notes-table"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          width: pct(100),
          padding: insets(6, 0),
        },
      }}
    >
      <Box
        role="table"
        ariaLabel={t('Table of {rows} rows and {columns} columns', {
          rows: rows.length,
          columns: wide,
        })}
        style={{
          layout: { flexGrow: 1, minWidth: px(0), overflow: 'hidden' },
          corners: corners(6, 'round'),
          border: { width: 1, style: 'solid', color: chosen ? ACCENT : line },
        }}
      >
        {rows.map((row, y) => (
          <Box
            key={y}
            role="row"
            style={{ layout: { display: 'flex', direction: 'row', width: pct(100) } }}
          >
            {row.map((text, x) => (
              <Box
                key={x}
                role="cell"
                style={{
                  layout: { flexGrow: 1, width: px(0), minWidth: px(0) },
                  border: {
                    width: 0,
                    style: 'solid',
                    color: line,
                    sides: {
                      ...(y > 0 ? { top: { width: 1, color: line } } : {}),
                      ...(x > 0 ? { left: { width: 1, color: line } } : {}),
                    },
                  },
                }}
              >
                <TextInput
                  inputRef={(node: unknown) => void cells.current.set(`${y}:${x}`, node)}
                  ariaLabel={t('Row {y}, column {x}', { y: y + 1, x: x + 1 })}
                  value={text}
                  readOnly={readOnly}
                  onFocus={() => setLast([y, x])}
                  onChange={(next) => {
                    if (next === text) return;
                    onRows(rows.with(y, row.with(x, next)), true);
                  }}
                  onKeyDown={(event) => {
                    const { key } = event;
                    if (key === 'Tab') tab(y, x, event.shiftKey ? -1 : 1);
                    else if (key === 'ArrowUp') {
                      if (!focus(y - 1, x)) onLeave(-1);
                    } else if (key === 'ArrowDown' || key === 'Enter') {
                      if (!focus(y + 1, x)) onLeave(1);
                    } else return;
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  style={{
                    layout: { width: pct(100), height: px(size * 2.1), padding: insets(0, 8) },
                    material: new SolidMaterial(CLEAR),
                    border: { width: 0, style: 'none', color: CLEAR },
                    corners: corners(0),
                    typography: { size, color: colorToken('textPrimary') },
                  }}
                />
              </Box>
            ))}
          </Box>
        ))}
      </Box>
      {!readOnly && (
        <ActionMenu
          aria-label={t('Rows and Columns')}
          items={localizeMenu(
            tableMenu(
              rows,
              [Math.min(last[0], rows.length - 1), Math.min(last[1], wide - 1)],
              (next) => onRows(next, false),
              onRemove,
            ),
            localize,
          )}
        />
      )}
    </Box>
  );
}
