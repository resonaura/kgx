/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { BAR, LevelDisplay, NotificationBanners, Switcher } from '@kgx/shell';
import { mainScreen, spaceOn, type ModelWindow, type Screen, type Spread } from '@kgx/spaces';
import { Box, EmojiPanel, Glass, KgxUiThemeScope, Text } from '@kgx/ui';
import type { View } from '../core/shell.js';
import { isWallpaper, wallpaperTop } from '../core/wallpapers.js';
import { ScreenBar } from './bar.js';
import { useApps, usePort, useShell, useShellSelector } from './context.js';
import { ScreenDock } from './dock.js';
import { ScreenLaunchpad } from './launchpad.js';
import { Overview, type OverviewState } from './overview.js';
import { Search } from './search/search.js';
import { Divider } from './split.js';
import { WidgetGallery } from '../widgets/view/gallery.js';

const MIDDLE = {
  position: 'absolute',
  inset: insets(0),
  display: 'flex',
  direction: 'row',
  alignItems: 'center',
  justifyContent: 'center',
} as const;

const ScreenSwitcher = React.memo(function ScreenSwitcher({ width }: { readonly width: number }) {
  const shell = useShell();
  const {
    switching,
    apps: runningApps,
    strength,
  } = useShellSelector(
    (state) => ({
      switching: state.switching,
      apps: state.desktop.apps,
      strength: state.wishes.strength,
    }),
    (a, b) => a.switching === b.switching && a.apps === b.apps && a.strength === b.strength,
  );
  const apps = useApps();
  if (switching === null) return null;
  return (
    <Box style={{ layout: { ...MIDDLE, zIndex: 7000 }, pointerEvents: 'auto' }}>
      <Switcher
        items={runningApps.map((id) => apps.of(id))}
        selected={switching}
        width={width}
        strength={strength}
        onSelect={(id) => shell.set({ switching: id })}
        onCommit={(id) => shell.release(id)}
        onCancel={() => shell.set({ switching: null })}
      />
    </Box>
  );
});

const ScreenBanners = React.memo(function ScreenBanners() {
  const shell = useShell();
  const banners = useShellSelector((state) => state.banners);
  const notifications = usePort(shell.ports.notifications);
  const apps = useApps();
  return (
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
  );
});

const ScreenLevel = React.memo(function ScreenLevel() {
  const shell = useShell();
  const level = useShellSelector((state) => state.level);
  const sound = usePort(shell.ports.sound);
  const display = usePort(shell.ports.display);
  return (
    <LevelDisplay
      kind={level ?? 'volume'}
      value={level === 'brightness' ? (display.brightness ?? 0) : sound.volume}
      muted={sound.muted}
      open={level !== null}
    />
  );
});

const ScreenEmojiPicker = React.memo(function ScreenEmojiPicker() {
  const shell = useShell();
  const [copied, setCopied] = React.useState<string | null>(null);
  return (
    <Box
      role="dialog"
      ariaLabel="Emoji and Symbols"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        shell.set({ emojiPicker: false });
      }}
      style={{ layout: { ...MIDDLE, zIndex: 6800 }, pointerEvents: 'auto' }}
    >
      <Box
        ariaHidden
        onPress={() => shell.set({ emojiPicker: false })}
        style={{ layout: { position: 'absolute', inset: insets(0) } }}
      />
      <Glass paddingPx={6} radiusPx={20} style={{ layout: { position: 'relative', zIndex: 1 } }}>
        <EmojiPanel
          onSelect={(emoji) => {
            try {
              void navigator.clipboard?.writeText(emoji);
            } catch {
              // Clipboard unavailable in restricted contexts.
            }
            setCopied(emoji);
          }}
        />
        {copied && (
          <Box style={{ layout: { padding: insets(6, 10, 2, 10) } }}>
            <Text size={11.5} tone="muted">
              Copied {copied} to clipboard
            </Text>
          </Box>
        )}
      </Glass>
    </Box>
  );
});

interface AboveSlice {
  readonly view: View;
  readonly search: boolean;
  readonly emojiPicker: boolean;
  readonly full: boolean;
  readonly main: boolean;
  readonly active: boolean;
  readonly barMode: 'light' | 'dark';
}

const sameAbove = (a: AboveSlice, b: AboveSlice): boolean =>
  a.view === b.view &&
  a.search === b.search &&
  a.emojiPicker === b.emojiPicker &&
  a.full === b.full &&
  a.main === b.main &&
  a.active === b.active &&
  a.barMode === b.barMode;

/** What lies over the windows of a screen. */
export const Above = React.memo(function Above({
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
  const { view, search, emojiPicker, full, main, active, barMode } = useShellSelector<AboveSlice>(
    ({ desktop, wishes, view: currentView, search: currentSearch, emojiPicker: currentEmoji }) => {
      const space = spaceOn(desktop, screen.id);
      const isFull = space?.kind === 'full';
      const wallpaper = isWallpaper(space?.wallpaper) ? space.wallpaper : wishes.wallpaper;
      return {
        view: currentView,
        search: currentSearch,
        emojiPicker: currentEmoji,
        full: isFull,
        main: mainScreen(desktop).id === screen.id,
        active: desktop.screen === screen.id,
        barMode:
          isFull || wishes.bar !== 'none'
            ? wishes.dark
              ? 'dark'
              : 'light'
            : wallpaperTop(wallpaper, wishes.dark),
      };
    },
    sameAbove,
  );
  const { frame } = screen;
  const spread = view === 'overview' || view === 'app-windows';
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
          <ScreenLaunchpad
            open={view === 'launchpad'}
            width={frame.width}
            height={frame.height}
            bottom={screen.insets.bottom}
          />
        </Box>
      )}
      {view !== 'overview' && view !== 'launchpad' && (
        <KgxUiThemeScope mode={barMode}>
          <Box style={{ pointerEvents: 'auto' }}>
            <ScreenBar screen={screen} full={full} />
          </Box>
        </KgxUiThemeScope>
      )}
      {main && <ScreenDock screen={screen} full={full} />}
      {active && search && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'auto' }}>
          <Search width={frame.width} height={frame.height} />
        </Box>
      )}
      {active && emojiPicker && <ScreenEmojiPicker />}
      {active && <WidgetGallery screen={screen} />}
      {active && <ScreenSwitcher width={frame.width} />}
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
          <ScreenBanners />
          <ScreenLevel />
        </Box>
      )}
    </Box>
  );
});
