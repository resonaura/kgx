/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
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
import { ActionMenu, Box, Glass, KgxPopover, Pressable, Row, Text, type MenuEntry } from '@kgx/ui';
import { NodeMap } from '../parts.js';
import { PANEL } from '../panel/rows.js';

/** Sizes of the menu bar in points, as the owner measured them. */
export const BAR = { height: 30, selection: 24, font: 13, inset: 9, edge: 8 } as const;

export interface BarMenu {
  readonly id: string;
  /** What a screen reader says, and what the bar shows without a `symbol`. */
  readonly label: string;
  /** Drawn in place of the label: the logo of the system menu. */
  readonly symbol?: React.ReactNode;
  /** The program's own menu stands out with its weight. */
  readonly strong?: boolean;
  readonly items: readonly MenuEntry[];
}

export interface BarStatus {
  readonly id: string;
  readonly label: string;
  readonly symbol?: React.ReactNode;
  /** Shows below the item while it is open. */
  readonly panel?: React.ReactNode;
  /** A menu in place of a panel. */
  readonly items?: readonly MenuEntry[];
  /** For an item that opens something of its own, such as Spotlight. */
  readonly onActivate?: () => void;
}

export interface MenuBarProps {
  readonly menus: readonly BarMenu[];
  readonly status: readonly BarStatus[];
  /** The menu or panel that is open. */
  readonly open: string | null;
  readonly onOpenChange: (id: string | null) => void;
  /** A bar without a surface lies on the wallpaper; one with it covers a window. */
  readonly surface?: 'none' | 'glass' | 'solid';
  readonly 'aria-label'?: string;
  readonly style?: UiStyleSpec;
}

const prevented = (event: object): boolean =>
  'defaultPrevented' in event && event.defaultPrevented === true;

