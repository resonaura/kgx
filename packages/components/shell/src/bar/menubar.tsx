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
import {
  ActionMenu,
  Box,
  Glass,
  KgxPopover,
  Pressable,
  Row,
  SkinRim,
  Text,
  useKgxUi,
  useMenuSurfaceStyle,
  type MenuEntry,
} from '@kgx/ui';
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

export interface MenuBarOpenOptions {
  /** True when opened while holding Option (Alt) to show extended diagnostics. */
  readonly alt?: boolean;
}

export interface BarStatus {
  readonly id: string;
  readonly label: string;
  readonly symbol?: React.ReactNode;
  /** Shows below the item while it is open. */
  readonly panel?: React.ReactNode;
  /** Floating borderless panel (Control Center / Notification Center over VariableBlur halo). */
  readonly floating?: boolean;
  /** A menu in place of a panel. */
  readonly items?: readonly MenuEntry[];
  /** For an item that opens something of its own, such as Spotlight. */
  readonly onActivate?: () => void;
  /** Called instead of opening the panel when activated while holding Option (Alt). */
  readonly onOptionActivate?: () => void;
}

export interface MenuBarProps {
  readonly menus: readonly BarMenu[];
  readonly status: readonly BarStatus[];
  /** The menu or panel that is open. */
  readonly open: string | null;
  readonly onOpenChange: (id: string | null, options?: MenuBarOpenOptions) => void;
  /** A bar without a surface lies on the wallpaper; one with it covers a window. */
  readonly surface?: 'none' | 'glass' | 'solid';
  readonly 'aria-label'?: string;
  readonly style?: UiStyleSpec;
}

const prevented = (event: object): boolean =>
  'defaultPrevented' in event && event.defaultPrevented === true;

/** Uses the same spring, anchor-origin scale, opacity, and optical motion blur as `ActionMenu`. */
function StatusPanelPopover({
  open,
  onOpenChange,
  trigger,
  panel,
  floating = false,
}: {
  readonly open: boolean;
  readonly onOpenChange: (next: boolean) => void;
  readonly trigger: React.ReactElement;
  readonly panel: React.ReactNode;
  readonly floating?: boolean;
}): React.ReactElement {
  const ctx = useKgxUi();
  const { shown, surfaceStyle, skin, retro, radius } = useMenuSurfaceStyle(
    open,
    0.78,
    PANEL.radius,
  );
  // Keep the last non-null panel mounted while the exit spring plays out.
  const lastPanelRef = React.useRef<React.ReactNode>(panel);
  if (open && panel !== null && panel !== undefined) lastPanelRef.current = panel;
  const shownPanel = open ? panel : lastPanelRef.current;

  const popoverStyle: UiStyleSpec = floating
    ? {
        layout: { position: 'relative', overflow: 'visible', padding: insets(0) },
        material: new SolidMaterial(transparentColor),
        border: { width: 0, style: 'none', color: transparentColor },
        shadows: [],
        opacity: surfaceStyle.opacity,
        transform: surfaceStyle.transform,
        ...(surfaceStyle.blur !== undefined ? { blur: surfaceStyle.blur } : {}),
        pointerEvents: surfaceStyle.pointerEvents,
      }
    : surfaceStyle;

  return (
    <KgxPopover
      viewportLayer
      viewportEdge={floating ? 'end' : undefined}
      bare={floating}
      open={shown}
      closing={!open}
      placement="bottom"
      align="end"
      onOpenChange={onOpenChange}
      trigger={trigger}
      style={popoverStyle}
    >
      <Box style={{ layout: { position: 'relative' } }}>
        {shownPanel}
        {!floating && !retro && !ctx.viewport.reducedTransparency && (
          <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
        )}
      </Box>
    </KgxPopover>
  );
}

