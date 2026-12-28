/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Text, type MenuEntry } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { Rule } from './rule.js';
import { NAME, type Column } from '../model/columns.js';
import type { Sort } from '../model/rows.js';

export const HEAD = 26;
const GRIP = 9;

/** The edge between two columns, which is dragged to make the left one wider. */
function Grip({
  width,
  onWidth,
}: {
  readonly width: number;
  readonly onWidth: (width: number) => void;
}) {
  const held = React.useRef<{ readonly x: number; readonly width: number }>(undefined);
  const end = (): void => {
    held.current = undefined;
  };
  return (
    <Box
      dataKind="monitor-grip"
      onPointerDownEvent={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation?.();
        event.setPointerCapture();
        held.current = { x: event.clientX, width };
      }}
      onPointerMoveEvent={(event) => {
        const { current } = held;
        if (current) onWidth(current.width + event.clientX - current.x);
      }}
      onPointerUpEvent={(event) => {
        end();
        event.releasePointerCapture();
      }}
      onPointerCancel={end}
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), right: px(0) },
          width: px(GRIP),
          height: px(HEAD),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'end',
        },
        cursor: 'ew-resize',
      }}
    >
      <Box
        style={{
          layout: { width: px(1), height: px(14) },
          material: new SolidMaterial(colorToken('separator')),
        }}
      />
    </Box>
  );
}

/** The names of the columns. A press sorts by one, and its other button chooses which there are. */
export function Head({
  columns,
  widths,
  sort,
  menu,
  onSort,
  onWidth,
}: {
  readonly columns: readonly Column[];
  readonly widths: Readonly<Record<string, number>>;
  readonly sort: Sort;
  readonly menu: readonly MenuEntry[];
  readonly onSort: (column: string) => void;
  readonly onWidth: (column: string, width: number) => void;
}): React.ReactElement {
  const t = useTranslation();
  const all: readonly { id: string; label: Message; width: number; left: boolean }[] = [
    { id: NAME, label: 'Process Name', width: widths[NAME] ?? 0, left: true },
    ...columns.map(({ id, label, width, left }) => ({
      id,
      label,
      width: widths[id] ?? width,
      left: left === true,
    })),
  ];
  return (
    <ContextMenu aria-label={t('Columns')} items={menu}>
      <Box
        role="row"
        dataKind="monitor-head"
        style={{
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'row',
            width: pct(100),
            height: px(HEAD),
          },
        }}
      >
        {all.map(({ id, label, width, left }) => (
          <Box
            key={id}
            role="columnheader"
            ariaLabel={t(label)}
            onPointerDownEvent={(event) => {
              if (event.button === 0) onSort(id);
            }}
            style={{
              layout: {
                position: 'relative',
                width: px(width),
                height: px(HEAD),
                padding: insets(0, 8),
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                justifyContent: left ? 'start' : 'end',
                gap: px(3),
                flexShrink: 0,
                overflow: 'hidden',
              },
            }}
          >
            <Text
              size={11}
              weight={sort.column === id ? 600 : 500}
              tone={sort.column === id ? 'primary' : 'secondary'}
              style={{ typography: { truncate: true } }}
            >
              {t(label)}
            </Text>
            {sort.column === id && (
              <KgxIcon
                name={sort.down ? 'chevron-down' : 'chevron-up'}
                size={10}
                color={colorToken('textSecondary')}
              />
            )}
            <Grip width={width} onWidth={(next) => onWidth(id, next)} />
          </Box>
        ))}
        <Rule at="bottom" />
      </Box>
    </ContextMenu>
  );
}
