/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box } from '@kgx/ui';
import { PanelLanguage } from '../panel/language.js';
import { boxAt, type DockSide, type DockSlot } from './geometry.js';
import { layoutOf } from './layout.js';
import { DockLabel } from './label.js';
import { TOOLTIP_PILL_H, TOOLTIP_TOTAL_H } from './tooltip-glass.js';
import type { DockMotion } from './motion.js';
import type { useDockPointer } from './pointer.js';
import type { DockItem } from './tile.js';

/** The label has room for this much, and comes this far over the edge of the tray. */
const ROOM = 320;
const OVER = 9;

/** Only the caption subscribes to hover. Keep its glass mounted between neighbouring tiles. */
export function Caption({
  side,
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
  readonly side: DockSide;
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
  const t = React.useContext(PanelLanguage);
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
      const [long, deep] = side === 'bottom' ? [ROOM, TOOLTIP_TOTAL_H] : [TOOLTIP_PILL_H, ROOM];
      const at = boxAt(side, height, left + (slot.width - long) / 2, OVER - deep, long, deep);
      return (
        <Box
          ariaHidden
          dataKind="dock-label"
          motionLayer={motion.readLabelOffset(item.id)}
          motionLayerRef={motion.layer(`label:${item.id}`)}
          style={{
            layout: {
              ...layoutOf(at),
              display: 'flex',
              direction: 'row',
              justifyContent: side === 'bottom' ? 'center' : side === 'left' ? 'start' : 'end',
            },
            pointerEvents: 'none',
          }}
        >
          <DockLabel side={side} text={carried ? t('Remove') : item.label} />
        </Box>
      );
    }
    left += slot.width + gap;
  }
  return null;
}
