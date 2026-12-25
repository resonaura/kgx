/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import {
  addSpace,
  rowOf,
  spaceById,
  spaceOn,
  updateSpace,
  type Rect,
  type Screen,
} from '@kgx/spaces';
import { Box, ContextMenu, Glass, useKgxUi } from '@kgx/ui';
import { WALLPAPERS } from '../core/wallpapers.js';
import { useShell, useShellState } from './context.js';
import type { Slides } from './slides.js';
import { Wallpaper } from './wallpaper.js';

/** What lies below the windows of a screen: its desktops, each with its wallpaper. */
export function Ground({ screen, slides }: { readonly screen: Screen; readonly slides: Slides }) {
  const shell = useShell();
  const { desktop, wishes } = useShellState();
  const { frame } = screen;
  const here = spaceOn(desktop, screen.id);
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
          zIndex: 0,
        },
      }}
    >
      <ContextMenu
        aria-label="Desktop"
        style={{ layout: { position: 'absolute', inset: insets(0) } }}
        items={[
          {
            label: 'Change Wallpaper',
            submenu: WALLPAPERS.map(({ id, name }) => ({
              label: name,
              checked: (here?.wallpaper ?? wishes.wallpaper) === id,
              onSelect: () => {
                if (here) shell.act((state) => updateSpace(state, here.id, { wallpaper: id }));
              },
            })),
          },
          'separator',
          {
            label: 'New Desktop',
            onSelect: () => shell.act((state) => addSpace(state, rowOf(state, screen.id))),
          },
          {
            label: 'Tile Windows of This Desktop',
            checked: here?.tiled === true,
            onSelect: () => shell.command('tile'),
          },
        ]}
      >
        <Box
          dataKind="desktop-ground"
          onPress={() => shell.pressDesktop()}
          style={{ layout: { position: 'absolute', inset: insets(0) }, cursor: 'default' }}
        >
          {slides.shown(desktop, screen.id).map((id) => (
            <Box
              key={id}
              motionLayer={{ x: 0 }}
              motionLayerRef={slides.layer('ground', screen.id, id)}
              style={{ layout: { position: 'absolute', inset: insets(0) } }}
            >
              <Wallpaper space={spaceById(desktop, id)} />
            </Box>
          ))}
        </Box>
      </ContextMenu>
    </Box>
  );
}

/** Where a window in the hand would go. */
export function Preview({ rect }: { readonly rect: Rect }) {
  const still = useKgxUi().viewport.reducedMotion;
  const gap = 6;
  return (
    <Box
      ariaHidden
      dataKind="snap-preview"
      motion={{
        initial: { opacity: 0, ...(still ? {} : { scale: 0.96 }) },
        animate: { opacity: 1, scale: 1 },
        durationMs: 160,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(rect.x + gap), top: px(rect.y + gap) },
          width: px(rect.width - gap * 2),
          height: px(rect.height - gap * 2),
        },
        pointerEvents: 'none',
      }}
    >
      <Glass paddingPx={0} radiusPx={18} style={{ layout: { height: pct(100) } }} />
    </Box>
  );
}
