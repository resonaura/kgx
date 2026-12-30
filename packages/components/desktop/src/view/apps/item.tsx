/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, ContextMenu, Text, type MenuEntry } from '@kgx/ui';
import type { AppsLayout } from '../../system/apps.js';
import type { AppView } from '../context.js';

export const ICON = 60;
/** How high a program is with its name, in both layouts. */
export const TALL: Readonly<Record<AppsLayout, number>> = { grid: 94, list: 40 };
const SMALL = 28;
/** How far the ring stands from the tile of the icon. */
const RING = 3;
/** How much of its square the tile of an icon takes. */
const TILE = 0.9;

/** A program in the panel. The chosen one has a ring around its icon, or a line under it. */
export const AppItem = React.memo(function AppItem({
  id,
  app,
  layout,
  width,
  chosen,
  menu,
  onStart,
}: {
  readonly id: string;
  readonly app: AppView;
  readonly layout: AppsLayout;
  readonly width: number;
  readonly chosen: boolean;
  readonly menu: (id: string) => readonly MenuEntry[];
  readonly onStart: (id: string) => void;
}): React.ReactElement {
  const list = layout === 'list';
  const size = list ? SMALL : ICON;
  const tile = size * TILE + RING * 2;
  return (
    <ContextMenu
      aria-label={app.name}
      items={menu(app.id)}
      style={{ layout: { width: px(width), flexShrink: 0 } }}
    >
      <Box
        id={id}
        role="option"
        ariaLabel={app.name}
        ariaSelected={chosen}
        dataKind="apps-item"
        stopPropagation
        onPress={() => onStart(app.id)}
        style={{
          layout: {
            width: pct(100),
            height: px(TALL[layout]),
            display: 'flex',
            direction: list ? 'row' : 'column',
            alignItems: 'center',
            gap: px(list ? 10 : 2),
            padding: list ? insets(0, 10) : insets(6, 2, 0, 2),
          },
          corners: corners(10, 'round'),
          cursor: 'default',
          selectNone: true,
          ...(list && chosen
            ? { material: new SolidMaterial(colorToken('textPrimary', 0.1)) }
            : {}),
        }}
      >
        <Box
          style={{
            layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
          }}
        >
          {!list && chosen && (
            <Box
              ariaHidden
              dataKind="apps-ring"
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px((size - tile) / 2), top: px((size - tile) / 2) },
                  width: px(tile),
                  height: px(tile),
                },
                corners: corners(tile * 0.26, 'superellipse', 1.5),
                material: new SolidMaterial(colorToken('textPrimary', 0.34)),
              }}
            />
          )}
          <Box style={{ layout: { position: 'relative' } }}>
            <AppIcon icon={app.icon} name={app.name} size={size} />
          </Box>
        </Box>
        <Text
          size={list ? 13 : 12}
          weight={500}
          style={{
            layout: list ? { flexGrow: 1, minWidth: px(0) } : { maxWidth: px(width - 8) },
            typography: {
              lineHeight: 1.25,
              truncate: true,
              align: list ? 'left' : 'center',
            },
          }}
        >
          {app.name}
        </Text>
      </Box>
    </ContextMenu>
  );
});
