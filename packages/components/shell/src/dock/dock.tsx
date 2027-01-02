/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostBounds, HostKeyEvent } from '@kgx/host';
import { pct, px, rgba, type UiStyleSpec } from '@kgx/ir';
import { Box, Glass, useKgxUi, type MenuEntry, useSay } from '@kgx/ui';
import { useDockGlass } from '../glass.js';
import { NodeMap } from '../parts.js';
import { Caption } from './caption.js';
import {
  boxAt,
  DOCK,
  DOCK_KEYS,
  rowWidth,
  turned,
  type DockSide,
  type DockSlot,
} from './geometry.js';
import { buildDockMenuAnchor, DockMenu, type DockMenuAnchor } from './menu.js';
import { DockMotion, type DockWatchPlace } from './motion.js';
import { DockPlates, glassPlates } from './plates.js';
import { nudged, stepTile, useDockPointer, useSeparatorResize } from './pointer.js';
import { DockEdgeTrigger, useDockReveal } from './reveal.js';
import { RunningDot, Separator } from './slots.js';
import { Tile, type DockItem } from './tile.js';

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface DockProps {
  readonly items: readonly DockItem[];
  readonly 'aria-label'?: string;
  /** The edge of the screen it is at. */
  readonly side?: DockSide;
  /** The side of a tile at rest, in points. */
  readonly tile?: number;
  /** How many times larger a tile is under the pointer; 1 turns it off. */
  readonly magnification?: number;
  /** How frosted the glass is, from 0 to 1. */
  readonly strength?: number;
  /** Leaves the edge of the screen free until the pointer or the keyboard comes to it. */
  readonly autoHide?: boolean;
  /** Gap in points between the dock's resting outer edge and the physical screen edge. */
  readonly edgeInset?: number;
  /** Length of the screen-edge reveal hotzone when `autoHide` is enabled. */
  readonly edgeWidth?: number;
  readonly style?: UiStyleSpec;
  readonly onActivate: (id: string) => void;
  /** The menu of a tile. The dock asks for it when it opens. */
  readonly menu?: (id: string) => readonly MenuEntry[];
  readonly onReorder?: (ids: readonly string[]) => void;
  /** The tile that takes what is dragged over it from elsewhere. */
  readonly target?: string | null;
  /**
   * Gets what tells the tile under a point of the page, and gives back what takes it away. It is
   * asked while something is dragged, and with `null` when that is over.
   */
  readonly tileAt?: (find: (at: Point | null) => string | null) => () => void;
  /** A tile dragged out of the dock. */
  readonly onRemove?: (id: string) => void;
  /** Receives live magnified `{ x, y, size }` offsets for a single watched tile without re-renders. */
  readonly watchPlace?: DockWatchPlace;
  /** Called while the user drags a dock separator away from the edge to resize the dock tile size. */
  readonly onTileResize?: (tile: number) => void;
  /** Inclusive `[min, max]` tile size bounds in points for separator drag resizing. */
  readonly tileRange?: readonly [number, number];
}

const DEFAULT_TILE_RANGE: readonly [number, number] = [32, 88];

/** The dock: programs, minimised windows and what else a shell puts at the edge of the screen. */
export const Dock = React.memo(function Dock(props: DockProps): React.ReactElement {
  // What moves the tiles of one side has nothing to say about those of another.
  return <DockAt key={props.side} {...props} />;
});

