/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostBounds, HostKeyEvent } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { ActionMenu, Box, Glass, Text, useKgxUi, type MenuEntry } from '@kgx/ui';
import { useDockGlass } from '../glass.js';
import { NodeMap } from '../parts.js';
import { DOCK, rowWidth, type DockSlot } from './geometry.js';
import { DockMotion } from './motion.js';
import { DockPlates, glassPlates } from './plates.js';
import { nudged, stepTile, useDockPointer } from './pointer.js';
import { Tile, type DockItem } from './tile.js';

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface DockProps {
  readonly items: readonly DockItem[];
  readonly 'aria-label'?: string;
  /** The side of a tile at rest, in points. */
  readonly tile?: number;
  /** How many times larger a tile is under the pointer; 1 turns it off. */
  readonly magnification?: number;
  /** How frosted the glass is, from 0 to 1. */
  readonly strength?: number;
  /** Leaves the edge of the screen free until the pointer or the keyboard comes to it. */
  readonly autoHide?: boolean;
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
}

const HIDE_AFTER_MS = 350;

function Label({ text }: { readonly text: string }): React.ReactElement {
  return (
    <Glass
      radiusPx={11}
      paddingPx={0}
      style={{
        layout: { padding: insets(4, 11), flexShrink: 0 },
        shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.14) }],
      }}
    >
      <Text
        size={13}
        weight={500}
        style={{ typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') } }}
      >
        {text}
      </Text>
    </Glass>
  );
}

/** Shows the dock while something holds it, and hides it a moment after the last one lets go. */
function useReveal(autoHide: boolean, held: boolean) {
  const [near, setNear] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = (): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => stop, []);
  return {
    shown: !autoHide || near || held,
    come: () => {
      stop();
      setNear(true);
    },
    leave: () => {
      stop();
      timer.current = setTimeout(() => setNear(false), HIDE_AFTER_MS);
    },
  };
}

