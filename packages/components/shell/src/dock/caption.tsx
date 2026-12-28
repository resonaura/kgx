/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box } from '@kgx/ui';
import type { DockSlot } from './geometry.js';
import { DockLabel } from './label.js';
import type { DockMotion } from './motion.js';
import type { useDockPointer } from './pointer.js';
import type { DockItem } from './tile.js';

/** Only the caption subscribes to hover. Keep its glass mounted between neighbouring tiles. */
export function Caption({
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
          motionLayer={motion.readLabelOffset(item.id)}
          motionLayerRef={motion.layer(`label:${item.id}`)}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(left + slot.width / 2 - 160), bottom: px(height - 9) },
              width: px(320),
              display: 'flex',
              direction: 'row',
              justifyContent: 'center',
            },
            pointerEvents: 'none',
          }}
        >
          <DockLabel text={carried ? 'Remove' : item.label} />
        </Box>
      );
    }
    left += slot.width + gap;
  }
  return null;
}