/** The bar at the top of the screen: menus of the program at the start, the system's at the end. */
export function MenuBar({
  menus,
  status,
  open,
  onOpenChange,
  surface = 'none',
  'aria-label': ariaLabel = 'Menu Bar',
  style,
}: MenuBarProps): React.ReactElement {
  const [nodes] = React.useState(() => new NodeMap());
  const [current, setCurrent] = React.useState<string | null>(null);
  const ids = [...menus, ...status].map(({ id }) => id);
  const stop = current !== null && ids.includes(current) ? current : ids[0];
  const walking = menus.some(({ id }) => id === open);

  const toggle = (id: string, next: boolean): void => {
    if (next) onOpenChange(id);
    else if (open === id) onOpenChange(null);
  };
  const step = (from: string, event: HostKeyEvent): void => {
    if (prevented(event)) return;
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const at = ids.indexOf(from);
    const next =
      by !== 0
        ? ids[(at + by + ids.length) % ids.length]
        : open === null && event.key === 'Home'
          ? ids[0]
          : open === null && event.key === 'End'
            ? ids.at(-1)
            : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setCurrent(next);
    // An open menu goes along, as long as there is one at the next item.
    if (walking && menus.some(({ id }) => id === next)) onOpenChange(next);
    else if (walking) onOpenChange(null);
    nodes.focus(next);
  };

  const button = (
    { id, label, symbol, strong }: Pick<BarMenu, 'id' | 'label' | 'symbol' | 'strong'>,
    popup: 'menu' | 'dialog' | undefined,
    activate: () => void,
    enter?: () => void,
  ): React.ReactElement => (
    <Pressable
      pressableRef={nodes.ref(id)}
      dataKind="menubar-item"
      dataAttrs={{ 'data-bar-id': id }}
      role="menuitem"
      ariaLabel={label || undefined}
      {...(popup ? { ariaHasPopup: popup, ariaExpanded: open === id } : {})}
      tabIndex={id === stop ? 0 : -1}
      onActivate={activate}
      onPointerEnter={enter}
      onFocus={() => setCurrent(id)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' || popup === undefined || open === id) return;
        event.preventDefault();
        onOpenChange(id);
      }}
      style={{
        layout: {
          height: px(BAR.selection),
          padding: insets(0, BAR.inset),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(6),
          flexShrink: 0,
        },
        corners: corners(BAR.selection / 2, 'round'),
        material: new SolidMaterial(
          open === id ? colorToken('textPrimary', 0.16) : transparentColor,
        ),
        typography: { color: colorToken('textPrimary') },
        cursor: 'default',
        selectNone: true,
      }}
    >
      {symbol ?? (
        <Text
          size={BAR.font}
          weight={strong ? 700 : 500}
          style={{ typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') } }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );

  const slot = (id: string, children: React.ReactNode): React.ReactElement => (
    <Box key={id} onKeyDown={(event) => step(id, event)} style={{ layout: { flexShrink: 0 } }}>
      {children}
    </Box>
  );

  const menu = (
    entry: Pick<BarMenu, 'id' | 'label' | 'symbol' | 'strong' | 'items'>,
    align: 'start' | 'end',
    follow: boolean,
  ): React.ReactElement =>
    slot(
      entry.id,
      <ActionMenu
        open={open === entry.id}
        align={align}
        aria-label={entry.label}
        items={entry.items}
        onOpenChange={(next) => toggle(entry.id, next)}
        trigger={button(
          entry,
          'menu',
          () => toggle(entry.id, open !== entry.id),
          follow && walking ? () => onOpenChange(entry.id) : undefined,
        )}
      />,
    );

  return (
    <Row
      role="menubar"
      ariaLabel={ariaLabel}
      gapPx={0}
      justify="between"
      style={{
        pointerEvents: 'auto',
        ...style,
        layout: {
          width: pct(100),
          height: px(BAR.height),
          padding: insets(0, BAR.edge),
          flexShrink: 0,
          position: 'relative',
          ...style?.layout,
        },
      }}
    >
      {surface === 'solid' && (
        <Box
          ariaHidden
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            pointerEvents: 'none',
          }}
        />
      )}
      {surface === 'glass' && (
        <Glass
          ariaHidden
          paddingPx={0}
          radiusPx={0}
          style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
        />
      )}
      <Row
        gapPx={0}
        style={{ layout: { position: 'relative', minWidth: px(0), overflow: 'hidden' } }}
      >
        {menus.map((entry) => menu(entry, 'start', true))}
      </Row>
      <Row gapPx={0} style={{ layout: { position: 'relative', flexShrink: 0 } }}>
        {status.map((entry) => {
          if (entry.items) return menu({ ...entry, items: entry.items }, 'end', false);
          if (entry.panel === undefined)
            return slot(
              entry.id,
              button(entry, undefined, () => entry.onActivate?.()),
            );
          return slot(
            entry.id,
            <KgxPopover
              viewportLayer
              bare
              open={open === entry.id}
              placement="bottom"
              align="end"
              onOpenChange={(next) => toggle(entry.id, next)}
              trigger={button(entry, 'dialog', () => toggle(entry.id, open !== entry.id))}
            >
              <Glass
                paddingPx={0}
                radiusPx={PANEL.radius}
                style={{
                  shadows: [
                    { offsetX: 0, offsetY: 12, blurRadius: 40, color: colorToken('shadow') },
                  ],
                }}
              >
                {entry.panel}
              </Glass>
            </KgxPopover>,
          );
        })}
      </Row>
    </Row>
  );
}

/** The date and time as the bar shows them, in the language of the person. */
export function clockLabel(
  now: Date,
  locale?: string,
  options: { readonly seconds?: boolean; readonly timeZone?: string } = {},
): string {
  const { seconds = false, timeZone } = options;
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(now);
  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' as const } : {}),
    timeZone,
  }).format(now);
  return `${day.replaceAll(',', '')}  ${time}`;
}

const LOOK_MS = 1000;

/**
 * The time, told again at the turn of each minute or second. It looks at the clock once a second,
 * because the time may also change by a jump: after sleep, or when the person sets it.
 */
export function useClock(seconds = false): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const unit = seconds ? 1000 : 60_000;
    let timer: ReturnType<typeof setTimeout>;
    const look = (): void => {
      const time = Date.now();
      setNow((before) =>
        Math.floor(before.getTime() / unit) === Math.floor(time / unit) ? before : new Date(time),
      );
      timer = setTimeout(look, LOOK_MS - (time % LOOK_MS) + 5);
    };
    look();
    return () => clearTimeout(timer);
  }, [seconds]);
  return now;
}
