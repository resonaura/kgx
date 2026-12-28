/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { AppIcon, type ShellIcon } from '@kgx/shell';
import { Box, ContextMenu, KgxIcon, ScrollView, Text, type MenuEntry } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { NAME, NAME_WIDTH, type Column } from '../model/columns.js';
import type { Row } from '../model/derive.js';
import type { ShownRow, Sort } from '../model/rows.js';
import { Head, HEAD } from './head.js';
import { useFormats, useProcessName } from './words.js';

const LINE = 24;
const STEP = 14;
const ARROW = 16;
const EXTRA = 6;
const DOUBLE_MS = 500;

const topOfScroll = (node: unknown): number =>
  typeof node === 'object' &&
  node !== null &&
  'scrollTop' in node &&
  typeof node.scrollTop === 'number'
    ? node.scrollTop
    : 0;

/** Which lines are in sight, with a few around them so that none is missing while it scrolls. */
export function linesInSight(top: number, height: number, count: number) {
  const from = Math.max(0, Math.floor(top / LINE) - EXTRA);
  return { from, to: Math.min(count, Math.ceil((top + height) / LINE) + EXTRA) };
}

const Line = React.memo(function Line({
  shown: { row, depth, open },
  index,
  chosen,
  columns,
  widths,
  tree,
  icon,
  menu,
  onMenu,
}: {
  readonly shown: ShownRow;
  readonly index: number;
  readonly chosen: boolean;
  readonly columns: readonly Column[];
  readonly widths: Readonly<Record<string, number>>;
  readonly tree: boolean;
  readonly icon?: ShellIcon | undefined;
  readonly menu: readonly MenuEntry[];
  readonly onMenu: (pid: number) => void;
}) {
  const t = useTranslation();
  const formats = useFormats();
  const name = useProcessName();
  const yes = (on: boolean): string => t(on ? 'Yes' : 'No');
  const ink = colorToken(chosen ? 'accentForeground' : row.responding ? 'textPrimary' : 'critical');
  const label = name(row);
  return (
    <ContextMenu
      aria-label={label}
      items={menu}
      onOpenChange={(opens) => {
        if (opens) onMenu(row.pid);
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(index * LINE), left: px(0) },
          width: pct(100),
          height: px(LINE),
        },
      }}
    >
      <Box
        role="row"
        ariaSelected={chosen}
        ariaLabel={`${label}, ${row.pid}`}
        dataKind="monitor-row"
        style={{
          layout: {
            width: pct(100),
            height: px(LINE),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
          },
          ...(chosen
            ? { material: new SolidMaterial(colorToken('accent')), corners: corners(5) }
            : index % 2 === 1
              ? {
                  material: new SolidMaterial(colorToken('textPrimary', 0.035)),
                  corners: corners(5),
                }
              : {}),
        }}
      >
        <Box
          style={{
            layout: {
              width: px(widths[NAME] ?? NAME_WIDTH),
              padding: insets(0, 8, 0, 8 + depth * STEP),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              flexShrink: 0,
              overflow: 'hidden',
            },
          }}
        >
          {tree && (
            <Box style={{ layout: { width: px(ARROW - 6), flexShrink: 0 } }}>
              {open !== null && (
                <KgxIcon name={open ? 'chevron-down' : 'chevron-right'} size={11} color={ink} />
              )}
            </Box>
          )}
          <Box style={{ layout: { width: px(16), height: px(16), flexShrink: 0 } }}>
            {row.app !== undefined && <AppIcon icon={icon} name={row.name} size={16} />}
          </Box>
          <Text size={12} style={{ typography: { truncate: true, color: ink } }}>
            {label}
          </Text>
        </Box>
        {columns.map((column) => (
          <Box
            key={column.id}
            style={{
              layout: {
                width: px(widths[column.id] ?? column.width),
                padding: insets(0, 8),
                flexShrink: 0,
                overflow: 'hidden',
              },
            }}
          >
            <Text
              size={12}
              style={{
                typography: {
                  truncate: true,
                  tabularNums: true,
                  align: column.left ? 'left' : 'right',
                  color: ink,
                },
              }}
            >
              {column.text(row, formats, yes)}
            </Text>
          </Box>
        ))}
      </Box>
    </ContextMenu>
  );
});

