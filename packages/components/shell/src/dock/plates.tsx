/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, useKgxUi } from '@kgx/ui';
import { IconGlass, type IconPicture } from '../parts.js';
import type { DockSlot } from './geometry.js';
import type { DockMotion } from './motion.js';
import type { DockItem } from './tile.js';

interface Plate {
  readonly left: number;
  readonly icon: IconPicture;
}

/** A pressed, dragged or bouncing tile needs its own opacity or vertical motion. */
export function glassPlates(
  items: readonly DockItem[],
  slots: readonly DockSlot[],
  gap: number,
  padding: number,
  target: string | null,
  pressed: string | null,
): ReadonlyMap<string, Plate> {
  const plates = new Map<string, Plate>();
  let left = padding;
  items.forEach(({ id, kind, icon, bouncing }, index) => {
    if (
      id !== target &&
      id !== pressed &&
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
  readonly plates: ReadonlyMap<string, Plate>;
  readonly tile: number;
  readonly drawn: number;
  readonly top: number;
  readonly motion: DockMotion;
}

/**
 * Adjacent material quads form a single shader batch. Every lens reads the same live
 * tray before any artwork is painted. A transform layer per lens would split the batch.
 */
function NativePlates({ plates, tile, top, motion }: Props) {
  const offsets = React.useSyncExternalStore(
    motion.subscribePlates,
    motion.readPlates,
    motion.readPlates,
  );
  return Array.from(plates, ([id, { left, icon }]) => {
    const offset = offsets.get(id);
    const size = offset?.size ?? tile;
    const center = (tile - size) / 2;
    return (
      <IconGlass
        key={id}
        size={size}
        left={left + (offset?.x ?? 0) + center}
        top={top + (offset?.y ?? 0) + center}
        shape={icon.glassShape}
      />
    );
  });
}

/** Keep CSS filters at a constant size while the browser moves each lens with its artwork. */
export function DockPlates(props: Props) {
  const { contentHost } = useKgxUi();
  if (contentHost.nativeInteractiveStates) return <NativePlates {...props} />;
  const { plates, tile, drawn, top, motion } = props;
  const full = tile * drawn;
  const center = (tile - full) / 2;
  return Array.from(plates, ([id, { left, icon }]) => (
    <Box
      key={id}
      ariaHidden
      motionLayer={{ x: 0, y: 0, scale: 1 / drawn }}
      motionLayerRef={motion.layer(`plate:${id}`)}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(left + center), top: px(top + center) },
          width: px(full),
          height: px(full),
        },
        pointerEvents: 'none',
      }}
    >
      <IconGlass size={full} shape={icon.glassShape} />
    </Box>
  ));
}