/** The dock: programs, minimised windows and what else a shell puts at the edge of the screen. */
export function Dock({
  items: given,
  'aria-label': ariaLabel = 'Dock',
  tile = DOCK.tile,
  magnification = 1.6,
  strength,
  autoHide = false,
  style,
  onActivate,
  menu,
  onReorder,
  onRemove,
  target = null,
  tileAt,
}: DockProps): React.ReactElement {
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
  const [focused, setFocused] = React.useState<string | null>(null);
  const [current, setCurrent] = React.useState<string | null>(null);

  const slotOf = ({ id, kind }: DockItem): DockSlot =>
    kind === 'separator' ? { id, width: DOCK.separator * part, fixed: true } : { id, width: tile };
  const pointer = useDockPointer({
    items: given,
    slots: given.map(slotOf),
    gap,
    paddingX,
    tile,
    motion,
    onReorder,
    onRemove,
  });
  const items = pointer.order
    ? pointer.order.flatMap((id) => given.find((item) => item.id === id) ?? [])
    : given;
  const slots = items.map(slotOf);
  const full = rowWidth(slots, gap);
  const plates = glassPlates(items, slots, gap, paddingX, target, pointer.pressed);
  const publishPlates = plates.size > 0 && contentHost.nativeInteractiveStates === true;
  // Placing the tiles again costs nothing when none of them has moved.
  React.useLayoutEffect(() =>
    motion.update({ slots, tile, gap, paddingX, max, drawn, publishPlates }),
  );
  React.useEffect(() => () => motion.dispose(), [motion]);

  const ids = items.filter(({ kind }) => kind !== 'separator').map(({ id }) => id);
  const stop = current !== null && ids.includes(current) ? current : ids[0];
  const { carried } = pointer;
  const reveal = useReveal(autoHide, focused !== null || opened !== null || carried !== null);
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
    return here && at && reveal.shown ? pointer.under(x - at.x - paddingX) : null;
  };
  const latest = React.useRef(find);
  React.useLayoutEffect(() => {
    latest.current = find;
  });
  React.useEffect(() => tileAt?.((at) => latest.current(at)), [tileAt]);

  const open = (id: string): void => {
    if (!menu || menu(id).length === 0) return;
    motion.rest();
    setOpened(id);
  };
  const keys = (id: string) => (event: HostKeyEvent) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (event.altKey && step !== 0) {
      const next = nudged(items, id, step);
      if (next && onReorder) {
        event.preventDefault();
        onReorder(next);
      }
      return;
    }
    if (
      event.key === 'ArrowUp' ||
      event.key === 'ContextMenu' ||
      (event.shiftKey && event.key === 'F10')
    ) {
      event.preventDefault();
      open(id);
      return;
    }
    const next = stepTile(ids, id, event);
    if (next === undefined) return;
    event.preventDefault();
    setCurrent(next);
    nodes.focus(next);
  };

  let start = paddingX;
  return (
    <Box
      dataKind="dock"
      onPointerEnter={reveal.come}
      onPointerLeave={reveal.leave}
      onBoundsChange={asked ? measure : undefined}
      style={{
        layout: {
          position: 'relative',
          height: px(height),
          width: px(full + paddingX * 2),
          flexShrink: 0,
        },
        ...style,
      }}
    >
      <Box
        role="toolbar"
        ariaLabel={ariaLabel}
        motion={{
          initial: false,
          animate: { y: reveal.shown ? 0 : height + 12, opacity: reveal.shown || !still ? 1 : 0 },
          durationMs: still ? 0 : 260,
          ease: [0.3, 0, 0.1, 1],
        }}
        {...pointer.handlers}
        style={{
          layout: { position: 'relative', height: px(height), width: px(full + paddingX * 2) },
        }}
      >
        <Box
          motionLayer={{ x: 0, width: full + paddingX * 2 }}
          motionLayerRef={motion.layer('tray')}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(0) },
              height: px(height),
            },
          }}
        >
          <Glass
            paddingPx={0}
            radiusPx={DOCK.radius * part}
            style={{
              layout: { height: px(height) },
              ...(glass ? { material: glass } : {}),
              shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.1) }],
            }}
          />
        </Box>
        {plates.size > 0 && (
          <DockPlates plates={plates} tile={tile} drawn={drawn} top={top} motion={motion} />
        )}
        {items.map((item) => {
          const slot = slotOf(item);
          const left = start;
          start += slot.width + gap;
          if (slot.fixed) {
            const sepH = tile * 0.76 * drawn;
            return (
              <Box
                key={item.id}
                role="separator"
                motionLayer={{ x: 0, y: 0, scale: 1 / drawn }}
                motionLayerRef={motion.layer(item.id)}
                style={{
                  layout: {
                    position: 'absolute',
                    // Placed like a tile, so that the same scale puts it at its own size.
                    inset: {
                      left: px(left + (slot.width - drawn) / 2),
                      top: px(top + (tile - sepH) / 2),
                    },
                    width: px(drawn),
                    height: px(sepH),
                  },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(colorToken('textPrimary', 0.24)),
                }}
              />
            );
          }
          return (
            <React.Fragment key={item.id}>
              <Tile
                item={item}
                shared={plates.get(item.id)?.icon}
                tile={tile}
                max={drawn}
                left={left}
                top={top}
                tabIndex={item.id === stop ? 0 : -1}
                menuOpen={opened === item.id}
                target={target === item.id}
                hasMenu={menu !== undefined}
                still={still}
                layerRef={motion.layer(item.id)}
                nodeRef={nodes.ref(item.id)}
                onActivate={() => {
                  if (!pointer.swallowed()) onActivate(item.id);
                }}
                onMenu={() => open(item.id)}
                onKeyDown={keys(item.id)}
                onFocus={() => {
                  setCurrent(item.id);
                  // A press by the pointer needs no name that stays when the pointer has gone.
                  if (motion.readHover() === null) setFocused(item.id);
                }}
                onBlur={() => setFocused(null)}
              />
              {item.running && item.kind !== 'window' && (
                <Box
                  ariaHidden
                  dataKind="dock-dot"
                  motionLayer={{ x: 0, opacity: 1 }}
                  motionLayerRef={motion.layer(`dot:${item.id}`)}
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(left + tile / 2 - 2 * part), bottom: px(5 * part) },
                      width: px(4 * part),
                      height: px(4 * part),
                    },
                    corners: corners(999, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.8)),
                    pointerEvents: 'none',
                  }}
                />
              )}
              {opened === item.id && menu && (
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(left), top: px(-6) },
                      width: px(tile),
                      height: px(height),
                    },
                  }}
                >
                  <ActionMenu
                    open
                    align="start"
                    aria-label={item.label}
                    items={menu(item.id)}
                    trigger={<Box style={{ layout: { width: px(tile), height: px(height) } }} />}
                    onOpenChange={(next) => {
                      if (next) return;
                      setOpened(null);
                      nodes.focus(item.id);
                    }}
                  />
                </Box>
              )}
            </React.Fragment>
          );
        })}
        <Caption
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

/** Only the caption subscribes to hover. Keep its glass mounted between neighbouring tiles. */
function Caption({
  motion,
  items,
  slots,
  gap,
  paddingX,
  height,
  target,
  focused,
  opened,
  carried,
}: {
  readonly motion: DockMotion;
  readonly items: readonly DockItem[];
  readonly slots: readonly DockSlot[];
  readonly gap: number;
  readonly paddingX: number;
  readonly height: number;
  readonly target: string | null;
  readonly focused: string | null;
  readonly opened: string | null;
  readonly carried: ReturnType<typeof useDockPointer>['carried'];
}): React.ReactElement | null {
  const hovered = React.useSyncExternalStore(
    motion.subscribeHover,
    motion.readHover,
    motion.readHover,
  );
  const named = carried?.out
    ? carried.id
    : (target ?? (opened === null && carried === null ? (hovered ?? focused) : null));
  if (named === null) return null;
  let left = paddingX;
  for (const [index, slot] of slots.entries()) {
    const item = items[index];
    if (item && !slot.fixed && item.id === named) {
      return (
        <Box
          ariaHidden
          dataKind="dock-label"
          motionLayer={{ x: 0, y: 0 }}
          motionLayerRef={motion.layer(`label:${item.id}`)}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(left + slot.width / 2 - 160), bottom: px(height + 6) },
              width: px(320),
              display: 'flex',
              direction: 'row',
              justifyContent: 'center',
            },
            pointerEvents: 'none',
          }}
        >
          <Label text={carried ? 'Remove' : item.label} />
        </Box>
      );
    }
    left += slot.width + gap;
  }
  return null;
}