/** The bar at the top of the screen: menus of the program at the start, the system's at the end. */
export const MenuBar = React.memo(function MenuBar({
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
  const altRef = React.useRef(false);
  const ids = [...menus, ...status].map(({ id }) => id);
  const stop = current !== null && ids.includes(current) ? current : ids[0];
  const walking = menus.some(({ id }) => id === open);

  const toggle = (id: string, next: boolean, alt = false): void => {
    if (next) onOpenChange(id, alt ? { alt: true } : undefined);
    else if (open === id) onOpenChange(null);
  };
  const consumeAlt = (): boolean => {
    const alt = altRef.current;
    altRef.current = false;
    return alt;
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
      onPress={(event) => {
        if (event.detail > 0 || event.altKey) altRef.current = event.altKey === true;
      }}
      onActivate={activate}
      onPointerEnter={enter}
      onFocus={() => setCurrent(id)}
      onKeyDown={(event) => {
        altRef.current = event.altKey === true;
        if (event.key !== 'ArrowDown' || popup === undefined || open === id) return;
        event.preventDefault();
        const alt = consumeAlt();
        onOpenChange(id, alt ? { alt: true } : undefined);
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
    <Box
      key={id}
      onPointerDownEvent={(event) => {
        altRef.current = event.altKey === true;
      }}
      onKeyDown={(event) => step(id, event)}
      style={{ layout: { flexShrink: 0 } }}
    >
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
              button(entry, undefined, () => {
                const alt = consumeAlt();
                if (alt && entry.onOptionActivate) entry.onOptionActivate();
                else entry.onActivate?.();
              }),
            );
          return slot(
            entry.id,
            <StatusPanelPopover
              open={open === entry.id}
              onOpenChange={(next) => {
                altRef.current = false;
                toggle(entry.id, next);
              }}
              trigger={button(entry, 'dialog', () => {
                const alt = consumeAlt();
                if (alt && entry.onOptionActivate) {
                  if (open === entry.id) onOpenChange(null);
                  entry.onOptionActivate();
                  return;
                }
                toggle(entry.id, open !== entry.id, alt);
              })}
              panel={entry.panel}
              floating={entry.floating === true}
            />,
          );
        })}
      </Row>
    </Row>
  );
});

const LABEL_FORMATTERS = new Map<
  string,
  { readonly day: Intl.DateTimeFormat; readonly time: Intl.DateTimeFormat }
>();

/** The date and time as the bar shows them, in the language of the person. */
export function clockLabel(
  now: Date,
  locale?: string,
  options: { readonly seconds?: boolean; readonly timeZone?: string } = {},
): string {
  const { seconds = false, timeZone } = options;
  const key = `${locale ?? ''}|${seconds ? 1 : 0}|${timeZone ?? ''}`;
  let pair = LABEL_FORMATTERS.get(key);
  if (!pair) {
    pair = {
      day: new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone,
      }),
      time: new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        minute: '2-digit',
        ...(seconds ? { second: '2-digit' as const } : {}),
        timeZone,
      }),
    };
    if (LABEL_FORMATTERS.size >= 32) {
      const oldest = LABEL_FORMATTERS.keys().next().value;
      if (oldest !== undefined) LABEL_FORMATTERS.delete(oldest);
    }
    LABEL_FORMATTERS.set(key, pair);
  }
  return `${pair.day.format(now).replaceAll(',', '')}  ${pair.time.format(now)}`;
}

const LOOK_MS = 1000;

const isDocHidden = (): boolean => typeof document !== 'undefined' && Boolean(document.hidden);

class SharedClock {
  private current = new Date();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly unit: number) {}

  private readonly onVisibility = (): void => {
    if (isDocHidden()) {
      this.stopTimer();
    } else if (this.listeners.size > 0) {
      this.look();
    }
  };

  private stopTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private readonly look = (): void => {
    this.timer = undefined;
    if (this.listeners.size === 0 || isDocHidden()) return;
    const time = Date.now();
    if (Math.floor(this.current.getTime() / this.unit) !== Math.floor(time / this.unit)) {
      this.current = new Date(time);
      for (const listener of this.listeners) listener();
    }
    if (this.listeners.size > 0 && !isDocHidden()) {
      this.timer = setTimeout(this.look, LOOK_MS - (time % LOOK_MS) + 5);
    }
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    const first = this.listeners.size === 0;
    this.listeners.add(listener);
    if (first) {
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', this.onVisibility);
      }
      if (!isDocHidden()) this.look();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      this.stopTimer();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', this.onVisibility);
      }
    };
  };

  readonly snapshot = (): Date => {
    const time = Date.now();
    if (Math.floor(this.current.getTime() / this.unit) !== Math.floor(time / this.unit)) {
      this.current = new Date(time);
    }
    return this.current;
  };
}

const minuteClock = new SharedClock(60_000);
const secondClock = new SharedClock(1_000);

/**
 * The time, told again at the turn of each minute or second. Backed by a single shared timer
 * across all subscribers (paused while the document is hidden).
 */
export function useClock(seconds = false): Date {
  const source = seconds ? secondClock : minuteClock;
  return React.useSyncExternalStore(source.subscribe, source.snapshot, source.snapshot);
}
