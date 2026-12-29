/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, Pressable, Text, VirtualList } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { clockOf, type Line } from '../log/book.js';
import { columnMenu, lineMenu } from '../menus.js';
import { COLUMN_NAMES, LEVEL_COLORS, LEVEL_NAMES } from '../names.js';
import type { ColumnId, ConsoleSession } from '../session.js';
import { useLook } from './parts.js';

const ROW = 22;
const DOT = 22;
/** How wide each is, and how wide the table has to be for it: the message comes first. */
const WIDTHS: Readonly<Record<ColumnId, readonly [width: number, from: number]>> = {
  time: [92, 330],
  process: [118, 440],
  library: [112, 960],
  pid: [52, 800],
  subsystem: [148, 860],
  category: [88, 680],
};

const cellOf = (line: Line, id: ColumnId): string => {
  if (id === 'time') return clockOf(line.time);
  if (id === 'pid') return line.pid === undefined ? '—' : String(line.pid);
  return line[id] || '—';
};

const Cell = ({
  children,
  width,
  strong,
}: {
  readonly children: string;
  readonly width?: number;
  readonly strong?: boolean;
}): React.ReactElement => (
  <Text
    size={11.5}
    {...(strong ? {} : { tone: 'secondary' as const })}
    style={{
      layout:
        width === undefined ? { flexGrow: 1, width: px(0) } : { width: px(width), flexShrink: 0 },
      typography: { truncate: true, align: 'left', tabularNums: true },
    }}
  >
    {children}
  </Text>
);

const LineRow = React.memo(function LineRow({
  session,
  line,
  columns,
  on,
  odd,
}: {
  readonly session: ConsoleSession;
  readonly line: Line;
  readonly columns: readonly ColumnId[];
  readonly on: boolean;
  readonly odd: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const color = LEVEL_COLORS[line.level];
  const [first = ''] = line.message.split('\n', 1);
  return (
    <Pressable
      ariaLabel={`${t(LEVEL_NAMES[line.level])}, ${line.process}: ${first}`}
      ariaSelected={on}
      tabIndex={-1}
      onActivate={() => session.set({ line: on ? null : line.id, now: false })}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(ROW),
          padding: insets(0, 10, 0, 0),
        },
        corners: corners(5, 'round'),
        material: new SolidMaterial(
          on
            ? colorToken('accent', 0.32)
            : odd
              ? colorToken('textPrimary', 0.03)
              : transparentColor,
        ),
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(DOT),
            flexShrink: 0,
          },
        }}
      >
        {color && (
          <Box
            style={{
              layout: { width: px(7), height: px(7) },
              corners: corners(3.5, 'round'),
              material: new SolidMaterial(color),
            }}
          />
        )}
      </Box>
      {columns.map((id) => (
        <Cell key={id} width={WIDTHS[id][0]}>
          {cellOf(line, id)}
        </Cell>
      ))}
      <Cell strong>{first}</Cell>
    </Pressable>
  );
});

/** The messages as they come. However many there are, only those in sight are drawn. */
export function LogTable({
  session,
  width,
}: {
  readonly session: ConsoleSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const look = useLook(session);
  const { shown } = session.book;
  const shows = look.columns.filter((id) => width >= WIDTHS[id][1]).join(' ');
  // The same list as long as the same columns fit, so that rows need not be drawn anew.
  const columns = React.useMemo(
    () => look.columns.filter((id) => shows.split(' ').includes(id)),
    [look.columns, shows],
  );
  const chosen = session.line;
  const all = { layout: { width: pct(100) } } as const;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          height: px(0),
          minHeight: px(0),
        },
      }}
    >
      <ContextMenu
        aria-label={t('Columns')}
        style={all}
        items={localizeMenu(columnMenu(session), localize)}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(8),
              width: pct(100),
              height: px(26),
              padding: insets(0, 18, 0, 8 + DOT + 8),
            },
            border: {
              width: 0,
              color: colorToken('border'),
              sides: { bottom: { width: 1, color: colorToken('border') } },
            },
          }}
        >
          {columns.map((id) => (
            <Text
              key={id}
              size={11}
              weight={600}
              tone="muted"
              style={{
                layout: { width: px(WIDTHS[id][0]), flexShrink: 0 },
                typography: { truncate: true },
              }}
            >
              {t(COLUMN_NAMES[id])}
            </Text>
          ))}
          <Text size={11} weight={600} tone="muted">
            {t('logMessage')}
          </Text>
        </Box>
      </ContextMenu>
      {shown.length === 0 ? (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(6),
              flexGrow: 1,
            },
          }}
        >
          <Text size={15} weight={600} tone="secondary">
            {t(look.total > 0 ? 'Nothing Found' : 'logNoMessages')}
          </Text>
          {!look.running && (
            <Text size={12} tone="muted">
              {t('Start streaming to see what this computer says.')}
            </Text>
          )}
        </Box>
      ) : (
        <ContextMenu
          aria-label={t('logMessage')}
          disabled={!chosen}
          style={{ layout: { display: 'flex', flexGrow: 1, height: px(0), width: pct(100) } }}
          items={localizeMenu(chosen ? lineMenu(session, chosen) : [], localize)}
        >
          <VirtualList<Line>
            items={shown}
            getKey={({ id }) => String(id)}
            rowHeight={ROW}
            overscan={6}
            followEnd={look.now}
            onFollowEndChange={(now) => session.set({ now })}
            paddingTopPx={4}
            paddingBottomPx={6}
            ariaLabel={t('logMessages')}
            style={{ layout: { height: pct(100), padding: insets(0, 8) } }}
            renderItem={(line, at) => (
              <LineRow
                session={session}
                line={line}
                columns={columns}
                on={line.id === look.line}
                odd={at % 2 === 1}
              />
            )}
          />
        </ContextMenu>
      )}
    </Box>
  );
}
