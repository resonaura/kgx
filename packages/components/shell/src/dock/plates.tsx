/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, useKgxUi } from '@kgx/ui';
import { IconGlass, type IconPicture } from '../parts.js';
import { boxAt, type DockSide, type DockSlot } from './geometry.js';
import type { DockMotion } from './motion.js';
import type { DockItem } from './tile.js';

interface Plate {
  readonly left: number;
  readonly icon: IconPicture;
}

/** A dragged or bouncing tile needs its own vertical motion; keep pressed tiles batched to prevent flicker. */
export function glassPlates(
  items: readonly DockItem[],
  slots: readonly DockSlot[],
  gap: number,
  padding: number,
  target: string | null,
  _pressed: string | null,
): ReadonlyMap<string, Plate> {
  const plates = new Map<string, Plate>();
  let left = padding;
  items.forEach(({ id, kind, icon, bouncing }, index) => {
    if (
      id !== target &&
      !bouncing &&
      kind !== 'window' &&
      kind !== 'separator' &&
      typeof icon === 'object' &&
      'src' in icon &&
      icon.glass
    ) {
      plates.set(id, { left, icon });
    }
    left += (slots[index]?.width ?? 0) + gap;
  });
  return plates;
}

interface Props {
  readonly side: DockSide;
  readonly height: number;
  readonly plates: ReadonlyMap<string, Plate>;
  readonly tile: number;
  readonly drawn: number;
  readonly top: number;
  readonly motion: DockMotion;
}

const NativePlate = React.memo(function NativePlate({
  size,
  bevelSize,
  left,
  top,
  shape,
}: {
  readonly size: number;
  readonly bevelSize: number;
  readonly left: number;
  readonly top: number;
  readonly shape: IconPicture['glassShape'];
}) {
  return <IconGlass size={size} bevelSize={bevelSize} left={left} top={top} shape={shape} />;
});

/**
 * Adjacent material quads form a single shader batch. Every lens reads the same live
 * tray before any artwork is painted. Keeping `bevelSize` anchored to the resting `tile`
 * prevents magnification from splitting the Dock lenses into separate GPU backdrop passes.
 */
function NativePlates({ side, height, plates, tile, top, motion }: Props) {
  const offsets = React.useSyncExternalStore(
    motion.subscribePlates,
    motion.readPlates,
    motion.readPlates,
  );
  return Array.from(plates, ([id, { left, icon }]) => {
    const offset = offsets.get(id);
    const size = offset?.size ?? tile;
    const center = (tile - size) / 2;
    const at = boxAt(side, height, left, top, tile, tile);
    return (
      <NativePlate
        key={id}
        size={size}
        bevelSize={tile}
        left={at.left + (offset?.x ?? 0) + center}
        top={at.top + (offset?.y ?? 0) + center}
        shape={icon.glassShape}
      />
    );
  });
}

/** Keep CSS filters at a constant size while the browser moves each lens with its artwork. */
export function DockPlates(props: Props) {
  const { contentHost } = useKgxUi();
  if (contentHost.nativeInteractiveStates) return <NativePlates {...props} />;
  const { side, height, plates, tile, drawn, top, motion } = props;
  const full = tile * drawn;
  const center = (tile - full) / 2;
  return Array.from(plates, ([id, { left, icon }]) => {
    const at = boxAt(side, height, left, top, tile, tile);
    return (
      <Box
        key={id}
        ariaHidden
        motionLayer={{ x: 0, y: 0, scale: 1, scaleDivisor: drawn }}
        motionLayerRef={motion.layer(`plate:${id}`)}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(at.left + center), top: px(at.top + center) },
            width: px(full),
            height: px(full),
          },
          pointerEvents: 'none',
        }}
      >
        <IconGlass size={full} shape={icon.glassShape} />
      </Box>
    );
  });
}