function DockAt({
  side = 'bottom',
  items: given,
  'aria-label': ownAriaLabel,
  tile = DOCK.tile,
  magnification = 1.6,
  strength,
  autoHide = false,
  edgeInset = 0,
  edgeWidth,
  style,
  onActivate,
  menu,
  onReorder,
  onRemove,
  watchPlace,
  onTileResize,
  tileRange = DEFAULT_TILE_RANGE,
  target = null,
  tileAt,
}: DockProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Dock');
  const { viewport, contentHost } = useKgxUi();
  const still = viewport.reducedMotion;
  const [large, setLarge] = React.useState(false);
  const max = still ? 1 : Math.max(1, magnification);
  /** How much larger than at rest the tiles are laid out. */
  const drawn = large ? max : 1;
  const part = tile / DOCK.tile;
  const gap = DOCK.gap * part;
  const paddingX = DOCK.paddingX * part;
  const height = DOCK.height * part;
  const top = height - DOCK.baseline * part - tile;

  const glass = useDockGlass(strength);
  const calm = React.useRef(still);
  React.useLayoutEffect(() => {
    calm.current = still;
  }, [still]);
  const [motion] = React.useState(() => new DockMotion(() => calm.current, setLarge));
  const [nodes] = React.useState(() => new NodeMap());
  const [opened, setOpened] = React.useState<string | null>(null);
  const openedRef = React.useRef<string | null>(null);
  openedRef.current = opened;
  const [menuAnchor, setMenuAnchor] = React.useState<DockMenuAnchor | null>(null);
  const [focused, setFocused] = React.useState<string | null>(null);
  const [current, setCurrent] = React.useState<string | null>(null);

  const slotOf = React.useCallback(
    ({ id, kind }: DockItem): DockSlot =>
      kind === 'separator'
        ? { id, width: DOCK.separator * part, fixed: true }
        : { id, width: tile },
    [part, tile],
  );
  const givenSlots = React.useMemo(() => given.map(slotOf), [given, slotOf]);
  const pointer = useDockPointer({
    side,
    items: given,
    slots: givenSlots,
    gap,
    paddingX,
    tile,
    motion,
    onReorder,
    onRemove,
  });
  const items = React.useMemo(
    () =>
      pointer.order
        ? pointer.order.flatMap((id) => given.find((item) => item.id === id) ?? [])
        : given,
    [pointer.order, given],
  );
  const slots = React.useMemo(
    () => (items === given ? givenSlots : items.map(slotOf)),
    [items, given, givenSlots, slotOf],
  );
  const full = React.useMemo(() => rowWidth(slots, gap), [slots, gap]);
  const plates = React.useMemo(
    () => glassPlates(items, slots, gap, paddingX, target, null),
    [items, slots, gap, paddingX, target],
  );
  const plateIds = React.useMemo(
    () => (plates.size > 0 && contentHost.nativeInteractiveStates === true ? new Set(plates.keys()) : undefined),
    [plates, contentHost.nativeInteractiveStates],
  );
  // Placing the tiles again only runs when geometry, magnification, or shared plates change.
  React.useLayoutEffect(() => {
    motion.update({ side, slots, tile, gap, paddingX, max, drawn, plateIds, watchPlace }, items);
  }, [motion, side, slots, tile, gap, paddingX, max, drawn, plateIds, watchPlace, items, still]);
  React.useEffect(() => () => motion.dispose(), [motion]);

  const ids = items.filter(({ kind }) => kind !== 'separator').map(({ id }) => id);
  const stop = current !== null && ids.includes(current) ? current : ids[0];
  const { carried } = pointer;
  const pointerInsideRef = React.useRef(false);
  const sepResize = useSeparatorResize({
    side,
    tile,
    tileRange,
    motion,
    pointerInsideRef,
    onTileResize,
  });
  const reveal = useDockReveal(
    autoHide,
    focused !== null || opened !== null || carried !== null || sepResize.resizing,
  );
  const hidden = autoHide && !reveal.shown;
  const openedByKeyboardRef = React.useRef(false);
  const suppressFocusLabelRef = React.useRef<{
    readonly id: string;
    readonly until: number;
  } | null>(null);
  const bounds = React.useRef<HostBounds>(undefined);
  /** The place of the dock is only measured while somebody asks. */
  const [asked, setAsked] = React.useState(false);
  const measure = React.useCallback((next: HostBounds) => {
    bounds.current = next;
  }, []);
  const inside = React.useRef(false);
  const find = (point: Point | null): string | null => {
    if (asked !== (point !== null)) setAsked(!asked);
    const at = bounds.current;
    const { x, y } = point ?? { x: Number.NaN, y: Number.NaN };
    const here =
      at !== undefined && x >= at.x && x < at.x + at.width && y >= at.y && y < at.y + at.height;
    // The hand holds something, so no pointer comes here to say it.
    if (here && !inside.current) reveal.come();
    if (!here && inside.current) reveal.leave();
    inside.current = here;
    return here && at && reveal.shown
      ? pointer.under((side === 'bottom' ? x - at.x : y - at.y) - paddingX)
      : null;
  };
  const latest = React.useRef(find);
  React.useLayoutEffect(() => {
    latest.current = find;
  });
  React.useEffect(() => tileAt?.((at) => latest.current(at)), [tileAt]);

  const open = (id: string, fromKeyboard = false): void => {
    if (!menu) return;
    const entries = menu(id);
    if (entries.length === 0) return;
    const anchor = buildDockMenuAnchor({
      side,
      height,
      id,
      items,
      slots,
      gap,
      paddingX,
      tile,
      top,
      motion,
      entries,
    });
    if (!anchor) return;
    openedByKeyboardRef.current = fromKeyboard;
    suppressFocusLabelRef.current = null;
    setFocused(null);
    motion.hover(null);
    motion.lock(true);
    setMenuAnchor(anchor);
    setOpened(id);
  };
  const closeMenu = (): void => {
    const closedId = openedRef.current;
    const restoreFocus = openedByKeyboardRef.current;
    openedByKeyboardRef.current = false;
    setOpened(null);
    setFocused(null);
    motion.hover(null);
    motion.lock(false, pointerInsideRef.current);
    if (restoreFocus && closedId !== null) {
      suppressFocusLabelRef.current = { id: closedId, until: Date.now() + 300 };
      nodes.focus(closedId);
    }
  };
  const keyAction = (id: string, event: HostKeyEvent): void => {
    const keys = DOCK_KEYS[side];
    const step = event.key === keys.before ? -1 : event.key === keys.after ? 1 : 0;
    if (event.altKey && step !== 0) {
      const next = nudged(items, id, step);
      if (next && onReorder) {
        event.preventDefault();
        onReorder(next);
      }
      return;
    }
    if (
      event.key === keys.menu ||
      event.key === 'ContextMenu' ||
      (event.shiftKey && event.key === 'F10')
    ) {
      event.preventDefault();
      open(id, true);
      return;
    }
    const next = stepTile(ids, id, event, side);
    if (next === undefined) return;
    event.preventDefault();
    setCurrent(next);
    nodes.focus(next);
  };
  const tileActionsRef = React.useRef({
    activate: (id: string) => {
      if (!pointer.swallowed()) onActivate(id);
    },
    menu: (id: string) => open(id, false),
    keyDown: keyAction,
  });
  tileActionsRef.current.activate = (id) => {
    if (!pointer.swallowed()) onActivate(id);
  };
  tileActionsRef.current.menu = (id) => open(id, false);
  tileActionsRef.current.keyDown = keyAction;
  const handleTileActivate = React.useCallback(
    (id: string) => tileActionsRef.current.activate(id),
    [],
  );
  const handleTileMenu = React.useCallback((id: string) => tileActionsRef.current.menu(id), []);
  const handleTileKeyDown = React.useCallback(
    (id: string, event: HostKeyEvent) => tileActionsRef.current.keyDown(id, event),
    [],
  );
  const handleTileFocus = React.useCallback(
    (id: string) => {
      setCurrent(id);
      const suppressed = suppressFocusLabelRef.current;
      if (suppressed !== null) {
        suppressFocusLabelRef.current = null;
        if (suppressed.id === id && Date.now() <= suppressed.until) return;
      }
      if (openedRef.current !== null) return;
      // A press by the pointer needs no name that stays when the pointer has gone.
      if (motion.readHover() === null) setFocused(id);
    },
    [motion],
  );
  const handleTileBlur = React.useCallback(() => setFocused(null), []);

  const handleDockEnter = React.useCallback(() => {
    pointerInsideRef.current = true;
    reveal.come();
  }, [reveal.come]);
  const handleDockLeave = React.useCallback(() => {
    pointerInsideRef.current = false;
    setFocused(null);
    motion.rest();
    reveal.leave();
  }, [motion, reveal.leave]);

  const dockWidth = full + paddingX * 2;
  const whole = boxAt(side, height, 0, 0, dockWidth, height);
  const away = turned(side, 0, height + edgeInset + 20);
  const size = { width: px(whole.width), height: px(whole.height) };
  let start = paddingX;
  return (
    <Box
      dataKind="dock"
      onPointerEnter={hidden ? undefined : handleDockEnter}
      onPointerLeave={hidden ? undefined : handleDockLeave}
      onBoundsChange={asked ? measure : undefined}
      style={{
        layout: {
          position: 'relative',
          ...size,
          flexShrink: 0,
        },
        ...style,
        ...(hidden ? { pointerEvents: 'none' as const } : {}),
      }}
    >
      <DockEdgeTrigger
        side={side}
        height={height}
        active={autoHide}
        shown={reveal.shown}
        dockWidth={dockWidth}
        edgeInset={edgeInset}
        edgeWidth={edgeWidth}
        onEnter={reveal.come}
        onLeave={reveal.leave}
      />
      <Box
        role="toolbar"
        ariaLabel={ariaLabel}
        motion={{
          initial: !still && !autoHide ? { x: away.x, y: away.y, opacity: 0 } : false,
          animate: {
            x: reveal.shown ? 0 : away.x,
            y: reveal.shown ? 0 : away.y,
            opacity: reveal.shown ? 1 : still ? 0 : 1,
          },
          durationMs: still ? 0 : 320,
          ease: [0.22, 1, 0.36, 1],
        }}
        {...pointer.handlers}
        style={{
          layout: { position: 'relative', ...size },
          ...(hidden ? { pointerEvents: 'none' as const } : {}),
        }}
      >
        <Box
          motionLayer={side === 'bottom' ? { x: 0, width: dockWidth } : { y: 0, height: dockWidth }}
          motionLayerRef={motion.layer('tray')}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(0) },
              ...(side === 'bottom' ? { height: size.height } : { width: size.width }),
            },
          }}
        >
          <Glass
            paddingPx={0}
            radiusPx={DOCK.radius * part}
            style={{
              layout:
                side === 'bottom'
                  ? { height: size.height }
                  : { width: size.width, height: pct(100) },
              ...(glass ? { material: glass } : {}),
              shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.1) }],
            }}
          />
        </Box>
        {plates.size > 0 && (
          <DockPlates
            side={side}
            height={height}
            plates={plates}
            tile={tile}
            drawn={drawn}
            top={top}
            motion={motion}
          />
        )}
        {items.map((item, index) => {
          const slot = slots[index]!;
          const left = start;
          start += slot.width + gap;
          if (slot.fixed) {
            return (
              <Separator
                key={item.id}
                side={side}
                left={left}
                width={slot.width}
                tile={tile}
                top={top}
                height={height}
                drawn={drawn}
                layerRef={motion.layer(item.id)}
                handlers={sepResize.handlers}
              />
            );
          }
          const at = boxAt(side, height, left, top, tile, tile);
          return (
            <React.Fragment key={item.id}>
              <Tile
                item={item}
                shared={plates.get(item.id)?.icon}
                tile={tile}
                max={drawn}
                left={at.left}
                top={at.top}
                tabIndex={item.id === stop ? 0 : -1}
                menuOpen={opened === item.id}
                target={target === item.id}
                hasMenu={menu !== undefined}
                layerRef={motion.layer(item.id)}
                nodeRef={nodes.ref(item.id)}
                onActivate={handleTileActivate}
                onMenu={handleTileMenu}
                onKeyDown={handleTileKeyDown}
                onFocus={handleTileFocus}
                onBlur={handleTileBlur}
              />
              {item.running && item.kind !== 'window' && (
                <RunningDot
                  side={side}
                  middle={left + tile / 2}
                  height={height}
                  part={part}
                  layerRef={motion.layer(`dot:${item.id}`)}
                />
              )}
            </React.Fragment>
          );
        })}
        <DockMenu anchor={menuAnchor} opened={opened} menu={menu} onClose={closeMenu} />
        <Caption
          side={side}
          motion={motion}
          items={items}
          slots={slots}
          gap={gap}
          paddingX={paddingX}
          height={height}
          target={target}
          focused={focused}
          opened={opened}
          carried={carried}
        />
      </Box>
    </Box>
  );
}
