/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useTranslation, useLocalize } from '../locale/i18n.js';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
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
import type { HostKeyEvent } from '@kgx/host';
import type { MenuEntry } from '@kgx/ui';
import type { useMarquee } from './items/selection.js';
import { Box, computeSolarState, ContextMenu, Glass, useKgxUi } from '@kgx/ui';
import { WALLPAPERS, type WallpaperName } from '../core/wallpapers.js';
import type { Wishes } from '../core/wishes.js';
import { usePlacement } from '../gestures/motion.js';
import { linkTo } from '../programs/links.js';
import { useShell, useShellSelector } from './context.js';
import type { Slides } from './slides.js';
import { Wallpaper } from './wallpaper.js';

interface GroundSlice {
  readonly here: Space | undefined;
  readonly shown: readonly { readonly id: string; readonly space: Space | undefined }[];
  readonly wallpaper: WallpaperName;
  readonly allSpaces: boolean;
  readonly dark: boolean;
  readonly autoAppearance: boolean;
  readonly solar: Wishes['solar'];
}

const sameGround = (a: GroundSlice, b: GroundSlice): boolean =>
  a.here === b.here &&
  a.wallpaper === b.wallpaper &&
  a.allSpaces === b.allSpaces &&
  a.dark === b.dark &&
  a.autoAppearance === b.autoAppearance &&
  a.solar === b.solar &&
  a.shown.length === b.shown.length &&
  a.shown.every(
    (entry, index) => entry.id === b.shown[index]?.id && entry.space === b.shown[index]?.space,
  );

/** What lies below the windows of a screen: its desktops, each with its wallpaper. */
export const Ground = React.memo(function Ground({
  screen,
  slides,
  actions,
}: {
  readonly actions?: ReturnType<typeof useMarquee> & {
    readonly top: MenuEntry[];
    readonly options: MenuEntry[];
    readonly onKeyDown: (event: HostKeyEvent) => void;
  };
  readonly screen: Screen;
  readonly slides: Slides;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const shell = useShell();
  const slideVersion = React.useSyncExternalStore(
    slides.subscribe,
    slides.snapshot,
    slides.snapshot,
  );
  const { here, shown, wallpaper, allSpaces, dark, autoAppearance, solar } = useShellSelector<
    GroundSlice & { readonly version: number }
  >(
    ({ desktop, wishes }) => ({
      version: slideVersion,
      here: spaceOn(desktop, screen.id),
      shown: slides.shown(desktop, screen.id).map((id) => ({ id, space: spaceById(desktop, id) })),
      wallpaper: wishes.wallpaper,
      allSpaces: wishes.wallpaperAllSpaces,
      dark: wishes.dark,
      autoAppearance: wishes.autoAppearance,
      solar: wishes.solar,
    }),
    (a, b) => a.version === b.version && sameGround(a, b),
  );
  const activeWallpaper = allSpaces ? wallpaper : (here?.wallpaper ?? wallpaper);
  const pressDesktop = React.useCallback(() => {
    // Windows that have gone aside come back in any case.
    const { desktop, wishes } = shell.state();
    if (wishes.desk.reveal || desktop.bare) shell.pressDesktop();
  }, [shell]);
  const menuItems = React.useMemo(() => {
    const openWallpaperSettings = (): void => {
      const installed = shell.ports.apps.state().installed;
      const settingsApp =
        installed.find(({ id }) => id === 'settings' || id.endsWith('.settings'))?.id ?? 'settings';
      shell.openWith(settingsApp, [linkTo('page', 'Wallpaper')]);
    };
    return [
      {
        label: t('Change Wallpaper…'),
        onSelect: openWallpaperSettings,
      },
      ...(shell.ports.widgets
        ? [
            {
              label: t('Edit Widgets…'),
              onSelect: () => shell.set({ widgetGallery: 'desktop', bar: null }),
            },
          ]
        : []),
      {
        label: t('Quick Switch Wallpaper'),
        submenu: WALLPAPERS.slice(0, 12).map(({ id, name }) => ({
          label: localize(name),
          checked: activeWallpaper === id,
          onSelect: () => {
            if (allSpaces) {
              shell.wish({ wallpaper: id });
            } else if (here) {
              shell.act((state) => updateSpace(state, here.id, { wallpaper: id }));
            }
          },
        })),
      },
      {
        label: t('Appearance'),
        submenu: [
          {
            label: t('Light'),
            checked: !autoAppearance && !dark,
            onSelect: () => shell.wish({ autoAppearance: false, dark: false }),
          },
          {
            label: t('Dark'),
            checked: !autoAppearance && dark,
            onSelect: () => shell.wish({ autoAppearance: false, dark: true }),
          },
          {
            label: t('Auto (Sunrise to Sunset)'),
            checked: autoAppearance,
            onSelect: () => {
              const isDark = computeSolarState(new Date(), solar).isDark;
              shell.wish({ autoAppearance: true, dark: isDark });
            },
          },
        ],
      },
      'separator' as const,
      {
        label: t('New Desktop'),
        onSelect: () => shell.act((state) => addSpace(state, rowOf(state, screen.id))),
      },
      {
        label: t('Tile Windows of This Desktop'),
        checked: here?.tiled === true,
        onSelect: () => shell.command('tile'),
      },
    ];
  }, [shell, screen.id, activeWallpaper, allSpaces, here, autoAppearance, dark, solar]);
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
        // Opaque backdrop ensures the 24px Space-switch seam never exposes backstage windows.
        material: new SolidMaterial(colorToken('shadow', 1)),
      }}
    >
      <ContextMenu
        aria-label={t('Desktop')}
        style={{ layout: { position: 'absolute', inset: insets(0) } }}
        items={
          actions
            ? [
                ...actions.top,
                ...menuItems.slice(0, shell.ports.widgets ? 2 : 1),
                'separator',
                ...actions.options,
                'separator',
                ...menuItems.slice(shell.ports.widgets ? 2 : 1),
              ]
            : menuItems
        }
      >
        {/* Keep wallpaper layers in a static sibling underneath the interactive hit-test overlay.
            Toggling `actions` (e.g. when Apps opens) switches `Box` between `KgxPointerBox` and
            `div` in the native renderer, which would otherwise unmount `<Wallpaper>` and evict
            large decoded wallpaper textures. */}
        <Box
          ariaHidden
          style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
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
        <Box
          dataKind="desktop-ground"
          {...actions?.bindings}
          tabIndex={0}
          onKeyDown={actions?.onKeyDown}
          onPress={() => {
            if (!actions?.moved.current) pressDesktop();
          }}
          style={{ layout: { position: 'absolute', inset: insets(0) }, cursor: 'default' }}
        />
      </ContextMenu>
    </Box>
  );
});

/** Where a window in the hand would go. */
export function Preview({ rect }: { readonly rect: Rect }) {
  const still = useKgxUi().viewport.reducedMotion;
  const placement = usePlacement(rect, true);
  const gap = 6;
  return (
    <Box
      {...placement}
      style={{
        layout: { position: 'absolute', inset: { left: px(0), top: px(0) } },
        pointerEvents: 'none',
      }}
    >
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
    </Box>
  );
}
