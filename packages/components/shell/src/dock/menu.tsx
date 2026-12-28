/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ActionMenu, Box, type MenuEntry } from '@kgx/ui';
import { boxAt, type DockBox, type DockSide, type DockSlot } from './geometry.js';
import { layoutOf } from './layout.js';
import type { DockMotion } from './motion.js';
import type { DockItem } from './tile.js';

/** The side of the tile where there is room. */
const PLACEMENT = { bottom: 'top', left: 'right', right: 'left' } as const;

export interface DockMenuAnchor {
  readonly id: string;
  readonly side: DockSide;
  readonly box: DockBox;
  readonly label: string;
  readonly items: readonly MenuEntry[];
}

export function buildDockMenuAnchor({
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
}: {
  readonly side: DockSide;
  readonly height: number;
  readonly id: string;
  readonly items: readonly DockItem[];
  readonly slots: readonly DockSlot[];
  readonly gap: number;
  readonly paddingX: number;
  readonly tile: number;
  readonly top: number;
  readonly motion: DockMotion;
  readonly entries: readonly MenuEntry[];
}): DockMenuAnchor | null {
  const index = items.findIndex((entry) => entry.id === id);
  if (index < 0) return null;
  let restLeft = paddingX;
  for (let i = 0; i < index; i += 1) restLeft += slots[i]!.width + gap;
  const place = motion.places().places[index];
  const scale = place?.scale ?? 1;
  const menuWidth = tile * scale;
  const menuLeft = place ? paddingX + place.x - menuWidth / 2 : restLeft;
  const menuTop = Math.min(0, top - (scale - 1) * tile) - 2;
  return {
    id,
    side,
    box: boxAt(side, height, menuLeft, menuTop, menuWidth, 1),
    label: items[index]!.label,
    items: entries,
  };
}

/** Persistent dock tile context menu anchored beside the magnified tile so enter and exit animate cleanly. */
export function DockMenu({
  anchor,
  opened,
  menu,
  onClose,
}: {
  readonly anchor: DockMenuAnchor | null;
  readonly opened: string | null;
  readonly menu?: (id: string) => readonly MenuEntry[];
  readonly onClose: () => void;
}): React.ReactElement | null {
  if (!anchor || !menu) return null;
  const isOpen = opened === anchor.id;
  return (
    <Box
      style={{
        layout: layoutOf(anchor.box),
        pointerEvents: 'none',
      }}
    >
      <ActionMenu
        key={anchor.id}
        open={isOpen}
        placement={PLACEMENT[anchor.side]}
        align="start"
        aria-label={anchor.label}
        items={isOpen ? menu(anchor.id) : anchor.items}
        style={{ pointerEvents: isOpen ? 'auto' : 'none' }}
        trigger={
          <Box
            style={{
              layout: { width: layoutOf(anchor.box).width, height: layoutOf(anchor.box).height },
              pointerEvents: 'none',
            }}
          />
        }
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      />
    </Box>
  );
}
