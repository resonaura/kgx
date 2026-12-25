/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { BAR, Launchpad, LevelDisplay, NotificationBanners, Switcher } from '@kgx/shell';
import { mainScreen, spaceOn, type ModelWindow, type Screen, type Spread } from '@kgx/spaces';
import { Box, KgxUiThemeScope } from '@kgx/ui';
import { wallpaperTop } from '../core/wallpapers.js';
import { ScreenBar } from './bar.js';
import { useApps, usePort, useShell, useShellState } from './context.js';
import { ScreenDock } from './dock.js';
import { Overview, type OverviewState } from './overview.js';
import { Search } from './search.js';
import { Divider } from './split.js';
import { useWallpaper } from './wallpaper.js';

/** What lies over the windows of a screen. */
export function Above({
  screen,
  overview,
  windows,
  spreads,
  onOverview,
}: {
  readonly screen: Screen;
  readonly overview: OverviewState;
  readonly windows: readonly ModelWindow[];
  readonly spreads: readonly Spread[];
  readonly onOverview: (change: Partial<OverviewState>) => void;
}) {
  const shell = useShell();
  const { desktop, wishes, view, search, switching, level, banners } = useShellState();
  const apps = useApps();
  const sound = usePort(shell.ports.sound);
  const display = usePort(shell.ports.display);
  const notifications = usePort(shell.ports.notifications);
  const space = spaceOn(desktop, screen.id);
  const wallpaper = useWallpaper(space);
  const full = space?.kind === 'full';
  const main = mainScreen(desktop).id === screen.id;
  const active = desktop.screen === screen.id;
  const { frame } = screen;
  const spread = view === 'overview' || view === 'app-windows';
  const middle = {
    position: 'absolute',
    inset: insets(0),
    display: 'flex',
    direction: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
          zIndex: 4000,
        },
        pointerEvents: 'none',
      }}
    >
      {view === 'desk' && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <Box style={{ pointerEvents: 'auto' }}>
            <Divider screen={screen} />
          </Box>
        </Box>
      )}
      {spread && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'auto' }}>
          <Overview
            screen={screen}
            windows={windows}
            spreads={spreads}
            state={overview}
            first={active}
            onChange={onOverview}
          />
        </Box>
      )}
      {main && (
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: view === 'launchpad' ? 'auto' : 'none',
          }}
        >
          <Launchpad
            open={view === 'launchpad'}
            width={frame.width}
            height={frame.height}
            bottom={screen.insets.bottom}
            apps={apps.all}
            pages={wishes.launchpad}
            onPagesChange={(launchpad) => shell.wish({ launchpad })}
            onLaunch={(id) => shell.open(id)}
            onClose={() => shell.set({ view: 'desk' })}
          />
        </Box>
      )}
      {view !== 'overview' && view !== 'launchpad' && (
        <KgxUiThemeScope
          mode={
            full || wishes.bar !== 'none'
              ? wishes.dark
                ? 'dark'
                : 'light'
              : wallpaperTop(wallpaper, wishes.dark)
          }
        >
          <Box style={{ pointerEvents: 'auto' }}>
            <ScreenBar screen={screen} full={full} />
          </Box>
        </KgxUiThemeScope>
      )}
      {main && <ScreenDock screen={screen} full={full} />}
      {active && search && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'auto' }}>
          <Search width={frame.width} />
        </Box>
      )}
      {active && switching !== null && (
        <Box style={{ layout: { ...middle, zIndex: 7000 }, pointerEvents: 'auto' }}>
          <Switcher
            items={desktop.apps.map((id) => apps.of(id))}
            selected={switching}
            width={frame.width}
            strength={wishes.strength}
            onSelect={(id) => shell.set({ switching: id })}
            onCommit={(id) => shell.release(id)}
            onCancel={() => shell.set({ switching: null })}
          />
        </Box>
      )}
      {main && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(12), top: px(BAR.height + 10) },
              zIndex: 6500,
            },
            pointerEvents: 'none',
          }}
        >
          <Box style={{ pointerEvents: 'auto' }}>
            <NotificationBanners
              notifications={notifications
                .filter(({ id }) => banners.includes(id))
                .map((note) => ({ ...note, icon: note.icon ?? apps.of(note.appId).icon }))}
              onOpen={(id) => {
                shell.dropBanner(id);
                shell.ports.notifications.open(id);
              }}
              onDismiss={shell.ports.notifications.dismiss}
              onAction={shell.ports.notifications.act}
              onTimeout={(id) => shell.dropBanner(id)}
            />
          </Box>
          <LevelDisplay
            kind={level ?? 'volume'}
            value={level === 'brightness' ? (display.brightness ?? 0) : sound.volume}
            muted={sound.muted}
            open={level !== null}
          />
        </Box>
      )}
    </Box>
  );
}
