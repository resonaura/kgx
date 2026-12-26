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
  type Space,
} from '@kgx/spaces';
import { Box, ContextMenu, Glass, useKgxUi } from '@kgx/ui';
import { WALLPAPERS, type WallpaperName } from '../core/wallpapers.js';
import { useShell, useShellSelector } from './context.js';
import type { Slides } from './slides.js';
import { Wallpaper } from './wallpaper.js';

interface GroundSlice {
  readonly here: Space | undefined;
  readonly shown: readonly { readonly id: string; readonly space: Space | undefined }[];
  readonly wallpaper: WallpaperName;
}

const sameGround = (a: GroundSlice, b: GroundSlice): boolean =>
  a.here === b.here &&
  a.wallpaper === b.wallpaper &&
  a.shown.length === b.shown.length &&
  a.shown.every(
    (entry, index) => entry.id === b.shown[index]?.id && entry.space === b.shown[index]?.space,
  );

/** What lies below the windows of a screen: its desktops, each with its wallpaper. */
export const Ground = React.memo(function Ground({
  screen,
  slides,
}: {
  readonly screen: Screen;
  readonly slides: Slides;
}) {
  const shell = useShell();
  const slideVersion = React.useSyncExternalStore(
    slides.subscribe,
    slides.snapshot,
    slides.snapshot,
  );
  const { here, shown, wallpaper } = useShellSelector<GroundSlice & { readonly version: number }>(
    ({ desktop, wishes }) => ({
      version: slideVersion,
      here: spaceOn(desktop, screen.id),
      shown: slides.shown(desktop, screen.id).map((id) => ({ id, space: spaceById(desktop, id) })),
      wallpaper: wishes.wallpaper,
    }),
    (a, b) => a.version === b.version && sameGround(a, b),
  );
  const { frame } = screen;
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
              checked: (here?.wallpaper ?? wallpaper) === id,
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
          {shown.map(({ id, space }) => (
            <Box
              key={id}
              motionLayer={{ x: 0 }}
              motionLayerRef={slides.layer('ground', screen.id, id)}
              style={{ layout: { position: 'absolute', inset: insets(0) } }}
            >
              <Wallpaper space={space} />
            </Box>
          ))}
        </Box>
      </ContextMenu>
    </Box>
  );
});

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
