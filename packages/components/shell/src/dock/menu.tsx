/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { ActionMenu, Box, type MenuEntry } from '@kgx/ui';
import type { DockSlot } from './geometry.js';
import type { DockMotion } from './motion.js';
import type { DockItem } from './tile.js';

export interface DockMenuAnchor {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly label: string;
  readonly items: readonly MenuEntry[];
}

export function buildDockMenuAnchor({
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
    left: menuLeft,
    top: menuTop,
    width: menuWidth,
    label: items[index]!.label,
    items: entries,
  };
}

/** Persistent dock tile context menu anchored above the magnified tile so enter and exit animate cleanly. */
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
        layout: {
          position: 'absolute',
          inset: { left: px(anchor.left), top: px(anchor.top) },
          width: px(anchor.width),
          height: px(1),
        },
        pointerEvents: 'none',
      }}
    >
      <ActionMenu
        key={anchor.id}
        open={isOpen}
        placement="top"
        align="start"
        aria-label={anchor.label}
        items={isOpen ? menu(anchor.id) : anchor.items}
        style={{ pointerEvents: isOpen ? 'auto' : 'none' }}
        trigger={
          <Box
            style={{
              layout: { width: px(anchor.width), height: px(1) },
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
