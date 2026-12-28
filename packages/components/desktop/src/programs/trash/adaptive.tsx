/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { EdgeMask, px } from '@kgx/ir';
import { AppIcon, type IconPicture } from '@kgx/shell';
import type { Rect } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import type { IconLook } from '../../core/ports.js';
import { useShell } from '../../view/context.js';
import { trashIconPicture, trashIconSrc } from './index.js';
import {
  measureTrashCoverage,
  sameTrashCoverage,
  type TrashCoverage,
  type TrashSplitCorner,
  type TrashSplitSide,
} from './overlap.js';

export interface EdgeSpec {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}

export interface TrashLayerSlice {
  readonly key: string;
  readonly tone: 'mono' | 'washed';
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly edges: EdgeSpec;
}

interface SlotState {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
  readonly edges: EdgeSpec;
}

/**
 * Stable mutable rect holder so Dock width changes (apps opening/closing/minimizing) update the
 * Trash foreground's overlap rect without changing the `IconPicture` reference in `Dock` or `Tile`.
 */
export interface TrashAnchor {
  readonly read: () => Rect;
  readonly update: (x: number, y: number, width: number, height: number) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createTrashAnchor(initial: Rect): TrashAnchor {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    update: (x, y, width, height) => {
      if (
        Math.abs(current.x - x) < 0.05 &&
        Math.abs(current.y - y) < 0.05 &&
        Math.abs(current.width - width) < 0.05 &&
        Math.abs(current.height - height) < 0.05
      ) {
        return;
      }
      current = { x, y, width, height };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const NO_EDGES: EdgeSpec = {};

function edgeMaskOf(edges: EdgeSpec): EdgeMask | undefined {
  const clean: { top?: number; right?: number; bottom?: number; left?: number } = {};
  let has = false;
  if (edges.top !== undefined && edges.top > 0.05) {
    clean.top = edges.top;
    has = true;
  }
  if (edges.right !== undefined && edges.right > 0.05) {
    clean.right = edges.right;
    has = true;
  }
  if (edges.bottom !== undefined && edges.bottom > 0.05) {
    clean.bottom = edges.bottom;
    has = true;
  }
  if (edges.left !== undefined && edges.left > 0.05) {
    clean.left = edges.left;
    has = true;
  }
  return has ? new EdgeMask(clean) : undefined;
}

const roundPx = (value: number): number => Math.round(value * 100) / 100;

/**
 * Computes feathered rectangular slices that partition `[0, size]^2` into monochrome (window-
 * covered) and wallpaper-tinted (exposed) regions with complementary `EdgeMask` ramps and zero
 * double-alpha compositing outside the feather band.
 */
export function computeTrashSplitSlices(
  coverage:
    | { readonly kind: 'edge'; readonly side: TrashSplitSide; readonly split: number }
    | {
        readonly kind: 'corner';
        readonly corner: TrashSplitCorner;
        readonly splitX: number;
        readonly splitY: number;
      },
  size: number,
): readonly TrashLayerSlice[] {
  const feather = Math.max(6, size * 0.18);

  if (coverage.kind === 'edge') {
    const cut = roundPx(coverage.split * size);
    const h = roundPx(Math.min(feather / 2, cut, size - cut));
    const band = roundPx(h * 2);
    const horizontal = coverage.side === 'left' || coverage.side === 'right';
    const firstTone = coverage.side === 'left' || coverage.side === 'top' ? 'mono' : 'washed';
    const secondTone = firstTone === 'mono' ? 'washed' : 'mono';
    if (horizontal) {
      return [
        {
          key: 'a',
          tone: firstTone,
          left: 0,
          top: 0,
          width: roundPx(cut + h),
          height: size,
          edges: { right: band },
        },
        {
          key: 'b',
          tone: secondTone,
          left: roundPx(cut - h),
          top: 0,
          width: roundPx(size - (cut - h)),
          height: size,
          edges: { left: band },
        },
      ];
    }
    return [
      {
        key: 'a',
        tone: firstTone,
        left: 0,
        top: 0,
        width: size,
        height: roundPx(cut + h),
        edges: { bottom: band },
      },
      {
        key: 'b',
        tone: secondTone,
        left: 0,
        top: roundPx(cut - h),
        width: size,
        height: roundPx(size - (cut - h)),
        edges: { top: band },
      },
    ];
  }

  const cx = roundPx(coverage.splitX * size);
  const cy = roundPx(coverage.splitY * size);
  const hx = roundPx(Math.min(feather / 2, cx, size - cx));
  const hy = roundPx(Math.min(feather / 2, cy, size - cy));
  const bx = roundPx(hx * 2);
  const by = roundPx(hy * 2);
  const onLeft = coverage.corner === 'top-left' || coverage.corner === 'bottom-left';
  const onTop = coverage.corner === 'top-left' || coverage.corner === 'top-right';

  const monoX = onLeft ? 0 : roundPx(cx - hx);
  const monoW = onLeft ? roundPx(cx + hx) : roundPx(size - (cx - hx));
  const monoY = onTop ? 0 : roundPx(cy - hy);
  const monoH = onTop ? roundPx(cy + hy) : roundPx(size - (cy - hy));
  const washSideX = onLeft ? roundPx(cx - hx) : 0;
  const washSideW = onLeft ? roundPx(size - (cx - hx)) : roundPx(cx + hx);
  const washRestY = onTop ? roundPx(cy - hy) : 0;
  const washRestH = onTop ? roundPx(size - (cy - hy)) : roundPx(cy + hy);
  const xEdgeMono: EdgeSpec = onLeft ? { right: bx } : { left: bx };
  const xEdgeWash: EdgeSpec = onLeft ? { left: bx } : { right: bx };
  const yEdgeMono: EdgeSpec = onTop ? { bottom: by } : { top: by };
  const yEdgeWash: EdgeSpec = onTop ? { top: by } : { bottom: by };

  return [
    {
      key: 'corner',
      tone: 'mono',
      left: monoX,
      top: monoY,
      width: monoW,
      height: monoH,
      edges: { ...xEdgeMono, ...yEdgeMono },
    },
    {
      key: 'side',
      tone: 'washed',
      left: washSideX,
      top: 0,
      width: washSideW,
      height: size,
      edges: xEdgeWash,
    },
    {
      key: 'rest',
      tone: 'washed',
      left: monoX,
      top: washRestY,
      width: monoW,
      height: washRestH,
      edges: { ...yEdgeWash, ...xEdgeMono },
    },
  ];
}

function hiddenSlot(size: number): SlotState {
  return { left: 0, top: 0, width: size, height: size, opacity: 0, edges: NO_EDGES };
}

function fullSlot(size: number, opacity: number): SlotState {
  return { left: 0, top: 0, width: size, height: size, opacity, edges: NO_EDGES };
}

function sliceToSlot(slice: TrashLayerSlice, size: number): SlotState {
  if (slice.width <= 0.25 || slice.height <= 0.25) return hiddenSlot(size);
  return {
    left: slice.left,
    top: slice.top,
    width: slice.width,
    height: slice.height,
    opacity: 1,
    edges: slice.edges,
  };
}

/**
 * Maps any `TrashCoverage` to 3 fixed persistent slots (`mono`, `washedA`, `washedB`).
 * Keeping all 3 slots permanently mounted with constant `src` avoids any `<img>` unmount/remount
 * or async SVG re-decode flicker when windows abruptly cross, open, close, or minimize over Trash.
 */
function resolveSlots(
  coverage: TrashCoverage,
  size: number,
): { readonly mono: SlotState; readonly washedA: SlotState; readonly washedB: SlotState } {
  const hidden = hiddenSlot(size);
  if (coverage.kind === 'wallpaper') {
    return { mono: hidden, washedA: fullSlot(size, 1), washedB: hidden };
  }
  if (coverage.kind === 'monochrome') {
    return { mono: fullSlot(size, 1), washedA: hidden, washedB: hidden };
  }
  if (coverage.kind === 'blend') {
    return {
      mono: fullSlot(size, 1 - coverage.exposure),
      washedA: fullSlot(size, coverage.exposure),
      washedB: hidden,
    };
  }
  const slices = computeTrashSplitSlices(coverage, size);
  let mono = hidden;
  let washedA = hidden;
  let washedB = hidden;
  for (const slice of slices) {
    const slot = sliceToSlot(slice, size);
    if (slice.tone === 'mono') mono = slot;
    else if (washedA === hidden) washedA = slot;
    else washedB = slot;
  }
  return { mono, washedA, washedB };
}

const StaticTrashArt = React.memo(function StaticTrashArt({
  src,
  size,
}: {
  readonly src: string;
  readonly size: number;
}): React.ReactElement {
  return <AppIcon icon={src} name="Trash" size={size} />;
});

function PersistentTrashSlot({
  kind,
  src,
  size,
  slot,
}: {
  readonly kind: string;
  readonly src: string;
  readonly size: number;
  readonly slot: SlotState;
}): React.ReactElement {
  const mask = slot.opacity > 0 ? edgeMaskOf(slot.edges) : undefined;
  return (
    <Box
      dataKind={kind}
      dataAttrs={{ 'data-active': slot.opacity > 0 ? 'true' : 'false' }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(slot.left), top: px(slot.top) },
          width: px(slot.width),
          height: px(slot.height),
          overflow: 'hidden',
        },
        opacity: slot.opacity,
        ...(mask ? { mask } : {}),
        pointerEvents: 'none',
      }}
    >
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(-slot.left), top: px(-slot.top) },
            width: px(size),
            height: px(size),
          },
        }}
      >
        <StaticTrashArt src={src} size={size} />
      </Box>
    </Box>
  );
}