export interface TableProps {
  readonly rows: readonly ShownRow[];
  readonly columns: readonly Column[];
  /** The widths of this tab by the columns of it. */
  readonly widths: Readonly<Record<string, number>>;
  readonly sort: Sort;
  readonly tree: boolean;
  readonly chosen: ReadonlySet<number>;
  readonly width: number;
  readonly height: number;
  readonly menu: readonly MenuEntry[];
  readonly headMenu: readonly MenuEntry[];
  readonly iconOf: (app: string) => ShellIcon | undefined;
  /** The process that the keyboard went to, which has to be in sight. */
  readonly focus: number | null;
  readonly onSort: (column: string) => void;
  readonly onWidth: (column: string, width: number) => void;
  readonly onChoose: (pid: number, how: 'one' | 'range' | 'toggle') => void;
  readonly onFold: (pid: number) => void;
  readonly onOpen: (row: Row) => void;
}

/** The processes. Only the lines in sight are there, however many processes run. */
export function ProcessTable(props: TableProps): React.ReactElement {
  const { rows, columns, sort, tree, chosen, height, menu, iconOf, focus } = props;
  const t = useTranslation();
  const scroll = React.useRef<unknown>(null);
  const [top, setTop] = React.useState(0);
  const last = React.useRef({ pid: -1, at: 0 });
  const rest = columns.reduce((sum, one) => sum + (props.widths[one.id] ?? one.width), 0);
  const name = Math.max(props.widths[NAME] ?? NAME_WIDTH, props.width - rest);
  const widths = React.useMemo(() => ({ ...props.widths, [NAME]: name }), [props.widths, name]);
  const body = Math.max(LINE, height - HEAD);
  const { from, to } = linesInSight(top, body, rows.length);

  const place = rows.findIndex(({ row }) => row.pid === focus);
  const placed = React.useRef(place);
  placed.current = place;
  React.useEffect(() => {
    const node = scroll.current;
    const at = placed.current * LINE;
    if (focus === null || at < 0 || typeof node !== 'object' || node === null) return;
    if (!('scrollTop' in node)) return;
    const now = topOfScroll(node);
    if (at < now) node.scrollTop = at;
    else if (at + LINE > now + body) node.scrollTop = at + LINE - body;
  }, [focus, body]);

  // A menu is about all that is chosen, if the line that it opens on is among that.
  const menuOn = (pid: number): void => {
    if (!chosen.has(pid)) props.onChoose(pid, 'one');
  };
  // The press brings this window to the front, so what it opens has to wait until it is over.
  const opens = React.useRef<Row>(undefined);
  const press = (event: HostSurfacePointerEvent): void => {
    const shown = rows[Math.floor((event.clientY - event.rect.top) / LINE)];
    if (!shown) return;
    const { row, depth, open } = shown;
    if (event.button !== 0) return;
    const arrow = event.clientX - event.rect.left - 8 - depth * STEP;
    if (tree && open !== null && arrow >= -2 && arrow <= ARROW) {
      props.onFold(row.pid);
      return;
    }
    const now = Date.now();
    const again = last.current.pid === row.pid && now - last.current.at < DOUBLE_MS;
    last.current = { pid: again ? -1 : row.pid, at: now };
    if (again) opens.current = row;
    else {
      props.onChoose(
        row.pid,
        event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'one',
      );
    }
  };

  return (
    <Box
      style={{
        layout: { width: px(props.width), height: px(height), overflowX: 'auto', flexShrink: 0 },
      }}
    >
      <Box
        role="grid"
        ariaLabel={t('Processes')}
        dataKind="monitor-table"
        style={{ layout: { width: px(name + rest), height: px(height) } }}
      >
        <Head
          columns={columns}
          widths={widths}
          sort={sort}
          menu={props.headMenu}
          onSort={props.onSort}
          onWidth={props.onWidth}
        />
        <ScrollView
          scrollRef={scroll}
          onScroll={() => setTop(Math.floor(topOfScroll(scroll.current) / LINE) * LINE)}
          style={{ layout: { width: pct(100), height: px(body) } }}
        >
          <Box
            onPointerDownEvent={press}
            onPointerUpEvent={() => {
              const { current } = opens;
              opens.current = undefined;
              if (current) props.onOpen(current);
            }}
            style={{
              layout: {
                position: 'relative',
                width: pct(100),
                height: px(Math.max(rows.length * LINE, body)),
              },
            }}
          >
            {rows.slice(from, to).map((shown, index) => (
              <Line
                key={shown.row.pid}
                shown={shown}
                index={from + index}
                chosen={chosen.has(shown.row.pid)}
                columns={columns}
                widths={widths}
                tree={tree}
                menu={menu}
                onMenu={menuOn}
                icon={shown.row.app === undefined ? undefined : iconOf(shown.row.app)}
              />
            ))}
          </Box>
        </ScrollView>
      </Box>
    </Box>
  );
}