/**
 * Isolated leaf subscriber for Clear Dark Trash in the Dock: listens directly to live window
 * positions and Trash anchor moves without re-rendering the Dock, Tray, or IconGlass.
 */
function AdaptiveTrashForeground({
  size,
  washedSrc,
  monoSrc,
  screenId,
  anchor,
}: {
  readonly size: number;
  readonly washedSrc: string;
  readonly monoSrc: string;
  readonly screenId: string;
  readonly anchor: TrashAnchor;
}): React.ReactElement {
  const shell = useShell();
  const cache = React.useRef<TrashCoverage | null>(null);
  const subscribe = React.useCallback(
    (listener: () => void) => {
      const stopShell = shell.subscribe(listener);
      const stopAnchor = anchor.subscribe(listener);
      return () => {
        stopShell();
        stopAnchor();
      };
    },
    [shell, anchor],
  );
  const read = React.useCallback((): TrashCoverage => {
    const next = measureTrashCoverage(shell.state(), screenId, anchor.read());
    if (cache.current !== null && sameTrashCoverage(cache.current, next)) {
      return cache.current;
    }
    cache.current = next;
    return next;
  }, [shell, screenId, anchor]);
  const coverage = React.useSyncExternalStore(subscribe, read, read);
  const slots = resolveSlots(coverage, size);

  return (
    <Box
      dataKind="trash-adaptive-fg"
      dataAttrs={{ 'data-coverage': coverage.kind }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0) },
          width: px(size),
          height: px(size),
        },
        pointerEvents: 'none',
      }}
    >
      <PersistentTrashSlot kind="trash-slot-mono" src={monoSrc} size={size} slot={slots.mono} />
      <PersistentTrashSlot
        kind="trash-slot-washed-a"
        src={washedSrc}
        size={size}
        slot={slots.washedA}
      />
      <PersistentTrashSlot
        kind="trash-slot-washed-b"
        src={washedSrc}
        size={size}
        slot={slots.washedB}
      />
    </Box>
  );
}

/**
 * Returns a Dock `IconPicture` for Trash that stays wallpaper-tinted wherever wallpaper shines
 * behind the Dock and smoothly splits to neutral monochrome wherever a window slides underneath.
 */
export function adaptiveTrashIconPicture(
  full: boolean,
  look: IconLook,
  screenId: string,
  anchor: TrashAnchor,
  cached?: IconPicture,
): IconPicture {
  const base = cached ?? trashIconPicture(full, look);
  if (!(look.appearance === 'clear' && look.dark && look.wash)) return base;
  const washedSrc = base.src;
  const monoSrc = trashIconSrc(full, {
    appearance: look.appearance,
    tint: look.tint,
    dark: look.dark,
  });
  return {
    ...base,
    src: '',
    live: (size) => (
      <AdaptiveTrashForeground
        size={size}
        washedSrc={washedSrc}
        monoSrc={monoSrc}
        screenId={screenId}
        anchor={anchor}
      />
    ),
  };
}
